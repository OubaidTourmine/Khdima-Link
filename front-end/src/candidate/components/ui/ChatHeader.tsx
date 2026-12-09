import type { Conversation } from '../../types/chat';

type ChatHeaderProps = {
    conversation: Conversation;
};

export function ChatHeader({ conversation }: ChatHeaderProps) {
    return (
        <div className="flex h-16 shrink-0 items-center gap-3 border-b border-outline-variant/30 px-6">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-inverse-surface text-sm font-bold text-white">
                {conversation.initials}
            </div>

            <div className="min-w-0">
                <h2 className="truncate text-sm font-bold">
                    {conversation.name}
                </h2>

                <p className="truncate text-xs text-secondary">
                    <span className="font-semibold text-on-surface">
                        {conversation.company}
                    </span>
                    {' • '}
                    {conversation.role}
                </p>
            </div>
        </div>
    );
}
