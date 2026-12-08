'use client';

import { shareChatSelection } from '@/lib/editorial-chat-client';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { GradeResult } from '@/components/grade-panel';
import { evaluationKey, pendingEvaluation, sortByPublishedScore, type EvaluationTarget, type EvaluationUpdate, type PublishedEvaluation, type PublishedGroup, type PublishedScore, type PublishedWorkspace, type RewriteOrder, type RewriteOrderSummary } from '@/lib/published-types';
import { startTabTask } from '@/lib/tab-task-status';

const panel = 'space-y-4 rounded-xl border border-neutral-700 bg-neutral-900 p-4';
const button = 'rounded-md bg-blue-700 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-600 disabled:bg-neutral-800 disabled:text-neutral-400';
const field = 'min-w-0 rounded-md border border-neutral-600 bg-neutral-950 px-2 py-2 text-sm text-white';
const endpoint = '/api/published';

async function request<T>(payload?: object): Promise<T> {
    const response = await fetch(endpoint, payload && {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? 'Operación no disponible.');
    return data;
}

function Grade({ score, label }: { score: PublishedScore; label: string }) {
    return (
        <div className="space-y-1">
            <p className="font-medium text-white">{label}</p>
            {score.stale && <p className="text-sm text-amber-300">Evaluación desactualizada</p>}
            {score.grade ? <GradeResult key={score.grade.id} grade={score.grade} /> : <p className="text-sm text-neutral-400">Sin evaluar</p>}
        </div>
    );
}

function OrderForm({ group, workspace, onSave, disabled }: {
    group: PublishedGroup; workspace: PublishedWorkspace; onSave: (payload: object) => Promise<void>; disabled: boolean;
}) {
    const [editorId, setEditorId] = useState(workspace.editors[0]?.id ?? '');
    const [assignments, setAssignments] = useState<Record<number, string>>({});
    const eligible = group.versions.filter(version => version.language && version.score.grade && !version.score.stale &&
        !workspace.orders.some(order => order.postId === version.id && ['pending', 'feedback'].includes(order.status)));
    const selected = eligible.filter(version => Object.hasOwn(assignments, version.id));
    if (!group.overall.grade || group.overall.stale || !eligible.length) return null;

    function submit(event: FormEvent) {
        event.preventDefault();
        void onSave({ action: 'assign', groupId: group.id, editorId, assignments: selected.map(version => ({
            postId: version.id, writerId: assignments[version.id],
        })) });
    }

    return (
        <details className="border-t border-neutral-700 pt-3">
            <summary className="cursor-pointer font-medium">Preparar encargos de reescritura</summary>
            <form className="mt-3 space-y-3" onSubmit={submit}>
                <label className="flex flex-wrap items-center gap-2">
                    Editora
                    <select className={field} value={editorId} onChange={event => setEditorId(event.target.value)}>
                        {!workspace.editors.length && <option value="">Sin perfiles de editora</option>}
                        {workspace.editors.map(editor => <option key={editor.id} value={editor.id}>{editor.name}</option>)}
                    </select>
                </label>
                {eligible.map(version => {
                    const checked = Object.hasOwn(assignments, version.id);
                    return (
                        <div key={version.id} className="flex flex-wrap items-center gap-2">
                            <label className="flex items-center gap-2">
                                <input type="checkbox" checked={checked} onChange={event => {
                                    const enabled = event.target.checked;
                                    const matches = workspace.writers.filter(writer => writer.wordpressAuthorId === version.authorId && version.authorId);
                                    setAssignments(previous => {
                                        const next = { ...previous };
                                        if (enabled) next[version.id] = matches.length === 1 ? matches[0].id : '';
                                        else delete next[version.id];
                                        return next;
                                    });
                                }} />
                                <span>{version.language} · {version.title}</span>
                            </label>
                            {checked && (
                                <select className={field} aria-label={`Escritor para ${version.language}`}
                                    value={assignments[version.id]} onChange={event => setAssignments({
                                        ...assignments, [version.id]: event.target.value,
                                    })}>
                                    <option value="">Elige un escritor</option>
                                    {workspace.writers.map(writer => <option key={writer.id} value={writer.id}>{writer.name}</option>)}
                                </select>
                            )}
                        </div>
                    );
                })}
                <button type="submit" className={button} disabled={disabled || !editorId || !selected.length ||
                    selected.some(version => !assignments[version.id])}>Guardar encargos</button>
            </form>
        </details>
    );
}

const evaluationStatus = {
    queued: 'En cola', running: 'Evaluando…', waiting: 'Esperando reintento', complete: 'Completada', failed: 'Fallida',
};

function EvaluationControl({ score, job, busy, run }: {
    score: PublishedScore; job?: PublishedEvaluation; busy: boolean; run: (failedOnly: boolean) => void;
}) {
    if (score.grade && !score.stale && (!job || job.state === 'complete')) return null;
    const failed = job?.state === 'failed';
    const pending = job && pendingEvaluation(job);
    return (
        <div className="space-y-1 text-sm">
            {job && job.state !== 'complete' && (
                <p className={failed ? 'text-amber-300' : 'text-sky-200'}>
                    {evaluationStatus[job.state]}{job.issue && ` · ${job.issue}`}
                </p>
            )}
            {!pending && <button type="button" disabled={busy} className="text-sky-300 underline disabled:text-neutral-400"
                onClick={() => run(failed)}>{failed ? 'Reintentar' : 'Evaluar'}</button>}
        </div>
    );
}

function applyEvaluationUpdate(workspace: PublishedWorkspace, update: EvaluationUpdate): PublishedWorkspace {
    if (update.revision <= workspace.evaluations.revision) return workspace;
    const previous = new Map(workspace.evaluations.jobs.map(job => [job.id, job.state]));
    const grades = new Map(update.grades.map(grade => [grade.id, grade]));
    const changes = new Map(update.jobs.flatMap(job => {
        const grade = job.gradeId && grades.get(job.gradeId);
        return grade && previous.get(job.id) !== 'complete' ? [[evaluationKey(job), { grade }] as const] : [];
    }));
    return {
        ...workspace, evaluations: { revision: update.revision, jobs: update.jobs },
        groups: changes.size ? workspace.groups.map(group => ({
            ...group,
            overall: changes.get(evaluationKey({ groupId: group.id })) ?? group.overall,
            versions: group.versions.map(version => ({
                ...version, score: changes.get(evaluationKey({ groupId: group.id, versionId: version.id })) ?? version.score,
            })),
        })) : workspace.groups,
    };
}

const orderStatus = {
    pending: 'Feedback pendiente', feedback: 'Feedback disponible', proposal: 'Propuesta guardada', cancelled: 'Cancelado',
};

export default function PublishedPanel() {
    const [workspace, setWorkspace] = useState<PublishedWorkspace>();
    const [selected, setSelected] = useState<Set<number>>(new Set());
    const [progress, setProgress] = useState('');
    const [error, setError] = useState('');
    const [reload, setReload] = useState(0);
    const [submitting, setSubmitting] = useState(false);
    const evaluationRevision = workspace?.evaluations.revision;
    const evaluations = workspace?.evaluations.jobs;
    const working = evaluations?.some(pendingEvaluation) ?? false;
    const evaluationOutcome = useRef<'finished' | 'failed'>('finished');
    const finishEvaluationTask = useRef<ReturnType<typeof startTabTask> | undefined>(undefined);
    const [openOrder, setOpenOrder] = useState<RewriteOrder>();

    useEffect(() => shareChatSelection({ path: '/published', postId: openOrder?.postId }), [openOrder?.postId]);

    useEffect(() => {
        let stopped = false;
        request<PublishedWorkspace>().then(data => { if (!stopped) setWorkspace(data); })
            .catch(error => { if (!stopped) setError(error.message); });
        return () => { stopped = true; };
    }, [reload]);

    useEffect(() => {
        if (evaluationRevision === undefined) return;
        let stopped = false;
        let timer: ReturnType<typeof setTimeout>;
        async function poll() {
            try {
                const response = await fetch(`${endpoint}?evaluations=1&after=${evaluationRevision}`, { cache: 'no-store' });
                if (!response.ok) return;
                const update: EvaluationUpdate | null = await response.json();
                if (!stopped && update) {
                    if (update.jobs.some(job => job.state === 'failed' && evaluations?.some(previous =>
                        previous.id === job.id && pendingEvaluation(previous)))) evaluationOutcome.current = 'failed';
                    setWorkspace(previous => previous && applyEvaluationUpdate(previous, update));
                }
            } finally {
                if (!stopped) timer = setTimeout(() => { void poll().catch(() => {}); }, 1500);
            }
        }
        void poll().catch(() => {});
        return () => { stopped = true; clearTimeout(timer); };
    }, [evaluationRevision, evaluations]);

    useEffect(() => {
        if (working && !finishEvaluationTask.current) {
            evaluationOutcome.current = 'finished';
            finishEvaluationTask.current = startTabTask();
        } else if (!working && finishEvaluationTask.current) {
            finishEvaluationTask.current(evaluationOutcome.current);
            finishEvaluationTask.current = undefined;
        }
    }, [working]);

    useEffect(() => () => {
        finishEvaluationTask.current?.('cancelled');
        finishEvaluationTask.current = undefined;
    }, []);

    async function enqueue(targets: EvaluationTarget[], failedOnly = false) {
        if (!targets.length) {
            setError('La selección ya tiene evaluaciones vigentes.');
            return;
        }
        setError('');
        setSubmitting(true);
        try {
            await request({ action: failedOnly ? 'retryEvaluations' : 'evaluate', targets });
            const response = await fetch(`${endpoint}?evaluations=1`, { cache: 'no-store' });
            if (!response.ok) throw new Error('No se pudo consultar el estado de la cola.');
            const update: EvaluationUpdate = await response.json();
            setWorkspace(previous => previous && applyEvaluationUpdate(previous, update));
        } catch (error) {
            setError(error instanceof Error ? error.message : 'No se pudo encolar la evaluación.');
        } finally {
            setSubmitting(false);
        }
    }

    async function perform(payload: object, label: string, complete: (res: {
        order?: RewriteOrder; summary?: RewriteOrderSummary; orders?: RewriteOrderSummary[];
    }) => void) {
        const finish = startTabTask();
        setProgress(label);
        setError('');
        try {
            complete(await request(payload));
            finish();
        } catch (error) {
            setError((error as Error).message);
            finish('failed');
        } finally {
            setProgress('');
        }
    }

    function updateOrders(orders: RewriteOrderSummary[]) {
        setWorkspace(previous => previous && {
            ...previous, orders: [...orders, ...previous.orders.filter(order => !orders.some(next => next.id === order.id))],
        });
    }

    function orderAction(id: string, action: 'open' | 'rewrite' | 'cancel') {
        const labels = { open: 'Abriendo el encargo…', rewrite: 'Generando la propuesta privada…', cancel: 'Cancelando el encargo…' };
        void perform({ action, orderId: id }, labels[action], ({ order, summary }) => {
            if (summary) updateOrders([summary]);
            setOpenOrder(action === 'cancel' ? undefined : order);
        });
    }

    if (!workspace) return error ? (
        <div className={panel}>
            <p role="alert" className="text-red-300">{error}</p>
            <button className={button} onClick={() => { setError(''); setReload(value => value + 1); }}>Reintentar</button>
        </div>
    ) : <p role="status">Cargando artículos publicados…</p>;

    const orderedGroups = sortByPublishedScore(workspace.groups);
    const chosen = orderedGroups.filter(group => selected.has(group.id));
    const jobs = new Map(evaluations?.map(job => [evaluationKey(job), job]));
    const failed = (evaluations ?? []).filter(job => job.state === 'failed' && selected.has(job.groupId));
    const busy = submitting || Boolean(progress);
    const needsGrade = (score: PublishedScore) => !score.grade || score.stale;
    const targets = chosen.flatMap(({ id, versions, overall }): EvaluationTarget[] => [
        ...versions.filter(version => needsGrade(version.score)).map(version => ({ groupId: id, versionId: version.id })),
        ...(needsGrade(overall) ? [{ groupId: id }] : []),
    ]);
    return (
        <div className="space-y-4">
            <div className={panel}>
                <div className="flex flex-wrap items-center gap-3">
                    <button type="button" className={button} disabled={busy || !chosen.length}
                        onClick={() => void enqueue(targets)}>Evaluar selección ({chosen.length})</button>
                    {!!failed.length && (
                        <button type="button" className={button} disabled={busy}
                            onClick={() => void enqueue(failed.map(({ groupId, versionId }) => ({ groupId, versionId })), true)}>
                            Reintentar fallidos ({failed.length})
                        </button>
                    )}
                    <button type="button" className={button} disabled={Boolean(progress)}
                        onClick={() => { setError(''); setReload(value => value + 1); }}>Actualizar catálogo</button>
                </div>
                {working && <p role="status" className="text-blue-200">
                    {(evaluations ?? []).filter(pendingEvaluation).length} evaluaciones pendientes en la cola
                </p>}
                {progress && <p role="status" className="text-blue-200">{progress}</p>}
                {error && <p role="alert" className="text-red-300">{error}</p>}
            </div>

            {!!workspace.orders.length && (
                <section className={panel}>
                    <h3 className="text-lg font-semibold text-white">Encargos de reescritura</h3>
                    <ul className="space-y-3">
                        {workspace.orders.map(order => (
                            <li key={order.id} className="space-y-2 border-t border-neutral-700 pt-3">
                                <p>{order.title} · {order.language} · {workspace.writers.find(writer => writer.id === order.writerId)?.name ?? 'Perfil no disponible'}</p>
                                <p className="text-sm text-neutral-400">{orderStatus[order.status]}</p>
                                {order.status !== 'cancelled' && <button type="button" className={button} disabled={Boolean(progress)}
                                    onClick={() => orderAction(order.id, 'open')}>Abrir encargo</button>}
                                {['pending', 'feedback'].includes(order.status) && <button type="button"
                                    className="ml-3 text-sm text-neutral-300 underline disabled:text-neutral-500" disabled={Boolean(progress)}
                                    onClick={() => orderAction(order.id, 'cancel')}>Cancelar encargo</button>}
                                {openOrder?.id === order.id && (
                                    <div className="space-y-3 rounded-lg border border-neutral-700 bg-neutral-950 p-3">
                                        <h4 className="font-semibold text-white">Feedback de la editora</h4>
                                        <p className="whitespace-pre-wrap text-sm">{openOrder.feedback}</p>
                                        {openOrder.proposal ? (
                                            <div className="grid gap-3 lg:grid-cols-2">
                                                <ReviewText label="Texto publicado al crear el encargo" text={openOrder.original} />
                                                <ReviewText label="Propuesta privada" text={openOrder.proposal} />
                                            </div>
                                        ) : <button type="button" className={button} disabled={Boolean(progress)}
                                            onClick={() => orderAction(order.id, 'rewrite')}>Generar reescritura</button>}
                                    </div>
                                )}
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            {!workspace.groups.length && <p>No hay artículos publicados.</p>}
            {orderedGroups.map(group => (
                <article className={panel} key={group.id}>
                    <h3 className="text-lg font-semibold text-white">
                        <label className="flex items-center gap-3">
                            <input type="checkbox" checked={selected.has(group.id)} disabled={Boolean(progress)}
                                onChange={event => {
                                    const enabled = event.target.checked;
                                    setSelected(previous => {
                                        const next = new Set(previous);
                                        if (enabled) next.add(group.id);
                                        else next.delete(group.id);
                                        return next;
                                    });
                                }} />
                            {group.title}
                        </label>
                    </h3>
                    <Grade score={group.overall} label="Nota general" />
                    <EvaluationControl score={group.overall} job={jobs.get(evaluationKey({ groupId: group.id }))} busy={busy}
                        run={failedOnly => void enqueue([{ groupId: group.id }], failedOnly)} />
                    <div className="grid gap-3 md:grid-cols-2">
                        {group.versions.map(version => (
                            <div key={version.id} className="space-y-2 rounded-lg border border-neutral-700 p-3">
                                <Grade score={version.score} label={version.language ?? 'Sin idioma asignado'} />
                                <p className="text-sm text-neutral-300">{version.title}</p>
                                {!version.available && <p className="text-sm text-amber-300">Contenido publicado no disponible.</p>}
                                <EvaluationControl score={version.score} busy={busy}
                                    job={jobs.get(evaluationKey({ groupId: group.id, versionId: version.id }))}
                                    run={failedOnly => void enqueue([{ groupId: group.id, versionId: version.id }], failedOnly)} />
                                <div className="flex flex-wrap gap-3 text-sm text-blue-300">
                                    <Link href={`/new?postId=${version.id}`} className="underline">Corregir</Link>
                                    {!version.language && <Link href={`/translations?languagePostId=${version.id}#post-language-${version.id}`} className="underline">
                                        Asignar idioma en Traducciones
                                    </Link>}
                                </div>
                            </div>
                        ))}
                    </div>
                    <OrderForm group={group} workspace={workspace} disabled={Boolean(progress)} onSave={payload =>
                        perform(payload, 'Guardando encargos…', ({ orders }) => { if (orders) updateOrders(orders); })} />
                </article>
            ))}
        </div>
    );
}

function ReviewText({ label, text }: { label: string; text: RewriteOrder['original'] }) {
    const paragraphs = text.content.replace(/<\/(?:p|div|h[1-6]|li|blockquote)>|<br\s*\/?>/gi, '\n')
        .replace(/<[^>]*>/g, '').trim();
    return (
        <section className="min-w-0 space-y-2 rounded border border-neutral-700 p-3">
            <h5 className="font-semibold text-white">{label}</h5>
            <p>{text.title}</p>
            <p className="max-h-96 overflow-auto whitespace-pre-wrap break-words text-sm text-neutral-300">{paragraphs}</p>
        </section>
    );
}
