import { randomUUID } from 'node:crypto';
import { editorialChatContext } from './editorial-chat-context';
import { chatSummary, readChat, saveChat, type ChatSlot, type ChatTurn, type EditorialChat } from './editorial-chat-store';
import type { ChatMessage, ChatSection, ChatSnapshot } from './editorial-chat-types';
import { withModelMetrics } from './model-metrics';
import { openRouterService } from './openrouter';
import { learnProfileMemory } from './profile-memory';
import { profilesService } from './profiles';
import type { Profile } from './types';

export class ChatError extends Error {
    constructor(message: string, readonly status = 409) { super(message); }
}

const processing = new Set<string>();
const batchSize = 5;

export function getChat(id: string) {
    const chat = readChat(id);
    if (!chat) throw new ChatError('Conversación no encontrada.', 404);
    return chat;
}

export function chatSnapshot(chat: EditorialChat): ChatSnapshot {
    const turn = chat.turns.at(-1);
    const pending = Boolean(turn && !turn.completed);
    return {
        ...chatSummary(chat), version: chat.version, messages: chat.messages, pending,
        dismissed: turn?.dismissed,
        noReplies: Boolean(turn?.completed && !turn.dismissed && chat.messages.at(-1)?.id === turn.id),
        status: processing.has(chat.id) ? 'En curso…' : undefined,
        memoryPending: chat.participants.some(({ id }) =>
            chat.messages.filter(message => message.authorId === id).length -
            (chat.memory.findLast(batch => batch.profileId === id && batch.applied)?.through ?? 0) >= batchSize),
    };
}

export async function createChat(ids: string[]) {
    const available = new Map((await profilesService.getProfiles()).map(profile => [profile.id, profile]));
    const participants = [...new Set(ids)].map(id => {
        const profile = available.get(id);
        if (!profile) throw new ChatError('Un perfil ya no está disponible.', 404);
        return { id, name: profile.name, role: profile.role };
    });
    if (!participants.length) throw new ChatError('Elige al menos un perfil.', 400);
    const chat: EditorialChat = {
        id: randomUUID(), title: participants.map(profile => profile.name).join(', '), participants,
        updated: '', version: 0, messages: [], turns: [], memory: [],
    };
    saveChat(chat);
    return chat;
}

function findMessage(chat: EditorialChat, id: string) {
    const found = chat.messages.find(message => message.id === id);
    if (!found) throw new ChatError('El mensaje original ya no está disponible.');
    return found;
}

function turnEvidence(chat: EditorialChat, turn: ChatTurn, user: ChatMessage, context: unknown) {
    return { user, history: chat.messages.slice(-24), participants: chat.participants, context, research: turn.research };
}

async function collectDecisions(chat: EditorialChat, slots: ChatSlot[], turn: ChatTurn, user: ChatMessage,
    context: unknown, profiles: Map<string, Profile>) {
    for (const slot of slots) {
        if (slot.done || slot.decision) continue;
        const profile = profiles.get(slot.profileId);
        const candidates = slot.round === 1 ? [user] : chat.messages.filter(message =>
            message.replyTo === user.id && message.authorId !== profile?.id);
        if (!profile || !candidates.length) {
            slot.done = true;
            saveChat(chat);
            continue;
        }
        const allowed = new Set(candidates.map(message => message.id));
        const canSearch = !turn.research;
        try {
            const response = await openRouterService.decideChatParticipation(profile, {
                ...turnEvidence(chat, turn, user, context), candidates, canSearch,
            }, allowed, canSearch);
            const replyTo = slot.round === 1 && slots.length === 1 ? user.id : response.replyTo as string | null;
            slot.decision = { replyTo: replyTo ?? undefined, query: typeof response.query === 'string' ? response.query.trim() : undefined };
            saveChat(chat);
        } catch (error) {
            console.warn('Editorial chat participation pending:', error);
        }
    }
}

async function shareResearch(chat: EditorialChat, turn: ChatTurn, slots: ChatSlot[]) {
    if (turn.research) return;
    const query = slots.find(slot => slot.decision?.replyTo && slot.decision.query)?.decision?.query;
    if (!query) return;
    try {
        turn.research = await openRouterService.researchForChat(query);
    } catch (error) {
        console.warn('Editorial chat research failed:', error);
        turn.research = { context: 'La búsqueda web falló. Indica qué quedó sin verificar.', sources: [] };
    }
    saveChat(chat);
}

async function replyToMessages(chat: EditorialChat, slots: ChatSlot[], turn: ChatTurn, user: ChatMessage,
    context: unknown, profiles: Map<string, Profile>) {
    for (const slot of slots) {
        if (slot.done || !slot.decision) continue;
        const profile = profiles.get(slot.profileId);
        const target = slot.decision.replyTo;
        try {
            if (profile && target) {
                const text = await openRouterService.replyInChat(profile, {
                    ...turnEvidence(chat, turn, user, context), replyTo: findMessage(chat, target),
                });
                chat.messages.push({
                    id: randomUUID(), authorId: profile.id, authorName: profile.name, text, replyTo: target,
                    sources: turn.research?.sources,
                });
            }
            slot.done = true;
            saveChat(chat);
        } catch (error) {
            console.warn('Editorial chat reply pending:', error);
        }
    }
}

