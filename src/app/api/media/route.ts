// TODO: 002 — ../../../../docs/technicalDebt/DT-002-galeria-y-flujos-visuales.md
// TODO: 015 — ../../../../docs/technicalDebt/DT-015-contratos-de-rutas.md

import { NextResponse } from 'next/server';
import { getGraderState } from '@/lib/grader-store';
import { discardReasons, getImageFeedback, recordImageEvent, type DiscardReason } from '@/lib/image-feedback';
import { metricPostId } from '@/lib/model-metrics';
import { withPublicationLock } from '@/lib/publication';
import { wordpressService } from '@/lib/wordpress';

export async function GET(req: Request) {
    const { searchParams } = new URL(req.url);
    const postId = metricPostId(searchParams.get('postId'));

    if (!postId) {
        return NextResponse.json({ error: 'postId is required' }, { status: 400 });
    }

    try {
        const media = await wordpressService.getPostMedia(postId);
        const discarded = getImageFeedback().discarded.filter(event => event.postId === postId);
        const ids = new Set(media.map(item => String(item.id)));
        const gradesByMedia = new Map([...getGraderState().grades.values()]
            .filter(grade => grade.kind === 'image' && grade.reference && ids.has(grade.reference))
            .map(grade => [grade.reference, grade]));
        return NextResponse.json({ media, discarded, grades: [...gradesByMedia.values()] });
    } catch (error) {
        return NextResponse.json({ error: 'Failed to fetch media' }, { status: 500 });
    }
}

export async function POST(req: Request) {
    try {
        const { base64Data, fileName, postId, generated, model } = await req.json();

        if (!base64Data || !fileName) {
            return NextResponse.json({ error: 'base64Data and fileName are required' }, { status: 400 });
        }

        const parent = metricPostId(postId);
        if (postId && !parent) return NextResponse.json({ error: 'Invalid post ID.' }, { status: 400 });
        const media = await wordpressService.uploadMedia(base64Data, fileName, parent);
        
        if (!media) {
            return NextResponse.json({ error: 'Failed to upload media' }, { status: 500 });
        }

        if (generated === true && parent) {
            try {
                recordImageEvent({ action: 'generated', postId: parent, mediaId: media.id,
                    model: typeof model === 'string' ? model.slice(0, 120) : undefined });
            } catch (error) {
                console.error('Image uploaded but metrics could not be recorded:', error);
            }
        }
        return NextResponse.json({ media });
    } catch (error) {
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}

export async function PUT(req: Request) {
    try {
        const body = await req.json();
        const postId = metricPostId(body.postId);
        const mediaId = metricPostId(body.mediaId);

        if (!postId || !mediaId) {
            return NextResponse.json({ error: 'postId and mediaId are required' }, { status: 400 });
        }

        return await withPublicationLock(async () => {
            if (getImageFeedback().discarded.some(event => event.mediaId === mediaId && event.postId === postId)) {
                return NextResponse.json({ error: 'Restore this image before setting it as featured.' }, { status: 409 });
            }
            const ok = await wordpressService.setFeaturedImage(postId, mediaId);
            if (!ok) {
                return NextResponse.json({ error: 'Failed to set featured image' }, { status: 500 });
            }

            try {
                recordImageEvent({ action: 'featured', postId, mediaId });
            } catch (error) {
                console.error('Featured image saved but metrics could not be recorded:', error);
            }
            return NextResponse.json({ ok: true });
        });
    } catch (error) {
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}


export async function PATCH(req: Request) {
    const body = await req.json().catch(() => null);
    const postId = metricPostId(body?.postId);
    const mediaId = metricPostId(body?.mediaId);
    const reason = body?.reason;
    const action = body?.action;
    if (!postId || !mediaId || (action !== 'discarded' && action !== 'restored') ||
        (reason !== undefined && !discardReasons.includes(reason))) {
        return NextResponse.json({ error: 'Invalid image feedback.' }, { status: 400 });
    }
    try {
        return await withPublicationLock(async () => {
            const media = await wordpressService.getPostMedia(postId);
            if (!media.some(item => item.id === mediaId)) return NextResponse.json({ error: 'Image not found on this post.' }, { status: 404 });
            if (action === 'discarded') {
                const post = await wordpressService.getPost(postId);
                if (post.featured_media === mediaId) {
                    return NextResponse.json({ error: 'Choose another featured image before discarding this one.' }, { status: 409 });
                }
            }
            recordImageEvent(action === 'discarded' ?
                { action, postId, mediaId, reason: reason as DiscardReason | undefined } : { action, postId, mediaId });
            return NextResponse.json({ ok: true });
        });
    } catch (error) {
        console.error('Could not save image feedback:', error);
        return NextResponse.json({ error: 'Could not save image feedback.' }, { status: 502 });
    }
}
