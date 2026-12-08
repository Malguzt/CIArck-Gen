import { NextResponse } from 'next/server';
import { actOnChat, ChatError, chatSnapshot, createChat, getChat } from '@/lib/editorial-chat';
import { listChats } from '@/lib/editorial-chat-store';
import type { ChatSection } from '@/lib/editorial-chat-types';
import { metricPostId, workflowId } from '@/lib/model-metrics';
import { profilesService } from '@/lib/profiles';

export const dynamic = 'force-dynamic';

const sections = new Set(['/', '/comments', '/editorial-desk', '/images', '/new', '/profiles', '/published', '/settings', '/translations', '/trends']);

function object(value: unknown): Record<string, unknown> {
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function field(value: unknown, size: number) {
    return typeof value === 'string' ? value.trim().slice(0, size) : undefined;
}

function timeZone(value: unknown) {
    if (typeof value !== 'string' || value.length > 80) return;
    try { return new Intl.DateTimeFormat('es', { timeZone: value }).resolvedOptions().timeZone; } catch { return; }
}

function readSection(value: unknown): ChatSection {
    const section = object(value);
    const path = typeof section.path === 'string' ? section.path : '/';
    const active = sections.has(path) ? path : path.startsWith('/profiles/') ? '/profiles' : '/';
    const draft = object(section.draft);
    const content = active === '/new' && field(draft.content, 24000);
    return {
        path: active,
        postId: metricPostId(section.postId),
        reportId: workflowId(section.reportId),
        timeZone: timeZone(section.timeZone),
        draft: content ? { title: field(draft.title, 300) ?? '', content } : undefined,
        headlines: Array.isArray(section.headlines) ? section.headlines.slice(0, 30).flatMap(value => {
            const item = object(value);
            const title = field(item.title, 300);
            return title ? [{ title, angle: field(item.angle, 400), day: field(item.day, 10) }] : [];
        }) : undefined,
    };
}

function failed(error: unknown) {
    if (error instanceof ChatError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('Editorial chat operation failed:', error);
    return NextResponse.json({ error: 'No se pudo completar la operación. Puedes retomar lo que quedó pendiente.' }, { status: 502 });
}

export async function GET(request: Request) {
    try {
        const id = new URL(request.url).searchParams.get('id');
        if (id) return NextResponse.json({ chat: chatSnapshot(getChat(id)) });
        const profiles = (await profilesService.getProfiles()).map(({ id, name, role }) => ({ id, name, role }));
        return NextResponse.json({ profiles, chats: listChats() });
    } catch (error) {
        return failed(error);
    }
}

export async function POST(request: Request) {
    try {
        const body = object(await request.json().catch(() => null));
        if (body.action === 'create' && Array.isArray(body.participants) && body.participants.every(id => typeof id === 'string')) {
            return NextResponse.json({ chat: chatSnapshot(await createChat(body.participants)) }, { status: 201 });
        }
        const id = workflowId(body.chatId);
        if (id && (body.action === 'retry' || body.action === 'dismiss')) {
            return NextResponse.json({ chat: chatSnapshot(await actOnChat(id, { action: body.action })) });
        }
        const messageId = workflowId(body.messageId);
        if (id && body.action === 'send' && messageId && typeof body.text === 'string' && body.text.trim() && body.text.length <= 16000) {
            const target = typeof body.target === 'string' && body.target ? body.target : undefined;
            const chat = await actOnChat(id, { action: 'send', messageId, text: body.text.trim(), target, section: readSection(body.section) });
            return NextResponse.json({ chat: chatSnapshot(chat) });
        }
        throw new ChatError('La solicitud del chat es inválida.', 400);
    } catch (error) {
        return failed(error);
    }
}
