// TODO: 007 — ../../docs/technicalDebt/DT-007-persistencia-en-archivos.md

import { randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { ChatSection, ChatSnapshot, ChatSource, ChatSummary } from './editorial-chat-types';

export interface ChatSlot {
    profileId: string;
    round: 1 | 2;
    decision?: { replyTo?: string; query?: string };
    done?: boolean;
}

export interface ChatTurn {
    id: string;
    section: ChatSection;
    slots: ChatSlot[];
    research?: { context: string; sources: ChatSource[] };
    completed?: boolean;
    dismissed?: boolean;
}

interface MemoryBatch {
    profileId: string;
    through: number;
    memories: string[];
    applied?: boolean;
}

export interface EditorialChat extends Omit<ChatSnapshot, 'pending' | 'status' | 'memoryPending' | 'dismissed' | 'noReplies'> {
    turns: ChatTurn[];
    memory: MemoryBatch[];
}

const directory = path.join(process.cwd(), 'data', 'editorial-chat');
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

export function readChat(id: string): EditorialChat | undefined {
    if (!uuid.test(id)) return;
    try {
        return JSON.parse(readFileSync(path.join(directory, `${id}.json`), 'utf8')) as EditorialChat;
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
        throw error;
    }
}

export function chatSummary({ id, title, participants, updated }: EditorialChat): ChatSummary {
    return { id, title, participants, updated };
}

export function listChats() {
    try {
        return readdirSync(directory).filter(name => name.endsWith('.json'))
            .flatMap(name => {
                const chat = readChat(name.slice(0, -5));
                return chat ? [chatSummary(chat)] : [];
            }).sort((first, second) => second.updated.localeCompare(first.updated));
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
        throw error;
    }
}

export function saveChat(chat: EditorialChat) {
    chat.version++;
    chat.updated = new Date().toISOString();
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const target = path.join(directory, `${chat.id}.json`);
    const temporary = `${target}.${randomUUID()}.tmp`;
    writeFileSync(temporary, JSON.stringify(chat), { flag: 'wx', mode: 0o600 });
    renameSync(temporary, target);
}
