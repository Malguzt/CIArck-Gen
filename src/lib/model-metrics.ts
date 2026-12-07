// TODO: 008 — ../../docs/technicalDebt/DT-008-proyeccion-de-metricas.md

import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { BlogPost, ValidationReport } from './types';

export type ModelTask = 'writing' | 'headlineDesk' | 'grading' | 'imageGrading' | 'editorialDesk' | 'editorialDialogue' | 'editorialReflection' | 'memoryCondensation' | 'scheduling' | 'translation' | 'verification' | 'editing' | 'revision' |
    'moderation' | 'titles' | 'titleScoring' | 'trendResearch' | 'trendAnalysis' |
    'imageDescription' | 'imagePrompt' | 'imagePromptTranslation' | 'image';

type Scope = { workflowId?: string; postId?: number; revisionId?: string };
type Usage = Scope & {
    kind: 'call'; task: ModelTask; requestedModel: string; model?: string; durationMs: number;
    cost?: number; promptTokens?: number; completionTokens?: number; ok: boolean; error?: string;
};
type Event = Usage |
    { kind: 'draft'; workflowId: string; hash: string; model: string } |
    { kind: 'grade'; workflowId: string; hash: string; grader: string; score: number } |
    { kind: 'publish'; workflowId?: string; postId: number; title: string; published: boolean } |
    { kind: 'translation'; postId: number; sourceId: number } |
    { kind: 'comparison'; workflowIds: [string, string] } |
    { kind: 'scheduled'; postId: number } |
    { kind: 'headlineBatch'; batchId: string; analyzed: number; filtered: number; source?: 'editorial';
        headlines: { id: string; rank: number; score: number; category?: string }[] } |
    { kind: 'headlineOpened'; headlineId: string } |
    { kind: 'headlineDraft'; headlineId?: string; workflowId: string } |
    (Scope & { kind: 'revision'; revisionId: string; beforeHash: string; afterHash: string; gradeId?: string;
        model?: string; profileId: string; reason: 'grader' | 'editorial' });

const context = new AsyncLocalStorage<Scope & { model?: string }>();
const directory = path.join(process.cwd(), 'data');
const file = path.join(directory, 'model-metrics.jsonl');

export function workflowId(value: unknown): string | undefined {
    return typeof value === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value) ? value : undefined;
}

export function metricPostId(value: unknown): number | undefined {
    const id = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
    return typeof id === 'number' && Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

export function withModelMetrics<T>(scope: Scope & { model?: string }, fn: () => Promise<T>): Promise<T> {
    return context.run(scope, fn);
}

export function headlineId(value: unknown): string | undefined {
    return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) ? value : undefined;
}

export function trendHeadlineId(link: string, title: string) {
    return contentHash(JSON.stringify([link, title]));
}

export function contentHash(content: string): string {
    return createHash('sha256').update(content).digest('hex');
}

export function recordMetric(event: Event) {
    try {
        mkdirSync(directory, { recursive: true });
        appendFileSync(file, JSON.stringify({ ...event, timestamp: new Date().toISOString() }) + '\n', { mode: 0o660 });
    } catch (error) {
        console.error('Failed to persist model metrics:', error);
    }
}

export function recordModelCall(call: Omit<Usage, 'kind'>) {
    const scope = context.getStore();
    if (scope && call.ok) scope.model = call.model;
    recordMetric({ kind: 'call', workflowId: scope?.workflowId, postId: scope?.postId, revisionId: scope?.revisionId, ...call });
}

export function recordDraft(id: string | undefined, content: string) {
    const model = context.getStore()?.model;
    if (id && model && content) recordMetric({ kind: 'draft', workflowId: id, hash: contentHash(content), model });
    return model;
}

export function recordGrade(id: string | undefined, content: string, grader: string, score: number) {
    if (id && Number.isFinite(score) && score >= 0 && score <= 10) {
        recordMetric({ kind: 'grade', workflowId: id, hash: contentHash(content), grader, score });
    }
}

export function recordVerification(id: string | undefined, content: string, report: ValidationReport) {
    const claims = report.confirmed.length + report.false.length + report.doubtful.length;
    if (claims) {
        recordGrade(id, content, 'verification', 10 * (report.confirmed.length + report.doubtful.length * 0.5) / claims);
    }
}

