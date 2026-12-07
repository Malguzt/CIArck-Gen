import { NextResponse } from 'next/server';
import { headlineId, recordMetric } from '@/lib/model-metrics';

export async function POST(request: Request) {
    const body = await request.json().catch(() => null);
    const id = headlineId(body?.headlineId);
    if (!id) return NextResponse.json({ error: 'Identificador de titular inválido.' }, { status: 400 });
    recordMetric({ kind: 'headlineOpened', headlineId: id });
    return new NextResponse(null, { status: 204 });
}
