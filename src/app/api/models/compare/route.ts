import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { headlineId, getWorkflowCost, recordDraft, recordGrade, recordMetric, recordVerification, withModelMetrics } from '@/lib/model-metrics';
import { getModelCatalog, supportsTask } from '@/lib/model-policy';
import { openRouterService } from '@/lib/openrouter';
import { profilesService } from '@/lib/profiles';
import type { ModelComparisonResult } from '@/lib/types';
import { writerPrompt } from '@/lib/writer-prompt';

export async function POST(req: Request) {
    const body = await req.json().catch(() => null);
    const { topic, context, profileId, models } = body ?? {};
    if (typeof topic !== 'string' || !topic.trim() || !Array.isArray(models) ||
        models.length !== 2 || models[0] === models[1] || models.some(model => typeof model !== 'string')) {
        return NextResponse.json({ error: 'Enter a topic and select two distinct models.' }, { status: 400 });
    }

    try {
        const [catalog, profiles] = await Promise.all([getModelCatalog(), profilesService.getProfiles()]);
        const available = new Set(catalog.filter(model => supportsTask(model, 'writing')).map(model => model.id));
        if (models.some(model => !available.has(model))) {
            return NextResponse.json({ error: 'Both models must support drafting and be available in OpenRouter.' }, { status: 400 });
        }

        const editor = profiles.find(profile => profile.role.toLowerCase().includes('editor'));
        if (!editor) {
            return NextResponse.json({ error: 'Create an Editor profile to grade both drafts.' }, { status: 400 });
        }
        const writer = profiles.find(profile => profile.id === profileId);
        const systemPrompt = writer ? writerPrompt(writer) : undefined;
        const workflowIds: [string, string] = [randomUUID(), randomUUID()];
        recordMetric({ kind: 'comparison', workflowIds });
        const results = await Promise.all(models.map(async (requestedModel: string, index: number): Promise<ModelComparisonResult> => {
            const workflowId = workflowIds[index];
            try {
                return await withModelMetrics({ workflowId }, async () => {
                    const { title, content } = await openRouterService.generateBlogPost(topic, requestedModel, systemPrompt,
                        typeof context === 'string' ? context : undefined, true);
                    if (!content) throw new Error('The model returned an empty draft.');
                    const model = recordDraft(workflowId, content);
                    const headline = headlineId(body.headlineId);
                    if (headline) recordMetric({ kind: 'headlineDraft', headlineId: headline, workflowId });
                    const report = await openRouterService.validateContent(content);
                    recordVerification(workflowId, content, report);
                    const { grade, suggestions } = await openRouterService.editContent(editor, content, report);
                    if (grade !== undefined) recordGrade(workflowId, content, `editor:${editor.id}`, grade);
                    const { cost, unknown } = getWorkflowCost(workflowId);
                    return { workflowId, writerProfileId: writer?.id, requestedModel, model, title, content, report,
                        editorName: editor.name, grade, suggestions, cost, unknown };
                });
            } catch (error) {
                const { cost, unknown } = getWorkflowCost(workflowId);
                return { requestedModel, error: error instanceof Error ? error.message : 'Comparison failed.', cost, unknown };
            }
        }));
        return NextResponse.json({ results });
    } catch (error) {
        console.error('Model comparison failed:', error);
        return NextResponse.json({ error: 'Failed to start model comparison.' }, { status: 502 });
    }
}
