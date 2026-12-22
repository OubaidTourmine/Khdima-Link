import { Icon } from '../ui/Icon';
import { AuthFormPanel } from './AuthFormPanel';
import { FormField } from '../ui/FormField';
import { FortyTwoAuthButton } from '../ui/FortyTwoAuthButton';
import { useContext, useState } from 'react';
import type { FormEvent } from 'react';
// Send sign-in requests using the auth service.
import { AuthContext } from '../../context/AuthContext';
import type { AuthSession } from '../../types/auth';

// import { login } from '../../services/auth';
import { login, googleLogin } from '../../services/auth';
import { MfaChallengeForm } from './MfaChallengeForm';
import type { MfaChallenge } from '../../types/mfa';
import { GoogleAuthButton } from '../ui/GoogleAuthButton';

// Client-side validation: each optional field holds an error message.
type SignInErrors = {
    email?: string;
    password?: string;
}

export function SignInForm({ initialError = '' }: { initialError?: string }) {
    // Keep the messages from the most recent submit in React state.
    const [errors, setErrors] = useState<SignInErrors>({});
    // Store backend or connection errors and track the request while it runs.
    const [serverError, setServerError] = useState(initialError);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [rememberMe, setRememberMe] = useState(true);
    const [challenge, setChallenge] = useState<(MfaChallenge & { rememberMe: boolean }) | null>(null);

    const auth = useContext(AuthContext);

    if (auth === undefined) {
        throw new Error('SignInForm must be inside AuthProvider.');
    }

    const { setSession } = auth;

    // Check email format and a non-empty password; the server checks login.
    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        // Prevent another submit while a request is running.
        if (isSubmitting) {
            return;
        }
        // Clear the old error before the next attempt.
        setServerError('');

        const form = event.currentTarget;

        const emailInput = form.elements.namedItem('email') as HTMLInputElement;
        const passWordInput = form.elements.namedItem('password') as HTMLInputElement;

        const nextErrors: SignInErrors = {};

        if (emailInput.value.trim() === '') {
            nextErrors.email = 'Please enter your email.';
        } else if (emailInput.validity.typeMismatch) {
            nextErrors.email = 'Please enter a valid email.';
        }

        if (passWordInput.value === '') {
            nextErrors.password = 'Please enter your password.';
        }

        // New state shows errors and clears old ones after a corrected submit.
        setErrors(nextErrors);

        if (Object.keys(nextErrors).length > 0) {
            return;
        }

        // Start loading after client-side validation passes.
        setIsSubmitting(true);

        try {
            // Send the email and password and wait for the backend response.
            const response = await login(
                emailInput.value.trim(),
                passWordInput.value,
                rememberMe,
            );

            // The backend rejected the login credentials.
            if (response.status === 401) {
                setServerError('Email or password is incorrect.');
                return;
            }

            if (response.status === 202) {
                const data: MfaChallenge = await response.json();
                setChallenge({ ...data, rememberMe });
                return;
            }

            // Handle other unsuccessful backend responses.
            if (!response.ok) {
                setServerError('Sign in failed. Please try again later.');
                return;
            }

            const data: AuthSession = await response.json();

            setSession(data);

        } catch {
            // The request failed, for example due to network or CORS.
            setServerError('Could not connect. Please try again.');
        } finally {
            // Stop loading when the request finishes.
            setIsSubmitting(false);
        }
    }


    // about google auth
    async function handleGoogleSignIn(idToken: string) {
        if (isSubmitting) return;
        setServerError('');
        setIsSubmitting(true);

        try {
            const response = await googleLogin(idToken);

            if (response.status === 202) {
                const data: MfaChallenge = await response.json();
                setChallenge({ ...data, rememberMe: false });
                return;
            }

            if (response.status === 400) {
                setServerError('No account found for this Google email. Please create an account and choose your role.');
                return;
            }

            if (response.status === 409) {
                setServerError('An account with this email already exists. Sign in with your password.');
                return;
            }

            if (!response.ok) {
                setServerError('Google sign in failed. Please try again.');
                return;
            }

            const data: AuthSession = await response.json();
            setSession(data);
        } catch {
            setServerError('Could not connect. Please try again.');
        } finally {
            setIsSubmitting(false);
        }
    }

    if (challenge) {
        return (
            <MfaChallengeForm
                challenge={challenge}
                rememberMe={challenge.rememberMe}
                onSuccess={setSession}
                onCancel={() => setChallenge(null)}
            />
        );
    }

    return (
        <AuthFormPanel>
                <div className="mb-6">
                    <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-primary-container/30 px-3 py-1 text-xs font-bold uppercase tracking-wide text-on-primary-container">
                        <Icon name="lock_open" className="text-[14px]" />
                        Welcome to KhdimaLink
                    </div>
                    <h1 className="mb-2 text-2xl font-extrabold tracking-tight text-[#10131A] sm:text-3xl">
                        Welcome back
                    </h1>
                    <p className="text-sm leading-relaxed text-secondary">
                        Sign in to continue your KhdimaLink journey.
                    </p>
                </div>

                <form className="space-y-4" onSubmit={handleSubmit} noValidate aria-busy={isSubmitting}>
                    {/* Show backend or connection errors to the user. */}
                    {serverError && (
                        <p
                            role="alert"
                            className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
                        >
                            {serverError}
                        </p>
                    )}
                    <FormField
                        id="signin-email"
                        name="email"
                        label="Email"
                        icon="mail"
                        type="email"
                        placeholder="name@example.com"
                        autoComplete="username"
                        error={errors.email}
                    />

                    <FormField
                        id="signin-password"
                        name="password"
                        label="Password"
                        icon="lock"
                        type="password"
                        placeholder="Enter your password"
                        autoComplete="current-password"
                        error={errors.password}
                    />

                    <div className="flex items-center gap-2.5 pt-1">
                        <input
                            id="signin-remember"
                            name="remember"
                            type="checkbox"
                            checked={rememberMe}
                            onChange={(event) => setRememberMe(event.target.checked)}
                            disabled={isSubmitting}
                            className="h-4 w-4 shrink-0 cursor-pointer accent-[#10131A]"
                        />
                        <label
                            htmlFor="signin-remember"
                            className="cursor-pointer text-xs text-secondary"
                        >
                            Remember me
                        </label>
                    </div>
                    <button
                        type="submit"
                        disabled={isSubmitting}
                        className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#10131A] px-4 text-base font-semibold text-white shadow-sm transition-colors hover:bg-[#292D3E] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                        {isSubmitting ? 'Signing in...' : 'Sign In'}
                        <span aria-hidden="true">
                            <Icon name={isSubmitting ? 'sync' : 'arrow_forward'} className={isSubmitting ? 'animate-spin text-[18px]' : 'text-[18px]'} />
                        </span>
                    </button>
                </form>

                <div className="my-6 flex items-center gap-3">
                    <span className="h-px flex-1 bg-outline-variant/50" />
                    <span className="text-xs font-semibold uppercase tracking-wider text-secondary">
                        Or continue with
                    </span>
                    <span className="h-px flex-1 bg-outline-variant/50" />
                </div>

                <div className="grid grid-cols-2 gap-3">
                    <GoogleAuthButton
                        onCredential={handleGoogleSignIn}
                        text="signin_with"
                        disabled={isSubmitting}
                    />
                    <FortyTwoAuthButton
                        rememberMe={rememberMe}
                        disabled={isSubmitting}
                        setPending={setIsSubmitting}
                    />
                </div>

                <p className="mt-6 text-center text-sm text-secondary">
                    Don't have an account?{' '}
                    <a href="/sign-up" className="font-bold text-[#10131A] hover:underline">
                        Create an account
                    </a>
                </p>
        </AuthFormPanel>
    );
}
