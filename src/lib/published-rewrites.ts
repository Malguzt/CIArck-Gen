import { randomUUID } from 'node:crypto';
import { getGraderState } from './grader-store';
import { contentHash, recordMetric, withModelMetrics } from './model-metrics';
import { openRouterService } from './openrouter';
import { profilesService } from './profiles';
import { describePublishedArticle, publishedScoreIndex, readPublishedArticles } from './published-quality';
import { readRewriteOrders, saveRewriteOrders } from './published-store';
import type { RewriteOrder, RewriteOrderSummary } from './published-types';

export class PublishedRequestError extends Error {
    constructor(message: string, readonly status = 409) {
        super(message);
    }
}

export function summarizeRewriteOrder(order: RewriteOrder): RewriteOrderSummary {
    const { id, postId, title, language, editorId, writerId, gradeId, overallGradeId, createdAt, cancelled } = order;
    const status = cancelled ? 'cancelled' : order.proposal ? 'proposal' : order.feedback ? 'feedback' : 'pending';
    return { id, postId, title, language, editorId, writerId, gradeId, overallGradeId, createdAt, cancelled, status };
}

export async function rewriteProfiles() {
    const profiles = await profilesService.getProfiles();
    return {
        editors: profiles.filter(profile => /editor/i.test(profile.role)),
        writers: profiles.filter(profile => !/editor/i.test(profile.role)),
    };
}

export async function createRewriteOrders(groupId: number, editorId: string, assignments: Map<number, string>) {
    const [{ editors, writers }, articles] = await Promise.all([rewriteProfiles(), readPublishedArticles()]);
    const editor = editors.find(profile => profile.id === editorId);
    const article = articles.find(item => item.id === groupId);
    if (!editor || !article) throw new PublishedRequestError('El artículo publicado o la editora ya no están disponibles.', 404);

    const review = describePublishedArticle(article, publishedScoreIndex());
    if (!review.overall.grade || review.overall.stale) throw new PublishedRequestError('Primero actualiza la evaluación general.');
    const overallGradeId = review.overall.grade.id;
    const existing = [...readRewriteOrders().values()];
    const orders = [...assignments].map(([postId, writerId]): RewriteOrder => {
        const version = review.versions.find(post => post.id === postId);
        const writer = writers.find(profile => profile.id === writerId);
        if (!version?.language || !writer) throw new PublishedRequestError('Cada versión necesita un idioma y un escritor válidos.', 400);
        if (!version.score.grade || version.score.stale) throw new PublishedRequestError('Primero actualiza la evaluación de la versión.');
        if (existing.some(order => order.postId === postId && !order.cancelled && !order.proposal)) {
            throw new PublishedRequestError('Ya hay un encargo activo para esta versión.');
        }
        const original = article.versions.find(post => post.id === postId)!;
        return {
            id: randomUUID(), postId, title: version.title, language: version.language, editorId, writerId,
            gradeId: version.score.grade.id, overallGradeId, createdAt: new Date().toISOString(),
            original: { title: original.title, content: original.content },
        };
    });
    saveRewriteOrders(orders);
    return orders.map(summarizeRewriteOrder);
}

function findOrder(id: string): RewriteOrder {
    const order = readRewriteOrders().get(id);
    if (!order) throw new PublishedRequestError('Encargo no encontrado.', 404);
    return order;
}

async function requireCurrentOrder(order: RewriteOrder) {
    const articles = await readPublishedArticles();
    const article = articles.find(item => item.versions.some(post => post.id === order.postId));
    const review = article && describePublishedArticle(article, publishedScoreIndex());
    const version = review?.versions.find(post => post.id === order.postId);
    if (!version || version.score.stale || review?.overall.stale ||
        version.score.grade?.id !== order.gradeId || review?.overall.grade?.id !== order.overallGradeId) {
        throw new PublishedRequestError('El texto, el conjunto o la rúbrica cambiaron. Reevalúa y crea un encargo nuevo.');
    }
}

const running = new Map<string, Promise<RewriteOrder>>();

export function runRewriteOrder(id: string, action: 'open' | 'rewrite' | 'cancel'): Promise<RewriteOrder> {
    const active = running.get(id);
    if (active) throw new PublishedRequestError('El encargo ya está procesando una acción.');
    const pending = updateRewriteOrder(id, action).finally(() => running.delete(id));
    running.set(id, pending);
    return pending;
}

async function updateRewriteOrder(id: string, action: 'open' | 'rewrite' | 'cancel'): Promise<RewriteOrder> {
    const order = findOrder(id);
    if (action === 'cancel') {
        if (order.proposal) throw new PublishedRequestError('El encargo ya tiene una propuesta.');
        order.cancelled = true;
        saveRewriteOrders([order]);
        return order;
    }
    if (order.cancelled || (action === 'open' && order.feedback) || order.proposal) return order;

    await requireCurrentOrder(order);
    if (action === 'open') {
        const { editors } = await rewriteProfiles();
        const editor = editors.find(profile => profile.id === order.editorId);
        if (!editor) throw new PublishedRequestError('El perfil de la editora ya no está disponible.');
        const { grades } = getGraderState();
        const result = await withModelMetrics({ postId: order.postId }, () => openRouterService.thinkAsEditor(editor,
            'Redacta feedback nuevo, específico y accionable para la reescritura de esta versión publicada. Prioriza qué corregir y qué conservar. Usa ambas evaluaciones como evidencia, sin copiar sus notas ni inventar fuentes. Devuelve {"feedback":"orientación editorial en texto plano"}.',
            { language: order.language, original: order.original, versionGrade: grades.get(order.gradeId), overallGrade: grades.get(order.overallGradeId) },
            'editorialDesk', ({ feedback }) => typeof feedback === 'string' && Boolean(feedback.trim()) && feedback.length <= 6000));
        order.feedback = (result.feedback as string).trim();
        saveRewriteOrders([order]);
        return order;
    }

    if (!order.feedback) throw new PublishedRequestError('Abre el encargo para obtener el feedback de la editora.');
    const { writers } = await rewriteProfiles();
    const writer = writers.find(profile => profile.id === order.writerId);
    if (!writer) throw new PublishedRequestError('El perfil del escritor ya no está disponible.');
    const scope = { postId: order.postId, revisionId: order.id, model: undefined as string | undefined };
    const feedback = order.feedback;
    const result = await withModelMetrics(scope, () => openRouterService.rewritePublishedVersion(
        writer, { ...order.original, language: order.language }, feedback));
    order.proposal = { title: (result.title as string).trim(), content: (result.content as string).trim() };
    saveRewriteOrders([order]);
    recordMetric({
        kind: 'revision', ...scope, profileId: order.writerId, reason: 'grader', gradeId: order.gradeId,
        beforeHash: contentHash(JSON.stringify(order.original)),
        afterHash: contentHash(JSON.stringify(order.proposal)),
    });
    return order;
}
