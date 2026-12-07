// TODO: 004 — ../../../../docs/technicalDebt/DT-004-publicacion-multiversion.md

import { NextResponse } from 'next/server';
import { metricPostId, postWorkflowId, recordMetric, withModelMetrics } from '@/lib/model-metrics';
import { openRouterService } from '@/lib/openrouter';
import { profilesService } from '@/lib/profiles';
import { dayInTimeZone, getPublicationGroup, parsePublicationDate, samePublicationDate, withPublicationLock } from '@/lib/publication';
import type { BlogPost } from '@/lib/types';
import { wordpressService } from '@/lib/wordpress';

const statusError = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function GET(req: Request) {
    const postId = metricPostId(new URL(req.url).searchParams.get('postId'));
    if (!postId) return statusError('Invalid post ID.', 400);
    try {
        return NextResponse.json({ posts: await getPublicationGroup(postId) });
    } catch (error) {
        console.error('Failed to read publication group:', error);
        return statusError('Could not load all linked versions from WordPress.', 502);
    }
}

export async function POST(req: Request) {
    const body = await req.json().catch(() => null);
    const postId = metricPostId(body?.postId);
    if (!postId) return statusError('Invalid post ID.', 400);

    try {
        if (body.action === 'suggest') {
            if (typeof body.timeZone !== 'string') return statusError('A time zone is required.', 400);
            let today: string;
            try {
                today = dayInTimeZone(new Date(), body.timeZone);
            } catch {
                return statusError('Invalid time zone.', 400);
            }

            const [group, calendar, profiles] = await Promise.all([
                getPublicationGroup(postId), wordpressService.getPosts('', true), profilesService.getProfiles(),
            ]);
            const editor = profiles.find(profile => profile.id === body.editorId && /editor/i.test(profile.role));
            if (!editor) return statusError('Select an editorial profile.', 400);
            const article = group[0];
            const groupIds = new Set(group.map(post => post.id));
            const authorIds = new Set(group.map(post => post.authorId).filter(Boolean));
            const seen = new Set<number>();
            const entries = calendar.flatMap(post => {
                if (!post.id || !post.dateGmt || (post.status !== 'publish' && post.status !== 'future')) return [];
                const id = Math.min(post.id, ...Object.values(post.translations ?? {}));
                if (groupIds.has(post.id) || groupIds.has(id) || seen.has(id)) return [];
                seen.add(id);
                const sameAuthor = calendar.some(version => version.id !== undefined &&
                    (version.id === post.id || Object.values(post.translations ?? {}).includes(version.id)) &&
                    authorIds.has(version.authorId));
                return [{ title: post.title, day: dayInTimeZone(new Date(post.dateGmt), body.timeZone),
                    status: post.status, sameAuthor }];
            });
            const suggestion = await withModelMetrics({ postId: article.id }, () =>
                openRouterService.suggestPublication(editor, article, today, body.timeZone, entries));
            return NextResponse.json({ suggestion });
        }

        if (body.action !== 'save') return statusError('Invalid publication action.', 400);
        const date = parsePublicationDate(body.date);
        if (!date) return statusError('Enter a valid publication date and time.', 400);

        return await withPublicationLock(async () => {
            const group = await getPublicationGroup(postId);
            const ahead = Date.parse(date) - Date.now();
            if (ahead >= 0 && ahead < 120000) {
                return statusError('Choose a time at least two minutes in the future.', 400);
            }
            if (ahead < 0 && group[0].status !== 'publish') {
                return statusError('Choose a future date for an article that has yet to be published.', 400);
            }
            if (group.some(post => post.status === 'private')) {
                return statusError('The group contains a private post. Change its visibility in WordPress before setting a public release date.', 409);
            }
            const status = ahead > 0 ? 'future' : 'publish';
            if (status === 'future' && group.some(post => post.status === 'publish') && body.confirmUnpublish !== true) {
                return statusError('Confirm that published versions may be taken offline until the scheduled date.', 409);
            }

            if (status === 'publish' && group.some(post => post.status !== 'publish') && body.confirmPublish !== true) {
                return statusError('Confirm that unpublished versions may go live now with the selected publication date.', 409);
            }

            const updated: BlogPost[] = [];
            const failed: number[] = [];
            for (const version of group) {
                try {
                    const result = samePublicationDate(version, date, status) ? version :
                        await wordpressService.setPublicationDate(version.id!, date, status);
                    if (!samePublicationDate(result, date, status)) throw new Error('WordPress did not confirm the date and status.');
                    updated.push(result);
                } catch (error) {
                    console.error(`Publication update failed for post ${version.id}:`, error);
                    failed.push(version.id!);
                }
            }
            if (failed.length) {
                return NextResponse.json({
                    posts: updated,
                    error: `WordPress did not confirm posts #${failed.join(', #')}. ${updated.length} of ${group.length} versions confirmed. Retry the same date to finish synchronizing.`,
                }, { status: 502 });
            }
            const original = updated[0];
            const workflow = postWorkflowId(undefined, original.id);
            if (original.id && workflow) {
                recordMetric(status === 'future' ?
                    { kind: 'scheduled', postId: original.id } :
                    { kind: 'publish', postId: original.id, title: original.title, workflowId: workflow, published: true });
            }
            return NextResponse.json({ posts: updated });
        });
    } catch (error) {
        console.error('Publication operation failed:', error);
        return statusError(body.action === 'suggest' ? 'The editor could not suggest a date. You can still set one manually.' :
            'Could not load all linked versions from WordPress.', 502);
    }
}
