'use client';

import { startTabTask } from '@/lib/tab-task-status';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import GradePanel from '@/components/grade-panel';

import { chatHeadlinesStorageKey as REPORT_KEY } from '@/lib/editorial-chat-types';

type Headline = {
    id: string; title: string; score: number; angle: string; reason: string; sources: string[]; context: string;
    publicationDay?: string;
};

const undated = 'undated';
const dayButton = 'rounded-lg border border-neutral-600 bg-neutral-700 px-3 py-2 text-sm font-medium text-white enabled:hover:bg-neutral-600 focus-visible:outline-2 focus-visible:outline-sky-400 disabled:cursor-not-allowed disabled:border-neutral-700 disabled:bg-neutral-900 disabled:text-neutral-400';
const daySelect = 'min-w-0 rounded-lg border border-neutral-600 bg-neutral-800 px-3 py-2 text-sm text-white [color-scheme:dark] focus-visible:outline-2 focus-visible:outline-sky-400';
const dayFormatter = new Intl.DateTimeFormat('es-CL', {
    dateStyle: 'full', timeZone: 'UTC',
});

function dayLabel(day: string) {
    return day === undated ? 'Sin fecha sugerida' : dayFormatter.format(new Date(`${day}T12:00:00Z`));
}

export default function HeadlineDesk({ editors }: { editors: { id: string; name: string }[] }) {
    const [editorId, setEditorId] = useState(editors[0]?.id ?? '');
    const [focus, setFocus] = useState('');
    const [report, setReport] = useState<{ headlines: Headline[]; archive: string[]; focus: string; timeZone?: string; targetDays?: number; calendarAvailable?: boolean }>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [selectedDay, setSelectedDay] = useState<string>();
    const groups = new Map<string, Headline[]>();
    for (const headline of report?.headlines ?? []) {
        const day = headline.publicationDay ?? undated;
        const group = groups.get(day) ?? [];
        group.push(headline);
        groups.set(day, group);
    }
    const days = [...groups.keys()].sort();
    const activeDay = selectedDay && groups.has(selectedDay) ? selectedDay : days[0];
    const dayIndex = days.indexOf(activeDay);
    const dayHeadlines = groups.get(activeDay) ?? [];

    useEffect(() => {
        try {
            const value = JSON.parse(sessionStorage.getItem(REPORT_KEY) ?? 'null');
            if (Array.isArray(value?.headlines) && Array.isArray(value?.archive) && typeof value.focus === 'string') {
                setReport(value);
                setFocus(value.focus);
            }
        } catch {
            // Storage is optional. The current selection still works without it.
        }
    }, []);

    async function generate() {
        setBusy(true);
        setError('');
        const finishTask = startTabTask();
        try {
            const response = await fetch('/api/editorial-headlines', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ editorId, focus, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error);
            const selection = { headlines: result.headlines, archive: result.archive, focus, timeZone: result.timeZone,
                targetDays: result.targetDays, calendarAvailable: result.calendarAvailable };
            setSelectedDay(undefined);
            setReport(selection);
            try {
                sessionStorage.setItem(REPORT_KEY, JSON.stringify(selection));
            } catch {
                // Keep the selection available in memory.
            }
        } catch (error) {
            finishTask('failed');
            setError(error instanceof Error ? error.message : 'No se pudieron generar titulares.');
        } finally {
            finishTask();
            setBusy(false);
        }
    }

    return (
        <section className="space-y-5 rounded-2xl border border-neutral-800 bg-neutral-900 p-5">
            <form className="space-y-3" onSubmit={event => { event.preventDefault(); void generate(); }}>
                <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
                    <label className="space-y-1 text-sm text-neutral-300">
                        <span>Editora</span>
                        <select value={editorId} disabled={busy} onChange={event => setEditorId(event.target.value)}
                            className="block w-full rounded-lg border border-neutral-600 bg-neutral-800 p-2 text-white [color-scheme:dark] disabled:text-neutral-400">
                            {!editors.length && <option value="">Sin perfil de editora</option>}
                            {editors.map(editor => <option key={editor.id} value={editor.id}>{editor.name}</option>)}
                        </select>
                    </label>
                    <label className="space-y-1 text-sm text-neutral-300">
                        <span>Enfoque opcional</span>
                        <input value={focus} maxLength={600} disabled={busy} onChange={event => setFocus(event.target.value)}
                            placeholder="Ej. Ideas prácticas para quienes trabajan viajando"
                            className="block w-full rounded-lg border border-neutral-600 bg-neutral-800 p-2 text-white placeholder:text-neutral-400" />
                    </label>
                </div>
                <button disabled={busy || !editorId} type="submit"
                    className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                    {busy ? 'Seleccionando titulares…' : 'Pedir titulares a la editora'}
                </button>
                {busy && <p role="status" className="text-sm text-blue-200">Consultando señales y priorizando propuestas…</p>}
                {!editors.length && <Link href="/profiles" className="ml-3 text-sm text-blue-300">Configurar perfil de editora</Link>}
                {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
            </form>
            {report?.calendarAvailable === false && <p role="status" className="text-sm text-amber-200">
                WordPress no devolvió el calendario. Las fechas sugeridas podrían estar ocupadas.
            </p>}
            {report?.targetDays && report.headlines.length < report.targetDays && report.headlines.length > 0 ? (
                <p role="status" className="text-sm text-neutral-300">
                    La editora encontró propuestas válidas para {report.headlines.length} de {report.targetDays} días.
                </p>
            ) : null}
            {report && (
                report.headlines.length ? (
                    <div className="space-y-3">
                        <GradePanel input={{
                            kind: 'topics', artifact: report.headlines.map(headline => headline.title).join('\n'),
                            source: report.archive.join('\n'), brief: report.focus || 'Titulares para el blog',
                            reference: 'Selección del escritorio de titulares',
                        }} />
                        <nav aria-label="Días sugeridos" className="space-y-2 rounded-xl border border-neutral-800 p-3">
                            <div className="flex flex-wrap items-center gap-2">
                                <button type="button" disabled={dayIndex <= 0} onClick={() => setSelectedDay(days[dayIndex - 1])}
                                    className={dayButton}>Anterior</button>
                                <select aria-label="Día sugerido para publicar" value={activeDay}
                                    onChange={event => setSelectedDay(event.target.value)} className={daySelect}>
                                    {days.map(day => <option key={day} value={day}>{dayLabel(day)} · {groups.get(day)?.length}</option>)}
                                </select>
                                <button type="button" disabled={dayIndex >= days.length - 1} onClick={() => setSelectedDay(days[dayIndex + 1])}
                                    className={dayButton}>Siguiente</button>
                            </div>
                            <p className="text-xs text-neutral-400" aria-live="polite">
                                {dayHeadlines.length} {dayHeadlines.length === 1 ? 'propuesta' : 'propuestas'} · {dayLabel(activeDay)}
                                {report.timeZone && ` · ${report.timeZone}`}
                            </p>
                        </nav>
                        <ol className="space-y-3">
                            {dayHeadlines.map(headline => (
                                <li key={headline.id} className="space-y-2 rounded-xl bg-neutral-950 p-4">
                                    <h3 className="font-semibold text-white">{headline.title} <span className="text-emerald-300">· {headline.score}/10</span></h3>
                                    <p className="text-sm text-neutral-300">{headline.angle}</p>
                                    <p className="text-sm text-neutral-400">{headline.reason}</p>
                                    <p className="text-xs text-neutral-400">Señales consultadas · {headline.sources.join(' · ')}</p>
                                    <Link href={`/new?${new URLSearchParams({ topic: headline.title, headline: headline.id, context: headline.context })}`}
                                        className="inline-block rounded-lg bg-blue-600/15 px-3 py-1.5 text-sm font-medium text-blue-200">
                                        Crear borrador
                                    </Link>
                                </li>
                            ))}
                        </ol>
                    </div>
                ) : <p className="text-sm text-neutral-400">La editora no encontró propuestas que alcanzaran el umbral.</p>
            )}
        </section>
    );
}
