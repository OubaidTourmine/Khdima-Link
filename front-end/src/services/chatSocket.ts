import { io, type Socket } from 'socket.io-client';
import { CHAT_BASE_URL } from './chat';
import type { ApiMessage } from '../types/chat';

type Result<T> = ({ ok: true } & T) | { ok: false; error: string; readOnly?: boolean };
type Receipt = Pick<ApiMessage, 'id' | 'createdAt'>;
type ServerEvents = {
    'chat:permissions-changed': () => void;
    'chat:message': (message: ApiMessage & { applicationId: number }) => void;
};
type ClientEvents = {
    'conversation:join': (data: { applicationId: number }, ack: (result: Result<unknown>) => void) => void;
    'chat:send': (data: { applicationId: number; text: string }, ack: (result: Result<Receipt>) => void) => void;
};

export type ChatSocket = Socket<ServerEvents, ClientEvents>;

export function createChatSocket(token: string): ChatSocket {
    const url = new URL(CHAT_BASE_URL, window.location.origin);
    return io(url.origin, {
        path: url.pathname.replace(/\/+$/, '') + '/socket.io',
        auth: { token },
        autoConnect: false,
        reconnectionAttempts: 5,
        timeout: 10000,
    });
}
