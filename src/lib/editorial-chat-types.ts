export const chatHeadlinesStorageKey = 'ciarck-editorial-headlines-v2';
export const chatReplyTokens = 200;

export interface ChatSection {
    path: string;
    postId?: number;
    reportId?: string;
    timeZone?: string;
    draft?: { title: string; content: string };
    headlines?: { title: string; day?: string; angle?: string }[];
}

export interface ChatSource {
    title: string;
    url: string;
}

export interface ChatMessage {
    id: string;
    authorId: string | null;
    authorName?: string;
    text: string;
    replyTo?: string;
    sources?: ChatSource[];
}

export interface ChatParticipant {
    id: string;
    name: string;
    role: string;
}

export interface ChatSummary {
    id: string;
    title: string;
    participants: ChatParticipant[];
    updated: string;
}

export interface ChatSnapshot extends ChatSummary {
    version: number;
    messages: ChatMessage[];
    pending: boolean;
    dismissed?: boolean;
    noReplies?: boolean;
    status?: string;
    memoryPending: boolean;
}
