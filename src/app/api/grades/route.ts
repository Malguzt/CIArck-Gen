import { NextResponse } from 'next/server';
import { gradeArtifact } from '@/lib/artifact-grader';
import { isGraderKind } from '@/lib/grader-types';
import { changeRubric, getGraderState, recordGradeDecision } from '@/lib/grader-store';
import { contentHash, metricPostId, workflowId } from '@/lib/model-metrics';

export function GET() {
    return NextResponse.json({ rubrics: getGraderState().rubrics });
}

export async function POST(req: Request) {
    const body = await req.json().catch(() => null);
    if (!isGraderKind(body?.kind) || body.kind === 'publishedGroup' || typeof body.artifact !== 'string' || !body.artifact.trim()) {
        return NextResponse.json({ error: 'Resultado de evaluación inválido.' }, { status: 400 });
    }
    try {
        let imageUrl: string | undefined;
        if (body.kind === 'image') {
            const url = new URL(body.imageUrl);
            const site = new URL(process.env.WORDPRESS_URL ?? '');
            if (url.origin !== site.origin || url.username || url.password || !['http:', 'https:'].includes(url.protocol)) {
                return NextResponse.json({ error: 'La imagen debe estar alojada en el WordPress conectado.' }, { status: 400 });
            }
            imageUrl = url.href;
        }
        const dimensions = body.dimensions;
        const grade = await gradeArtifact({
            kind: body.kind, artifact: body.artifact.slice(0, 60000),
            brief: typeof body.brief === 'string' ? body.brief.slice(0, 12000) : undefined,
            comparison: body.comparison === true ? true : undefined,
            source: typeof body.source === 'string' ? body.source.slice(0, 60000) : undefined,
            reference: typeof body.reference === 'string' ? body.reference.slice(0, 160) : undefined,
            workflowId: workflowId(body.workflowId), postId: metricPostId(body.postId), imageUrl,
            revisionId: workflowId(body.revisionId),
            versionHash: body.kind === 'article' && body.comparison !== true ? contentHash(body.artifact) : undefined,
            dimensions: dimensions && Number.isFinite(dimensions.width) && Number.isFinite(dimensions.height)
                ? { width: dimensions.width, height: dimensions.height } : undefined,
        });
        return NextResponse.json({ grade });
    } catch (error) {
        console.error('Quality grader failed:', error);
        return NextResponse.json({ error: 'No se pudo evaluar el resultado.' }, { status: 502 });
    }
}

export async function PATCH(req: Request) {
    const body = await req.json().catch(() => null);
    if (typeof body?.id === 'string' && (body.decision === 'accepted' || body.decision === 'needs_work')) {
        if (!recordGradeDecision(body.id, body.decision)) return NextResponse.json({ error: 'Evaluación no encontrada.' }, { status: 404 });
        return NextResponse.json({ ok: true });
    }
    if (!isGraderKind(body?.kind) || !Number.isSafeInteger(body.version) || !body.weights ||
        typeof body.weights !== 'object' || typeof body.reason !== 'string') {
        return NextResponse.json({ error: 'Ajuste de rúbrica inválido.' }, { status: 400 });
    }
    const rubric = changeRubric(body.kind, body.version, body.weights, 'humano', body.reason);
    return rubric ? NextResponse.json({ rubric }) :
        NextResponse.json({ error: 'Los pesos no cambiaron, están fuera de rango o la rúbrica se actualizó. Recarga y vuelve a intentar.' }, { status: 409 });
}
