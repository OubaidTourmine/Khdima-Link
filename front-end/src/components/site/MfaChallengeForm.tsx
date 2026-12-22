import { useState, type FormEvent } from 'react';
import { verifyMfaChallenge } from '../../services/mfa';
import type { MfaChallenge } from '../../types/mfa';
import type { AuthSession } from '../../types/auth';
import { AuthFormPanel } from './AuthFormPanel';
import { Icon } from '../ui/Icon';

type Props = {
    challenge: MfaChallenge;
    rememberMe?: boolean;
    onSuccess: (session: AuthSession) => void;
    onCancel: () => void;
};

export function MfaChallengeForm({ challenge, rememberMe = false, onSuccess, onCancel }: Props) {
    const [code, setCode] = useState('');
    const [pending, setPending] = useState(false);
    const [error, setError] = useState('');
    const normalized = code.replace(/\s/g, '');
    const valid = /^\d{6}$/.test(normalized);

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (pending || !valid) return;
        setPending(true);
        setError('');
        try {
            const session = await verifyMfaChallenge(challenge.challengeToken, normalized, rememberMe);
            onSuccess(session);
        } catch (err) {
            const message = err instanceof Error ? err.message : '';
            if (message.includes('expired two-factor challenge')) {
                setError('This sign-in expired. Go back and sign in again.');
            } else if (message.includes('already used')) {
                setError('Invalid or used code. Wait for a new code and try again.');
            } else {
                setError('Could not verify your code. Please try again later.');
            }
        } finally {
            setPending(false);
        }
    }

    return (
        <AuthFormPanel>
            <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-primary-container/30 px-3 py-1 text-xs font-bold uppercase tracking-wide text-on-primary-container">
                <span aria-hidden="true"><Icon name="shield_lock" className="text-[14px]" /></span>
                Secure sign-in
            </div>
            <h1 className="mb-2 text-2xl font-extrabold tracking-tight text-[#10131A] sm:text-3xl">
                Two-factor verification
            </h1>
            <p id="code-hint" className="mb-6 text-sm leading-relaxed text-secondary">
                Enter the current 6-digit code from your authenticator app.
            </p>
            <form onSubmit={submit} aria-busy={pending} className="space-y-4">
                <div>
                    <label htmlFor="login-code" className="mb-1.5 block text-xs font-bold uppercase tracking-wider">
                        Verification code
                    </label>
                    <input id="login-code" autoComplete="one-time-code" spellCheck={false}
                        aria-describedby="code-hint" placeholder="000000"
                        inputMode="numeric" value={code} disabled={pending}
                        onChange={event => setCode(event.target.value)}
                        className="h-14 w-full rounded-xl border border-outline-variant/50 bg-white pl-[0.45em] text-center text-xl font-semibold tracking-[0.45em] tabular-nums shadow-sm placeholder:text-secondary/40 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-container/60" />
                </div>
                {error && <p role="alert" className="rounded-xl bg-primary-container/30 p-3 text-sm">{error}</p>}
                <button type="submit" disabled={pending || !valid}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#10131A] px-4 text-base font-semibold text-white shadow-sm transition-colors hover:bg-[#292D3E] disabled:cursor-not-allowed disabled:opacity-60">
                    {pending ? 'Verifying...' : 'Verify code'}
                    <span aria-hidden="true"><Icon name={pending ? 'sync' : 'arrow_forward'} className={pending ? 'animate-spin text-[18px]' : 'text-[18px]'} /></span>
                </button>
                <button type="button" className="mx-auto flex items-center gap-2 py-2 text-sm font-semibold text-secondary hover:text-on-surface" disabled={pending} onClick={onCancel}>
                    <span aria-hidden="true"><Icon name="arrow_back" className="text-[18px]" /></span>
                    Go back
                </button>
            </form>
        </AuthFormPanel>
    );
}
