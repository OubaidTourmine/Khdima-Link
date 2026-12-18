import type { RecruiterConversation } from '../../types/chat';

type ConversationItemProps = {
    conversation: RecruiterConversation;
    active: boolean;
    onSelect: () => void;
};

export function ConversationItem({
    conversation,
    active,
    onSelect,
}: ConversationItemProps) {
    const lastMessage = conversation.messages[conversation.messages.length - 1];

    const activeClasses = active
        ? 'border-on-surface bg-surface'
        : 'border-transparent bg-white hover:bg-surface';

    return (
        <button
            type="button"
            onClick={onSelect}
            aria-pressed={active}
            className={`flex w-full items-start gap-3 border-l-4 p-4 text-left transition-colors ${activeClasses}`}
        >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-inverse-surface text-sm font-bold text-white">
                {conversation.initials}
            </div>

            <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-sm font-bold">
                            {conversation.name}
                        </span>

                        {conversation.unread && (
                            <>
                                <span
                                    aria-hidden="true"
                                    className="h-2 w-2 shrink-0 rounded-full bg-blue-600"
                                />
                                <span className="sr-only">
                                    Unread conversation
                                </span>
                            </>
                        )}
                    </div>

                    <span className="shrink-0 text-xs text-secondary">
                        {lastMessage?.time}
                    </span>
                </div>

                <p className="truncate text-sm text-secondary">
                    {conversation.jobTitle}
                </p>

                <p className="mt-1 truncate text-xs text-on-surface">
                    {lastMessage?.text ?? 'No messages yet.'}
                </p>
            </div>
        </button>
    );
}
