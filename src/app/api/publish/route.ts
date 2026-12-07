// TODO: 004 — ../../../../docs/technicalDebt/DT-004-publicacion-multiversion.md
// TODO: 015 — ../../../../docs/technicalDebt/DT-015-contratos-de-rutas.md

import { NextResponse } from 'next/server';
import { metricPostId, postWorkflowId, recordMetric } from '@/lib/model-metrics';
import { withPublicationLock } from '@/lib/publication';
import { wordpressService } from '@/lib/wordpress';
import { profilesService } from '@/lib/profiles';
import { logsService } from '@/lib/logs';

export async function POST(req: Request) {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
        return NextResponse.json({ error: 'Invalid post body' }, { status: 400 });
    }
    try {
        const { title, content, status, postId, authorId, profileId } = body;

        if (!title || !content) {
            return NextResponse.json({ error: 'Title and content are required' }, { status: 400 });
        }

        if (status !== undefined && status !== 'draft' && status !== 'publish') {
            return NextResponse.json({ error: 'Invalid post status' }, { status: 400 });
        }
        const id = metricPostId(postId);
        if (postId && !id) return NextResponse.json({ error: 'Invalid post ID' }, { status: 400 });

        let creditedAuthor = metricPostId(authorId);
        if (profileId) {
            const writer = typeof profileId === 'string' ? await profilesService.getProfile(profileId) : undefined;
            if (!writer) return NextResponse.json({ error: 'Writer profile not found.' }, { status: 400 });
            creditedAuthor = metricPostId(writer.wordpressAuthorId);
            if (!creditedAuthor) {
                return NextResponse.json({ error: `Vincula a ${writer.name} con un usuario de WordPress en Profiles antes de guardar el artículo.` }, { status: 409 });
            }
        }

        const result = await withPublicationLock(async () => {
            const current = id ? await wordpressService.getPost(id) : undefined;
            const post = { title, content, authorId: creditedAuthor };
            if (id) {
                if (current?.status === 'future') {
                    return wordpressService.updatePost(id, { ...post, status: 'future', dateGmt: current.dateGmt });
                }
                return wordpressService.updatePost(id, { ...post, status: status || 'draft' });
            }
            return wordpressService.createPost({ ...post, status: status || 'draft' });
        });

        if (creditedAuthor && result?.authorId !== creditedAuthor) {
            return NextResponse.json({ error: `WordPress no confirmó la autoría solicitada para el artículo #${result?.id ?? id ?? 'desconocido'}.` }, { status: 502 });
        }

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
        }).catch(logError => console.error('Could not log the saved WordPress post:', logError));

        return NextResponse.json(result);
    } catch (error: any) {
        console.error('Publishing Error:', error);

        // Log the error
        await logsService.addLog({
            action: 'PUBLISH',
            title: body.title || 'Unknown Title',
            status: 'error',
            description: `Failed to publish: ${error.message}`
        }).catch(logError => console.error('Could not log publishing failure:', logError));

        return NextResponse.json({ error: error.message || 'Failed to publish post' }, { status: 500 });
    }
}