async function runChatTurn(chat: EditorialChat, turn: ChatTurn, profiles: Map<string, Profile>) {
    const user = findMessage(chat, turn.id);
    const context = await editorialChatContext(turn.section, user.text);
    for (const round of [1, 2] as const) {
        const slots = turn.slots.filter(slot => slot.round === round);
        await collectDecisions(chat, slots, turn, user, context, profiles);
        await shareResearch(chat, turn, slots);
        await replyToMessages(chat, slots, turn, user, context, profiles);
        if (slots.some(slot => !slot.done)) throw new ChatError('Quedaron respuestas pendientes. Puedes retomar el turno.', 502);
    }
    turn.completed = true;
    saveChat(chat);
}

function comparableText(text: string) {
    return text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

async function learnFromChat(chat: EditorialChat, profile: Profile) {
    const answers = chat.messages.filter(message => message.authorId === profile.id);
    const reviewed = chat.memory.findLast(item => item.profileId === profile.id && item.applied)?.through ?? 0;
    for (let through = reviewed + batchSize; through <= answers.length; through += batchSize) {
        let batch = chat.memory.find(item => item.profileId === profile.id && item.through === through);
        if (!batch) {
            const responses = answers.slice(through - batchSize, through);
            const start = chat.messages.indexOf(responses[0]);
            const end = chat.messages.indexOf(responses.at(-1)!);
            const messages = [...new Set([
                ...responses.flatMap(response => chat.messages.filter(message => message.id === response.replyTo)),
                ...chat.messages.slice(start, end + 1).slice(-50),
            ])];
            const transcript = messages.map(message => comparableText(message.text));
            const currentProfile = await profilesService.getProfile(profile.id) ?? profile;
            const reflection = await openRouterService.reflectOnChat(currentProfile, { messages }, ({ memories }) =>
                Array.isArray(memories) && memories.length <= 3 && memories.every(memory => {
                    if (typeof memory !== 'string' || memory.length > 500) return false;
                    const wording = comparableText(memory);
                    return Boolean(wording) && transcript.every(line => wording !== line && (wording.length < 30 || !line.includes(wording)));
                }));
            batch = { profileId: profile.id, through, memories: reflection.memories as string[] };
            chat.memory.push(batch);
            saveChat(chat);
        }
        if (batch.memories.length && !await learnProfileMemory(profile.id, batch.memories, false,
            `chat:${chat.id}:${profile.id}:${through}`)) break;
        batch.applied = true;
        saveChat(chat);
    }
}

type ChatAction =
    | { action: 'send'; messageId: string; text: string; target?: string; section: ChatSection }
    | { action: 'retry' | 'dismiss' };

function startTurn(chat: EditorialChat, input: Extract<ChatAction, { action: 'send' }>) {
    const old = chat.turns.find(turn => turn.id === input.messageId);
    if (old) return old;
    if (chat.turns.some(turn => !turn.completed)) throw new ChatError('Retoma o cierra el turno pendiente antes de enviar otro mensaje.');
    const participants = chat.participants.filter(profile => !input.target || profile.id === input.target);
    if (!participants.length) throw new ChatError('El destinatario no participa en esta conversación.', 400);
    const slots: ChatSlot[] = participants.map(({ id }) => ({ profileId: id, round: 1 }));
    if (!input.target && participants.length > 1) {
        slots.push(...participants.map(({ id }): ChatSlot => ({ profileId: id, round: 2 })));
    }
    if (!chat.messages.length) chat.title = input.text.replace(/\s+/g, ' ').slice(0, 80);
    chat.messages.push({ id: input.messageId, authorId: null, text: input.text });
    const turn: ChatTurn = { id: input.messageId, slots, section: input.section };
    chat.turns.push(turn);
    saveChat(chat);
    return turn;
}

export async function actOnChat(id: string, input: ChatAction) {
    if (processing.has(id)) throw new ChatError('La conversación ya está procesando este turno.');
    processing.add(id);
    try {
        const chat = getChat(id);
        const turn = input.action === 'send' ? startTurn(chat, input) : chat.turns.at(-1);
        if (input.action === 'dismiss') {
            if (turn && !turn.completed) {
                turn.completed = true;
                turn.dismissed = true;
                saveChat(chat);
            }
            return chat;
        }
        const profiles = new Map((await profilesService.getProfiles())
            .filter(profile => chat.participants.some(participant => participant.id === profile.id))
            .map(profile => [profile.id, profile]));
        await withModelMetrics({ workflowId: chat.id, postId: turn?.section.postId }, async () => {
            if (turn && !turn.completed) await runChatTurn(chat, turn, profiles);
            for (const profile of profiles.values()) {
                await learnFromChat(chat, profile).catch(error => console.warn('Editorial chat learning pending:', error));
            }
        });
        return chat;
    } finally {
        processing.delete(id);
    }
}
