import { randomUUID } from 'node:crypto';
import { readEvaluationQueue, saveEvaluationQueue } from './published-evaluation-store';
import { evaluatePublishedArticle, readPublishedArticles } from './published-quality';
import { evaluationKey, pendingEvaluation, type EvaluationTarget, type PublishedEvaluation } from './published-types';
import { ServiceFailure } from './service-failure';

const defaultWaitMs = 3000;
const catalogLifetimeMs = 30000;
const timers = globalThis as typeof globalThis & { publishedEvaluationWorker?: { active: boolean; timer?: ReturnType<typeof setTimeout> } };
const worker = timers.publishedEvaluationWorker ??= { active: false };

export function enqueuePublishedEvaluations(targets: EvaluationTarget[], failedOnly: boolean) {
    const queue = readEvaluationQueue();
    const batchId = randomUUID();
    const jobs: PublishedEvaluation[] = [];
    for (const target of new Map(targets.map(target => [evaluationKey(target), target])).values()) {
        const index = queue.jobs.findIndex(job => evaluationKey(job) === evaluationKey(target));
        const previous = queue.jobs[index];
        if (previous && pendingEvaluation(previous)) {
            if (!failedOnly) jobs.push(previous);
            continue;
        }
        if (failedOnly && previous?.state !== 'failed') continue;
        const job: PublishedEvaluation = { ...target, id: randomUUID(), batchId, state: 'queued', attempts: 0 };
        if (index >= 0) queue.jobs.splice(index, 1);
        queue.jobs.push(job);
        jobs.push(job);
    }
    if (jobs.some(job => job.batchId === batchId)) saveEvaluationQueue(queue);
    startPublishedEvaluationWorker();
    return { batchId: jobs.some(job => job.batchId === batchId) ? batchId : jobs[0]?.batchId, jobs };
}

function diagnosis(failure: unknown): string {
    if (!(failure instanceof ServiceFailure)) return 'Ocurrió un error interno al evaluar.';
    const source = failure.service;
    return {
        network: `Sin conexión con ${source}.`,
        timeout: `${source} agotó el tiempo de espera.`,
        rate_limit: `Límite de solicitudes de ${source} (HTTP 429).`,
        unavailable: `${source} no está disponible temporalmente.`,
        configuration: `Revisa la configuración o la cuenta de ${source}.`,
        invalid_response: `${source} devolvió una respuesta inválida.`,
    }[failure.kind];
}

type Step = { gradeId?: string; issue?: string; retryAt?: number; pauseUntil?: number };

async function evaluateJob(job: PublishedEvaluation, load: typeof readPublishedArticles): Promise<Step> {
    try {
        const article = (await load()).find(item => item.id === job.groupId);
        if (!article) return { issue: 'El artículo ya no figura en el catálogo de publicados.' };
        const result = await evaluatePublishedArticle(article, job.versionId);
        return { gradeId: result.grade?.id, issue: result.issue };
    } catch (error) {
        console.error('Published evaluation failed:', { jobId: job.id, groupId: job.groupId, versionId: job.versionId, error });
        const transient = error instanceof ServiceFailure && error.retryable;
        const retryAt = transient ? Math.max(Date.now() + defaultWaitMs, error.retryAt ?? 0) : undefined;
        return {
            issue: diagnosis(error),
            retryAt: job.attempts < 2 ? retryAt : undefined,
            pauseUntil: transient && error.kind === 'rate_limit' ? retryAt : undefined,
        };
    }
}

async function drainQueue(): Promise<number | undefined> {
    let articles: Awaited<ReturnType<typeof readPublishedArticles>> | undefined;
    let loadedAt = 0;
    const loadCatalog = async () => {
        if (articles && Date.now() - loadedAt < catalogLifetimeMs) return articles;
        articles = await readPublishedArticles();
        loadedAt = Date.now();
        return articles;
    };
    for (;;) {
        const queue = readEvaluationQueue();
        const job = queue.jobs.find(pendingEvaluation);
        if (!job) return;
        const waitUntil = Math.max(job.retryAt ?? 0, queue.pausedUntil ?? 0);
        if (waitUntil > Date.now()) return waitUntil;
        const recovered = job.state === 'running';
        Object.assign(job, { state: 'running', attempts: recovered ? job.attempts : job.attempts + 1, retryAt: undefined });
        saveEvaluationQueue(queue);

        const step = await evaluateJob(job, loadCatalog);
        // Another request may have appended jobs while OpenRouter was running.
        const latest = readEvaluationQueue();
        const current = latest.jobs.find(item => item.id === job.id);
        if (!current) continue;
        const state = step.gradeId ? 'complete' : step.retryAt ? 'waiting' : 'failed';
        Object.assign(current, { state, gradeId: step.gradeId, issue: step.issue, retryAt: step.retryAt });
        latest.pausedUntil = step.pauseUntil;
        saveEvaluationQueue(latest);
    }
}

export function startPublishedEvaluationWorker() {
    if (worker.active || worker.timer) return;
    try {
        if (!readEvaluationQueue().jobs.some(pendingEvaluation)) return;
    } catch (error) {
        console.error('Could not read the published evaluation queue:', error);
        return;
    }
    worker.active = true;
    void drainQueue().then(wakeAt => {
        if (wakeAt === undefined) return;
        worker.timer = setTimeout(() => {
            worker.timer = undefined;
            startPublishedEvaluationWorker();
        }, Math.min(Math.max(0, wakeAt - Date.now()), 2147483647));
        worker.timer.unref?.();
    }).catch(error => console.error('Published evaluation queue unavailable:', error))
        .finally(() => { worker.active = false; });
}
