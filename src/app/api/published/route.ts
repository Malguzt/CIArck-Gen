import { NextResponse } from 'next/server';
import { metricPostId } from '@/lib/model-metrics';
import { describePublishedArticle, publishedScoreIndex, readPublishedArticles } from '@/lib/published-quality';
import { createRewriteOrders, PublishedRequestError, rewriteProfiles, runRewriteOrder, summarizeRewriteOrder } from '@/lib/published-rewrites';
import { getGraderState } from '@/lib/grader-store';
import { enqueuePublishedEvaluations, startPublishedEvaluationWorker } from '@/lib/published-evaluation-queue';
import { readEvaluationQueue } from '@/lib/published-evaluation-store';
import type { EvaluationTarget } from '@/lib/published-types';
import { readRewriteOrders } from '@/lib/published-store';

export const dynamic = 'force-dynamic';

function failed(error: unknown) {
    if (error instanceof PublishedRequestError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('Published workspace operation failed:', error);
    return NextResponse.json({ error: 'No se pudo completar la operación. Puedes reintentar.' }, { status: 502 });
}

function parseTargets(values: unknown): EvaluationTarget[] {
    if (!Array.isArray(values) || !values.length) throw new PublishedRequestError('Elige al menos una evaluación.', 400);
    return values.map((item: { groupId?: unknown; versionId?: unknown } | null) => {
        const groupId = metricPostId(item?.groupId);
        const versionId = metricPostId(item?.versionId);
        if (!groupId || (item?.versionId !== undefined && !versionId)) {
            throw new PublishedRequestError('La selección incluye una versión inválida.', 400);
        }
        return { groupId, versionId };
    });
}

export async function GET(request: Request) {
    try {
        const query = new URL(request.url).searchParams;
        const { revision, jobs } = readEvaluationQueue();
        startPublishedEvaluationWorker();
        if (query.has('evaluations')) {
            if (query.get('after') === String(revision)) return NextResponse.json(null);
            const { grades } = getGraderState();
            return NextResponse.json({ revision, jobs, grades: jobs.flatMap(job => {
                const grade = job.gradeId && grades.get(job.gradeId);
                return grade ? [grade] : [];
            }) });
        }
        const [articles, { editors, writers }] = await Promise.all([readPublishedArticles(), rewriteProfiles()]);
        const scores = publishedScoreIndex();
        return NextResponse.json({
            groups: articles.map(article => describePublishedArticle(article, scores)),
            evaluations: { revision, jobs },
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
        if (body?.action === 'evaluate' || body?.action === 'retryEvaluations') {
            return NextResponse.json(enqueuePublishedEvaluations(parseTargets(body.targets), body.action === 'retryEvaluations'), { status: 202 });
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
