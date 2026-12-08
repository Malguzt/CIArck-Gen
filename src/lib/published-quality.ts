// TODO: 003 — ../../docs/technicalDebt/DT-003-grupos-multilingues.md

import { gradeArtifact } from './artifact-grader';
import { getGraderState } from './grader-store';
import type { ArtifactGrade, GradeInput } from './grader-types';
import { contentHash, recordedTranslationSources } from './model-metrics';
import type { PublishedGroup, PublishedScore } from './published-types';
import type { BlogPost } from './types';
import { wordpressService } from './wordpress';

type Version = BlogPost & { id: number };

export interface PublishedArticle {
    id: number;
    versions: Version[];
    original?: Version;
}

export async function readPublishedArticles(): Promise<PublishedArticle[]> {
    const posts = new Map((await wordpressService.getPublishedVersions()).flatMap(post =>
        post.id && post.status === 'publish' ? [[post.id, { ...post, id: post.id }] as const] : []));
    const sources = recordedTranslationSources();
    const links = new Map([...posts.keys()].map(id => [id, new Set<number>()]));
    for (const post of posts.values()) {
        for (const target of Object.values(post.translations ?? {})) {
            if (!links.has(target)) continue;
            links.get(post.id)?.add(target);
            links.get(target)?.add(post.id);
        }
    }

    const visited = new Set<number>();
    const articles: PublishedArticle[] = [];
    for (const id of posts.keys()) {
        if (visited.has(id)) continue;
        const pending = [id];
        visited.add(id);
        for (const current of pending) {
            for (const target of links.get(current) ?? []) {
                if (visited.has(target)) continue;
                visited.add(target);
                pending.push(target);
            }
        }
        const versions = pending.sort((a, b) => a - b).map(postId => posts.get(postId)!);
        const group = new Set(pending);
        const original = versions.find(candidate => versions.every(version => {
            let current = version.id;
            const seen = new Set<number>();
            while (current !== candidate.id && group.has(current) && !seen.has(current)) {
                seen.add(current);
                current = sources.get(current) ?? 0;
            }
            return current === candidate.id;
        }));
        articles.push({ id: versions[0].id, versions, original });
    }
    return articles;
}

export function versionText(post: Version) {
    return { language: post.lang, title: post.title, content: post.content };
}

function versionInput(article: PublishedArticle, post: Version): GradeInput {
    const original = article.original;
    const referenceText = original && original.id !== post.id && original.content.trim() ? versionText(original) : undefined;
    const artifact = JSON.stringify(versionText(post));
    const source = referenceText && JSON.stringify(referenceText);
    return {
        kind: 'article', artifact, source, postId: post.id, reference: `published:version:${post.id}`,
        versionHash: contentHash(JSON.stringify([artifact, source])),
        brief: 'Evalúa la calidad de la versión publicada en su propio idioma. Usa la promesa del título como objetivo editorial. Si hay una versión original de referencia, señala omisiones y cambios de sentido con evidencia.',
    };
}

function overallInput(article: PublishedArticle): GradeInput {
    const artifact = JSON.stringify(article.versions.map(post => ({ id: post.id, ...versionText(post) })));
    return {
        kind: 'publishedGroup', artifact, postId: article.id, reference: `published:group:${article.id}`,
        versionHash: contentHash(artifact), singlePublishedVersion: article.versions.length === 1,
        brief: 'Evalúa el conjunto publicado como un solo artículo. Juzga la promesa, el valor y la evidencia con el contenido disponible. Si hay varias versiones, contrasta coherencia de hechos y mensaje entre idiomas. Usa únicamente los criterios provistos.',
    };
}

export function publishedScoreIndex(state = getGraderState()) {
    const history = new Map<string, ArtifactGrade[]>();
    for (const grade of state.grades.values()) {
        if (!grade.reference?.startsWith('published:')) continue;
        const grades = history.get(grade.reference) ?? [];
        grades.unshift(grade);
        history.set(grade.reference, grades);
    }
    return (input: GradeInput): PublishedScore => {
        const previous = (input.reference && history.get(input.reference) || []).filter(grade =>
            grade.kind === input.kind && grade.postId === input.postId);
        const current = previous.find(grade => grade.versionHash === input.versionHash &&
            grade.rubricVersion === state.rubrics[input.kind].version);
        return current ? { grade: current } : previous.length ? { grade: previous[0], stale: true } : {};
    };
}

export function describePublishedArticle(article: PublishedArticle, score: ReturnType<typeof publishedScoreIndex>): PublishedGroup {
    return {
        id: article.id, title: (article.original ?? article.versions[0]).title,
        versions: article.versions.map(post => ({
            id: post.id, title: post.title, language: post.lang, authorId: post.authorId, link: post.link,
            available: Boolean(post.content.trim()), score: score(versionInput(article, post)),
        })),
        overall: score(overallInput(article)),
    };
}

export async function evaluatePublishedArticle(article: PublishedArticle, versionId?: number): Promise<{ grade?: ArtifactGrade; issue?: string }> {
    const versions = versionId === undefined ? article.versions : article.versions.filter(post => post.id === versionId);
    if (!versions.length) return { issue: 'La versión ya no pertenece al artículo publicado.' };
    const missing = versions.filter(post => !post.content.trim());
    if (missing.length) return { issue: `Contenido publicado no disponible para ${missing.map(post => post.lang ?? `#${post.id}`).join(', ')}.` };
    const input = versionId === undefined ? overallInput(article) : versionInput(article, versions[0]);
    const score = publishedScoreIndex()(input);
    return { grade: score.grade && !score.stale ? score.grade : await gradeArtifact(input) };
}
