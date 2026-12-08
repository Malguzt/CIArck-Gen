import type { ModelMetricEvent, ModelTask } from './model-metrics';

export interface WritingModelResult {
    id: string;
    samples: number;
    quality: number;
    averageCost: number | null;
}

export const minimumWritingSamples = 3;
const equivalence = 0.5;
const costTasks = new Set<ModelTask>(['writing', 'verification', 'editing', 'revision']);

function mean(values: number[]) {
    return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function rankWritingModels(models: WritingModelResult[]): WritingModelResult[] {
    const ordered = models.filter(model => model.samples >= minimumWritingSamples)
        .sort((first, second) => second.quality - first.quality || first.id.localeCompare(second.id));
    const ranked: WritingModelResult[] = [];
    for (let start = 0; start < ordered.length;) {
        let end = start + 1;
        while (end < ordered.length && ordered[start].quality - ordered[end].quality <= equivalence + Number.EPSILON * 10) end++;

        for (let next = start; next < end;) {
            if (ordered[next].averageCost === null) {
                ranked.push(ordered[next++]);
                continue;
            }
            let pricedEnd = next + 1;
            while (pricedEnd < end && ordered[pricedEnd].averageCost !== null) pricedEnd++;
            // Unknown prices stay in quality order and do not act as zero-cost estimates.
            ranked.push(...ordered.slice(next, pricedEnd).sort((first, second) =>
                first.averageCost! - second.averageCost! || second.quality - first.quality || first.id.localeCompare(second.id)));
            next = pricedEnd;
        }
        start = end;
    }
    return ranked;
}

type Draft = Extract<ModelMetricEvent, { kind: 'draft' }>;
type Grade = Extract<ModelMetricEvent, { kind: 'grade' }>;
type Sample = { quality: number; cost: number | null };

interface Workflow {
    drafts: Draft[];
    grades: Map<string, Grade>;
    costs: (number | undefined)[];
}

function sampleWorkflow(workflow: Workflow, alternative?: Workflow): { id: string; sample: Sample } | undefined {
    const draft = workflow.drafts.at(-1);
    if (!draft || workflow.drafts.some(previous => previous.model !== draft.model)) return;
    const grades = [...workflow.grades.values()].filter(grade => grade.hash === draft.hash);
    const editorial = grades.filter(grade => grade.grader !== 'verification');
    if (!editorial.length) return;
    const factual = grades.find(grade => grade.grader === 'verification');
    const editorScore = mean(editorial.map(grade => grade.score));
    const quality = factual ? editorScore * 0.7 + factual.score * 0.3 : editorScore;
    const costs = [...workflow.costs, ...(alternative?.costs ?? [])];
    const cost = workflow.costs.length && costs.every((value): value is number =>
        typeof value === 'number' && Number.isFinite(value) && value >= 0)
        ? costs.reduce((total, value) => total + value, 0) : null;
    return { id: draft.model, sample: { quality, cost } };
}

export function projectWritingModels(events: readonly ModelMetricEvent[]): WritingModelResult[] {
    const workflows = new Map<string, Workflow>();
    const comparisons = new Map<string, string>();
    const published = new Set<number>();
    const samples = new Map<string, Sample[]>();
    const workflowFor = (id: string) => {
        const existing = workflows.get(id);
        if (existing) return existing;
        const workflow: Workflow = { drafts: [], grades: new Map(), costs: [] };
        workflows.set(id, workflow);
        return workflow;
    };

    for (const event of events) {
        switch (event.kind) {
            case 'draft':
                workflowFor(event.workflowId).drafts.push(event);
                break;
            case 'grade':
                workflowFor(event.workflowId).grades.set(`${event.hash}:${event.grader}`, event);
                break;
            case 'call':
                if (event.workflowId && costTasks.has(event.task)) workflowFor(event.workflowId).costs.push(event.cost);
                break;
            case 'comparison': {
                const [first, second] = event.workflowIds;
                comparisons.set(first, second);
                comparisons.set(second, first);
                break;
            }
            case 'publish': {
                if (!event.published || published.has(event.postId)) break;
                published.add(event.postId);
                if (!event.workflowId) break;
                const workflow = workflows.get(event.workflowId);
                if (!workflow) break;
                const otherId = comparisons.get(event.workflowId);
                const result = sampleWorkflow(workflow, otherId ? workflows.get(otherId) : undefined);
                if (!result) break;
                const entries = samples.get(result.id) ?? [];
                entries.push(result.sample);
                samples.set(result.id, entries);
                break;
            }
        }
    }

    return [...samples].map(([id, entries]) => {
        const costs = entries.map(entry => entry.cost);
        return {
            id, samples: entries.length, quality: mean(entries.map(entry => entry.quality)),
            averageCost: costs.every((cost): cost is number => cost !== null) ? mean(costs) : null,
        };
    });
}
