// TODO: 007 — ../../docs/technicalDebt/DT-007-persistencia-en-archivos.md

import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const discardReasons = ['off_topic', 'style', 'text', 'artifact', 'other'] as const;
export type DiscardReason = typeof discardReasons[number];

export type ImageEvent =
    { action: 'generated'; postId: number; mediaId: number; model?: string } |
    { action: 'discarded'; postId: number; mediaId: number; reason?: DiscardReason } |
    { action: 'restored' | 'featured'; postId: number; mediaId: number };

type RecordedEvent = ImageEvent & { at: string };
const dir = path.join(process.cwd(), 'data');
const file = path.join(dir, 'image-feedback.jsonl');

export function recordImageEvent(event: ImageEvent) {
    mkdirSync(dir, { recursive: true });
    appendFileSync(file, JSON.stringify({ ...event, at: new Date().toISOString() }) + '\n', { mode: 0o660 });
}

export function getImageFeedback() {
    let events: RecordedEvent[] = [];
    try {
        events = readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap(line => {
            try { return [JSON.parse(line) as RecordedEvent]; } catch { return []; }
        });
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    const generated = new Map<number, Extract<RecordedEvent, { action: 'generated' }>>();
    const discarded = new Map<string, Extract<RecordedEvent, { action: 'discarded' }>>();
    const featured = new Map<number, { mediaId: number; at: string }>();
    for (const event of events) {
        const key = `${event.postId}:${event.mediaId}`;
        if (event.action === 'generated') generated.set(event.mediaId, event);
        if (event.action === 'discarded') discarded.set(key, event);
        if (event.action === 'restored') discarded.delete(key);
        if (event.action === 'featured') featured.set(event.postId, event);
    }
    const active = [...discarded.values()].map(event => ({ ...event, model: generated.get(event.mediaId)?.model }));
    const rejected = new Set(active.map(event => event.mediaId));
    const models = new Map<string, { generated: number; discarded: number }>();
    for (const event of generated.values()) {
        if (!event.model) continue;
        const totals = models.get(event.model) ?? { generated: 0, discarded: 0 };
        totals.generated++;
        if (rejected.has(event.mediaId)) totals.discarded++;
        models.set(event.model, totals);
    }
    return { generated: generated.size, discarded: active, featured, byModel: Object.fromEntries(models) };
}
