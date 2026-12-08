import { getDeskRuns } from './editorial-desk-store';
import type { ChatSection } from './editorial-chat-types';
import { getArticleAnalytics } from './google-analytics';
import { getEditorialMetrics } from './model-metrics';
import { wordpressService } from './wordpress';

function digest(text: string, size: number) {
    return text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, size);
}

function settled<T>(result: PromiseSettledResult<T>) {
    return result.status === 'fulfilled' ? result.value : undefined;
}

function relevant<T>(items: T[], query: string, describe: (item: T) => string, limit: number) {
    const words = new Set(query.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []);
    return items.map(item => {
        const label = describe(item).toLowerCase();
        return { item, weight: [...words].filter(word => label.includes(word)).length };
    }).sort((first, second) => second.weight - first.weight).slice(0, limit).map(entry => entry.item);
}

export async function editorialChatContext(section: ChatSection, question: string) {
    const [postResult, commentResult] = await Promise.allSettled([
        wordpressService.getEditorialPosts(), wordpressService.getEditorialComments(),
    ]);
    const posts = settled(postResult);
    const comments = settled(commentResult);
    const selected = posts?.find(post => post.id === section.postId);
    const requestedPosts = new Set(question.match(/#(\d+)/g)?.map(match => Number(match.slice(1))));
    if (section.postId) requestedPosts.add(section.postId);
    const candidates = relevant(posts ?? [], question, post => `${post.title} ${post.id}`, 8);
    const full = [...new Set([...requestedPosts, ...candidates.flatMap(post => post.id ? [post.id] : [])])].slice(0, 3);
    const analyticsRequested = /tr[aá]fico|ga4|analytics|visitas|m[eé]tricas|rendimiento/i.test(question) || section.path === '/editorial-desk';
    const [articles, analytics] = await Promise.all([
        Promise.allSettled(full.map(id => wordpressService.getPost(id))),
        analyticsRequested && posts ? getArticleAnalytics(posts).catch(() => undefined) : undefined,
    ]);
    const reports = getDeskRuns().filter(run => run.status === 'complete');
    const selectedReport = reports.find(report => report.id === section.reportId);
    const relatedReports = relevant(reports, question, report => `${report.id} ${report.startedAt} ${report.notes.map(note => note.finding).join(' ')}`, 3);
    const metrics = getEditorialMetrics();
    const scopedComments = comments && relevant(comments.items.filter(comment =>
        !selected || comment.post === selected.id || full.includes(comment.post)), question,
        comment => digest(comment.content.rendered, 500), 12);
    const recentTraffic = reports[0]?.traffic;
    return {
        section,
        clock: { now: new Date().toISOString(), timeZone: section.timeZone ?? 'UTC' },
        posts: posts && candidates.map(({ id, title, status, lang, link, date }) => ({ id, title, status, lang, link, date })),
        articles: articles.map(settled).flatMap(article => article ? [{
            id: article.id, title: article.title, content: digest(article.content, 5000), lang: article.lang, link: article.link,
        }] : []),
        comments: scopedComments?.map(comment => ({
            id: comment.id, post: comment.post, at: comment.date_gmt, text: digest(comment.content.rendered, 600),
        })),
        reports: [...new Set([selectedReport, reports[0], ...relatedReports])].flatMap(report => report ? [{
            id: report.id, at: report.startedAt, coverage: report.coverage, notes: report.notes.slice(0, 10),
            processImprovements: report.processImprovements, meeting: report.meeting,
        }] : []),
        metrics: {
            stages: metrics.usageByTask, recommendations: metrics.recommendations.slice(0, 8), headlines: metrics.headlineFlow,
            assessedPosts: metrics.reviewedPosts.filter(post => full.includes(post.id)),
            traffic: analytics?.status === 'ready' ? {
                site: analytics.site, homepage: analytics.homepage, eligibleArticles: analytics.eligibleArticles,
                articles: [...analytics.articles].filter(([id]) => full.includes(id)),
            } : { lastReport: recentTraffic, status: analytics?.status ?? (analyticsRequested ? 'unavailable' : 'not_requested') },
        },
    };
}
