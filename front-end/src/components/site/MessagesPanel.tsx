import { useContext, useEffect, useRef } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { useChat } from '../../hooks/useChat';
import type { ApiConversation, ApiMessage, ChatMessage } from '../../types/chat';
import { ChatHeader as CandidateHeader } from '../../candidate/components/ui/ChatHeader';
import { ConversationItem as CandidateItem } from '../../candidate/components/ui/ConversationItem';
import { ChatHeader as RecruiterHeader } from '../../recruiter/components/ui/ChatHeader';
import { ConversationItem as RecruiterItem } from '../../recruiter/components/ui/ConversationItem';
import { Icon } from '../ui/Icon';
import { MessageBubble } from '../ui/MessageBubble';
import { MessageComposer } from '../ui/MessageComposer';

function messageView(message: ApiMessage, conversation: ApiConversation): ChatMessage {
    return {
        id: String(message.id),
        sender: message.senderId === conversation.candidateId ? 'candidate' : 'recruiter',
        text: message.text,
        time: new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
}

function conversationView(item: ApiConversation, candidate: boolean) {
    const { firstName, lastName } = item.otherParticipant;
    const name = [firstName, lastName].filter(Boolean).join(' ') || (candidate ? 'Recruiter' : 'Candidate');
    const company = item.company?.name || 'Company unavailable';
    const jobTitle = item.job.title || `Application #${item.applicationId}`;
    return {
        id: String(item.id), name, company, jobTitle,
        role: jobTitle,
        initials: name.split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase(),
        companyInitial: company[0].toUpperCase(),
        unread: item.unreadCount > 0,
        messages: item.latestMessage ? [messageView(item.latestMessage, item)] : [],
    };
}

export function MessagesPanel() {
    const user = useContext(AuthContext)?.session?.user;
    if (!user) return null;
    const id = Number(new URLSearchParams(window.location.search).get('applicationId'));
    const start = Number.isSafeInteger(id) && id > 0 ? id : null;
    return <Inbox key={`${user.id}:${start}`} candidate={user.role === 'CANDIDATE'} start={start} />;
}

function Inbox({ candidate, start }: { candidate: boolean; start: number | null }) {
    const chat = useChat(start);
    const { selected, applicationId, messages } = chat;
    const ChatHeader = candidate ? CandidateHeader : RecruiterHeader;
    const ConversationItem = candidate ? CandidateItem : RecruiterItem;
    const container = useRef<HTMLDivElement>(null);
    const lastId = messages.at(-1)?.id;
    useEffect(() => {
        if (container.current) container.current.scrollTop = container.current.scrollHeight;
    }, [applicationId, lastId]);

    const error = chat.connectionError ||
        (chat.historyError && 'Could not load message history.') ||
        (chat.listError && 'Could not load conversations.') ||
        (chat.readError && 'Could not mark messages as read.');

    return (
        <div className="mt-4 flex min-h-80 flex-1 flex-col overflow-hidden rounded-2xl border border-outline-variant/30 bg-white shadow-sm sm:mt-6 lg:max-h-[602px]">
            {error && (
                <div role="alert" className="flex items-center justify-between gap-3 bg-primary-container/40 px-4 py-3 text-sm">
                    {error}
                    <button type="button" onClick={chat.retry} className="font-bold underline">Retry</button>
                </div>
            )}
            <div className="flex min-h-0 min-w-0 flex-1 flex-col md:flex-row">
                <section aria-label="Conversations"
                    className={`${applicationId ? 'hidden' : 'flex'} h-full w-full shrink-0 flex-col md:flex md:w-[35%] md:border-r md:border-outline-variant/30 lg:w-[32%]`}>
                    <div className="flex h-16 shrink-0 items-center gap-2 border-b border-outline-variant/30 bg-surface/50 px-4">
                        <h2 className="text-sm font-bold">Conversations</h2>
                        {chat.unread > 0 && (
                            <span className="rounded-full bg-primary-container px-2 py-0.5 text-[11px] font-bold">{chat.unread} New</span>
                        )}
                    </div>
                    <div className="min-h-0 flex-1 overflow-y-auto">
                        {chat.loading && <p role="status" className="p-4 text-sm">Loading conversations...</p>}
                        {!chat.loading && !chat.listError && !chat.conversations.length && (
                            <p className="p-4 text-sm text-secondary">No conversations yet.</p>
                        )}
                        {chat.conversations.map(item => (
                            <ConversationItem key={item.id} conversation={conversationView(item, candidate)}
                                active={applicationId === item.applicationId} onSelect={() => chat.open(item.applicationId)} />
                        ))}
                    </div>
                </section>
                <section aria-label="Chat window"
                    className={`${applicationId ? 'flex' : 'hidden'} min-h-0 min-w-0 flex-1 flex-col md:flex`}>
                    <button type="button" onClick={() => chat.open(null)}
                        className="m-3 inline-flex shrink-0 items-center gap-2 self-start rounded-full border border-outline-variant/30 bg-surface px-4 py-2 text-sm font-semibold hover:bg-primary-container md:hidden">
                        <Icon name="arrow_back" className="text-[18px]" /> Back
                    </button>
                    {selected ? <ChatHeader conversation={conversationView(selected, candidate)} /> : (
                        <div className="flex h-16 shrink-0 items-center border-b border-outline-variant/30 px-6 text-sm text-secondary">
                            {applicationId ? `Application #${applicationId}` : 'Select a conversation.'}
                        </div>
                    )}
                    <div ref={container} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto bg-surface/30 p-4 sm:p-6">
                        {selected && messages.map(message => (
                            <MessageBubble key={message.id} message={messageView(message, selected)}
                                currentRole={candidate ? 'candidate' : 'recruiter'} />
                        ))}
                        {applicationId && !error && !chat.isConnected && <p role="status" className="text-sm">Connecting...</p>}
                        {chat.loadingHistory && <p role="status" className="text-sm">Loading messages...</p>}
                        {selected && chat.isConnected && !chat.loadingHistory && !chat.historyError && !messages.length && (
                            <p className="text-sm text-secondary">No messages yet.</p>
                        )}
                    </div>
                    {selected && <MessageComposer key={selected.id} disabled={!chat.canSend} onSend={chat.send} />}
                </section>
            </div>
        </div>
    );
}
