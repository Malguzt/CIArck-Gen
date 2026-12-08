// TODO: 005 — ../../docs/technicalDebt/DT-005-adaptador-wordpress.md

export interface OpenRouterMessage {
    role: 'user' | 'assistant' | 'system';
    content: string;
}

export interface OpenRouterCompletionResponse {
    id: string;
    choices: {
        message: OpenRouterMessage & {
            annotations?: { type?: string; url_citation?: { url?: string; title?: string } }[];
            images?: { image_url?: { url?: string }; imageUrl?: { url?: string } }[];
        };
        finish_reason: string;
    }[];
    model: string;
    error?: unknown;
    citations?: string[];
    usage?: { cost?: number; prompt_tokens?: number; completion_tokens?: number };
}

export interface BlogPost {
    id?: number;
    title: string;
    content: string;
    status: 'publish' | 'draft' | 'pending' | 'future' | 'private';
    authorId?: number;
    date?: string;
    dateGmt?: string;
    link?: string;
    lang?: string;
    translations?: Record<string, number>;
    featured_media?: number;
    featured_media_url?: string;
}

export interface MediaItem {
    id: number;
    source_url: string;
    title: string;
    alt_text: string;
    mime_type: string;
    media_details?: {
        width: number;
        height: number;
        file: string;
    };
}

export interface WordPressAuthor {
    id: number;
    name: string;
}

export interface Profile {
    id: string;
    name: string;
    wordpressAuthorId?: number;
    personality: string;
    role: string;
    style: string;
    interests: string[];
    memories: string[];
    memoryBatchIds?: string[];
}

export interface Comment {
    id: number;
    author_name: string;
    content: string;
    date: string;
    status: 'approved' | 'hold' | 'spam' | 'trash';
    post: number; // Post ID
    analysis?: {
        classification: 'approve' | 'trash' | 'spam';
        reason: string;
        tags?: string[];
    };
}
export interface ScoredSuggestion {
    profileId: string;
    profileName: string;
    title: string;
    score: number;
    explanation: string;
}

export interface ValidationClaim {
    claim: string;
    correction?: string;
    additionalInfo?: string;
}

export interface ValidationReport {
    confirmed: ValidationClaim[];
    false: ValidationClaim[];
    doubtful: ValidationClaim[];
}

export interface ModelComparison {
    writerProfileId?: string;
    workflowId: string;
    requestedModel: string;
    model?: string;
    title: string;
    content: string;
    report: ValidationReport;
    editorName: string;
    suggestions: string;
    grade?: number;
    cost: number;
    unknown: number;
}

export type ModelComparisonResult = ModelComparison | { requestedModel: string; error: string; cost: number; unknown: number };

export interface PublicationSuggestion {
    date: string;
    time: string;
    reason: string;
}
