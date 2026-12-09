import type { Conversation } from '../../types/chat';

type ConversationItemProps = {
    conversation: Conversation;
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
            <span className="relative shrink-0">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-inverse-surface text-sm font-bold text-white">
                    {conversation.initials}
                </span>

                <span className="absolute -bottom-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full border-2 border-white bg-primary-container px-0.5 text-[9px] font-bold text-on-surface">
                    {conversation.companyInitial}
                </span>
            </span>

            <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5">
                        
                        <span className="truncate text-sm font-bold">
                            {conversation.name}
                        </span>

                        {conversation.unread && (
                            // React Fragment <>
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
                    </span>

                    <span className="shrink-0 text-[11px] text-secondary">
                        {lastMessage?.time}
                    </span>
                </span>

                <span className="mt-0.5 block truncate text-xs text-on-surface">
                    {conversation.company} • {conversation.role}
                </span>

                <span className="mt-1 block truncate text-xs text-secondary">
                    {lastMessage?.text ?? 'No messages yet.'}
                </span>
            </span>
        </button>
    );
}
