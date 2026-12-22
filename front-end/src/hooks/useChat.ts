import { navigate } from '../utils/navigation';
import { useContext, useEffect, useRef, useState } from 'react';
import { AuthContext } from '../context/AuthContext';
import { CHAT_BASE_URL, getConversations, getMessages, getUnreadCount, markAsRead } from '../services/chat';
import { createChatSocket, type ChatSocket } from '../services/chatSocket';
import type { ApiConversation, ApiMessage } from '../types/chat';
import { useAuthenticatedApi } from './useAuthenticatedApi';

// The socket echo, the send receipt and the history can contain the same message.
function mergeMessages(current: ApiMessage[], incoming: ApiMessage[]) {
    const byId = new Map(current.map(message => [message.id, message]));
    for (const message of incoming) byId.set(message.id, message);
    return [...byId.values()].sort((a, b) => a.id - b.id);
}

export function useChat(startApplicationId: number | null) {
    const session = useContext(AuthContext)?.session;
    const token = session?.accessToken;
    const { request } = useAuthenticatedApi(CHAT_BASE_URL);
    const [conversations, setConversations] = useState<ApiConversation[]>([]);
    const [unread, setUnread] = useState(0);
    const [loading, setLoading] = useState(true);
    const [listError, setListError] = useState(false);
    const [applicationId, select] = useState(startApplicationId);
    const [revision, refresh] = useState(0);
    const [attempt, retry] = useState(0);
    const [thread, setThread] = useState<{ applicationId: number; messages: ApiMessage[] }>();
    const [joined, setJoined] = useState<number>();
    const [connectionError, setConnectionError] = useState('');
    const [historyError, setHistoryError] = useState(false);
    const [readError, setReadError] = useState(false);
    const socketRef = useRef<ChatSocket | null>(null);
    const selected = conversations.find(item => item.applicationId === applicationId);
    const id = selected?.id;
    const messages = thread && thread.applicationId === applicationId ? thread.messages : [];
    const isConnected = joined === applicationId;
    const canSend = isConnected && selected?.canSend === true;
    const last = messages.at(-1);

    // Discover new rooms and keep the badge up to date even for rooms not yet joined.
    useEffect(() => {
        let active = true;
        let pending = false;
        async function load() {
            if (pending) return;
            pending = true;
            try {
                const [items, count] = await Promise.all([
                    getConversations(request), getUnreadCount(request).catch(() => undefined),
                ]);
                if (!active) return;
                setConversations(items);
                setUnread(count ?? items.filter(item => item.unreadCount > 0).length);
                setListError(false);
            } catch {
                if (active) setListError(true);
            } finally {
                pending = false;
                if (active) setLoading(false);
            }
        }
        void load();
        const timer = window.setInterval(load, 30000);
        window.addEventListener('focus', load);
        return () => {
            active = false;
            clearInterval(timer);
            window.removeEventListener('focus', load);
        };
    }, [request, revision, attempt]);

    useEffect(() => {
        if (!token || !applicationId) return;
        let active = true;
        const socket = createChatSocket(token);
        socketRef.current = socket;

        function fail(message: string) {
            if (!active) return;
            setJoined(undefined);
            setConnectionError(message);
        }

        socket.on('connect', async () => {
            try {
                const result = await socket.timeout(10000).emitWithAck('conversation:join', { applicationId });
                if (!active || !socket.connected) return;
                if (!result.ok) return fail(result.error);
                setConnectionError('');
                setJoined(applicationId);
                // First join can create a conversation. REST uses its own ID, not applicationId.
                refresh(n => n + 1);
            } catch {
                fail('Could not join the conversation.');
            }
        });
        socket.on('disconnect', () => fail('Chat disconnected.'));
        socket.on('connect_error', () => {
            fail('Could not connect to chat.');
            // REST handles expired credentials and updates the session, reconnecting the socket.
            if (!socket.active) refresh(n => n + 1);
        });
        socket.on('chat:permissions-changed', () => refresh(n => n + 1));
        socket.on('chat:message', message => {
            if (message.applicationId !== applicationId) return;
            setThread(old => ({
                applicationId,
                messages: mergeMessages(old?.applicationId === applicationId ? old.messages : [], [message]),
            }));
            refresh(n => n + 1);
        });
        socket.connect();
        return () => {
            active = false;
            socketRef.current = null;
            socket.removeAllListeners();
            socket.disconnect();
        };
    }, [token, applicationId, attempt]);

    // Fetch again after joining/reconnecting, to cover messages missed while offline.
    useEffect(() => {
        if (!id || !applicationId) return;
        let active = true;
        getMessages(request, id).then(history => {
            if (!active) return;
            setHistoryError(false);
            setThread(old => ({
                applicationId,
                messages: mergeMessages(old?.applicationId === applicationId ? old.messages : [], history),
            }));
        }).catch(() => {
            if (active) setHistoryError(true);
        });
        return () => { active = false; };
    }, [request, id, applicationId, joined, attempt]);

    const lastId = last?.id;
    const unreadCount = selected?.unreadCount;
    useEffect(() => {
        if (!id || !lastId || !unreadCount) return;
        let active = true;
        function read() {
            if (document.hidden || !id || !lastId) return;
            markAsRead(request, id, lastId).then(() => {
                if (!active) return;
                setReadError(false);
                refresh(n => n + 1);
            }).catch(() => {
                if (active) setReadError(true);
            });
        }
        read();
        document.addEventListener('visibilitychange', read);
        return () => {
            active = false;
            document.removeEventListener('visibilitychange', read);
        };
    }, [request, id, lastId, unreadCount, attempt]);

    async function send(text: string) {
        const socket = socketRef.current;
        if (!socket?.connected || !canSend || !applicationId || !session) return false;
        try {
            const result = await socket.timeout(10000).emitWithAck('chat:send', { applicationId, text });
            if (socketRef.current !== socket) return false;
            if (!result.ok) {
                if (result.readOnly) {
                    setConversations(items => items.map(item =>
                        item.applicationId === applicationId ? { ...item, canSend: false } : item
                    ));
                    return 'read-only' as const;
                }
                setConnectionError(result.error);
                refresh(n => n + 1);
                return false;
            }
            const message = { id: result.id, createdAt: result.createdAt, senderId: session.user.id, text };
            setThread(old => ({
                applicationId,
                messages: mergeMessages(old?.applicationId === applicationId ? old.messages : [], [message]),
            }));
            refresh(n => n + 1);
            return true;
        } catch {
            return false;
        }
    }

    function open(next: number | null) {
        if (next === applicationId) return;
        // Keep a notification deep link in sync when switching threads manually.
        const url = new URL(window.location.href);
        if (url.searchParams.has('applicationId')) {
            if (next === null) url.searchParams.delete('applicationId');
            else url.searchParams.set('applicationId', String(next));
            navigate(url.pathname + url.search, { replace: true });
            return;
        }
        setJoined(undefined);
        setThread(undefined);
        setHistoryError(false);
        setReadError(false);
        setConnectionError('');
        select(next);
    }

    return {
        conversations, unread, loading, listError, selected, applicationId, messages,
        isConnected, canSend, open, send, connectionError, historyError, readError,
        loadingHistory: !!selected && thread?.applicationId !== applicationId && !historyError,
        retry: () => retry(n => n + 1),
    };
}
