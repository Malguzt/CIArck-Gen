// TODO: 007 — ../../docs/technicalDebt/DT-007-persistencia-en-archivos.md

import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { PublishedEvaluation } from './published-types';

const directory = path.join(process.cwd(), 'data');
const file = path.join(directory, 'published-evaluations.json');

interface EvaluationQueue {
    jobs: PublishedEvaluation[];
    revision: number;
    pausedUntil?: number;
}

export function readEvaluationQueue(): EvaluationQueue {
    try {
        return JSON.parse(readFileSync(file, 'utf8'));
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { jobs: [], revision: 0 };
        throw error;
    }
}

export function saveEvaluationQueue(queue: EvaluationQueue) {
    mkdirSync(directory, { recursive: true });
    const temporary = `${file}.${randomUUID()}.tmp`;
    writeFileSync(temporary, JSON.stringify({ ...queue, revision: queue.revision + 1 }), { flag: 'wx', mode: 0o660 });
    renameSync(temporary, file);
}
