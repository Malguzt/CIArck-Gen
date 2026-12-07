// TODO: 009 — ../../../../docs/technicalDebt/DT-009-ejecucion-del-escritorio.md

import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { runEditorialDesk } from '@/lib/editorial-desk';
import { getDeskRuns, saveDeskRun, type DeskRun } from '@/lib/editorial-desk-store';
import { learnProfileMemory } from '@/lib/profile-memory';
import { profilesService } from '@/lib/profiles';

let activeRun: string | undefined;

export function GET() {
    return NextResponse.json({ runs: getDeskRuns().slice(0, 10), activeRun });
}

export async function POST(req: Request) {
    const body = await req.json().catch(() => null);
    const profiles = await profilesService.getProfiles();
    const editor = profiles.find(profile => /editor/i.test(profile.role) && profile.id === body?.editorId);
    const writers = profiles.filter(profile => !/editor/i.test(profile.role));
    if (!editor || !writers.length) {
        return NextResponse.json({ error: 'Se necesita un perfil de editora y al menos un escritor.' }, { status: 400 });
    }
    if (activeRun) return NextResponse.json({ error: 'Ya hay un análisis en curso.' }, { status: 409 });

    const run: DeskRun = {
        id: randomUUID(), editorId: editor.id, editorName: editor.name, startedAt: new Date().toISOString(), status: 'gathering', notes: [],
    };
    activeRun = run.id;
    try {
        saveDeskRun(run);
        const complete = await runEditorialDesk(run, editor, writers);
        saveDeskRun(complete);
        await learnProfileMemory(editor.id, (complete.learning ?? []).map(lesson =>
            `Método editorial: ${lesson.adjustment} Evidencia: ${lesson.evidence} Próxima comprobación: ${lesson.check}`), true);
        return NextResponse.json({ run: complete });
    } catch (error) {
        console.error('Editorial desk analysis failed:', error);
        const failed: DeskRun = {
            ...run, status: 'failed',
            error: run.notes.length ? 'El cierre falló. Las notas preliminares siguen disponibles.' : 'El análisis falló antes de guardar las primeras notas.',
        };
        try {
            saveDeskRun(failed);
        } catch (saveError) {
            console.error('Could not save failed editorial run:', saveError);
        }
        return NextResponse.json({ error: failed.error, run: failed }, { status: 502 });
    } finally {
        activeRun = undefined;
    }
}