function readMetrics(): Event[] {
    try {
        return readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap(line => {
            try { return [JSON.parse(line) as Event]; } catch { return []; }
        });
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('Failed to read model metrics:', error);
        return [];
    }
}

export function postWorkflowId(value: unknown, postId?: number): string | undefined {
    const id = workflowId(value);
    if (id || !postId) return id;
    for (const event of readMetrics().reverse()) {
        if (event.kind === 'publish' && event.postId === postId && event.workflowId) return event.workflowId;
    }
}

export function observePublishedSchedules(posts: BlogPost[]) {
    const live = new Map(posts.flatMap(post => post.id && post.status === 'publish' ? [[post.id, post] as const] : []));
    if (!live.size) return;
    const pending = new Set<number>();
    const workflows = new Map<number, string>();
    for (const event of readMetrics()) {
        if (event.kind === 'scheduled') pending.add(event.postId);
        if (event.kind === 'publish') {
            if (event.workflowId) workflows.set(event.postId, event.workflowId);
            if (event.published) pending.delete(event.postId);
        }
    }
    for (const postId of pending) {
        const post = live.get(postId);
        if (post) recordMetric({ kind: 'publish', postId, title: post.title, workflowId: workflows.get(postId), published: true });
    }
}

function summarize(calls: Usage[]) {
    const stages = new Map<ModelTask, {
        cost: number; calls: number; unknown: number; errors: number; totalMs: number; models: Set<string>;
    }>();
    let cost = 0;
    let unknown = 0;
    for (const call of calls) {
        const stage = stages.get(call.task) ?? {
            cost: 0, calls: 0, unknown: 0, errors: 0, totalMs: 0, models: new Set<string>(),
        };
        stage.calls++;
        stage.totalMs += call.durationMs;
        if (!call.ok) stage.errors++;
        if (call.model) stage.models.add(call.model);
        if (call.cost === undefined) {
            stage.unknown++;
            unknown++;
        } else {
            stage.cost += call.cost;
            cost += call.cost;
        }
        stages.set(call.task, stage);
    }
    return {
        cost, unknown, calls: calls.length,
        stages: [...stages].map(([task, stage]) => ({
            task, ...stage, models: [...stage.models], averageMs: stage.totalMs / stage.calls,
        })),
    };
}

export function recordedTranslationSources(): Map<number, number> {
    return new Map(readMetrics().flatMap(event => event.kind === 'translation' ? [[event.postId, event.sourceId]] : []));
}

export function getRevisionHistory() {
    const events = readMetrics();
    const preceding = new Map<string, string>();
    const calls = new Map<string, Usage[]>();
    const revisions: (Extract<Event, { kind: 'revision' }> & { sourceModel?: string })[] = [];
    const posts = new Map<string, number>();

    for (const event of events) {
        if (event.kind === 'publish' && event.workflowId) posts.set(event.workflowId, event.postId);
        if (event.kind === 'draft') preceding.set(`${event.workflowId}:${event.hash}`, event.model);
        if (event.kind === 'call' && event.revisionId) {
            const revisionCalls = calls.get(event.revisionId) ?? [];
            revisionCalls.push(event);
            calls.set(event.revisionId, revisionCalls);
        }
        if (event.kind === 'revision') {
            const sourceModel = event.workflowId ? preceding.get(`${event.workflowId}:${event.beforeHash}`) : undefined;
            revisions.push({ ...event, sourceModel });
            if (event.model && event.workflowId) preceding.set(`${event.workflowId}:${event.afterHash}`, event.model);
        }
    }

    return revisions.map(revision => ({
        ...revision,
        postId: revision.postId ?? (revision.workflowId ? posts.get(revision.workflowId) : undefined),
        usage: summarize(calls.get(revision.revisionId) ?? []),
    }));
}

