import { getWritingModelResults, type ModelTask } from './model-metrics';
import { rankWritingModels, type WritingModelResult } from './writing-model-ranking';

const POLICIES = {
    grading: ['openai/gpt-4o-mini', 'openai/gpt-4o'],
    imageGrading: ['openai/gpt-4o-mini', 'openai/gpt-4o'],
    headlineDesk: ['openai/gpt-4o-mini', 'openai/gpt-4o'],
    writing: ['openai/gpt-4o', 'openai/gpt-4o-mini'],
    memoryCondensation: ['openai/gpt-4o-mini', 'openai/gpt-4o'],
    editorialDesk: ['openai/gpt-4o', 'openai/gpt-4o-mini'],
    editorialDialogue: ['openai/gpt-4o-mini', 'openai/gpt-4o'],
    chatDecision: ['openai/gpt-4o-mini', 'openai/gpt-4o'],
    chatReply: ['openai/gpt-4o', 'openai/gpt-4o-mini'],
    chatResearch: ['openai/gpt-4o', 'openai/gpt-4o-mini'],
    chatLearning: ['openai/gpt-4o-mini', 'openai/gpt-4o'],
    editorialReflection: ['openai/gpt-4o-mini', 'openai/gpt-4o'],
    scheduling: ['perplexity/sonar-pro', 'perplexity/sonar'],
    translation: ['openai/gpt-4o', 'openai/gpt-4o-mini'],
    verification: ['perplexity/sonar-pro', 'perplexity/sonar'],
    editing: ['openai/gpt-4o', 'openai/gpt-4o-mini'],
    revision: ['openai/gpt-4o', 'openai/gpt-4o-mini'],
    moderation: ['arcee-ai/trinity-large-preview:free', 'openai/gpt-4o-mini'],
    titles: ['openai/gpt-3.5-turbo', 'openai/gpt-4o-mini'],
    titleScoring: ['openai/gpt-4o', 'openai/gpt-4o-mini'],
    trendResearch: ['perplexity/sonar-pro', 'perplexity/sonar'],
    trendAnalysis: ['openai/gpt-4o', 'openai/gpt-4o-mini'],
    imageDescription: ['openai/gpt-4o-mini', 'openai/gpt-4o'],
    imagePrompt: ['openai/gpt-4o-mini', 'openai/gpt-4o'],
    imagePromptTranslation: ['openai/gpt-4o-mini', 'openai/gpt-4o'],
    image: ['google/gemini-2.5-flash-image-preview:free', 'google/gemini-2.5-flash-image:nitro',
        'google/gemini-2.5-flash-image-preview', 'google/gemini-2.5-flash-image', 'black-forest-labs/flux.2-flex'],
} satisfies Record<ModelTask, string[]>;

export interface CatalogModel {
    id: string;
    name: string;
    supported_parameters?: string[];
    architecture: {
        input_modalities: string[];
        output_modalities: string[];
    };
    pricing?: { prompt?: string; completion?: string; request?: string; image?: string; output_image?: string };
}

const CATALOG_TTL_MS = 60 * 60 * 1000;
let catalogCache: { models: CatalogModel[]; expiresAt: number } | undefined;
let catalogRequest: Promise<CatalogModel[]> | undefined;

export function getModelCatalog(): Promise<CatalogModel[]> {
    if (catalogCache && catalogCache.expiresAt > Date.now()) return Promise.resolve(catalogCache.models);
    if (catalogRequest) return catalogRequest;
    catalogRequest = (async () => {
        const key = process.env.OPENROUTER_API_KEY;
        const response = await fetch('https://openrouter.ai/api/v1/models?output_modalities=all&endpoints=/api/v1/chat/completions', {
            headers: key ? { Authorization: `Bearer ${key}` } : {},
            next: { revalidate: 3600 },
            signal: AbortSignal.timeout(5000),
        });
        if (!response.ok) throw new Error(`Model catalog returned HTTP ${response.status}`);
        const { data } = await response.json();
        if (!Array.isArray(data) || data.length === 0) throw new Error('Model catalog is empty');
        catalogCache = { models: data, expiresAt: Date.now() + CATALOG_TTL_MS };
        return data;
    })().finally(() => { catalogRequest = undefined; });
    return catalogRequest;
}

export function configuredModels(task: ModelTask, requested?: string): string[] {
    const envName = task.replace(/[A-Z]/g, letter => `_${letter}`).toUpperCase();
    const configured = process.env[`OPENROUTER_${envName}_MODELS`]?.split(',').map(id => id.trim()).filter(Boolean);
    const imageOverride = task === 'image' ? process.env.OPENROUTER_IMAGE_MODEL : undefined;
    return [...new Set([requested, imageOverride, ...(configured?.length ? configured : POLICIES[task])]
        .filter((id): id is string => Boolean(id)))];
}

export function supportsTask(model: CatalogModel, task: ModelTask): boolean {
    const inputs = model.architecture?.input_modalities ?? [];
    const outputs = model.architecture?.output_modalities ?? [];
    if (!inputs.includes('text')) return false;
    if (task === 'image') return outputs.includes('image');
    if (!outputs.includes('text')) return false;
    if (task === 'imageDescription' || task === 'imageGrading') return inputs.includes('image') && model.id !== 'openrouter/auto';
    if (task === 'verification' || task === 'trendResearch' || task === 'scheduling') {
        return model.id.startsWith('perplexity/sonar') || model.id.endsWith(':online');
    }
    return true;
}

function listedRate(value: string | undefined): number {
    if (typeof value !== 'string' || !value.trim()) return Infinity;
    const rate = Number(value);
    return Number.isFinite(rate) && rate >= 0 ? rate : Infinity;
}

export function estimatedModelPrice(model: CatalogModel, task: ModelTask): number {
    if (model.id.endsWith(':free')) return 0;
    if (model.id.startsWith('openrouter/')) return Infinity;
    const { prompt, completion, request, image, output_image } = model.pricing ?? {};
    const perRequest = request === undefined ? 0 : listedRate(request);
    if (task === 'image') {
        const imageRate = listedRate(output_image ?? image);
        return imageRate + perRequest + (prompt === undefined ? 0 : listedRate(prompt) * 1000);
    }
    const imageInput = task === 'imageDescription' || task === 'imageGrading';
    const imageRate = imageInput && image !== undefined ? listedRate(image) : 0;
    return perRequest + listedRate(prompt) * 1000 + listedRate(completion) * 1000 + imageRate;
}

export function catalogModelFor(id: string, models: ReadonlyMap<string, CatalogModel>): CatalogModel | undefined {
    const base = models.get(id) ?? models.get(id.replace(/:(nitro|floor|online)$/, ''));
    return base && { ...base, id };
}

export async function resolveModels(task: ModelTask, requested?: string, models?: CatalogModel[] | null,
    writingResults?: WritingModelResult[]): Promise<string[]> {
    const configured = configuredModels(task);
    const catalog = models === undefined ? await getModelCatalog().catch(() => null) : models;
    if (!catalog) return configuredModels(task, requested);

    const byId = new Map(catalog.map(model => [model.id, model]));
    const eligible = (id: string) => {
        const model = catalogModelFor(id, byId);
        return Boolean(model && supportsTask(model, task));
    };
    const historical = task === 'writing'
        ? rankWritingModels((writingResults ?? getWritingModelResults()).filter(model => eligible(model.id)))
            .map(model => model.id)
        : [];
    const ordered = [
        ...(requested && eligible(requested) ? [requested] : []),
        ...historical,
        ...configured.filter(eligible),
    ];
    return [...new Set(ordered)];
}
