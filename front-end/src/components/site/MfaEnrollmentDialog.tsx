import { useContext, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { enableMfa, enrollMfa } from '../../services/mfa';
import type { MfaEnrollment } from '../../types/mfa';
import { QRCodeSVG } from 'qrcode.react';
import { AuthContext } from '../../context/AuthContext';
import { FormField } from '../ui/FormField';
import { GoogleAuthButton } from '../ui/GoogleAuthButton';
import { Icon } from '../ui/Icon';

type Props = {
    accessToken: string;
    onClose: () => void;
};

export function MfaEnrollmentDialog({ accessToken, onClose }: Props) {
    const dialog = useRef<HTMLDialogElement>(null);
    const auth = useContext(AuthContext);
    const [pending, setPending] = useState(false);
    const [enrollment, setEnrollment] = useState<MfaEnrollment | null>(null);
    const setupKey = enrollment?.secret ?? '';
    const [code, setCode] = useState('');
    const [copyStatus, setCopyStatus] = useState('');
    const [error, setError] = useState('');

    useLayoutEffect(() => {
        const modal = dialog.current!;
        modal.showModal();
        return () => modal.close();
    }, []);

    async function confirm(proof: { password: string } | { googleCode: string }) {
        if (!dialog.current?.open || pending || setupKey) return;
        setError('');
        setPending(true);
        try {
            const setup = await enrollMfa(accessToken, proof);
            if (!setup.secret) throw new Error('Setup key unavailable.');
            setEnrollment(setup);
        } catch (err) {
            const message = err instanceof Error ? err.message : '';
            if (message === 'Reauthentication failed' || message === 'Invalid Google credential') {
                setError('Check your password or use the Google account linked to this profile.');
            } else if (message === 'Invalid or expired token') {
                setError('Your session expired. Please sign in again.');
            } else if (message === 'Two-factor authentication is already enabled') {
                setError('Two-factor authentication is already enabled.');
            } else {
                setError('Could not start 2FA setup. Please try again.');
            }
        } finally {
            setPending(false);
        }
    }

    async function verifyCode(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!auth || pending || code.length !== 6) return;
        setPending(true);
        setError('');
        try {
            const result = await enableMfa(accessToken, code);
            if (!result.enabled) throw new Error();
            auth.setSession(null);
            window.location.replace('/sign-in');
        } catch (err) {
            const message = err instanceof Error ? err.message : '';
            setCode('');
            if (message === 'Invalid authenticator code') {
                setError('Invalid code. Enter the latest code from your authenticator.');
            } else if (message.includes('enrollment')) {
                setError('Setup changed. Close this window and start again.');
            } else if (message === 'Invalid or expired token') {
                setError('Your session expired. Sign in again to restart setup.');
            } else {
                setError('Could not confirm activation. Check your 2FA status before retrying.');
            }
        } finally {
            setPending(false);
        }
    }

    async function copySetupKey() {
        try {
            await navigator.clipboard.writeText(setupKey);
            setCopyStatus('Setup key copied.');
        } catch {
            setCopyStatus('Select the key and copy it manually.');
        }
    }

    function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const password = new FormData(event.currentTarget).get('password');
        if (typeof password !== 'string' || !password) {
            setError('Enter your current password.');
            return;
        }
        void confirm({ password });
    }

    return (
        <dialog ref={dialog} onCancel={event => pending ? event.preventDefault() : onClose()} aria-labelledby="mfa-title"
            className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white p-6 text-on-surface shadow-xl backdrop:bg-black/40">
            <div className="flex items-center gap-3">
                <span aria-hidden="true" className="grid size-10 place-items-center rounded-xl bg-primary-container">
                    <Icon name={setupKey ? 'qr_code_2' : 'lock'} />
                </span>
                <h2 id="mfa-title" className="text-lg font-bold">
                    {setupKey ? 'Set up Authenticator' : 'Confirm your identity'}
                </h2>
                <button type="button" disabled={pending} onClick={onClose} aria-label="Close" className="ml-auto grid size-8 place-items-center rounded-lg hover:bg-surface">
                    <Icon name="close" className="text-[20px]" />
                </button>
            </div>

            {enrollment ? (
                <form onSubmit={verifyCode} className="mt-5 space-y-4 text-sm">
                    {enrollment.otpauthUrl?.startsWith('otpauth://totp/') && (
                        <>
                            <p className="leading-6 text-secondary">
                                Open Google Authenticator, tap <strong>+</strong> and choose <strong>Scan a QR code</strong>.
                            </p>
                            <QRCodeSVG value={enrollment.otpauthUrl} size={216} level="M" marginSize={4}
                                title="Authenticator setup QR code"
                                className="mx-auto block h-auto max-w-full rounded-xl border border-outline-variant/50" />
                        </>
                    )}
                    <details open={!enrollment.otpauthUrl?.startsWith('otpauth://totp/')}>
                        <summary className="cursor-pointer font-semibold">Can't scan? Enter a setup key</summary>
                        <p className="my-2 leading-5 text-secondary">
                            Tap <strong>+</strong> → <strong>Enter a setup key</strong>. Name it KhdimaLink,
                            paste the key below, select <strong>Time based</strong> and tap <strong>Add</strong>.
                        </p>
                        <div className="flex items-center gap-3 rounded-xl bg-surface-container-low p-3">
                            <code className="min-w-0 flex-1 select-all break-all font-semibold">{setupKey}</code>
                            <button type="button" onClick={copySetupKey}
                                className="flex shrink-0 items-center gap-1 rounded-lg bg-white px-3 py-2 font-semibold shadow-sm hover:bg-surface">
                                <span aria-hidden="true"><Icon name="content_copy" className="text-[16px]" /></span>
                                Copy
                            </button>
                        </div>
                        <p role="status" className="mt-2 text-xs text-secondary">{copyStatus}</p>
                    </details>
                    <p className="text-xs text-secondary">Keep your QR code and setup key private.</p>
                    <div>
                        <label htmlFor="mfa-code" className="mb-2 block font-semibold">6-digit verification code</label>
                        <input id="mfa-code" type="text" inputMode="numeric" autoComplete="one-time-code"
                            value={code} disabled={pending} required placeholder="000000" pattern="[0-9]{6}"
                            onChange={event => setCode(event.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                            className="w-full rounded-xl border border-outline-variant/50 p-3 text-center font-mono text-xl tracking-[0.4em] focus:outline-primary" />
                    </div>
                    <p className="text-xs text-secondary">After verification, sign in again with a fresh authenticator code.</p>
                    {error && <p role="alert" className="rounded-xl bg-primary-container/30 p-3">{error}</p>}
                    <div className="flex justify-end gap-3">
                        <button type="button" disabled={pending} onClick={onClose} className="rounded-xl border border-outline-variant/50 px-5 py-2.5 font-semibold">Cancel</button>
                        <button type="submit" disabled={pending || code.length !== 6} className="rounded-xl bg-primary-container px-5 py-2.5 font-bold disabled:opacity-60">
                            {pending ? 'Verifying...' : 'Verify code'}
                        </button>
                    </div>
                </form>
            ) : (
                <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                    <fieldset disabled={pending}>
                        <FormField id="mfa-password" name="password" type="password" icon="lock"
                            label="Current password" autoComplete="current-password" placeholder="Enter your password" />
                    </fieldset>
                    {import.meta.env.VITE_GOOGLE_CLIENT_ID && (
                        <>
                            <p className="text-center text-xs text-secondary">Or confirm with your Google account</p>
                            <GoogleAuthButton disabled={pending} onCode={googleCode => void confirm({ googleCode })} />
                        </>
                    )}
                    {error && <p role="alert" className="rounded-xl bg-primary-container/30 p-3 text-sm">{error}</p>}
                    <div className="flex justify-end gap-3">
                        <button type="button" onClick={onClose} className="rounded-xl border border-outline-variant/50 px-5 py-2.5 text-sm font-semibold">Cancel</button>
                        <button type="submit" disabled={pending} className="rounded-xl bg-primary-container px-5 py-2.5 text-sm font-bold hover:bg-primary-fixed disabled:opacity-60">
                            {pending ? 'Checking…' : 'Continue'}
                        </button>
                    </div>
                </form>
            )}
        </dialog>
    );
}