export function getWorkflowCost(id: string) {
    const calls = readMetrics().filter((event): event is Usage => event.kind === 'call' && event.workflowId === id);
    return summarize(calls);
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

export function getEditorialMetrics() {
    const events = readMetrics();
    const links = new Map<number, number>();
    const posts = new Map<number, Extract<Event, { kind: 'publish' }>>();
    const workflows = new Map<string, number>();
    const comparisons = new Map<string, string>();
    const workflowCalls = new Map<string, Usage[]>();
    const workflowDrafts = new Map<string, Extract<Event, { kind: 'draft' }>[]>();
    const workflowGrades = new Map<string, Map<string, Extract<Event, { kind: 'grade' }>>>();
    const postCalls = new Map<number, Usage[]>();
    const rankedPosts = new Set<number>();
    const samples = new Map<string, { quality: number; cost: number }[]>();

    for (const event of events) {
        switch (event.kind) {
            case 'comparison': {
                const [first, second] = event.workflowIds;
                comparisons.set(first, second);
                comparisons.set(second, first);
                break;
            }
            case 'translation':
                links.set(event.postId, event.sourceId);
                break;
            case 'call': {
                if (!event.workflowId) break;
                const calls = workflowCalls.get(event.workflowId) ?? [];
                calls.push(event);
                workflowCalls.set(event.workflowId, calls);
                break;
            }
            case 'draft': {
                const drafts = workflowDrafts.get(event.workflowId) ?? [];
                drafts.push(event);
                workflowDrafts.set(event.workflowId, drafts);
                break;
            }
            case 'grade': {
                const grades = workflowGrades.get(event.workflowId) ?? new Map();
                grades.set(`${event.hash}:${event.grader}`, event);
                workflowGrades.set(event.workflowId, grades);
                break;
            }
            case 'publish': {
                const previous = posts.get(event.postId);
                posts.set(event.postId, { ...event, published: event.published || Boolean(previous?.published) });
                if (event.workflowId) workflows.set(event.workflowId, event.postId);
                if (!event.published || rankedPosts.has(event.postId)) break;
                rankedPosts.add(event.postId);
                if (!event.workflowId) break;
                const drafts = workflowDrafts.get(event.workflowId) ?? [];
                const draft = drafts.at(-1);
                if (!draft || drafts.some(candidate => candidate.model !== draft.model)) break;
                const grades = [...(workflowGrades.get(event.workflowId)?.values() ?? [])]
                    .filter(grade => grade.hash === draft.hash);
                const editorial = grades.filter(grade => grade.grader !== 'verification');
                if (editorial.length === 0) break;
                const factual = grades.find(grade => grade.grader === 'verification');
                const editorScore = mean(editorial.map(grade => grade.score));
                const quality = factual ? editorScore * 0.7 + factual.score * 0.3 : editorScore;
                const writingWork = summarize((workflowCalls.get(event.workflowId) ?? [])
                    .filter(call => ['writing', 'verification', 'editing', 'revision'].includes(call.task)));
                if (writingWork.unknown || !writingWork.calls) break;
                const modelSamples = samples.get(draft.model) ?? [];
                modelSamples.push({ quality, cost: writingWork.cost });
                samples.set(draft.model, modelSamples);
                break;
            }
        }
    }

    for (const event of events) {
        if (event.kind !== 'call') continue;
        const alternative = event.workflowId ? comparisons.get(event.workflowId) : undefined;
        let id = (event.workflowId ? workflows.get(event.workflowId) : undefined) ??
            (alternative ? workflows.get(alternative) : undefined) ?? event.postId;
        if (!id) continue;
        const visited = new Set<number>();
        while (links.has(id) && !visited.has(id)) {
            visited.add(id);
            id = links.get(id)!;
        }
        const calls = postCalls.get(id) ?? [];
        calls.push(event);
        postCalls.set(id, calls);
    }

    const models = [...samples].map(([id, entries]) => ({
        id,
        samples: entries.length,
        quality: mean(entries.map(entry => entry.quality)),
        averageCost: mean(entries.map(entry => entry.cost)),
    }));
    const eligible = models.filter(model => model.samples >= 3);
    const lowestCost = eligible.length ? Math.min(...eligible.map(model => model.averageCost)) : 0;
    const recommendations = eligible.map(model => ({
        ...model,
        score: 0.75 * model.quality / 10 + 0.25 * (lowestCost + 0.001) / (model.averageCost + 0.001),
    })).sort((a, b) => b.score - a.score);

    const reviewedPosts = [...workflows].flatMap(([id, postId]) => {
        const draft = workflowDrafts.get(id)?.at(-1);
        if (!draft) return [];
        const grades = [...(workflowGrades.get(id)?.values() ?? [])].filter(grade => grade.hash === draft.hash);
        if (!grades.length) return [];
        const editorial = grades.filter(grade => grade.grader !== 'verification');
        return [{
            id: postId, model: draft.model,
            editorialGrade: editorial.length ? mean(editorial.map(grade => grade.score)) : undefined,
            factualGrade: grades.find(grade => grade.grader === 'verification')?.score,
        }];
    });
    const allCalls = events.filter((event): event is Usage => event.kind === 'call');
    const callsByModel = new Map<string, Usage[]>();
    for (const call of allCalls) {
        const id = call.model ?? call.requestedModel;
        const calls = callsByModel.get(id) ?? [];
        calls.push(call);
        callsByModel.set(id, calls);
    }
    const modelUsage = [...callsByModel].map(([id, calls]) => ({
        id,
        attempts: calls.length,
        failed: calls.filter(call => !call.ok).length,
        cost: calls.reduce((total, call) => total + (call.cost ?? 0), 0),
        unpriced: calls.filter(call => call.cost === undefined).length,
        averageMs: mean(calls.map(call => call.durationMs)),
        promptTokens: calls.reduce((total, call) => total + (call.promptTokens ?? 0), 0),
        completionTokens: calls.reduce((total, call) => total + (call.completionTokens ?? 0), 0),
    }));

    const headlineBatches = new Map(events.flatMap(event => event.kind === 'headlineBatch' ? [[event.batchId, event] as const] : []));
    const headlines = new Map([...headlineBatches.values()].flatMap(batch => batch.headlines.map(item => [item.id, item] as const)));
    const opened = new Set<string>();
    const drafted = new Set<string>();
    const saved = new Set<string>();
    const published = new Set<string>();
    const latestHeadlineByWorkflow = new Map<string, string>();
    for (const event of events) {
        if (event.kind !== 'headlineOpened' && event.kind !== 'headlineDraft') continue;
        const headline = event.headlineId;
        if (event.kind === 'headlineDraft') {
            latestHeadlineByWorkflow.delete(event.workflowId);
            if (headline && headlines.has(headline)) {
                latestHeadlineByWorkflow.set(event.workflowId, headline);
                drafted.add(headline);
            }
        }
        if (headline && headlines.has(headline)) opened.add(headline);
    }
    for (const [workflow, headline] of latestHeadlineByWorkflow) {
        const postId = workflows.get(workflow);
        if (!postId) continue;
        saved.add(headline);
        if (posts.get(postId)?.published) published.add(headline);
    }
    const headlineFlow = headlineBatches.size ? {
        batches: headlineBatches.size,
        editorialBatches: [...headlineBatches.values()].filter(batch => batch.source === 'editorial').length,
        analyzed: [...headlineBatches.values()].reduce((total, batch) => total + batch.analyzed, 0),
        filtered: [...headlineBatches.values()].reduce((total, batch) => total + batch.filtered, 0),
        recommended: headlines.size, opened: opened.size, drafted: drafted.size, saved: saved.size, published: published.size,
        byRank: Array.from({ length: 5 }, (_, index) => {
            const rank = index + 1;
            const items = [...headlines.values()].filter(item => item.rank === rank);
            return { rank, recommended: items.length, opened: items.filter(item => opened.has(item.id)).length,
                drafted: items.filter(item => drafted.has(item.id)).length, published: items.filter(item => published.has(item.id)).length };
        }),
    } : undefined;

    return {
        models,
        recommendations,
        reviewedPosts,
        modelUsage,
        headlineFlow,
        usageByTask: summarize(allCalls).stages,
        posts: [...postCalls].reverse().map(([id, calls]) => ({
            id, title: posts.get(id)?.title ?? `WordPress #${id}`,
            published: posts.get(id)?.published, ...summarize(calls),
        })),
    };
}
