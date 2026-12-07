import { NextResponse } from 'next/server';
import { metricPostId } from '@/lib/model-metrics';
import { describePublishedArticle, evaluatePublishedArticle, publishedScoreIndex, readPublishedArticles } from '@/lib/published-quality';
import { createRewriteOrders, PublishedRequestError, rewriteProfiles, runRewriteOrder, summarizeRewriteOrder } from '@/lib/published-rewrites';
import { readRewriteOrders } from '@/lib/published-store';

export const dynamic = 'force-dynamic';

function failed(error: unknown) {
    if (error instanceof PublishedRequestError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('Published workspace operation failed:', error);
    return NextResponse.json({ error: 'No se pudo completar la operación. Puedes reintentar.' }, { status: 502 });
}

export async function GET() {
    try {
        const [articles, { editors, writers }] = await Promise.all([readPublishedArticles(), rewriteProfiles()]);
        const scores = publishedScoreIndex();
        return NextResponse.json({
            groups: articles.map(article => describePublishedArticle(article, scores)),
            editors: editors.map(({ id, name }) => ({ id, name })),
            writers: writers.map(({ id, name, wordpressAuthorId }) => ({ id, name, wordpressAuthorId })),
            orders: [...readRewriteOrders().values()].reverse().map(summarizeRewriteOrder),
        });
    } catch (error) {
        return failed(error);
    }
}

export async function POST(request: Request) {
    try {
        const body = await request.json().catch(() => null);
        const groupId = metricPostId(body?.groupId);
        if (body?.action === 'evaluate' && groupId) {
            const versionId = metricPostId(body.versionId);
            if (body.versionId !== undefined && !versionId) throw new PublishedRequestError('Versión inválida.', 400);
            const article = (await readPublishedArticles()).find(item => item.id === groupId);
            if (!article) throw new PublishedRequestError('El grupo publicado ya no está disponible.', 404);
            let issue;
            try {
                issue = await evaluatePublishedArticle(article, versionId);
            } catch (error) {
                console.error('Published grader failed:', error);
                issue = 'La evaluación falló. Puedes reintentar.';
            }
            return NextResponse.json({ group: describePublishedArticle(article, publishedScoreIndex()), issue });
        }

        if (body?.action === 'assign' && groupId && typeof body.editorId === 'string' && Array.isArray(body.assignments)) {
            const assignments = new Map<number, string>();
            for (const item of body.assignments) {
                const id = metricPostId(item?.postId);
                if (!id || typeof item.writerId !== 'string' || assignments.has(id)) {
                    throw new PublishedRequestError('Selección de escritores inválida.', 400);
                }
                assignments.set(id, item.writerId);
            }
            if (assignments.size) return NextResponse.json({ orders: await createRewriteOrders(groupId, body.editorId, assignments) });
        }

        if (typeof body?.orderId === 'string' && ['open', 'rewrite', 'cancel'].includes(body.action)) {
            const order = await runRewriteOrder(body.orderId, body.action);
            return NextResponse.json({ order, summary: summarizeRewriteOrder(order) });
        }
        throw new PublishedRequestError('Operación inválida.', 400);
    } catch (error) {
        return failed(error);
    }
}
