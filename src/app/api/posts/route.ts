import { NextResponse } from 'next/server';
import { wordpressService } from '@/lib/wordpress';

export async function GET(req: Request) {
    const { searchParams } = new URL(req.url);
    const lang = searchParams.get('lang') || '';

    try {
        const posts = await wordpressService.getPosts(lang);
        return NextResponse.json(posts);
    } catch (error) {
        return NextResponse.json({ error: 'Failed to fetch posts' }, { status: 500 });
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
