import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getDeskRuns } from '@/lib/editorial-desk-store';
import { recordMetric, trendHeadlineId } from '@/lib/model-metrics';
import { newsService } from '@/lib/news';
import { openRouterService } from '@/lib/openrouter';
import { dayInTimeZone } from '@/lib/publication';
import { profilesService } from '@/lib/profiles';
import { wordpressService } from '@/lib/wordpress';

function readText(value: unknown, max: number) {
    return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

const selectionLimit = 6;

function freePublicationDays(today: string, occupied: Set<string>): string[] {
    const date = new Date(`${today}T12:00:00Z`);
    const days: string[] = [];
    while (days.length < selectionLimit) {
        date.setUTCDate(date.getUTCDate() + 1);
        const day = date.toISOString().slice(0, 10);
        if (!occupied.has(day)) days.push(day);
    }
    return days;
}

type Headline = { title: string; angle: string; reason: string; sources: string[]; score: number; publicationDay?: string };

function readHeadlines(raw: unknown, labels: Map<string, string>): { headlines: Headline[]; received: number } {
    const items = (raw as { headlines?: unknown })?.headlines;
    if (!Array.isArray(items)) throw new Error('La editora devolvió una respuesta inválida.');
    const headlines = items.flatMap((candidate): Headline[] => {
        if (!candidate || typeof candidate !== 'object') return [];
        const item = candidate as Record<string, unknown>;
        const title = readText(item.title, 250), angle = readText(item.angle, 650), reason = readText(item.reason, 500);
        const sources = Array.isArray(item.sources) ? [...new Set(item.sources
            .filter((id): id is string => typeof id === 'string' && labels.has(id)))].slice(0, 4) : [];
        if (!title || !angle || !reason || !sources.length ||
            typeof item.score !== 'number' || !Number.isFinite(item.score) || item.score < 7 || item.score > 10) return [];
        return [{ title, angle, reason, sources, score: item.score, publicationDay: readText(item.publicationDay, 10) }];
    });
    return { headlines, received: items.length };
}

function assignDays(headlines: Headline[], days: string[]) {
    const seen = new Set<string>();
    const distinct = [...headlines].sort((a, b) => b.score - a.score).filter(item => {
        const key = item.title.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
    }).slice(0, days.length);
    const available = new Set(days);
    const assigned = distinct.map(item => ({
        ...item,
        publicationDay: item.publicationDay && available.delete(item.publicationDay) ? item.publicationDay : undefined,
    }));
    const remaining = [...available];
    return assigned.map(item => ({ ...item, publicationDay: item.publicationDay ?? remaining.shift()! }));
}

export async function POST(request: Request) {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Solicitud inválida.' }, { status: 400 });
    const focus = readText(body.focus, 600);
    const timeZone = readText(body.timeZone, 100) || 'UTC';
    let today: string;
    try {
        today = dayInTimeZone(new Date(), timeZone);
    } catch {
        return NextResponse.json({ error: 'Zona horaria inválida.' }, { status: 400 });
    }
    try {
        const editors = (await profilesService.getProfiles()).filter(profile => /editor/i.test(profile.role));
        const editor = body.editorId ? editors.find(profile => profile.id === body.editorId) : editors[0];
        if (!editor) return NextResponse.json({ error: 'Selecciona un perfil de editora.' }, { status: 400 });

        const [news, wordpress, readers] = await Promise.allSettled([
            newsService.getTrends(), wordpressService.getEditorialPosts(), wordpressService.getEditorialComments(),
        ]);
        const posts = wordpress.status === 'fulfilled' ? wordpress.value : [];
        const scheduled = posts.flatMap(({ title, dateGmt, lang, status }) => {
            if (status !== 'future' || !dateGmt) return [];
            const date = new Date(dateGmt);
            return Number.isFinite(date.getTime()) ? [{ title, publicationDay: dayInTimeZone(date, timeZone), lang }] : [];
        });
        const days = freePublicationDays(today, new Set(scheduled.map(item => item.publicationDay)));
        const archive = posts.filter(post => post.status === 'publish').slice(0, 35)
            .map(({ id, title, lang, date }) => ({ id, title, lang, date }));
        const report = getDeskRuns().find(run => run.status === 'complete' &&
            (run.editorId ? run.editorId === editor.id : run.editorName === editor.name));
        const evidence = [
            ...(news.status === 'fulfilled' ? news.value.slice(0, 20).map((trend, index) => ({
                id: `noticia-${index + 1}`, label: trend.title,
                detail: { source: trend.source, date: trend.pubDate, context: trend.context, category: trend.category },
            })) : []),
            ...(wordpress.status === 'fulfilled' ? [{
                id: 'archivo', label: 'Archivo de WordPress', detail: archive,
            }, {
                id: 'calendario', label: 'Calendario de publicaciones', detail: scheduled.slice(0, 20),
            }] : []),
            ...(readers.status === 'fulfilled' && readers.value.items.length ? [{
                id: 'comentarios', label: 'Comentarios aprobados', detail: readers.value.items.slice(0, 12)
                    .map(item => ({ article: item.post, text: item.content.rendered.replace(/<[^>]*>/g, ' ').slice(0, 500) })),
            }] : []),
            ...(report ? [{
                id: 'escritorio', label: 'Último análisis del escritorio', detail: {
                    notes: report.notes.filter(note => note.area !== 'sistema').slice(0, 8),
                    coverage: report.coverage,
                    traffic: report.traffic?.articles.slice(0, 8),
                },
            }] : []),
        ];
        const instructions = `
Propón exactamente un titular distinto por cada fecha en publicationDays para un blog de viajes, trabajo remoto e internacionalización.
Usa solo las fechas dadas; ya se descontaron las publicaciones futuras que se pudieron consultar.
Adapta las ideas al foco si se indicó. Puedes combinar noticias, vacíos del archivo, preguntas de lectores y aprendizajes editoriales; usa ideas evergreen para completar días que no requieren actualidad.
Evita promesas sin sustento y variaciones del mismo ángulo. Si una oportunidad es una hipótesis, dilo. Devuelve candidatos de al menos 7/10 con referencias reales.
Formato JSON: {"headlines":[{"publicationDay":"YYYY-MM-DD","title":"titular","score":8,"angle":"qué ofrecerá","reason":"por qué vale la pena","sources":["id"]}]}.`;
        const labels = new Map(evidence.map(source => [source.id, source.label]));
        const context = { focus, today, timeZone, evidence, calendarAvailable: wordpress.status === 'fulfilled' };
        const first = readHeadlines(await openRouterService.thinkAsEditor(editor, instructions,
            { ...context, publicationDays: days }, 'headlineDesk'), labels);
        let drafts = assignDays(first.headlines, days);
        let received = first.received;
        if (drafts.length < days.length && evidence.length) {
            try {
                const assignedDays = new Set(drafts.map(item => item.publicationDay));
                const extra = readHeadlines(await openRouterService.thinkAsEditor(editor, instructions,
                    { ...context, publicationDays: days.filter(day => !assignedDays.has(day)),
                        alreadyChosen: drafts.map(({ title, angle }) => ({ title, angle })) }, 'headlineDesk'), labels);
                received += extra.received;
                drafts = assignDays([...drafts, ...extra.headlines], days);
            } catch (error) {
                console.warn('Could not complete the editorial headline calendar:', error);
            }
        }
        const chosen = drafts.map(item => {
            const sources = item.sources.map(id => labels.get(id)!);
            const id = trendHeadlineId('editorial-headlines', item.title);
            const context = [item.angle, ...sources.map(source => `Señal editorial: ${source}`)].join('\n');
            return { ...item, id, sources, context };
        });
        recordMetric({ kind: 'headlineBatch', batchId: randomUUID(), analyzed: 0,
            filtered: received - chosen.length, source: 'editorial',
            headlines: chosen.map((item, index) => ({ id: item.id, rank: index + 1, score: item.score })) });
        return NextResponse.json({
            headlines: chosen, timeZone, targetDays: days.length, calendarAvailable: wordpress.status === 'fulfilled',
            archive: archive.map(item => item.title),
        });
    } catch (error) {
        console.error('Could not generate editorial headlines:', error);
        return NextResponse.json({ error: 'La editora no pudo completar la selección de titulares.' }, { status: 502 });
    }
}
