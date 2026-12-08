'use client';

import type { ChatSection } from './editorial-chat-types';

export const chatAttachEvent = 'editorial-chat-attach';

type Selection = Pick<ChatSection, 'path' | 'postId' | 'reportId'>;
let selection: Selection | undefined;

export function shareChatSelection(detail: Selection) {
    selection = detail;
    return () => { if (selection === detail) selection = undefined; };
}

export function currentChatSelection(path: string): Partial<Selection> {
    return selection?.path === path ? selection : {};
}

export function attachChatDraft(draft: { title: string; content: string }) {
    window.dispatchEvent(new CustomEvent(chatAttachEvent, { detail: draft }));
}
