'use client';

// TODO: 009 — ../../../docs/technicalDebt/DT-009-ejecucion-del-escritorio.md

import { startTabTask } from '@/lib/tab-task-status';
import Link from 'next/link';
import { shareChatSelection } from '@/lib/editorial-chat-client';
import GraderSettings from '@/components/grader-settings';
import { isGraderKind, rubricCriteria } from '@/lib/grader-types';
import { useEffect, useState } from 'react';
import type { TrafficComparison } from '@/lib/google-analytics';
import type { DeskNote, DeskRun } from '@/lib/editorial-desk-store';

type Writer = { id: string; name: string; wordpressAuthorId?: number };

const areas: Record<DeskNote['area'], string> = {
    editorial: 'Línea editorial',
    blog: 'Blog',
    sistema: 'Sistema',
    imagenes: 'Imágenes',
};

const visualReasons: Record<string, string> = {
    off_topic: 'Fuera de tema', style: 'Estilo', text: 'Texto o traducción',
    artifact: 'Defecto visual', other: 'Otro',
};

const field = 'min-w-0 rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-sm text-white';
const panel = 'space-y-4 rounded-2xl border border-neutral-800 bg-neutral-900 p-6';

function TrafficRow({ label, current, previous }: TrafficComparison & { label: string }) {
    return (
        <tr className="border-t border-neutral-800">
            <td className="p-2">{label}</td>
            <td className="p-2 whitespace-nowrap">{current?.views ?? '—'} / {previous?.views ?? '—'}</td>
            <td className="p-2 whitespace-nowrap">{current ? (current.engagementSeconds / 60).toFixed(1) : '—'} / {previous ? (previous.engagementSeconds / 60).toFixed(1) : '—'}</td>
            <td className="p-2 whitespace-nowrap">{current?.keyEvents ?? '—'} / {previous?.keyEvents ?? '—'}</td>
        </tr>
    );
}

