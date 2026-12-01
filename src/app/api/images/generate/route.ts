import { NextResponse } from 'next/server';
import { metricPostId, withModelMetrics } from '@/lib/model-metrics';
import { openRouterService } from '@/lib/openrouter';

export async function POST(req: Request) {
    try {
        const { prompt, model, postId } = await req.json();

        if (!prompt) {
            return NextResponse.json({ error: 'prompt is required' }, { status: 400 });
        }

        const scope: { postId?: number; model?: string } = { postId: metricPostId(postId) };
        const imageUrl = await withModelMetrics(scope,
            () => openRouterService.generateImage(prompt, typeof model === 'string' ? model : undefined));
        return NextResponse.json({ imageUrl, model: scope.model });
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to generate image';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}
