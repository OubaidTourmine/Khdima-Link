import { useState } from 'react';
import type { FormEvent } from 'react';
import { Icon } from './Icon';

type MessageComposerProps = {
    onSend: (text: string) => Promise<boolean | 'read-only'>;
    disabled: boolean;
};

export function MessageComposer({
    onSend,
    disabled,
}: MessageComposerProps) {
    const [text, setText] = useState('');
    const [sending, setSending] = useState(false);
    const [failed, setFailed] = useState(false);
    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const messageText = text.trim();

        if (disabled || sending || messageText === '') {
            return;
        }

        setSending(true);
        setFailed(false);
        const sent = await onSend(messageText);
        if (sent === true) setText('');
        if (sent === false) setFailed(true);
        setSending(false);
    }

    return (
        <form
            onSubmit={handleSubmit}
            className="flex shrink-0 flex-wrap items-center gap-2 border-t border-outline-variant/30 p-2 sm:gap-3 sm:p-4"
        >
            {failed && !disabled && <p role="alert" className="w-full text-sm text-error">Send not confirmed. Check the conversation before trying again.</p>}
            <input
                disabled={disabled}
                readOnly={sending}
                maxLength={2000}
                type="text"
                aria-label="Your message"
                placeholder="Write a message..."
                value={text}
                onChange={(event) => setText(event.target.value)}
                className="min-w-0 flex-1 rounded-xl border-0 bg-surface px-3 py-3 text-base outline-none focus:ring-0 disabled:cursor-default disabled:opacity-60 sm:px-4 sm:text-sm"
            />

            <button
                type="submit"
                disabled={disabled || sending || text.trim() === ''}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-primary-container px-5 py-3 text-sm font-bold text-on-surface transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
                <span className="sr-only text-sm leading-none sm:not-sr-only">{sending ? 'Sending...' : 'Send'}</span>
                <Icon name="send" className="text-[16px] leading-none" />
            </button>
        </form>
    );
}
