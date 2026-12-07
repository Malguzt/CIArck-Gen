import { conversationLearned, saveDeskRun, type DeskRun, type EditorialConversation, type EditorialSpeaker } from './editorial-desk-store';
import { openRouterService } from './openrouter';
import { learnProfileMemory } from './profile-memory';
import { profilesService } from './profiles';
import type { Profile } from './types';

const MIN_TURNS = 3;
const MAX_TURNS = 10;
const speakers = ['editor', 'writer'] as const;

function normalize(value: string) {
    return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

async function discuss(run: DeskRun, conversation: EditorialConversation, profiles: Record<EditorialSpeaker, Profile>) {
    while (!conversation.closed) {
        const { turns } = conversation;
        const number = turns.length + 1;
        const speaker = speakers[turns.length % speakers.length];
        const other = profiles[speaker === 'editor' ? 'writer' : 'editor'];
        const purpose = number === 2
            ? 'Responde al feedback con tu criterio. Señala qué ves útil y aporta una objeción, condición o propuesta concreta cuando corresponda.'
            : number === 3
                ? 'Responde explícitamente al escritor. Puedes rectificar, reafirmar o abrir una pregunta concreta. Si quieres cerrar aquí, rectifica o reafirma y explica por qué.'
                : 'Responde al turno anterior y aporta una precisión concreta. Pueden quedar desacuerdos o preguntas abiertas.';
        const response = await openRouterService.respondAsEditorialProfile(profiles[speaker], `
${purpose}
Escribe solo tu intervención. Cierra el intercambio cuando otra intervención no aportaría valor. En el turno 10, deja constancia de los desacuerdos pendientes si los hay.
Devuelve {"message":"tu respuesta","finish":false}. Usa finish true para cerrar. Si cierras en el turno 3, incluye "position" con valor "rectifica" o "reafirma", según tu respuesta.`,
        { speaker, other: { name: other.name, role: other.role }, turns, number, maxTurns: MAX_TURNS }, 'editorialDialogue',
        ({ message, finish, position }) => typeof message === 'string' && Boolean(message.trim()) && message.length <= 1200 &&
            typeof finish === 'boolean' && (number !== MIN_TURNS || !finish || position === 'rectifica' || position === 'reafirma'));
        turns.push({ speaker, message: (response.message as string).trim() });
        conversation.closed = number === MAX_TURNS || (number >= MIN_TURNS && response.finish === true);
        saveDeskRun(run);
    }
}

async function reflect(run: DeskRun, conversation: EditorialConversation, speaker: EditorialSpeaker, profile: Profile) {
    let reflection = conversation.reflections[speaker];
    if (reflection?.applied) return;
    if (!reflection) {
        const transcript = conversation.turns.map(turn => normalize(turn.message));
        const response = await openRouterService.respondAsEditorialProfile(profile, `
Evalúa el intercambio desde tu personalidad y compáralo con tu memoria. Decide qué te conviene recordar y cómo formularlo para tu trabajo futuro.
Extrae solo aprendizajes duraderos o hipótesis comprobables. Escribe con tus propias palabras y conserva condiciones y desacuerdos. Evita citas, transcripciones, resúmenes de lo que dijo cada participante y hechos sin evidencia.
Si no hay nada nuevo o revisable, devuelve una lista vacía. Devuelve {"memories":["hasta tres aprendizajes breves, de hasta 600 caracteres cada uno"]}.`,
        { speaker, turns: conversation.turns }, 'editorialReflection', ({ memories }) =>
            Array.isArray(memories) && memories.length <= 3 && memories.every(memory => {
                if (typeof memory !== 'string' || memory.length > 600) return false;
                const candidate = normalize(memory);
                return Boolean(candidate) && transcript.every(line =>
                    candidate !== line && (candidate.length < 30 || !line.includes(candidate)) &&
                    (line.length < 30 || !candidate.includes(line)));
            }));
        reflection = { memories: (response.memories as string[]).map(memory => memory.trim()), applied: false };
        conversation.reflections[speaker] = reflection;
        saveDeskRun(run);
    }
    if (!reflection.memories.length || await learnProfileMemory(profile.id, reflection.memories)) {
        reflection.applied = true;
        saveDeskRun(run);
    }
}

export async function runEditorialConversations(report: DeskRun) {
    const profiles = await profilesService.getProfiles();
    const legacyEditors = profiles.filter(profile => /editor/i.test(profile.role) && profile.name === report.editorName);
    const editorId = report.editorId ?? (legacyEditors.length === 1 ? legacyEditors[0].id : undefined);
    if (!editorId) throw new Error('No se pudo identificar el perfil de la editora del informe.');
    const conversations = report.conversations ??= [];
    for (const feedback of report.writers ?? []) {
        let conversation = conversations.find(item => item.writerId === feedback.profileId);
        if (conversationLearned(conversation)) continue;
        try {
            const [editor, writer] = await Promise.all([
                profilesService.getProfile(editorId),
                profilesService.getProfile(feedback.profileId),
            ]);
            if (!editor || !writer || editor.id === writer.id || !feedback.feedback.trim()) continue;
            if (!conversation) {
                conversation = {
                    editorId, writerId: writer.id, turns: [{ speaker: 'editor', message: feedback.feedback }],
                    closed: false, reflections: {},
                };
                conversations.push(conversation);
                saveDeskRun(report);
            }
            await discuss(report, conversation, { editor, writer });
            for (const [speaker, profile] of [['editor', editor], ['writer', writer]] as const) {
                await reflect(report, conversation, speaker, profile).catch(error => {
                    console.error('Could not finish editorial reflection:', error);
                });
            }
        } catch (error) {
            console.error('Could not finish editorial conversation:', error);
        }
    }
}
