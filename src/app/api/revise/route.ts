import { NextResponse } from 'next/server';
import { metricPostId, withModelMetrics, postWorkflowId } from '@/lib/model-metrics';
import { openRouterService } from '@/lib/openrouter';
import { profilesService } from '@/lib/profiles';

export async function POST(req: Request) {
    try {
        const body = await req.json();
        const { content, validationReport, editorSuggestions, profileId } = body;

        if (!content || !profileId) {
            return NextResponse.json({ error: 'Content and profileId are required.' }, { status: 400 });
        }

        const profileObj = await profilesService.getProfile(profileId);
        
        if (!profileObj) {
            return NextResponse.json({ error: 'Writer profile not found.' }, { status: 404 });
        }

        const result = await withModelMetrics({ workflowId: postWorkflowId(body.workflowId, metricPostId(body.postId)), postId: metricPostId(body.postId) },
            () => openRouterService.reviseContent(profileObj, content, validationReport || {}, editorSuggestions || {}));

        // Memory Management: Save any requested new memories for the Writer
        if (result.newMemories && Array.isArray(result.newMemories) && result.newMemories.length > 0) {
            profileObj.memories = [...(profileObj.memories || []), ...result.newMemories];
            await profilesService.saveProfile(profileObj);
        }

        return NextResponse.json({ revisedContent: result.revisedContent });
    } catch (error: any) {
        console.error('Revision API Error:', error);
        return NextResponse.json({ error: error.message || 'Failed to process writer revision' }, { status: 500 });
    }
}
