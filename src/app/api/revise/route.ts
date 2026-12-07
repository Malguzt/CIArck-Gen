import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getGraderState } from '@/lib/grader-store';
import { learnProfileMemory } from '@/lib/profile-memory';
import { contentHash, metricPostId, postWorkflowId, recordMetric, withModelMetrics } from '@/lib/model-metrics';
import { openRouterService } from '@/lib/openrouter';
import { profilesService } from '@/lib/profiles';

export async function POST(req: Request) {
    const body = await req.json().catch(() => null);
    if (!body || typeof body.content !== 'string' || !body.content.trim() ||
        typeof body.profileId !== 'string' || !body.profileId) {
        return NextResponse.json({ error: 'Content and profileId are required.' }, { status: 400 });
    }

    try {
        const { content, validationReport, editorSuggestions, profileId, gradeId } = body;
        const profile = await profilesService.getProfile(profileId);
        if (!profile) return NextResponse.json({ error: 'Writer profile not found.' }, { status: 404 });

        const postId = metricPostId(body.postId);
        const workflowId = postWorkflowId(body.workflowId, postId);
        const scope = { workflowId, postId, revisionId: randomUUID(), model: undefined as string | undefined };
        const beforeHash = contentHash(content);
        const suggestions = { ...editorSuggestions };
        const grade = typeof gradeId === 'string' ? getGraderState().grades.get(gradeId) : undefined;
        if (gradeId && (!grade || grade.kind !== 'article' || grade.versionHash !== beforeHash ||
            !((workflowId && grade.workflowId === workflowId) || (postId && grade.postId === postId)))) {
            return NextResponse.json({ error: 'La evaluación ya no corresponde a esta versión del borrador.' }, { status: 409 });
        }
        if (grade) {
            suggestions.Grader = [
                ...grade.critical,
                ...grade.criteria.map(item => `${item.key}: ${item.evidence}. ${item.adjustment}`),
            ].join('\n');
        }

        const result = await withModelMetrics(scope, () =>
            openRouterService.reviseContent(profile, content, validationReport || {}, suggestions));
        recordMetric({
            kind: 'revision', ...scope, profileId, beforeHash, afterHash: contentHash(result.revisedContent),
            gradeId: grade?.id, reason: grade ? 'grader' : 'editorial',
        });
        if (result.newMemories?.length) await learnProfileMemory(profile.id, result.newMemories);

        return NextResponse.json({ revisedContent: result.revisedContent, revisionId: scope.revisionId, workflowId });
    } catch (error: unknown) {
        console.error('Revision API Error:', error);
        return NextResponse.json({ error: error instanceof Error ? error.message : 'Failed to process writer revision' }, { status: 500 });
    }
}
