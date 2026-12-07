// TODO: 015 — ../../../../docs/technicalDebt/DT-015-contratos-de-rutas.md

import { learnProfileMemory } from '@/lib/profile-memory';
import { NextResponse } from 'next/server';
import { headlineId, recordMetric, recordDraft, withModelMetrics, workflowId } from '@/lib/model-metrics';
import { writerPrompt } from '@/lib/writer-prompt';
import { openRouterService } from '@/lib/openrouter';
import { profilesService } from '@/lib/profiles';

export async function POST(req: Request) {
    try {
        const body = await req.json();
        const { topic, model, profileId, context } = body;

        if (!topic) {
            return NextResponse.json({ error: 'Topic is required' }, { status: 400 });
        }

        let systemPrompt: string | undefined;
        let profileObj: any = null;

        if (profileId) {
            const profile = await profilesService.getProfile(profileId);
            if (profile) {
                profileObj = profile;
                systemPrompt = writerPrompt(profile);
            }
        }

        const id = workflowId(body.workflowId);
        const result = await withModelMetrics({ workflowId: id }, async () => {
            const draft = await openRouterService.generateBlogPost(topic, typeof model === 'string' ? model : undefined, systemPrompt, context);
            recordDraft(id, draft.content);
            const headline = headlineId(body.headlineId);
            if (id && draft.content?.trim()) recordMetric({ kind: 'headlineDraft', headlineId: headline, workflowId: id });
            return draft;
        });

        // Memory Management: Save any requested new memories
        if (profileObj && result.newMemories && Array.isArray(result.newMemories) && result.newMemories.length > 0) {
            await learnProfileMemory(profileObj.id, result.newMemories);
        }

        return NextResponse.json(result);
    } catch (error: any) {
        console.error('Generation Error:', error);
        return NextResponse.json({ error: error.message || 'Failed to generate content' }, { status: 500 });
    }
}
