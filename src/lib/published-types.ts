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
    orders: RewriteOrderSummary[];
    editors: { id: string; name: string }[];
    writers: { id: string; name: string; wordpressAuthorId?: number }[];
}
