'use client';

// TODO: 010 — ../../../docs/technicalDebt/DT-010-html-en-interfaces.md

import { startTabTask } from '@/lib/tab-task-status';
import { useEffect, useState } from 'react';
import type { BlogPost, Profile, PublicationSuggestion } from '@/lib/types';

function localInput(iso: string): string {
    const date = new Date(iso);
    if (!Number.isFinite(date.getTime())) return '';
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
}

function statusLabel(status: BlogPost['status']) {
    return status === 'future' ? 'Scheduled' : status === 'publish' ? 'Published' : status;
}

interface Props {
    post: BlogPost;
    editors: Profile[];
    onUpdate: (posts: BlogPost[]) => void;
    onClose: () => void;
}

export default function PublicationDialog({ post, editors, onUpdate, onClose }: Props) {
    const [versions, setVersions] = useState<BlogPost[]>();
    const [date, setDate] = useState('');
    const [editorId, setEditorId] = useState('');
    const [suggestion, setSuggestion] = useState<PublicationSuggestion>();
    const [busy, setBusy] = useState<'suggest' | 'save'>();
    const [error, setError] = useState('');
    const [confirmed, setConfirmed] = useState(false);
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const hasLiveVersion = versions?.some(version => version.status === 'publish');
    const selectedTime = new Date(date).getTime();
    const willUnpublish = hasLiveVersion && selectedTime > Date.now();
    const willPublishNow = versions?.[0].status === 'publish' &&
        versions.some(version => version.status !== 'publish') && selectedTime < Date.now();

    useEffect(() => {
        const controller = new AbortController();
        async function load() {
            try {
                const response = await fetch(`/api/publication?postId=${post.id}`, { signal: controller.signal });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error);
                setVersions(data.posts);
                const original = data.posts[0] as BlogPost;
                if (original.dateGmt && (original.status === 'future' || original.status === 'publish')) {
                    setDate(localInput(original.dateGmt));
                }
            } catch (error) {
                if (!controller.signal.aborted) {
                    setError(error instanceof Error ? error.message : 'Could not load publication dates.');
                }
            }
        }
        void load();
        return () => controller.abort();
    }, [post.id]);

    async function request(action: 'suggest' | 'save') {
        setError('');
        let iso: string | undefined;
        if (action === 'save') {
            const selected = new Date(date);
            if (!Number.isFinite(selected.getTime()) || localInput(selected.toISOString()) !== date) {
                setError('Choose a valid local time.');
                return;
            }
            iso = selected.toISOString();
        }
        setBusy(action);
        const finishTask = action === 'suggest' ? startTabTask() : undefined;
        try {
            const response = await fetch('/api/publication', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action, postId: post.id, date: iso, timeZone,
                    editorId: editorId || editors[0]?.id,
                    confirmUnpublish: willUnpublish && confirmed, confirmPublish: willPublishNow && confirmed,
                }),
            });
            const data = await response.json();
            if (Array.isArray(data.posts) && data.posts.length) {
                onUpdate(data.posts);
                setVersions(previous => previous?.map(version => data.posts.find((updated: BlogPost) => updated.id === version.id) ?? version));
            }
            if (!response.ok) throw new Error(data.error);
            if (action === 'suggest') setSuggestion(data.suggestion);
            else onClose();
        } catch (error) {
            finishTask?.('failed');
            setError(error instanceof Error ? error.message : 'Could not change the publication date.');
        } finally {
            finishTask?.();
            setBusy(undefined);
        }
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <section role="dialog" aria-modal="true" aria-labelledby="publication-heading"
                className="max-h-[90vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-2xl border border-neutral-700 bg-neutral-900 p-6 shadow-xl"
            >
                <h3 id="publication-heading" className="text-xl font-semibold text-white">Publication date</h3>
                <p className="break-words text-sm text-neutral-300" dangerouslySetInnerHTML={{ __html: post.title }} />
                {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
                {versions ? (
                    <ul className="space-y-1 text-sm text-neutral-300">
                        {versions.map(version => (
                            <li key={version.id}>
                                <span className="uppercase">{version.lang ?? '—'}</span> · {statusLabel(version.status)}
                                {(version.status === 'future' || version.status === 'publish') && version.dateGmt &&
                                    ` · ${localInput(version.dateGmt).replace('T', ' ')}`}
                            </li>
                        ))}
                    </ul>
                ) : !error && <p className="text-sm text-neutral-400">Loading linked versions…</p>}

                <div className="flex flex-wrap gap-2">
                    {editors.length > 0 && (
                        <select aria-label="Editor profile" value={editorId || editors[0].id}
                            onChange={event => { setEditorId(event.target.value); setSuggestion(undefined); }}
                            disabled={!!busy}
                            className="min-w-0 rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-sm text-white"
                        >
                            {editors.map(editor => <option key={editor.id} value={editor.id}>{editor.name}</option>)}
                        </select>
                    )}
                    <button type="button" disabled={!versions || !editors.length || !!busy} onClick={() => void request('suggest')}
                        className="rounded-lg bg-neutral-800 px-3 py-2 text-sm text-white disabled:opacity-50">
                        {busy === 'suggest' ? 'Asking the editor…' : 'Ask editor for a date'}
                    </button>
                </div>
                {!editors.length && <p className="text-xs text-neutral-400">Add an Editor profile to request suggestions.</p>}
                {suggestion && (
                    <div className="space-y-2 rounded-lg border border-blue-500/30 bg-blue-500/10 p-3 text-sm text-blue-100">
                        <p className="font-semibold">{suggestion.date} · {suggestion.time}</p>
                        <p>{suggestion.reason}</p>
                        <button type="button" disabled={!!busy} onClick={() => {
                            setDate(`${suggestion.date}T${suggestion.time}`);
                            setConfirmed(false);
                        }} className="font-semibold underline">Use suggested date</button>
                    </div>
                )}

                <form className="space-y-4" onSubmit={event => { event.preventDefault(); void request('save'); }}>
                    <label className="block space-y-1 text-sm text-neutral-300">
                        <span>Date and time for all versions ({timeZone})</span>
                        <input type="datetime-local" value={date} required disabled={!versions || !!busy}
                            onChange={event => { setDate(event.target.value); setConfirmed(false); }}
                            className="block w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-white [color-scheme:dark]" />
                    </label>
                    {(willUnpublish || willPublishNow) && (
                        <label className="flex items-start gap-2 text-sm text-amber-200">
                            <input type="checkbox" checked={confirmed} disabled={!!busy}
                                onChange={event => setConfirmed(event.target.checked)} className="mt-1" />
                            {willUnpublish ? 'Take currently published versions offline until the new date.' :
                                'Publish the remaining versions now with the selected publication date.'}
                        </label>
                    )}
                    <div className="flex justify-end gap-2">
                        <button type="button" disabled={!!busy} onClick={onClose}
                            className="rounded-lg px-3 py-2 text-sm text-neutral-300 disabled:opacity-50">Close</button>
                        <button type="submit" disabled={!versions || !date || !!busy || ((willUnpublish || willPublishNow) && !confirmed)}
                            className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
                            {busy === 'save' ? 'Saving…' : 'Save date for all versions'}
                        </button>
                    </div>
                </form>
            </section>
        </div>
    );
}
