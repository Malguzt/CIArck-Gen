// TODO: 007 — ../../docs/technicalDebt/DT-007-persistencia-en-archivos.md

import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { getEditorialMetrics } from './model-metrics';
import type { TrafficComparison } from './google-analytics';

export interface DeskNote {
    area: 'editorial' | 'blog' | 'sistema' | 'imagenes';
    finding: string;
    evidence: string;
    action: string;
}

export interface WriterFeedback {
    profileId: string;
    name: string;
    feedback: string;
}

export type EditorialSpeaker = 'editor' | 'writer';

export interface EditorialConversation {
    editorId: string;
    writerId: string;
    turns: { speaker: EditorialSpeaker; message: string }[];
    closed: boolean;
    reflections: Partial<Record<EditorialSpeaker, { memories: string[]; applied: boolean }>>;
}

export function conversationLearned(conversation?: EditorialConversation): boolean {
    return Boolean(conversation?.reflections.editor?.applied && conversation.reflections.writer?.applied);
}

export interface DeskRun {
    id: string;
    startedAt: string;
    editorName: string;
    editorId?: string;
    userNotes?: string;
    graderAdjustments?: { kind: string; criterion: string; before: number; after: number; reason: string }[];
    processImprovements?: {
        stage: string;
        priority: 'alta' | 'media' | 'baja';
        evidence: string;
        action: string;
        check: string;
    }[];
    learning?: { adjustment: string; evidence: string; check: string }[];
    baseline?: { reviewedPosts: number; matchedArticles: number; discardedImages: number; articlesByAuthor: Record<string, number> };
    status: 'gathering' | 'reading' | 'complete' | 'failed';
    coverage?: string[];
    qualityProcess?: {
        grades: number;
        revisions: number;
        promptedByGrader: number;
        comparable: number;
    };
    headlineFlow?: ReturnType<typeof getEditorialMetrics>['headlineFlow'];
    notes: DeskNote[];
    visuals?: { generated: number; discarded: number; reasons: Record<string, number>; byModel?: Record<string, { generated: number; discarded: number }> };
    traffic?: {
        matched: number;
        eligibleArticles?: number;
        site?: TrafficComparison;
        homepage?: TrafficComparison;
        articles: (TrafficComparison & { id: number; title: string })[];
    };
    readings?: { id: number; title: string; reason: string }[];
    meeting?: string;
    writers?: WriterFeedback[];
    conversations?: EditorialConversation[];
    error?: string;
}

const folder = path.join(process.cwd(), 'data', 'editorial-desk');

export function saveDeskRun(run: DeskRun) {
    mkdirSync(folder, { recursive: true });
    const target = path.join(folder, `${run.id}.json`);
    const temp = `${target}.${randomUUID()}.tmp`;
    writeFileSync(temp, JSON.stringify(run, null, 2), { flag: 'wx' });
    renameSync(temp, target);
}

export function getDeskRuns(): DeskRun[] {
    try {
        return readdirSync(folder).filter(name => name.endsWith('.json')).map(name =>
            JSON.parse(readFileSync(path.join(folder, name), 'utf8')) as DeskRun)
            .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('Could not read editorial reports:', error);
        return [];
    }
}

export function writerFeedback(profileId: string): string | undefined {
    const reports = getDeskRuns();
    const report = reports.find(run => run.status === 'complete' && run.writers?.some(writer => writer.profileId === profileId));
    if (!report || report.conversations) return;
    return report.writers?.find(writer => writer.profileId === profileId)?.feedback;
}
