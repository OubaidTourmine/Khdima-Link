import type { ChatMessage } from '../../types/chat';

type MessageBubbleProps = {
    message: ChatMessage;
    currentRole: ChatMessage['sender'];
};

export function MessageBubble({
    message,
    currentRole,
}: MessageBubbleProps) {
    // const isCandidate = message.sender === 'candidate';
    const isOwnMessage = message.sender === currentRole;

    const alignmentClasses = isOwnMessage
        ? 'self-end items-end'
        : 'self-start items-start';

    const bubbleClasses = isOwnMessage
        ? 'rounded-tr-sm border-transparent bg-primary-container'
        : 'rounded-tl-sm border-outline-variant/30 bg-white';

    return (
        <div className={`flex max-w-[90%] flex-col sm:max-w-[75%] ${alignmentClasses}`} >
            <div
                className={`rounded-2xl border p-4 text-sm text-on-surface ${bubbleClasses}`}
            >
                <p className="whitespace-pre-wrap break-words leading-relaxed">
                    {message.text}
                </p>
            </div>

            <span className="mt-1 px-1 text-[11px] text-secondary">
                {message.time}
            </span>
        </div>
    );
}
