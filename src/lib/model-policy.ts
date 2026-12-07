// TODO: 006 — ../../docs/technicalDebt/DT-006-adaptador-openrouter.md

import type { ModelTask } from './model-metrics';

const POLICIES = {
    grading: ['openai/gpt-4o-mini', 'openai/gpt-4o'],
    imageGrading: ['openai/gpt-4o-mini', 'openai/gpt-4o'],
    writing: ['openai/gpt-3.5-turbo', 'openrouter/auto', 'openai/gpt-4o-mini'],
    memoryCondensation: ['openai/gpt-4o-mini', 'openai/gpt-4o'],
    editorialDesk: ['openai/gpt-4o', 'openai/gpt-4o-mini'],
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
    architecture: {
        input_modalities: string[];
        output_modalities: string[];
    };
    pricing: { prompt: string; completion: string };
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

export async function resolveModels(task: ModelTask, requested?: string, models?: CatalogModel[] | null): Promise<string[]> {
    const candidates = configuredModels(task, requested);
    const catalog = models === undefined ? await getModelCatalog().catch(() => null) : models;
    if (!catalog) return candidates;
    return candidates.filter(id => {
        const model = catalog.find(item => item.id === id) ?? catalog.find(item => item.id === id.replace(/:(nitro|floor|online)$/, ''));
        return model && supportsTask({ ...model, id }, task);
    });
}
