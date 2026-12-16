import type { AuthenticatedRequest } from './apiClient';
import type {
    ConversationsResponse,
    MessagesResponse,
} from '../types/chat';

export const CHAT_BASE_URL =
    (import.meta.env.VITE_CHAT_BASE_URL || '/micro-services/communication').replace(/\/+$/, '');

async function readJson<T>(response: Response): Promise<T> {
    if (!response.ok) throw new Error(`Chat request failed (${response.status})`);
    return response.json();
}

export async function getConversations(request: AuthenticatedRequest) {
    const data = await readJson<ConversationsResponse>(await request('/api/conversations'));
    if (!Array.isArray(data.conversations)) throw new Error('Invalid conversations');
    return data.conversations;
}

export async function getMessages(request: AuthenticatedRequest, id: number) {
    const data = await readJson<MessagesResponse>(await request(`/api/conversations/${id}/messages`));
    if (!Array.isArray(data.messages)) throw new Error('Invalid messages');
    return data.messages;
}

export async function getUnreadCount(request: AuthenticatedRequest) {
    const data = await readJson<{ unreadConversations: number }>(
        await request('/api/conversations/unread-count'),
    );
    return data.unreadConversations;
}

export async function markAsRead(request: AuthenticatedRequest, id: number, lastReadMessageId: number) {
    return readJson<{ lastReadMessageId: number }>(await request(`/api/conversations/${id}/read`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lastReadMessageId }),
    }));
}

