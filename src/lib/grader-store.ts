import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { rubricCriteria, type ArtifactGrade, type GraderKind, type Rubric } from './grader-types';

type Event = { grade: ArtifactGrade } | { decision: NonNullable<ArtifactGrade['decision']>; id: string } |
    { kind: GraderKind; rubric: Rubric };
const directory = path.join(process.cwd(), 'data');
const file = path.join(directory, 'graders.jsonl');

function append(event: Event) {
    mkdirSync(directory, { recursive: true });
    appendFileSync(file, JSON.stringify(event) + '\n', { mode: 0o660 });
}

export function getGraderState() {
    const grades = new Map<string, ArtifactGrade>();
    const rubrics = Object.fromEntries(Object.entries(rubricCriteria).map(([kind, criteria]) => [kind, {
        version: 1, weights: Object.fromEntries(Object.keys(criteria).map(key => [key, 3])),
    }])) as Record<GraderKind, Rubric>;
    let lines: string[];
    try {
        lines = readFileSync(file, 'utf8').split('\n').filter(Boolean);
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        return { grades, rubrics };
    }
    for (const line of lines) {
        let event: Event;
        try { event = JSON.parse(line); } catch { continue; }
        if ('grade' in event) grades.set(event.grade.id, event.grade);
        else if ('rubric' in event) rubrics[event.kind] = event.rubric;
        else {
            const grade = grades.get(event.id);
            if (grade) grade.decision = event.decision;
        }
    }
    return { grades, rubrics };
}

export function saveGrade(grade: ArtifactGrade) {
    append({ grade });
}

export function recordGradeDecision(id: string, decision: NonNullable<ArtifactGrade['decision']>) {
    if (!getGraderState().grades.has(id)) return false;
    append({ id, decision });
    return true;
}

export function changeRubric(kind: GraderKind, expectedVersion: number, weights: Record<string, number>, actor: string, reason: string) {
    const current = getGraderState().rubrics[kind];
    const keys = Object.keys(rubricCriteria[kind]);
    if (current.version !== expectedVersion || !reason.trim() || keys.length !== Object.keys(weights).length ||
        keys.some(key => !Number.isInteger(weights[key]) || weights[key] < 1 || weights[key] > 5)) return;
    if (keys.every(key => current.weights[key] === weights[key])) return;
    const rubric = { version: current.version + 1, weights, actor, reason: reason.trim().slice(0, 600) };
    append({ kind, rubric });
    return rubric;
}