export default function EditorialDesk({ editors, writers, initialRuns }: {
    editors: Writer[]; writers: Writer[]; initialRuns: DeskRun[];
}) {
    const [editorId, setEditorId] = useState(editors[0]?.id ?? '');
    const [runs, setRuns] = useState(initialRuns);
    const [selected, setSelected] = useState('');
    const [running, setRunning] = useState(false);
    const [applyingMemories, setApplyingMemories] = useState(false);
    const [error, setError] = useState('');
    const [userNotes, setUserNotes] = useState('');
    const report = runs.find(run => run.id === selected) ?? runs[0];
    const conversations = new Map(report?.conversations?.map(conversation => [conversation.writerId, conversation]));
    const learned = new Set(report?.conversations?.filter(conversation =>
        conversation.reflections.editor?.applied && conversation.reflections.writer?.applied).map(conversation => conversation.writerId));

    useEffect(() => {
        return shareChatSelection({ path: '/editorial-desk', reportId: report?.id });
    }, [report?.id]);

    useEffect(() => {
        if (!running && !applyingMemories) return;
        const controller = new AbortController();
        const poll = window.setInterval(async () => {
            try {
                const response = await fetch('/api/editorial-desk', { signal: controller.signal });
                if (response.ok) setRuns((await response.json()).runs);
            } catch {
                // The original request also returns the final report.
            }
        }, 2000);
        return () => { window.clearInterval(poll); controller.abort(); };
    }, [running, applyingMemories]);

    async function think() {
        setSelected('');
        setError('');
        setRunning(true);
        const finishTask = startTabTask();
        try {
            const response = await fetch('/api/editorial-desk', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ editorId, userNotes }),
            });
            const data = await response.json();
            if (data.run) setRuns(previous => [data.run, ...previous.filter(run => run.id !== data.run.id)].slice(0, 10));
            if (!response.ok) throw new Error(data.error);
            setUserNotes('');
        } catch (error) {
            finishTask('failed');
            setError(error instanceof Error ? error.message : 'No se pudo completar el análisis.');
        } finally {
            finishTask();
            setRunning(false);
        }
    }

    async function applyMemories(runId: string) {
        setError('');
        setApplyingMemories(true);
        const finishTask = startTabTask();
        try {
            const response = await fetch('/api/editorial-desk', {
                method: 'PATCH', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ runId }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error);
            setRuns(previous => previous.map(run => run.id === runId ? data.run : run));
        } catch (error) {
            finishTask('failed');
            setError(error instanceof Error ? error.message : 'No se pudieron retomar las conversaciones.');
        } finally {
            finishTask();
            setApplyingMemories(false);
        }
    }

    return (
        <div className="space-y-6">
            <header className="space-y-2">
                <h2 className="text-3xl font-bold text-white">El escritorio de la editora</h2>
                <p className="text-neutral-400">Reúne las métricas del blog y de los modelos para orientar la próxima ronda editorial.</p>
            </header>
            <section className={panel}>
                <label className="block space-y-2">
                    <span className="text-sm font-semibold text-white">Notas y recomendaciones para este análisis</span>
                    <textarea className={`${field} block w-full resize-y disabled:text-neutral-400`} rows={6}
                        value={userNotes} disabled={running} onChange={event => setUserNotes(event.target.value)} />
                </label>
                <div className="flex flex-wrap items-center gap-3">
                    <select className={field} aria-label="Editora" value={editorId} disabled={running}
                        onChange={event => setEditorId(event.target.value)}>
                        {!editors.length && <option value="">Sin perfil de editora</option>}
                        {editors.map(editor => <option key={editor.id} value={editor.id}>{editor.name}</option>)}
                    </select>
                    <button type="button" onClick={() => void think()} disabled={running || applyingMemories || !editorId || !writers.length}
                        className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                        {running ? 'Analizando…' : 'Do the think'}
                    </button>
                </div>
                {running && (
                    <p role="status" className="text-sm text-blue-200">
                        {report?.status === 'complete' ? 'Informe guardado. El equipo está conversando y extrayendo aprendizajes.' :
                            report?.status === 'reading' ? 'Notas preliminares guardadas. La editora está revisando evidencias y preparando el cierre.' :
                            'La editora está recopilando las métricas y tomando notas.'}
                    </p>
                )}
                {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
                {runs.length > 1 && (
                    <label className="flex flex-wrap items-center gap-2 text-sm text-neutral-400">
                        Análisis
                        <select className={field} value={report?.id ?? ''} disabled={running}
                            onChange={event => setSelected(event.target.value)}>
                            {runs.map(run => (
                                <option key={run.id} value={run.id}>
                                    {run.startedAt.slice(0, 10)} · {run.startedAt.slice(11, 19)} UTC · {run.editorName}
                                </option>
                            ))}
                        </select>
                    </label>
                )}
            </section>
            {report && (
                <>
                    <section className={panel}>
                        <h3 className="text-xl font-semibold text-white">Notas de la editora</h3>
                        {report.error && <p className="text-sm text-amber-200">{report.error}</p>}
                        {report.userNotes && (
                            <details className="text-sm text-neutral-300">
                                <summary className="cursor-pointer">Notas y recomendaciones enviadas</summary>
                                <p className="mt-2 whitespace-pre-wrap break-words">{report.userNotes}</p>
                            </details>
                        )}
                        {report.coverage && (
                            <details className="text-sm text-neutral-300">
                                <summary className="cursor-pointer">Datos que pudo consultar</summary>
                                <ul className="mt-2 list-disc space-y-1 pl-5">
                                    {report.coverage.map(line => <li key={line}>{line}</li>)}
                                </ul>
                            </details>
                        )}
                        {Object.entries(areas).map(([area, label]) => {
                            const notes = report.notes.filter(note => note.area === area);
                            if (!notes.length) return null;
                            return (
                                <div key={area} className="space-y-2">
                                    <h4 className="font-semibold text-blue-200">{label}</h4>
                                    {notes.map((note, index) => (
                                        <article key={index} className="space-y-1 rounded-lg bg-neutral-950 p-3 text-sm">
                                            <p className="font-medium text-white">{note.finding}</p>
                                            <p className="text-neutral-400">{note.evidence}</p>
                                            <p className="text-neutral-200">{note.action}</p>
                                        </article>
                                    ))}
                                </div>
                            );
                        })}
                        {!!report.readings?.length && (
                            <details className="text-sm text-neutral-300">
                                <summary className="cursor-pointer">Artículos seleccionados para releer</summary>
                                <ul className="mt-2 space-y-2">
                                    {report.readings.map(entry => <li key={entry.id}>#{entry.id} · {entry.title} · {entry.reason}</li>)}
                                </ul>
                            </details>
                        )}
                    </section>
                    {(report.visuals || report.traffic) && (
                        <section className={panel}>
                            <h3 className="text-xl font-semibold text-white">Imágenes y rendimiento</h3>
                            {report.visuals && (
                                <p className="text-sm text-neutral-300">
                                    {report.visuals.generated} imágenes generadas registradas · {report.visuals.discarded} descartes activos
                                </p>
                            )}
                            {report.visuals && Object.keys(report.visuals.reasons).length > 0 && (
                                <ul className="flex flex-wrap gap-2 text-sm text-neutral-300">
                                    {Object.entries(report.visuals.reasons).map(([reason, count]) => (
                                        <li key={reason} className="rounded bg-neutral-800 px-2 py-1">{visualReasons[reason] ?? reason} · {count}</li>
                                    ))}
                                </ul>
                            )}
                            {!!Object.keys(report.visuals?.byModel ?? {}).length && (
                                <details className="text-sm text-neutral-300">
                                    <summary className="cursor-pointer">Descartes por modelo de imagen</summary>
                                    <ul className="mt-2 space-y-1">
                                        {Object.entries(report.visuals?.byModel ?? {}).map(([model, result]) => (
                                            <li key={model}>{model} · {result.discarded} de {result.generated} generadas</li>
                                        ))}
                                    </ul>
                                </details>
                            )}
                            {report.traffic && (
                                <>
                                    <p className="text-sm text-neutral-400">
                                        GA4 · {report.traffic.matched}{report.traffic.eligibleArticles !== undefined ? ` de ${report.traffic.eligibleArticles}` : ''} versiones con datos.
                                        Últimos 28 días completos frente a los 28 anteriores.
                                    </p>
                                    {report.traffic.matched === 0 && (
                                        <p className="text-sm text-neutral-400">GA4 todavía no devolvió métricas para las URLs de los artículos.</p>
                                    )}
                                    {(report.traffic.articles.length > 0 || report.traffic.site?.current || report.traffic.site?.previous ||
                                        report.traffic.homepage?.current || report.traffic.homepage?.previous) && (
                                        <div className="overflow-x-auto">
                                            <table className="w-full text-left text-sm text-neutral-300">
                                                <thead>
                                                    <tr><th className="p-2">Artículo</th><th className="p-2">Vistas</th>
                                                        <th className="p-2">Interacción (min)</th><th className="p-2">Eventos clave</th></tr>
                                                </thead>
                                                <tbody>
                                                    {(report.traffic.site?.current || report.traffic.site?.previous) &&
                                                        <TrafficRow label="Total del sitio" {...report.traffic.site} />}
                                                    {(report.traffic.homepage?.current || report.traffic.homepage?.previous) &&
                                                        <TrafficRow label="Portada (incluida en el total)" {...report.traffic.homepage} />}
                                                    {report.traffic.articles.map(article => (
                                                        <TrafficRow key={article.id} label={`#${article.id} · ${article.title}`} {...article} />
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    )}
                                </>
                            )}
                        </section>
                    )}
                    {report.headlineFlow && (
                        <section className={panel}>
                            <h3 className="text-xl font-semibold text-white">Seguimiento de titulares</h3>
                            <p className="text-sm text-neutral-400">
                                {report.headlineFlow.batches} lotes · {report.headlineFlow.editorialBatches ?? 0} selecciones de la editora · {report.headlineFlow.analyzed} tendencias analizadas · {report.headlineFlow.filtered} candidatos descartados por el filtro de la app
                            </p>
                            <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
                                {Object.entries({
                                    Recomendados: report.headlineFlow.recommended,
                                    Abiertos: report.headlineFlow.opened,
                                    Redactados: report.headlineFlow.drafted,
                                    Guardados: report.headlineFlow.saved,
                                    Publicados: report.headlineFlow.published,
                                }).map(([label, count]) => (
                                    <div key={label} className="rounded-lg bg-neutral-950 p-3">
                                        <dt className="text-neutral-400">{label}</dt>
                                        <dd className="text-xl font-semibold text-white">{count}</dd>
                                    </div>
                                ))}
                            </dl>
                        </section>
                    )}
                    {report.qualityProcess && (
                        <section className={panel}>
                            <h3 className="text-xl font-semibold text-white">Evaluaciones y reescrituras</h3>
                            <p className="text-sm text-neutral-300">
                                {report.qualityProcess.grades} evaluaciones · {report.qualityProcess.revisions} reescrituras registradas ·{' '}
                                {report.qualityProcess.promptedByGrader} a partir del grader · {report.qualityProcess.comparable} comparaciones antes/después
                            </p>
                        </section>
                    )}
                    {!!report.processImprovements?.length && (
                        <section className={panel}>
                            <h3 className="text-xl font-semibold text-white">Mejoras del proceso editorial</h3>
                            <ol className="space-y-3">
                                {report.processImprovements.map((proposal, index) => (
                                    <li key={index} className="space-y-1 rounded-lg bg-neutral-950 p-4 text-sm">
                                        <p className="text-blue-200">{proposal.stage} · Prioridad {proposal.priority}</p>
                                        <p className="font-semibold text-white">{proposal.action}</p>
                                        <p className="text-neutral-300">Evidencia e hipótesis · {proposal.evidence}</p>
                                        <p className="text-neutral-300">Cómo comprobarlo · {proposal.check}</p>
                                    </li>
                                ))}
                            </ol>
                        </section>
                    )}
                    {!!report.graderAdjustments?.length && (
                        <section className={panel}>
                            <h3 className="text-xl font-semibold text-white">Ajustes de graders aplicados por la editora</h3>
                            <ul className="space-y-2 text-sm text-neutral-300">
                                {report.graderAdjustments.map(({ kind, criterion, before, after, reason }) => {
                                    const labels: Record<string, string> = isGraderKind(kind) ? rubricCriteria[kind] : {};
                                    return <li key={kind}>{labels[criterion] ?? criterion} · {before} → {after} · {reason}</li>;
                                })}
                            </ul>
                        </section>
                    )}
                    {!!report.learning?.length && (
                        <section className={panel}>
                            <h3 className="text-xl font-semibold text-white">Ajustes al método de la editora</h3>
                            {report.learning.map((lesson, index) => (
                                <article key={index} className="space-y-1 rounded-lg bg-neutral-950 p-4 text-sm">
                                    <p className="font-semibold text-white">{lesson.adjustment}</p>
                                    <p className="text-neutral-300">Evidencia y límites · {lesson.evidence}</p>
                                    <p className="text-neutral-300">Próxima comprobación · {lesson.check}</p>
                                </article>
                            ))}
                        </section>
                    )}
                    {report.meeting && (
                        <section className={panel}>
                            <h3 className="text-xl font-semibold text-white">Reunión con los escritores</h3>
                            <p className="whitespace-pre-wrap text-neutral-200">{report.meeting}</p>
                            {report.status === 'complete' && report.writers?.some(writer =>
                                !learned.has(writer.profileId)) && (
                                <button type="button" onClick={() => void applyMemories(report.id)}
                                    disabled={running || applyingMemories}
                                    className="rounded-lg border border-neutral-600 bg-neutral-800 px-3 py-2 text-sm font-semibold text-white disabled:text-neutral-400">
                                    {applyingMemories ? 'Conversando…' : conversations.size ? 'Retomar conversaciones' : 'Conversar sobre el feedback'}
                                </button>
                            )}
                            <div className="grid gap-3 md:grid-cols-2">
                                {report.writers?.map(writer => {
                                    const conversation = conversations.get(writer.profileId);
                                    return (
                                        <article key={writer.profileId} className="space-y-2 rounded-lg bg-neutral-950 p-4">
                                            <Link href={`/profiles/${writer.profileId}`} className="font-semibold text-blue-200 hover:underline">{writer.name}</Link>
                                            <p className="whitespace-pre-wrap text-sm text-neutral-300">{writer.feedback}</p>
                                            {conversation && (
                                                <details className="text-sm text-neutral-300">
                                                    <summary className="cursor-pointer">
                                                        Conversación · {conversation.turns.length} intervenciones
                                                        {!conversation.closed && ' · en curso o pendiente'}
                                                    </summary>
                                                    <ul className="mt-2 space-y-2">
                                                        {conversation.turns.map((turn, index) => (
                                                            <li key={index} className="whitespace-pre-wrap rounded bg-neutral-900 p-2">
                                                                <strong>{turn.speaker === 'editor' ? report.editorName : writer.name}</strong>
                                                                <p>{turn.message}</p>
                                                            </li>
                                                        ))}
                                                    </ul>
                                                </details>
                                            )}
                                            {learned.has(writer.profileId) && (
                                                <p className="text-xs text-emerald-300">Ambos perfiles revisaron qué recordar</p>
                                            )}
                                        </article>
                                    );
                                })}
                            </div>
                        </section>
                    )}
                </>
            )}
            <GraderSettings refreshKey={runs[0]?.status === 'complete' ? runs[0].id : undefined} />
            <AuthorCorrection writers={writers} />
        </div>
    );
}

function AuthorCorrection({ writers }: { writers: Writer[] }) {
    const [postId, setPostId] = useState('');
    const [profileId, setProfileId] = useState('');
    const [message, setMessage] = useState('');
    const [busy, setBusy] = useState(false);
    const linked = writers.filter(writer => writer.wordpressAuthorId);

    async function save() {
        setBusy(true);
        setMessage('');
        try {
            const response = await fetch('/api/authors', {
                method: 'PATCH', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ postId, profileId }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error);
            setMessage(`Autor del artículo #${postId} actualizado a ${linked.find(writer => writer.id === profileId)?.name}.`);
        } catch (error) {
            setMessage(error instanceof Error ? error.message : 'No se pudo actualizar el autor.');
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className={panel}>
            <h3 className="text-xl font-semibold text-white">Corregir autor de un artículo</h3>
            <p className="text-sm text-neutral-400">El ID de cada versión figura en <Link href="/translations" className="text-blue-300 underline">Translations</Link>. Vincula usuarios en <Link href="/profiles" className="text-blue-300 underline">Profiles</Link>.</p>
            <form className="flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); void save(); }}>
                <input aria-label="ID del artículo" type="number" min="1" required value={postId} placeholder="ID del artículo"
                    className={`${field} w-36`} onChange={event => setPostId(event.target.value)} />
                <select aria-label="Escritor" value={profileId} required className={field} onChange={event => setProfileId(event.target.value)}>
                    <option value="">Selecciona un escritor</option>
                    {linked.map(writer => <option key={writer.id} value={writer.id}>{writer.name}</option>)}
                </select>
                <button type="submit" disabled={busy || !profileId || !postId}
                    className="rounded-lg border border-blue-500/40 px-3 py-2 text-sm text-blue-200 disabled:opacity-50">
                    {busy ? 'Guardando…' : 'Guardar autor'}
                </button>
            </form>
            {message && <p role="status" className="text-sm text-neutral-200">{message}</p>}
        </section>
    );
}
