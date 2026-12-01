import { NextResponse } from 'next/server';
import { metricPostId, postWorkflowId, recordMetric } from '@/lib/model-metrics';
import { withPublicationLock } from '@/lib/publication';
import { wordpressService } from '@/lib/wordpress';
import { logsService } from '@/lib/logs';

export async function POST(req: Request) {
    try {
        const body = await req.json();
        const { title, content, status, postId, authorId } = body;

        if (!title || !content) {
            return NextResponse.json({ error: 'Title and content are required' }, { status: 400 });
        }

        if (status !== undefined && status !== 'draft' && status !== 'publish') {
            return NextResponse.json({ error: 'Invalid post status' }, { status: 400 });
        }
        const id = metricPostId(postId);
        if (postId && !id) return NextResponse.json({ error: 'Invalid post ID' }, { status: 400 });

        const result = await withPublicationLock(async () => {
            const current = id ? await wordpressService.getPost(id) : undefined;
            const post = { title, content, authorId: metricPostId(authorId) };
            if (id) {
                if (current?.status === 'future') {
                    return wordpressService.updatePost(id, { ...post, status: 'future', dateGmt: current.dateGmt });
                }
                return wordpressService.updatePost(id, { ...post, status: status || 'draft' });
            }
            return wordpressService.createPost({ ...post, status: status || 'draft' });
        });

        if (result?.id) {
            recordMetric({
                kind: 'publish', workflowId: postWorkflowId(body.workflowId, metricPostId(body.postId)), postId: result.id, title,
                published: result.status === 'publish',
            });
        }

        // Log the activity
        await logsService.addLog({
            action: result?.status === 'publish' ? 'PUBLISH' : 'DRAFT',
            title: title,
            status: 'success',
            description: `Successfully ${result?.status === 'publish' ? 'published' : result?.status === 'future' ? 'updated scheduled' : 'saved draft'} ${postId ? 'existing post' : 'new post'} in WordPress.`
        });

        return NextResponse.json(result);
    } catch (error: any) {
        console.error('Publishing Error:', error);

        // Log the error
        const body = await req.json().catch(() => ({ title: 'Unknown' }));
        await logsService.addLog({
            action: 'PUBLISH',
            title: body.title || 'Unknown Title',
            status: 'error',
            description: `Failed to publish: ${error.message}`
        });

        return NextResponse.json({ error: error.message || 'Failed to publish post' }, { status: 500 });
    }
}
