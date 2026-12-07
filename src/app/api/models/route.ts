import { NextResponse } from 'next/server';
import { getEditorialMetrics } from '@/lib/model-metrics';
import { estimatedModelPrice, getModelCatalog, resolveModels, supportsTask } from '@/lib/model-policy';

export const dynamic = 'force-dynamic';

export async function GET() {
    try {
        const catalog = await getModelCatalog();
        const models = catalog.filter(model => supportsTask(model, 'writing')).map(model => ({
            ...model, free: estimatedModelPrice(model, 'writing') === 0,
        }));
        const available = new Set(models.map(model => model.id));
        const { recommendations } = getEditorialMetrics();
        const ranked = recommendations.filter(model => available.has(model.id));

        return NextResponse.json({
            models,
            recommendations: ranked,
            preferredIds: (await resolveModels('writing', undefined, catalog)).filter(id => available.has(id)),
        });
    } catch (error) {
        console.error('Failed to load OpenRouter model catalog:', error);
        return NextResponse.json({ error: 'Failed to load model catalog' }, { status: 502 });
    }
}
