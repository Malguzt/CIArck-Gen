// TODO: 003 — ../../docs/technicalDebt/DT-003-grupos-multilingues.md
// TODO: 009 — ../../docs/technicalDebt/DT-009-ejecucion-del-escritorio.md
// TODO: 012 — ../../docs/technicalDebt/DT-012-analitica-y-cobertura.md

import { analysisService } from './analysis';
import { getDeskRuns, saveDeskRun, type DeskNote, type DeskRun } from './editorial-desk-store';
import { getArticleAnalytics } from './google-analytics';
import { getImageFeedback } from './image-feedback';
import { changeRubric, getGraderState } from './grader-store';
import { isGraderKind, rubricCriteria } from './grader-types';
import { getEditorialMetrics, getRevisionHistory } from './model-metrics';
import { openRouterService } from './openrouter';
import type { Profile } from './types';
import { wordpressService } from './wordpress';

function digest(text: string, size: number) {
    return text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, size);
}

function counts<T>(values: T[], key: (value: T) => string) {
    const totals: Record<string, number> = Object.create(null);
    for (const item of values) {
        const group = key(item);
        totals[group] = (totals[group] ?? 0) + 1;
    }
    return totals;
}

function object(value: unknown): Record<string, unknown> {
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function text(value: unknown, max: number) {
    return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function notes(value: unknown): DeskNote[] {
    if (!Array.isArray(value)) return [];
    return value.slice(0, 15).flatMap(item => {
        const { area, finding, evidence, action } = object(item);
        if (area !== 'editorial' && area !== 'blog' && area !== 'sistema' && area !== 'imagenes') return [];
        const note: DeskNote = { area, finding: text(finding, 700), evidence: text(evidence, 700), action: text(action, 700) };
        return note.finding && note.action && note.evidence ? [note] : [];
    });
}

export async function runEditorialDesk(run: DeskRun, editor: Profile, writers: Profile[]): Promise<DeskRun> {
    const previous = getDeskRuns().find(item => item.status === 'complete' &&
        (item.editorId ? item.editorId === editor.id : item.editorName === editor.name));
    const [postResult, commentsResult] = await Promise.allSettled([
        wordpressService.getEditorialPosts(),
        wordpressService.getEditorialComments(),
    ]);
    const posts = postResult.status === 'fulfilled' ? postResult.value : [];
    const analytics = await getArticleAnalytics(posts).catch(error => {
        // Do not expose credential parsing details through logs or the report.
        console.warn('GA4 could not be read:', error instanceof Error ? error.name : 'unknown error');
        return undefined;
    });
    const images = getImageFeedback();
    const comments = commentsResult.status === 'fulfilled' ? commentsResult.value.items : [];
    const analyses = await analysisService.getAnalyses(comments.map(comment => comment.id));
    const modelMetrics = getEditorialMetrics();
    run.headlineFlow = modelMetrics.headlineFlow;
    const catalog = new Map(posts.flatMap(post => post.id ? [[post.id, post] as const] : []));
    const commentCounts = counts(comments, comment => String(comment.post));
    const grades = new Map(modelMetrics.reviewedPosts.map(post => [post.id, post]));
    const seen = new Set<number>();
    const originals = posts.filter(post => {
        if (post.status !== 'publish' || !post.id) return false;
        const id = Math.min(post.id, ...Object.values(post.translations ?? {}));
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
    });

    const traffic = [...(analytics?.articles ?? [])].map(([id, periods]) => ({ id, ...periods }));
    const changes = traffic.filter(item => item.current && (item.previous?.views ?? 0) >= 20)
        .sort((a, b) => (a.current!.views / a.previous!.views) - (b.current!.views / b.previous!.views));
    const byTraffic = [...traffic].sort((a, b) => (b.current?.views ?? 0) - (a.current?.views ?? 0));
    const trafficSample = [...new Map([...changes.slice(0, 8), ...byTraffic.slice(0, 12)].map(item => [item.id, item])).values()];
    const imageReasons = counts(images.discarded, image => image.reason ?? 'sin motivo');
    run.visuals = { generated: images.generated, discarded: images.discarded.length, reasons: imageReasons, byModel: images.byModel };
    if (analytics?.status === 'ready') {
        run.traffic = {
            matched: traffic.length,
            eligibleArticles: analytics.eligibleArticles,
            site: analytics.site,
            homepage: analytics.homepage,
            articles: trafficSample.map(item => ({ ...item, title: digest(catalog.get(item.id)?.title ?? '', 200) })),
        };
    }

    run.coverage = [
        postResult.status === 'fulfilled' ? `${posts.length} versiones en WordPress · ${originals.length} grupos publicados` :
            'No se pudo leer el catálogo de WordPress.',
        commentsResult.status === 'fulfilled' ? `${comments.length} comentarios aprobados recientes de ${commentsResult.value.total} en total` :
            'No se pudieron consultar los comentarios de WordPress.',
        `${modelMetrics.modelUsage.length} modelos registrados · ${modelMetrics.reviewedPosts.length} borradores con evaluación asociada`,
        analytics?.status === 'ready' ?
            `GA4 · ${traffic.length} de ${analytics.eligibleArticles} versiones con datos por URL · últimos 28 días completos frente a los 28 anteriores` :
            analytics?.status === 'unconfigured' ? 'GA4 no está configurado. Sin datos de tráfico.' :
                'No se pudo consultar GA4. Revisa la propiedad y los permisos de la cuenta de servicio.',
        `${images.generated} imágenes generadas registradas · ${images.discarded.length} descartes activos`,
        'Los comentarios son una muestra de participación.',
    ];

    const candidates = [...new Set([
        ...modelMetrics.reviewedPosts.toSorted((a, b) =>
            Math.min(a.editorialGrade ?? 10, a.factualGrade ?? 10) - Math.min(b.editorialGrade ?? 10, b.factualGrade ?? 10))
            .map(post => post.id),
        ...changes.slice(0, 12).map(item => item.id),
        ...images.discarded.map(image => image.postId),
        ...byTraffic.slice(0, 12).map(item => item.id),
        ...Object.entries(commentCounts).sort((a, b) => b[1] - a[1]).map(([id]) => Number(id)),
        ...originals.map(post => post.id!),
        ...posts.map(post => post.id!),
    ])].filter(id => catalog.has(id)).slice(0, 70);

    const currentWriters = writers.map(writer => ({
        profileId: writer.id, name: writer.name, role: writer.role, style: writer.style, authorId: writer.wordpressAuthorId,
    }));

    run.baseline = {
        reviewedPosts: modelMetrics.reviewedPosts.length,
        matchedArticles: traffic.length,
        discardedImages: images.discarded.length,
        articlesByAuthor: counts(originals, post => String(post.authorId ?? 'desconocido')),
    };

    const editorialWorkflow = [
        'Búsqueda de temas: feed de noticias por categorías, enriquecimiento de tendencias y contexto.',
        'Ideación: propuestas de títulos por escritor y evaluación editorial de las propuestas.',
        'Redacción: selección de perfil y modelo, generación de borradores y comparación opcional.',
        'Verificación y revisión: comprobación de afirmaciones, revisión de editores y reescritura.',
        'Preparación: traducciones revisables, imágenes, selección de portada y motivos de descarte.',
        'Publicación: autoría, aprobación manual, fecha compartida por versiones y programación en WordPress.',
        'Después de publicar: cobertura y rendimiento en GA4, comentarios, evaluación general y por idioma, encargos privados de reescritura, costos y memoria editorial.',
    ];

    const graderState = getGraderState();
    const discardedMedia = new Set(images.discarded.map(image => String(image.mediaId)));
    const latestGradeByRevision = new Map([...graderState.grades.values()].flatMap(grade =>
        grade.revisionId && grade.kind === 'article' ? [[grade.revisionId, grade] as const] : []));
    const revisions = getRevisionHistory().map(revision => {
        const prior = revision.gradeId ? graderState.grades.get(revision.gradeId) : undefined;
        const observed = latestGradeByRevision.get(revision.revisionId);
        const after = observed?.versionHash === revision.afterHash ? observed : undefined;
        const comparable = prior && after && prior.rubricVersion === after.rubricVersion && prior.model &&
            prior.model === after.model && revision.beforeHash !== revision.afterHash;
        return {
            revisionId: revision.revisionId, postId: revision.postId, reason: revision.reason,
            sourceModel: revision.sourceModel, revisionModel: revision.model, writerProfileId: revision.profileId,
            before: prior && { id: prior.id, score: prior.score, graderModel: prior.model, rubricVersion: prior.rubricVersion, critical: prior.critical },
            after: after && { id: after.id, score: after.score, graderModel: after.model, rubricVersion: after.rubricVersion, critical: after.critical },
            comparable: Boolean(comparable), delta: comparable ? after.score - prior.score : undefined,
            changed: revision.beforeHash !== revision.afterHash,
            usage: revision.usage,
        };
    });
    run.qualityProcess = {
        grades: graderState.grades.size,
        revisions: revisions.length,
        promptedByGrader: revisions.filter(revision => revision.reason === 'grader').length,
        comparable: revisions.filter(revision => revision.comparable).length,
    };
    const gradeExamples = [...graderState.grades.values()].map(grade => ({
        ...grade,
        decision: grade.decision ?? (grade.kind === 'image' && grade.reference && discardedMedia.has(grade.reference)
            ? 'needs_work' : undefined),
    })).reverse()
        .sort((a, b) => Number(Boolean(b.decision)) - Number(Boolean(a.decision))).slice(0, 24)
        .map(({ id, kind, score, critical, decision, rubricVersion, criteria, model, postId, workflowId, checks, reference, at }) => ({
            id, kind, score, critical, decision, rubricVersion, graderModel: model, postId, workflowId, checks, reference, at,
            criteria: criteria.map(item => ({ key: item.key, score: item.score, evidence: item.evidence.slice(0, 200), adjustment: item.adjustment.slice(0, 200) })),
        }));
    const overview = {
        userNotes: run.userNotes,
        coverage: run.coverage,
        editorialWorkflow,
        headlineFlow: run.headlineFlow,
        previousHeadlineFlow: previous?.headlineFlow,
        graderRubrics: graderState.rubrics,
        gradeExamples,
        qualityProcess: run.qualityProcess,
        revisionExamples: [...revisions].reverse().slice(0, 15),
        historicalModelAttemptsByTask: modelMetrics.usageByTask,
        previousProcessImprovements: previous?.processImprovements,
        versionsByStatus: counts(posts, post => post.status),
        publishedVersionsByLanguage: counts(posts.filter(post => post.status === 'publish'), post => post.lang ?? 'sin idioma'),
        publishedArticlesByAuthor: counts(originals, post => String(post.authorId ?? 'desconocido')),
        publishedArticlesByMonth: counts(originals, post => post.date?.slice(0, 7) ?? 'desconocido'),
        commentTags: counts(comments.flatMap(comment => analyses[comment.id]?.tags ?? []), value => value),
        recentCommentSample: comments.slice(0, 24).map(comment => ({
            id: comment.id, postId: comment.post, text: digest(comment.content.rendered, 450),
        })),
        visualMetrics: { ...run.visuals,
            recentDiscards: images.discarded.slice(-35).reverse(),
        },
        analytics: run.traffic,
        modelUsage: modelMetrics.modelUsage,
        modelQuality: modelMetrics.models,
        articles: candidates.map(id => {
            const post = catalog.get(id)!;
            const usage = modelMetrics.posts.find(item => item.id === id);
            const feature = images.featured.get(id);
            return {
                traffic: analytics?.articles.get(id),
                featuredMediaId: post.featured_media || undefined,
                latestRecordedCoverChange: feature?.mediaId === post.featured_media ? feature?.at : undefined,
                discardedImages: images.discarded.filter(image => image.postId === id).length,
                id, title: digest(post.title, 200), authorId: post.authorId, lang: post.lang,
                status: post.status, date: post.date, recentComments: commentCounts[id] ?? 0,
                draftReview: grades.get(id), cost: usage?.cost, unpriced: usage?.unknown,
                rewrites: usage?.stages.find(stage => stage.task === 'revision')?.calls,
            };
        }),
        writers: currentWriters,
        previousNotes: previous?.notes,
        methodToReassess: previous?.learning,
        previousBaseline: previous?.baseline,
        currentBaseline: run.baseline,
    };

    const plan = await openRouterService.thinkAsEditor(editor, `
Usa userNotes como aportes del usuario para este análisis. Atiende sus prioridades y recomendaciones al decidir qué examinar. Distingue sus observaciones e hipótesis de las métricas verificadas.
Primero identifica hallazgos y anota mejoras sobre línea editorial, blog, sistema e imágenes. Prioriza la línea editorial.
Revisa el flujo completo de editorialWorkflow y sus traspasos, desde encontrar temas hasta aprender después de publicar. Puedes proponer mejoras fuera de estas etapas, por ejemplo coordinación, costos, instrumentos o criterios de decisión. Usa las métricas por tarea como historial de intentos, no como un embudo ni como tiempos completos del equipo. Si una señal falta, identifica qué medir en vez de atribuirle una causa.
Relaciona los criterios débiles y los hallazgos críticos con las reescrituras de revisionExamples. Distingue las reescrituras iniciadas desde el grader de otras revisiones. Las evaluaciones con referencia published:version son versiones publicadas y las referencias published:group son notas independientes del conjunto. Una propuesta de reescritura de un publicado permanece privada. Usa los modelos efectivos y los intentos, costos y tiempos registrados. Una diferencia de notas solo es comparable cuando coincide el modelo evaluador y la versión de rúbrica; no equivale a causalidad. Una evaluación posterior ausente queda pendiente.
Para titulares de la sección Titulares, incluidos los derivados de noticias, distingue opciones únicas recomendadas, aperturas del editor, borradores, guardados y publicaciones confirmadas. Revisa diferencias por posición cuando haya muestra suficiente. El contador filtrado solo cubre candidatos devueltos por el modelo que la aplicación desechó; no mide su lluvia de ideas interna. Una apertura no implica preferencia ni lectura pública y la posición no demuestra causalidad.
Cuando haya señales visuales, analiza motivos de descarte y modelos con sus tamaños de muestra. Propón pruebas de portada, instrucciones visuales o mejoras de traducción del texto en imágenes.
Contrasta tráfico, tiempo de interacción y eventos clave de GA4 entre ventanas comparables por URL y versión. Usa los totales del sitio y la portada como contexto general. La portada ya está incluida en el total. Si no hay filas de artículos, cita la falta de cobertura y evita inferir su rendimiento o asignar feedback individual a partir del tráfico general. Una fila ausente significa dato no disponible. Una portada y un resultado de tráfico coincidentes no prueban causalidad. Distingue correlaciones, antigüedad y volumen de muestra de resultados de experimentos.
Decide si necesitas releer hasta cuatro artículos de la lista, por ejemplo por caída de tráfico, baja nota editorial, retrabajo o comentarios repetidos. Una ausencia de comentarios no demuestra un resultado pobre.
Devuelve {"notes":[{"area":"editorial|blog|sistema|imagenes","finding":"hallazgo","evidence":"dato o ID que lo sustenta","action":"mejora concreta"}],"readings":[{"id":123,"reason":"motivo"}]}. Puedes devolver readings vacío.`,
    overview, 'editorialDesk', ({ notes: preliminary, readings }) =>
        notes(preliminary).length > 0 && Array.isArray(readings));

    const selected = new Map<number, string>();
    for (const candidate of Array.isArray(plan.readings) ? plan.readings : []) {
        const { id, reason } = object(candidate);
        if (typeof id === 'number' && candidates.includes(id)) selected.set(id, text(reason, 400));
        if (selected.size >= 4) break;
    }
    run.status = 'reading';
    run.notes = notes(plan.notes);
    run.readings = [...selected].map(([id, reason]) => ({ id, title: catalog.get(id)!.title, reason }));
    saveDeskRun(run);

    const reread = await Promise.all(run.readings.map(async entry => {
        const post = await wordpressService.getPost(entry.id).catch(() => null);
        return {
            ...entry,
            content: post ? digest(post.content, 5500) : 'Artículo no disponible',
            comments: comments.filter(comment => comment.post === entry.id).slice(0, 12).map(comment => ({
                id: comment.id, text: digest(comment.content.rendered, 500),
            })),
        };
    }));

    const readFeedback = (value: unknown) => {
        const entries = Array.isArray(value) ? value : [];
        return new Map(entries.map(item => {
            const { profileId, feedback } = object(item);
            return [profileId, text(feedback, 1200)];
        }));
    };
    const result = await openRouterService.thinkAsEditor(editor, `
Retoma los aportes de overview.userNotes al cerrar el informe. Indica qué conclusiones o acciones se desprenden de ellos y qué queda por comprobar, cuando corresponda.
Cierra tu análisis, revisa las notas provisionales con las relecturas y conserva las mejoras visuales verificables cuando haya evidencia. Si la portada y los resultados de GA4 cambian juntos, propón una prueba en lugar de atribuir causalidad. Celebra un cierre editorial: un mensaje al equipo y una indicación personalizada para cada escritor.
Usa el profileId exacto de cada escritor. El feedback abre una conversación individual: empieza por la recomendación y omite saludos, nombres y firmas. Da un cambio accionable de redacción para su próximo borrador. Si no hay evidencia atribuible, propón un experimento explícito para su especialidad en vez de inventar desempeño.
Evalúa tus propios criterios a partir de las lecciones anteriores y la evidencia actual. Propón hasta tres ajustes a cómo priorizas, verificas o ponderas señales. Cada ajuste debe tener evidencia y una comprobación para una siguiente revisión. Revisa las hipótesis anteriores cuando exista evidencia comparable. Si falta evidencia, deja explícita la incertidumbre. No deduzcas causalidad ni des por aplicados cambios al blog.
Incluye processImprovements con hasta seis propuestas priorizadas sobre el flujo editorial, en distintas etapas cuando la evidencia lo permita. Para cada propuesta indica etapa o traspaso, prioridad (alta, media o baja), evidencia o hipótesis explícita, cambio concreto y cómo comprobar su resultado. Puedes proponer sumar, quitar o simplificar pasos. Si hubo propuestas anteriores, retómalas solo cuando haya nueva evidencia o una comprobación pendiente relevante. No afirmes que ya se aplicaron.
Puedes calibrar hasta dos rúbricas si encuentras una discrepancia recurrente con decisiones humanas registradas. Por cada ajuste indica kind, criterion, delta de +1 o -1, al menos dos gradeIds distintos del mismo tipo y versión vigente con decisión humana, y el motivo. Devuelve graderAdjustments vacío si la evidencia no alcanza. Conserva criterios y verificaciones críticas.
Devuelve {"graderAdjustments":[{"kind":"topics|article|translation|image|publishedGroup","criterion":"clave","delta":1,"gradeIds":["id","id"],"reason":"motivo basado en evidencia"}],"processImprovements":[{"stage":"etapa o traspaso","priority":"alta|media|baja","evidence":"evidencia o hipótesis","action":"cambio concreto","check":"comparación o indicador"}],"notes":[{"area":"editorial|blog|sistema|imagenes","finding":"hallazgo","evidence":"dato o ID observable","action":"mejora concreta"}],"meeting":"mensaje breve a los escritores","writers":[{"profileId":"id exacto","feedback":"orientación personalizada"}],"learning":[{"adjustment":"ajuste a mi método","evidence":"evidencia y límites","check":"qué comprobar luego"}]}. Si no hay un ajuste justificado, devuelve learning vacío.`,
    { overview, preliminaryNotes: run.notes, reread }, 'editorialDesk', response => {
        const feedback = readFeedback(response.writers);
        return Boolean(text(response.meeting, 2500)) && notes(response.notes).length > 0 &&
            writers.every(writer => Boolean(feedback.get(writer.id)));
    });

    const feedback = readFeedback(result.writers);
    const meeting = text(result.meeting, 2500);
    const finalNotes = notes(result.notes);
    const learning = (Array.isArray(result.learning) ? result.learning : []).slice(0, 3).flatMap(value => {
        const entry = object(value);
        const adjustment = text(entry.adjustment, 450), evidence = text(entry.evidence, 450), check = text(entry.check, 450);
        return adjustment && evidence && check ? [{ adjustment, evidence, check }] : [];
    });
    const processImprovements = (Array.isArray(result.processImprovements) ? result.processImprovements : []).slice(0, 6)
        .flatMap((value): NonNullable<DeskRun['processImprovements']> => {
            const entry = object(value);
            const stage = text(entry.stage, 100), action = text(entry.action, 550);
            const evidence = text(entry.evidence, 550), check = text(entry.check, 450);
            if (!stage || !action || !evidence || !check ||
                (entry.priority !== 'alta' && entry.priority !== 'media' && entry.priority !== 'baja')) return [];
            return [{ stage, action, evidence, check, priority: entry.priority }];
        });
    const priority = { alta: 0, media: 1, baja: 2 };
    processImprovements.sort((first, second) => priority[first.priority] - priority[second.priority]);
    const graderAdjustments: NonNullable<DeskRun['graderAdjustments']> = [];
    for (const value of (Array.isArray(result.graderAdjustments) ? result.graderAdjustments : [])) {
        if (graderAdjustments.length >= 2) break;
        const { kind, criterion, delta, gradeIds, reason } = object(value);
        if (!isGraderKind(kind) || typeof criterion !== 'string' || !Object.hasOwn(rubricCriteria[kind], criterion) ||
            (delta !== 1 && delta !== -1) || !Array.isArray(gradeIds) || typeof reason !== 'string' || !reason.trim()) continue;
        const current = graderState.rubrics[kind];
        const valid = new Set(gradeExamples.filter(grade => grade.kind === kind && grade.decision &&
            grade.rubricVersion === current.version && gradeIds.includes(grade.id)).map(grade => grade.id));
        if (valid.size < 2) continue;
        const before = current.weights[criterion];
        const after = before + delta;
        const saved = changeRubric(kind, current.version, { ...current.weights, [criterion]: after }, editor.name, reason);
        if (saved) graderAdjustments.push({ kind, criterion, before, after, reason: saved.reason ?? '' });
    }
    return {
        ...run, status: 'complete', notes: finalNotes, meeting, learning, processImprovements, graderAdjustments,
        writers: writers.map(writer => ({ profileId: writer.id, name: writer.name, feedback: feedback.get(writer.id)! })),
    };
}
