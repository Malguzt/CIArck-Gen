import { NextResponse } from 'next/server';
import { getWritingModelResults } from '@/lib/model-metrics';
import { catalogModelFor, estimatedModelPrice, getModelCatalog, resolveModels, supportsTask } from '@/lib/model-policy';

import { minimumWritingSamples } from '@/lib/writing-model-ranking';

export const dynamic = 'force-dynamic';

export async function GET() {
    try {
        const catalog = await getModelCatalog();
        const results = getWritingModelResults();
        const preferredIds = await resolveModels('writing', undefined, catalog, results);
        const byId = new Map(catalog.map(model => [model.id, model]));
        const models = catalog.filter(model => supportsTask(model, 'writing'));
        for (const id of preferredIds) {
            if (byId.has(id)) continue;
            const variant = catalogModelFor(id, byId);
            if (variant) models.push(variant);
        }

        const eligible = new Map(results.filter(result => result.samples >= minimumWritingSamples).map(result => [result.id, result]));
        return NextResponse.json({
            models: models.map(model => ({ ...model, free: estimatedModelPrice(model, 'writing') === 0 })),
            recommendations: preferredIds.flatMap(id => {
                const result = eligible.get(id);
                return result ? [result] : [];
            }),
            preferredIds,
        });
    } catch (error) {
        console.error('Failed to load OpenRouter model catalog:', error);
        return NextResponse.json({ error: 'Failed to load model catalog' }, { status: 502 });
    }
}
