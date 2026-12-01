import { NextResponse } from 'next/server';
import { metricPostId } from '@/lib/model-metrics';
import { profilesService } from '@/lib/profiles';
import { withPublicationLock } from '@/lib/publication';
import { wordpressService } from '@/lib/wordpress';

export async function GET() {
    try {
        return NextResponse.json({ authors: await wordpressService.getAuthors() });
    } catch (error) {
        console.error('Could not list WordPress authors:', error);
        return NextResponse.json({ error: 'WordPress no permitió consultar los autores.' }, { status: 502 });
    }
}

export async function PATCH(req: Request) {
    const body = await req.json().catch(() => null);
    const postId = metricPostId(body?.postId);
    if (!postId || typeof body.profileId !== 'string') {
        return NextResponse.json({ error: 'Selecciona un artículo y un escritor.' }, { status: 400 });
    }
    const writer = await profilesService.getProfile(body.profileId);
    const authorId = metricPostId(writer?.wordpressAuthorId);
    if (!authorId) return NextResponse.json({ error: 'El escritor aún no tiene un usuario de WordPress vinculado.' }, { status: 409 });
    try {
        const post = await withPublicationLock(() => wordpressService.setPostAuthor(postId, authorId));
        if (post.authorId !== authorId) throw new Error('Author was not updated.');
        return NextResponse.json({ authorId: post.authorId });
    } catch (error) {
        console.error('Could not change WordPress author:', error);
        return NextResponse.json({ error: 'WordPress no confirmó el cambio de autor.' }, { status: 502 });
    }
}
