'use client';

import { startTabTask } from '@/lib/tab-task-status';
import { useEffect, useState } from 'react';
import { rubricCriteria, type ArtifactGrade, type GradeInput } from '@/lib/grader-types';

export function GradeResult({ grade, onRevise }: { grade: ArtifactGrade; onRevise?: (gradeId: string) => void }) {
    const [decision, setDecision] = useState(grade.decision);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState('');
    const labels: Record<string, string> = rubricCriteria[grade.kind];

    async function feedback(value: 'accepted' | 'needs_work') {
        setPending(true);
        setError('');
        try {
            const response = await fetch('/api/grades', {
                method: 'PATCH', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: grade.id, decision: value }),
            });
            if (!response.ok) throw new Error();
            setDecision(value);
        } catch {
            setError('No se pudo guardar tu evaluación.');
        } finally {
            setPending(false);
        }
    }

    return (
        <details className="rounded-lg border border-neutral-700 bg-neutral-950 p-3 text-sm text-neutral-200">
            <summary className="cursor-pointer font-medium">
                Evaluación · {grade.score.toFixed(1)}/10 · Rúbrica v{grade.rubricVersion}
                {grade.critical.length > 0 && <span className="ml-2 text-amber-300">Revisión crítica</span>}
            </summary>
            <ul className="mt-3 space-y-2">
                {grade.transcription && <li>Texto leído en la imagen · {grade.transcription}</li>}
                {grade.critical.map((issue, i) => <li key={i} className="text-amber-300">{issue}</li>)}
                {grade.checks.filter(check => !grade.critical.includes(check)).map(check => <li key={check}>{check}</li>)}
                {grade.criteria.map(criterion => (
                    <li key={criterion.key}>
                        <span className="font-semibold">{labels[criterion.key]} · {criterion.score}/10</span>
                        <p>{criterion.evidence}</p><p className="text-neutral-400">{criterion.adjustment}</p>
                    </li>
                ))}
            </ul>
            <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" disabled={pending} aria-pressed={decision === 'accepted'}
                    className="rounded bg-neutral-800 px-2 py-1 aria-pressed:bg-blue-800" onClick={() => void feedback('accepted')}>
                    Lo aceptaría
                </button>
                <button type="button" disabled={pending} aria-pressed={decision === 'needs_work'}
                    className="rounded bg-neutral-800 px-2 py-1 aria-pressed:bg-blue-800" onClick={() => void feedback('needs_work')}>
                    Requiere cambios
                </button>
            </div>
            {onRevise && (grade.score < 7 || grade.critical.length > 0 || decision === 'needs_work') && (
                <button type="button" className="mt-2 rounded bg-blue-700 px-3 py-1.5 text-white"
                    onClick={() => onRevise(grade.id)}>Reescribir con esta evaluación</button>
            )}
            {error && <p role="alert" className="mt-2 text-red-300">{error}</p>}
        </details>
    );
}

export default function GradePanel({ input, onRevise }: { input: GradeInput; onRevise?: (gradeId: string) => void }) {
    const body = JSON.stringify(input);
    const [result, setResult] = useState<{ body: string; grade?: ArtifactGrade; error?: string }>();
    const [retry, setRetry] = useState(0);

    useEffect(() => {
        const controller = new AbortController();
        const finishTask = startTabTask();
        async function evaluate() {
            try {
                const response = await fetch('/api/grades', {
                    method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: controller.signal,
                });
                const result = await response.json();
                if (!response.ok) throw new Error(result.error);
                if (!controller.signal.aborted) {
                    setResult({ body, grade: result.grade });
                    finishTask();
                }
            } catch (error) {
                if (!controller.signal.aborted) {
                    setResult({ body, error: error instanceof Error ? error.message : 'Evaluación no disponible.' });
                    finishTask('failed');
                }
            }
        }
        void evaluate();
        return () => {
            controller.abort();
            finishTask('cancelled');
        };
    }, [body, retry]);

    if (result?.body !== body) {
        return <p role="status" className="text-sm text-blue-200">{input.kind === 'article' && !input.comparison ? 'Evaluando el borrador y verificando afirmaciones…' : 'Evaluando con la rúbrica…'}</p>;
    }
    if (result.grade) return <GradeResult key={result.grade.id} grade={result.grade} onRevise={onRevise} />;
    return (
        <p role="status" className="text-sm text-amber-300">
            {result.error}{' '}
            <button type="button" className="underline" onClick={() => { setResult(undefined); setRetry(value => value + 1); }}>Reintentar</button>
        </p>
    );
}
