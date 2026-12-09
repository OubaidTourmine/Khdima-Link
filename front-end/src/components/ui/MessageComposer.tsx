import { useState } from 'react';
import type { FormEvent } from 'react';
import { Icon } from './Icon';

type MessageComposerProps = {
    onSend: (text: string) => void;
};

export function MessageComposer({
    onSend,
}: MessageComposerProps) {
    const [text, setText] = useState('');
    function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const messageText = text.trim();

        if (messageText === '') {
            return;
        }

        onSend(messageText);
        setText('');
    }

    return (
        <form
            onSubmit={handleSubmit}
            className="flex items-center gap-3 border-t border-outline-variant/30 p-4"
        >
            <input
                type="text"
                aria-label="Your message"
                placeholder="Write a message..."
                value={text}
                onChange={(event) => setText(event.target.value)}
                className="min-w-0 flex-1 rounded-xl border-0 bg-surface px-4 py-3 text-sm outline-none focus:ring-0"
            />

            <button
                type="submit"
                disabled={text.trim() === ''}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-primary-container px-5 py-3 text-sm font-bold text-on-surface transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
                <span className="text-sm leading-none">Send</span>
                <Icon name="send" className="text-[16px] leading-none" />
            </button>
        </form>
    );
}