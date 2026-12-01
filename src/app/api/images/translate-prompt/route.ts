import { NextResponse } from 'next/server';
import { metricPostId, withModelMetrics } from '@/lib/model-metrics';
import { openRouterService } from '@/lib/openrouter';

export async function POST(req: Request) {
    try {
        const { description, targetLanguage, postId } = await req.json();

        if (!description || !targetLanguage) {
            return NextResponse.json({ error: 'description and targetLanguage are required' }, { status: 400 });
        }

        const translatedPrompt = await withModelMetrics({ postId: metricPostId(postId) },
            () => openRouterService.translateImagePrompt(description, targetLanguage));
        return NextResponse.json({ translatedPrompt });
    } catch (error) {
        return NextResponse.json({ error: 'Failed to translate prompt' }, { status: 500 });
    }
}
