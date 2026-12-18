import { Icon } from '../ui/Icon';
import { Logo } from '../ui/Logo';
import { FormField } from '../ui/FormField';
import { SocialButton } from '../ui/SocialButton';
import { AuthFooter } from './AuthFooter';
import { useContext, useState } from 'react';
import type { FormEvent } from 'react';
// Send sign-in requests using the auth service.
import { AuthContext } from '../../context/AuthContext';
import type { AuthSession } from '../../types/auth';

// import { login } from '../../services/auth';
import { login, googleLogin } from '../../services/auth';
import { GoogleAuthButton } from '../ui/GoogleAuthButton';

// Client-side validation: each optional field holds an error message.
type SignInErrors = {
    email?: string;
    password?: string;
}

export function SignInForm() {
    // Keep the messages from the most recent submit in React state.
    const [errors, setErrors] = useState<SignInErrors>({});
    // Store backend or connection errors and track the request while it runs.
    const [serverError, setServerError] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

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
            );

            // The backend rejected the login credentials.
            if (response.status === 401) {
                setServerError('Email or password is incorrect.');
                return;
            }

            // Extra verification is required; MFA is not implemented yet.
            if (response.status === 202) {
                setServerError('Extra verification is required.');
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
                setServerError('Extra verification is required.');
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

    return (
        <section className="flex min-h-[calc(100svh-1.5rem)] w-full min-w-0 flex-col items-center justify-between px-3 py-6 sm:min-h-[calc(100svh-2rem)] sm:px-8 md:px-12 lg:w-1/2 lg:px-12 lg:py-12 xl:px-20">
            <div className="flex w-full flex-wrap items-center justify-between gap-3 border-b border-outline-variant/30 pb-4 lg:hidden">
                <a href="/" className="inline-flex items-center gap-1.5 text-sm text-secondary hover:text-on-surface">
                    <Icon name="arrow_back" className="text-[18px]" />
                    Back to Home
                </a>
                <Logo badgeTone="primary" />
            </div>
            <div className="my-auto w-full max-w-md py-6 lg:py-8">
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
                        labelAction={
                            <a
                                href="/forgot-password"
                                className="text-xs font-semibold text-secondary hover:text-on-surface hover:underline"
                            >
                                Forgot password?
                            </a>
                        }
                        error={errors.password}
                    />

                    {/* UI only: session duration is currently controlled by the backend. */}
                    <div className="flex items-center gap-2.5 pt-1">
                        <input
                            id="signin-remember"
                            name="remember"
                            type="checkbox"
                            defaultChecked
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

                {/* Social sign-in remains UI-only until OAuth is connected. */}
                <div className="grid grid-cols-2 gap-3">
                    {/* <SocialButton>
                        <img src="/google.png" alt="" className="h-4 w-4 shrink-0 object-contain" />
                        Google
                    </SocialButton> */}
                    <GoogleAuthButton
                        onCredential={handleGoogleSignIn}
                        text="signin_with"
                        disabled={isSubmitting}
                    />
                    <SocialButton>
                        <img src="/42.png" alt="" className="h-5 w-5 shrink-0 object-contain" />
                        Network
                    </SocialButton>
                </div>

                <p className="mt-6 text-center text-sm text-secondary">
                    Don't have an account?{' '}
                    <a href="/sign-up" className="font-bold text-[#10131A] hover:underline">
                        Create an account
                    </a>
                </p>
            </div>
            <AuthFooter />
        </section>
    );
}
