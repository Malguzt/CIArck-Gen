'use client';

import { useEffect, useState } from 'react';
import { rubricCriteria, type GraderKind, type Rubric } from '@/lib/grader-types';

const names: Record<GraderKind, string> = {
    topics: 'Tópicos y títulos', article: 'Artículos', publishedGroup: 'Artículos publicados · conjunto', translation: 'Traducciones', image: 'Imágenes',
};

export default function GraderSettings({ refreshKey }: { refreshKey?: string }) {
    const [rubrics, setRubrics] = useState<Record<GraderKind, Rubric>>();
    const [kind, setKind] = useState<GraderKind>('article');
    const [weights, setWeights] = useState<Record<string, number>>();
    const [reason, setReason] = useState('');
    const [message, setMessage] = useState('');
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        const controller = new AbortController();
        fetch('/api/grades', { signal: controller.signal }).then(async response => {
            if (!response.ok) throw new Error();
            const result = await response.json();
            if (!controller.signal.aborted) {
                setRubrics(result.rubrics);
                setWeights(undefined);
            }
        }).catch(() => {
            if (!controller.signal.aborted) setMessage('No se pudieron cargar las rúbricas.');
        });
        return () => controller.abort();
    }, [refreshKey]);

    const current = rubrics?.[kind];

    async function save() {
        if (!current || !weights) return;
        setBusy(true);
        setMessage('');
        try {
            const response = await fetch('/api/grades', {
                method: 'PATCH', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ kind, version: current.version, weights, reason }),
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error);
            setRubrics(previous => previous ? { ...previous, [kind]: result.rubric } : previous);
            setWeights(undefined);
            setReason('');
            setMessage('Rúbrica guardada para las próximas evaluaciones.');
        } catch (error) {
            setMessage(error instanceof Error ? error.message : 'No se pudo guardar la rúbrica.');
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className="space-y-3 rounded-2xl border border-neutral-800 bg-neutral-900 p-6">
            <h3 className="text-xl font-semibold text-white">Calibración de graders</h3>
            <select aria-label="Rúbrica" value={kind} disabled={busy} className="rounded bg-neutral-800 p-2"
                onChange={event => { setKind(event.target.value as GraderKind); setWeights(undefined); setReason(''); setMessage(''); }}>
                {Object.entries(names).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </select>
            {current && (
                <form className="space-y-3" onSubmit={event => { event.preventDefault(); void save(); }}>
                    <p className="text-sm text-neutral-400">
                        Versión {current.version}{current.actor && ` · ${current.actor} · ${current.reason}`}
                    </p>
                    <div className="grid gap-2 md:grid-cols-2">
                        {Object.entries(rubricCriteria[kind]).map(([key, label]) => (
                            <label key={key} className="flex items-center justify-between gap-2 rounded bg-neutral-950 p-2 text-sm">
                                {label}
                                <input type="number" min={1} max={5} required step={1} disabled={busy}
                                    value={(weights ?? current.weights)[key]}
                                    onChange={event => setWeights({ ...(weights ?? current.weights), [key]: event.target.valueAsNumber })}
                                    className="w-16 rounded bg-neutral-800 p-1" />
                            </label>
                        ))}
                    </div>
                    <label className="block text-sm">Motivo del ajuste
                        <input value={reason} onChange={event => setReason(event.target.value)} required disabled={busy}
                            className="mt-1 block w-full rounded bg-neutral-800 p-2" />
                    </label>
                    <button type="submit" disabled={busy || !reason.trim() || !weights}
                        className="rounded bg-blue-600 px-3 py-2 text-sm text-white disabled:opacity-50">Guardar pesos</button>
                </form>
            )}
            {message && <p role="status" className="text-sm text-neutral-300">{message}</p>}
        </section>
    );
}
