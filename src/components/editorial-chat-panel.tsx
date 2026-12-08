'use client';

import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { chatAttachEvent, currentChatSelection } from '@/lib/editorial-chat-client';
import { chatHeadlinesStorageKey, type ChatParticipant, type ChatSection, type ChatSnapshot, type ChatSummary } from '@/lib/editorial-chat-types';
import { startTabTask } from '@/lib/tab-task-status';

const endpoint = '/api/editorial-chat';
const activeKey = 'ciarck-editorial-chat-active';
const button = 'rounded-lg border border-neutral-600 bg-neutral-800 px-3 py-2 text-sm text-white enabled:hover:bg-neutral-700 disabled:text-neutral-400';
const primary = 'rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white enabled:hover:bg-blue-600 disabled:bg-neutral-800 disabled:text-neutral-400';
const field = 'min-w-0 rounded-lg border border-neutral-600 bg-neutral-950 px-3 py-2 text-sm text-white';

async function request<T>(url = endpoint, body?: object): Promise<T> {
    const response = await fetch(url, body && {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? 'El chat no está disponible.');
    return result;
}

function proposedHeadlines(): ChatSection['headlines'] {
    try {
        const stored = JSON.parse(sessionStorage.getItem(chatHeadlinesStorageKey) ?? 'null');
        if (!Array.isArray(stored?.headlines)) return;
        return stored.headlines.map((item: { title: string; angle?: string; publicationDay?: string }) => ({
            title: item.title, day: item.publicationDay, angle: item.angle,
        }));
    } catch {
        return;
    }
}

function ChatHistory({ chat }: { chat: ChatSnapshot }) {
    const bottom = useRef<HTMLDivElement>(null);
    useEffect(() => { bottom.current?.scrollIntoView({ block: 'nearest' }); }, [chat.messages.length, chat.id]);

    return (
        <div role="log" aria-label="Mensajes" className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
            {!chat.messages.length && <p className="text-sm text-neutral-400">Escribe para iniciar la conversación.</p>}
            {chat.messages.map(message => {
                const reply = chat.messages.find(item => item.id === message.replyTo);
                return (
                    <article key={message.id} className={`space-y-1 rounded-lg p-3 text-sm ${message.authorId ? 'bg-neutral-800' : 'ml-6 bg-blue-950'}`}>
                        <p className="font-semibold text-white">{message.authorName ?? 'Tú'}</p>
                        {reply?.authorName && <p className="text-xs text-neutral-400">En respuesta a {reply.authorName}</p>}
                        <p className="whitespace-pre-wrap break-words">{message.text}</p>
                        {!!message.sources?.length && (
                            <ul aria-label="Fuentes web" className="space-y-1 pt-1 text-xs">
                                {message.sources.map(source => (
                                    <li key={source.url}>
                                        <a className="break-words text-sky-300 underline" href={source.url} target="_blank" rel="noreferrer">{source.title}</a>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </article>
                );
            })}
            {chat.noReplies && <p className="text-xs text-neutral-400">Ningún perfil añadió un aporte en el último turno.</p>}
            {chat.dismissed && <p className="text-xs text-neutral-400">El último turno se cerró con respuestas pendientes.</p>}
            <div ref={bottom} />
        </div>
    );
}

export default function EditorialChatPanel() {
    const pathname = usePathname();
    const [open, setOpen] = useState(false);
    const [chat, setChat] = useState<ChatSnapshot>();
    const [profiles, setProfiles] = useState<ChatParticipant[]>([]);
    const [chats, setChats] = useState<ChatSummary[]>([]);
    const [members, setMembers] = useState<string[]>([]);
    const [creating, setCreating] = useState(false);
    const [loading, setLoading] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [text, setText] = useState('');
    const [target, setTarget] = useState('');
    const [draft, setDraft] = useState<ChatSection['draft']>();
    const submitId = useRef<string | undefined>(undefined);
    const panel = useRef<HTMLElement>(null);
    const trigger = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        function draftAttached(event: Event) {
            setDraft((event as CustomEvent<ChatSection['draft']>).detail);
            setOpen(true);
        }
        window.addEventListener(chatAttachEvent, draftAttached);
        return () => {
            window.removeEventListener(chatAttachEvent, draftAttached);
        };
    }, []);

    useEffect(() => {
        if (!open) return;
        panel.current?.focus();
        function handleEscape(event: KeyboardEvent) {
            if (event.key === 'Escape' && panel.current?.contains(document.activeElement)) {
                setOpen(false);
                requestAnimationFrame(() => trigger.current?.focus());
            }
        }
        window.addEventListener('keydown', handleEscape);
        return () => window.removeEventListener('keydown', handleEscape);
    }, [open]);

    const loadChat = useCallback(async (id: string) => {
        const { chat: result } = await request<{ chat: ChatSnapshot }>(`${endpoint}?id=${encodeURIComponent(id)}`);
        return result;
    }, []);

    const receive = useCallback((next: ChatSnapshot) => {
        setChat(previous => previous?.id === next.id && previous.version > next.version ? previous : next);
        setChats(previous => [next, ...previous.filter(item => item.id !== next.id)]);
        if (submitId.current && next.messages.some(message => message.id === submitId.current)) {
            submitId.current = undefined;
            setText('');
            setDraft(undefined);
        }
    }, []);

    useEffect(() => {
        if (!open) return;
        let cancelled = false;
        async function initialize() {
            try {
                const result = await request<{ profiles: ChatParticipant[]; chats: ChatSummary[] }>();
                if (cancelled) return;
                setProfiles(result.profiles);
                setChats(result.chats);
                const active = localStorage.getItem(activeKey);
                if (!active || !result.chats.some(item => item.id === active)) return;
                const next = await loadChat(active);
                if (!cancelled) setChat(previous => previous ?? next);
            } catch (error) {
                if (!cancelled) setError((error as Error).message);
            }
        }
        void initialize();
        return () => { cancelled = true; };
    }, [open, loadChat]);

    const chatId = chat?.id;
    useEffect(() => {
        if (!chatId || (!busy && !chat?.status)) return;
        let cancelled = false;
        const timer = window.setInterval(() => {
            void loadChat(chatId).then(next => { if (!cancelled) receive(next); }).catch(() => {});
        }, 1200);
        return () => { cancelled = true; window.clearInterval(timer); };
    }, [busy, chatId, chat?.status, loadChat, receive]);

    function selectChat(next: ChatSnapshot) {
        receive(next);
        setCreating(false);
        setTarget('');
        localStorage.setItem(activeKey, next.id);
    }

    async function openChat(id: string) {
        setError('');
        setLoading(true);
        try { selectChat(await loadChat(id)); }
        catch (error) { setError((error as Error).message); }
        finally { setLoading(false); }
    }

    async function create(event: FormEvent) {
        event.preventDefault();
        setError('');
        setLoading(true);
        try {
            const result = await request<{ chat: ChatSnapshot }>(endpoint, { action: 'create', participants: members });
            selectChat(result.chat);
            setMembers([]);
        } catch (error) {
            setError((error as Error).message);
        } finally {
            setLoading(false);
        }
    }

    async function act(action: 'send' | 'retry' | 'dismiss') {
        if (!chatId || busy || (action === 'send' && !text.trim())) return;
        setError('');
        setBusy(true);
        const finish = startTabTask();
        const context = new URLSearchParams(window.location.search);
        const active = currentChatSelection(pathname);
        const section: ChatSection = {
            path: pathname,
            reportId: active.reportId,
            postId: active.postId ?? (Number(context.get('postId')) || undefined),
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            draft: pathname === '/new' ? draft : undefined,
            headlines: proposedHeadlines(),
        };
        if (action === 'send') submitId.current ??= crypto.randomUUID();
        try {
            const input = action === 'send' ? { messageId: submitId.current, text, target, section } : {};
            const { chat: result } = await request<{ chat: ChatSnapshot }>(endpoint, { action, chatId, ...input });
            receive(result);
            finish();
        } catch (error) {
            setError((error as Error).message);
            await loadChat(chatId).then(receive).catch(() => {});
            finish('failed');
        } finally {
            setBusy(false);
        }
    }

    if (!open) {
        return <button type="button" ref={trigger} className={`fixed right-4 bottom-4 z-30 shadow-lg ${primary}`}
            onClick={() => setOpen(true)}>Chat editorial</button>;
    }

    const working = busy || Boolean(chat?.status);
    return (
        <aside ref={panel} tabIndex={-1} aria-label="Chat editorial"
            className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-neutral-700 bg-neutral-900 text-neutral-100 shadow-2xl xl:sticky xl:top-0 xl:h-dvh xl:w-[25rem] xl:shrink-0">
            <header className="space-y-3 border-b border-neutral-700 p-4">
                <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-semibold text-white">Chat editorial</h2>
                    <button type="button" className={button} onClick={() => {
                        setOpen(false);
                        requestAnimationFrame(() => trigger.current?.focus());
                    }}>Cerrar</button>
                </div>
                <div className="flex flex-wrap gap-2">
                    <select aria-label="Historial de conversaciones" className={`${field} flex-1`} value={creating ? '' : chat?.id ?? ''}
                        disabled={working || loading} onChange={event => { if (event.target.value) void openChat(event.target.value); }}>
                        <option value="">Historial</option>
                        {chats.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
                    </select>
                    <button type="button" className={button} disabled={working || loading} onClick={() => setCreating(!creating)}>Nuevo chat</button>
                </div>
                {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
            </header>

            {creating || !chat ? (
                <form className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4" onSubmit={create}>
                    <fieldset className="space-y-2">
                        <legend className="mb-2 text-sm font-semibold text-white">Elige con quién conversar</legend>
                        {profiles.map(profile => (
                            <label key={profile.id} className="flex items-center gap-2 text-sm">
                                <input type="checkbox" checked={members.includes(profile.id)} onChange={event => {
                                    const checked = event.target.checked;
                                    setMembers(previous => checked ? [...previous, profile.id] : previous.filter(id => id !== profile.id));
                                }} />
                                <span>{profile.name} · {profile.role}</span>
                            </label>
                        ))}
                    </fieldset>
                    <button className={primary} disabled={loading || !members.length}>Abrir conversación</button>
                </form>
            ) : (
                <>
                    <p className="border-b border-neutral-800 px-4 py-2 text-xs text-neutral-300">
                        {chat.participants.map(profile => profile.name).join(', ')}
                    </p>
                    <ChatHistory chat={chat} />
                    <form className="space-y-2 border-t border-neutral-700 p-4" onSubmit={event => {
                        event.preventDefault();
                        void act('send');
                    }}>
                        {working && <p role="status" className="text-sm text-blue-200">El equipo está pensando…</p>}
                        {!working && (chat.pending || chat.memoryPending) && (
                            <div className="flex items-center gap-2 text-sm">
                                <button type="button" className={button} onClick={() => void act('retry')}>
                                    {chat.pending ? 'Retomar turno' : 'Reintentar aprendizaje'}
                                </button>
                                {chat.pending && <button type="button" className={button} onClick={() => void act('dismiss')}>Cerrar turno</button>}
                            </div>
                        )}
                        {chat.participants.length > 1 && (
                            <select aria-label="Destinatario" className={field} value={target} onChange={event => setTarget(event.target.value)}>
                                <option value="">Todo el grupo</option>
                                {chat.participants.map(profile => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
                            </select>
                        )}
                        {draft && pathname === '/new' && (
                            <p className="text-xs text-sky-300">Borrador adjunto · {draft.title || 'Sin título'}{' '}
                                <button type="button" className="underline" onClick={() => setDraft(undefined)}>Quitar</button>
                            </p>
                        )}
                        <textarea className={`${field} block w-full resize-y`} aria-label="Mensaje" rows={3} maxLength={16000}
                            value={text} disabled={working || chat.pending} onChange={event => setText(event.target.value)}
                            onKeyDown={event => {
                                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                                    event.preventDefault();
                                    if (text.trim() && !working && !chat.pending) void act('send');
                                }
                            }} />
                        <button className={primary} disabled={working || chat.pending || !text.trim()}>Enviar</button>
                    </form>
                </>
            )}
        </aside>
    );
}
