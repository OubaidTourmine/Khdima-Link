import type { RecruiterConversation } from '../../types/chat';

type ChatHeaderProps = {
    conversation: RecruiterConversation;
};

export function ChatHeader({ conversation }: ChatHeaderProps) {
    return (
        <header className="flex h-16 shrink-0 items-center gap-3 border-b border-outline-variant/30 px-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-inverse-surface text-sm font-bold text-white">
                {conversation.initials}
            </div>

            <div className="min-w-0">
                <h2 className="truncate text-sm font-bold text-on-surface">
                    {conversation.name}
                </h2>

                <p className="truncate text-sm text-secondary">
                    {conversation.jobTitle}
                </p>
            </div>
        </header>
    );
}
