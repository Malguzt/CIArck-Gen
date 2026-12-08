import { openRouterService } from './openrouter';
import { profilesService } from './profiles';

function distinctMemories(values: unknown[]) {
    const byText = new Map<string, string>();
    for (const value of values) {
        if (typeof value !== 'string' || !value.trim() || value.length > 1500) continue;
        const trimmed = value.trim();
        const key = trimmed.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
        if (!byText.has(key)) byText.set(key, trimmed);
    }
    return [...byText.values()];
}

function consolidate(snapshot: string[], result: unknown): string[] {
    const groups = (result as { groups?: unknown })?.groups;
    if (!Array.isArray(groups)) throw new Error('Invalid memory groups.');
    const covered = new Set<number>();
    const merged: { first: number; memory: string }[] = [];
    for (const group of groups) {
        const { sources, memory } = group ?? {};
        if (!Array.isArray(sources) || !sources.length ||
            (sources.length > 1 && (typeof memory !== 'string' || !memory.trim() || memory.length > 1500))) {
            throw new Error('Invalid consolidated memory.');
        }
        for (const source of sources) {
            if (!Number.isSafeInteger(source) || source < 1 || source > snapshot.length || covered.has(source)) {
                throw new Error('Invalid memory source reference.');
            }
            covered.add(source);
        }
        const first = Math.min(...sources);
        merged.push({ first, memory: sources.length === 1 ? snapshot[first - 1] : memory.trim() });
    }
    if (covered.size !== snapshot.length) throw new Error('Incomplete memory consolidation.');
    return merged.sort((a, b) => a.first - b.first).map(item => item.memory);
}

export async function learnProfileMemory(id: string, candidates: unknown[], condenseNow = false, batchId?: string): Promise<boolean> {
    let incorporated = false;
    try {
        const profile = await profilesService.getProfile(id);
        if (!profile) return false;
        const current = profile.memories ?? [];
        const known = distinctMemories(current);
        const incoming = distinctMemories([...current, ...candidates]).slice(known.length);
        const batch = batchId ? await profilesService.applyMemoryBatch(id, batchId, incoming) : undefined;
        const updated = batch ? batch.updated : incoming.length ? await profilesService.addMemories(id, incoming) : undefined;
        incorporated = batch?.applied ?? (!incoming.length || Boolean(updated) || Boolean(await profilesService.getProfile(id)));
        if (!incorporated) return false;
        const snapshot = updated ?? (condenseNow ? current : undefined);
        if (!snapshot || snapshot.length < 2) return true;

        const unique = distinctMemories(snapshot);
        const existingOversize = snapshot.filter(memory => memory.length > 1500);
        const condensed = unique.length > 1
            ? consolidate(unique, await openRouterService.condenseProfileMemory(unique))
            : unique;
        const next = [...condensed, ...existingOversize];
        if (next.length < snapshot.length) await profilesService.replaceMemories(id, snapshot, next);
    } catch (error) {
        console.warn('Could not finish profile memory update:', error);
    }
    return incorporated;
}
