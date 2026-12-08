import { NextResponse } from 'next/server';
import { metricPostId, postWorkflowId, recordMetric } from '@/lib/model-metrics';
import { withPublicationLock } from '@/lib/publication';
import { wordpressService } from '@/lib/wordpress';

export async function GET(req: Request) {
    const { searchParams } = new URL(req.url);
    const lang = searchParams.get('lang') || '';

    const requested = searchParams.get('postId');
    const postId = metricPostId(requested);
    if (requested !== null && !postId) return NextResponse.json({ error: 'Entrada inválida.' }, { status: 400 });

    try {
        if (postId) return NextResponse.json(await wordpressService.getEditablePost(postId));
        const posts = await wordpressService.getPosts(lang);
        return NextResponse.json(posts);
    } catch (error) {
        console.error('Could not read WordPress posts:', error);
        return NextResponse.json({ error: 'No se pudo cargar la entrada de WordPress.' }, { status: 502 });
    }
}

export async function PATCH(req: Request) {
    const body = await req.json().catch(() => null);
    if (!Number.isSafeInteger(body?.postId) || body.postId <= 0 ||
        !['es', 'en', 'fr', 'zh'].includes(body.lang)) {
        return NextResponse.json({ error: 'Invalid post ID or language' }, { status: 400 });
    }

    try {
        await wordpressService.setPostLanguage(body.postId, body.lang);
        return NextResponse.json({ lang: body.lang });
    } catch (error) {
        console.error('Failed to save post language:', error);
        return NextResponse.json({ error: 'Failed to save post language' }, { status: 502 });
    }
}


export async function PUT(req: Request) {
    const body = await req.json().catch(() => null);
    const id = metricPostId(body?.postId);
    if (!id || typeof body.title !== 'string' || !body.title.trim() || typeof body.content !== 'string' || !body.content.trim()) {
        return NextResponse.json({ error: 'Se requiere una entrada, un título y contenido.' }, { status: 400 });
    }
    try {
        const post = await withPublicationLock(() => wordpressService.updatePostContent(id, { title: body.title, content: body.content }));
        recordMetric({ kind: 'publish', workflowId: postWorkflowId(body.workflowId, id), postId: id,
            title: post.title, published: post.status === 'publish' });
        return NextResponse.json(post);
    } catch (error) {
        console.error('Could not save WordPress version:', error);
        return NextResponse.json({ error: 'No se pudo guardar la versión de WordPress.' }, { status: 502 });
    }
}
