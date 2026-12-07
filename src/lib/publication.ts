// TODO: 003 — ../../docs/technicalDebt/DT-003-grupos-multilingues.md
// TODO: 004 — ../../docs/technicalDebt/DT-004-publicacion-multiversion.md

import type { BlogPost } from './types';
import { wordpressService } from './wordpress';

let publicationQueue: Promise<unknown> = Promise.resolve();

export function withPublicationLock<T>(operation: () => Promise<T>): Promise<T> {
    const result = publicationQueue.then(operation);
    publicationQueue = result.catch(() => undefined);
    return result;
}

export async function getPublicationGroup(postId: number): Promise<BlogPost[]> {
    const posts = new Map<number, BlogPost>();
    const pending = new Set([postId]);
    for (const id of pending) {
        const post = await wordpressService.getPost(id);
        posts.set(id, post);
        Object.values(post.translations ?? {}).forEach(sibling => {
            if (Number.isSafeInteger(sibling) && sibling > 0) pending.add(sibling);
        });
    }
    return [...posts.values()].sort((first, second) => first.id! - second.id!);
}

export function parsePublicationDate(value: unknown): string | undefined {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return;
    const time = Date.parse(value);
    if (Number.isFinite(time) && new Date(time).toISOString() === value) return value;
}

export function samePublicationDate(post: BlogPost, date: string, status: 'publish' | 'future'): boolean {
    return post.status === status && Date.parse(post.dateGmt ?? '') === Date.parse(date);
}

export function dayInTimeZone(date: Date, timeZone: string): string {
    const parts = new Intl.DateTimeFormat('en', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(date);
    const part = (key: string) => parts.find(item => item.type === key)?.value;
    return `${part('year')}-${part('month')}-${part('day')}`;
}
