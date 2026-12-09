import { initialConversations } from '../../data/conversations';
import { ConversationItem } from '../ui/ConversationItem';
import { ChatHeader } from '../ui/ChatHeader';
import { MessageBubble } from '../../../components/ui/MessageBubble';
import { MessageComposer } from '../../../components/ui/MessageComposer';
import type { ChatMessage } from '../../../types/chat';
import { Icon } from '../../../components/ui/Icon';

// [...]
import { useEffect, useRef, useState } from 'react';

export function MessagesPanel() {
    // [...]
    const messageContainerRef = useRef<HTMLDivElement>(null);

    // [... res]
    const [showChat, setShowChat] = useState(false);
    const [conversations, setConversations] = useState(initialConversations);
    const [selectedConversationId, setSelectedConversationId] = useState('conv-3');

    const selectedConversation = conversations.find(
        (conversation) => conversation.id === selectedConversationId,
    );

    // creation function about marked as read 
    function handleSelectConversation(id: string) {
        // open chat
        setSelectedConversationId(id);

        // [... res]
        setShowChat(true);

        setConversations((currentConversations) =>
            currentConversations.map((conversation) => {
                if (conversation.id === id) {
                    return {
                        ...conversation,
                        unread: false,
                    };
                }
                return conversation;
            })
        );
    }

    // count unread conversations
    const unreadCount = conversations.filter(
        (conversation) => conversation.unread
    ).length;


    // function SEND
    function handleSendMessage(text: string) {
        if (!selectedConversation)
            return;

        const newMessage: ChatMessage = {
            id: crypto.randomUUID(),
            sender: 'candidate',
            text: text,
            time: new Date().toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
            }),
        };

        setConversations((currentConversations) =>
            currentConversations.map((conversation) => {
                if (conversation.id === selectedConversationId) {
                    return {
                        ...conversation,
                        messages: [...conversation.messages, newMessage],
                    };
                }

                return conversation;
            })
        );
    }

    // [...]
    const messageCount = selectedConversation?.messages.length ?? 0;
    useEffect(() => {
        const container = messageContainerRef.current;

        if (!container)
            return;
        container.scrollTop = container.scrollHeight;
    }, [selectedConversationId, messageCount]);

    return (
        <div className="mt-6 flex h-[600px] min-w-0 flex-col overflow-hidden rounded-2xl border border-outline-variant/30 bg-white shadow-sm md:flex-row">
            {/* section Conversation List */}
            <section
                aria-label="Recruiter conversations"
                className={`${showChat ? 'hidden' : 'flex'} h-full w-full shrink-0 flex-col md:flex md:w-[35%] md:border-r md:border-outline-variant/30 lg:w-[32%]`}
            >
                {/* Box: Count Unread Message */}
                <div className="flex h-16 shrink-0 items-center gap-2 border-b border-outline-variant/30 bg-surface/50 px-4">
                    <h2 className="text-sm font-bold">
                        Conversations
                    </h2>

                    {unreadCount > 0 && (
                        <span className="rounded-full bg-primary-container px-2 py-0.5 text-[11px] font-bold text-on-surface">
                            {unreadCount} New
                        </span>
                    )}
                </div>

                {/* The key prop helps React identify each item in a list, 
                so React knows which item changed or moved 
                without re-rendering the whole list. */}
                <div className="min-h-0 flex-1  overflow-y-auto">
                    {conversations.map((conversation) => (
                        <ConversationItem
                            key={conversation.id}
                            conversation={conversation}
                            active={selectedConversationId === conversation.id}
                            onSelect={() => handleSelectConversation(conversation.id)}
                        />
                    ))}
                </div>
            </section>

            {/* section Chat Window */}
            <section
                aria-label="Chat window"
                className={`${showChat ? 'flex' : 'hidden'} min-h-0 min-w-0 flex-1 flex-col md:flex`}
            >
                {/* responsive */}
                <button
                    type="button"
                    onClick={() => setShowChat(false)}
                    className="m-3 inline-flex shrink-0 items-center gap-2 self-start rounded-full border border-outline-variant/30 bg-surface px-4 py-2 text-sm font-semibold text-on-surface transition-colors hover:bg-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:hidden"
                >
                    <Icon name="arrow_back" className="text-[18px] leading-none" />
                    <span>Back</span>
                </button>

                {/* header chat */}
                {selectedConversation ? (
                    <ChatHeader conversation={selectedConversation} />
                ) : (
                    <div className="flex h-16 shrink-0 items-center border-b border-outline-variant/30 px-6 text-sm text-secondary">
                        Select a conversation.
                    </div>
                )}

                {/* part message */}
                <div
                    // [...]
                    ref={messageContainerRef}
                    className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto bg-surface/30 p-4 sm:p-6">
                    {selectedConversation?.messages.map((message) => (
                        <MessageBubble
                            key={message.id}
                            message={message}
                            currentRole="candidate"
                        />
                    ))}

                    {selectedConversation && selectedConversation.messages.length === 0 && (
                        <p className="text-sm text-secondary">
                            No messages yet.
                        </p>
                    )}
                </div>

                {/* Handel send Message */}
                {selectedConversation && (
                    <div className="shrink-0">
                        <MessageComposer
                            key={selectedConversation.id}
                            onSend={handleSendMessage}
                        />
                    </div>
                )}
            </section>
        </div>
    );
}
