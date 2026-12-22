import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { disableMfa } from '../../services/mfa';

type Props = {
    accessToken: string;
    onClose: () => void;
};

export function MfaManageDialog({ accessToken, onClose }: Props) {
    const dialog = useRef<HTMLDialogElement>(null);
    const [code, setCode] = useState('');
    const [pending, setPending] = useState(false);
    const [error, setError] = useState('');
    const [disabled, setDisabled] = useState(false);
    const title = 'Disable 2FA';
    const normalized = code.replace(/\s/g, '');
    const valid = /^\d{6}$/.test(normalized);

    useLayoutEffect(() => {
        const modal = dialog.current!;
        modal.showModal();
        return () => modal.close();
    }, []);

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!valid || pending) return;
        setPending(true);
        setError('');
        try {
            const result = await disableMfa(accessToken, normalized);
            if (result.enabled !== false) throw new Error();
            setDisabled(true);
        } catch (err) {
            const message = err instanceof Error ? err.message : '';
            if (message.includes('already used')) {
                setError('Invalid or used code. Wait for a new code and try again.');
            } else if (message === 'Invalid or expired token') {
                setError('Your session expired. Sign in again.');
            } else if (message.includes('not enabled')) {
                setError('2FA is already off. Reopen Settings to refresh.');
            } else {
                setError('Could not confirm the change. Reopen Settings to check 2FA.');
            }
        } finally {
            setCode('');
            setPending(false);
        }
    }

    return (
        <dialog ref={dialog} aria-label={title} onCancel={event => {
            event.preventDefault();
            if (!pending) onClose();
        }} className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white text-sm text-on-surface shadow-xl backdrop:bg-black/40">
            {disabled ? (
                <div className="space-y-4 p-6">
                    <h2 role="status" className="text-lg font-bold">2FA disabled</h2>
                    <p>You no longer need an authenticator code to sign in.</p>
                    <button type="button" onClick={onClose} className="w-full rounded-xl bg-primary-container p-3 font-bold">Done</button>
                </div>
            ) : (
                <form onSubmit={submit} className="space-y-4 p-6">
                    <h2 className="text-lg font-bold">{title}?</h2>
                    <p className="text-secondary">You will lose the extra sign-in protection.</p>
                    <label htmlFor="manage-code" className="block font-semibold">
                        6-digit authenticator code
                    </label>
                    <input id="manage-code" type="text" autoComplete="one-time-code"
                        inputMode="numeric" disabled={pending} value={code}
                        onChange={event => setCode(event.target.value)}
                        className="w-full rounded-xl border border-outline-variant/50 p-3 text-center font-mono text-base" />
                    {error && <p role="alert" className="rounded-xl bg-primary-container/30 p-3">{error}</p>}
                    <div className="flex justify-end gap-3">
                        <button type="button" disabled={pending} onClick={onClose} className="rounded-xl border border-outline-variant/50 px-4 py-2.5 font-semibold">Cancel</button>
                        <button type="submit" disabled={!valid || pending}
                            className="rounded-xl bg-red-700 px-4 py-2.5 font-bold text-white disabled:opacity-50">
                            {pending ? 'Verifying...' : title}
                        </button>
                    </div>
                </form>
            )}
        </dialog>
    );
}
