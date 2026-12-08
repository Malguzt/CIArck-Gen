import type { ArtifactGrade } from './grader-types';

export type PublishedScore = { grade?: ArtifactGrade; stale?: boolean };

export interface PublishedVersion {
    id: number;
    title: string;
    language?: string;
    authorId?: number;
    link?: string;
    available: boolean;
    score: PublishedScore;
}

export interface PublishedGroup {
    id: number;
    title: string;
    versions: PublishedVersion[];
    overall: PublishedScore;
}

export interface RewriteOrder {
    id: string;
    postId: number;
    title: string;
    language: string;
    editorId: string;
    writerId: string;
    gradeId: string;
    overallGradeId: string;
    createdAt: string;
    original: { title: string; content: string };
    feedback?: string;
    proposal?: { title: string; content: string };
    cancelled?: boolean;
}

export type RewriteOrderSummary = Omit<RewriteOrder, 'original' | 'proposal' | 'feedback'> & {
    status: 'pending' | 'feedback' | 'proposal' | 'cancelled';
};

export interface PublishedWorkspace {
    groups: PublishedGroup[];
    evaluations: EvaluationSnapshot;
    orders: RewriteOrderSummary[];
    editors: { id: string; name: string }[];
    writers: { id: string; name: string; wordpressAuthorId?: number }[];
}


export function sortByPublishedScore(groups: readonly PublishedGroup[]) {
    const score = ({ overall }: PublishedGroup) => overall.stale ? 0 : overall.grade?.score ?? 0;
    return [...groups].sort((first, second) => score(first) - score(second));
}

export interface EvaluationTarget {
    groupId: number;
    versionId?: number;
}

export interface PublishedEvaluation extends EvaluationTarget {
    id: string;
    batchId: string;
    state: 'queued' | 'running' | 'waiting' | 'complete' | 'failed';
    attempts: number;
    retryAt?: number;
    issue?: string;
    gradeId?: string;
}

export function evaluationKey({ groupId, versionId }: EvaluationTarget) {
    return `${groupId}:${versionId ?? 'overall'}`;
}

export function pendingEvaluation(evaluation: PublishedEvaluation) {
    return ['queued', 'running', 'waiting'].includes(evaluation.state);
}


export interface EvaluationSnapshot {
    revision: number;
    jobs: PublishedEvaluation[];
}

export interface EvaluationUpdate extends EvaluationSnapshot {
    grades: ArtifactGrade[];
}
