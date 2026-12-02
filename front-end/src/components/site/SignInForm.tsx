import { Icon } from '../ui/Icon';
import { FormField } from '../ui/FormField';
import { SocialButton } from '../ui/SocialButton';
import { AuthFooter } from './AuthFooter';
// import { useState } from 'react';
import { useContext, useState } from 'react';
import type { FormEvent } from 'react';
// Send sign-in requests using the auth service.
// import { login } from '../../services/auth';
import { mockLogin } from '../../services/mockAuth';
// [ADD ...]
import { AuthContext } from '../../context/AuthContext';
import type { AuthSession } from '../../types/auth';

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
    const [successMessage, setSuccessMessage] = useState('');

    // [ADD ...]
    const auth = useContext(AuthContext);

    if (auth === undefined) {
        throw new Error('SignInForm must be inside AuthProvider.');
    }

    const { setSession } = auth;

    // Check email format and a non-empty password; the server checks login.
    async function handeleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        // Prevent another submit while a request is running.
        if (isSubmitting) {
            return;
        }
        // Clear the old error before the next attempt.
        setServerError('');
        setSuccessMessage('');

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

        // ADD [...]
        if (Object.keys(nextErrors).length > 0) {
            return;
        }

        // Backend connection disabled for now.
        // Start loading after client-side validation passes.
        setIsSubmitting(true);

        try {
            // Send the email and password and wait for the backend response.
            const response = await mockLogin(
                emailInput.value.trim(),
                passWordInput.value,
            );
            console.log(response);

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
            // const data = await response.json();
            // setSuccessMessage(`Welcome, ${data.user.firstName}!`);

            // [ADD ...]
            const data: AuthSession = await response.json();

            setSession(data);
            setSuccessMessage(`Welcome, ${data.user.firstName}!`);

        } catch {
            // The request failed, for example due to network or CORS.
            setServerError('Could not connect. Please try again.');
        } finally {
            // Stop loading when the request finishes.
            setIsSubmitting(false);
        }
    }

    return (
        <section className="flex w-full flex-col items-center px-6 py-8 lg:w-1/2">
            <div className="my-auto w-full max-w-md">
                <div className="mb-6 flex h-10 w-10 items-center justify-center rounded-xl bg-[#10131A] text-[#ECE89D] shadow-sm">
                    <Icon name="lock_open" className="text-[20px]" />
                </div>
                <h1 className="mb-2 text-3xl font-extrabold tracking-tight text-[#10131A] sm:text-4xl">
                    Welcome back
                </h1>
                <p className="mb-8 text-sm text-secondary sm:text-base">
                    Enter your credentials to access your KhdimaLink account.
                </p>

                <form className="space-y-5" onSubmit={handeleSubmit} noValidate>
                    {successMessage && (
                        <p
                            role="status"
                            className="rounded-lg bg-primary-container/30 p-3 text-sm text-on-surface"
                        >
                            {successMessage}
                        </p>
                    )}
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
                            className="cursor-pointer text-sm text-secondary"
                        >
                            Remember me for 30 days
                        </label>
                    </div>
                    <button
                        type="submit"
                        disabled={isSubmitting}
                        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#10131A] px-4 text-base font-semibold text-white shadow-sm transition-colors hover:bg-[#292D3E] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                        {isSubmitting ? 'Signing in...' : 'Sign In'}
                        <Icon name="arrow_forward" className="text-[20px]" />
                    </button>
                </form>

                <div className="my-7 flex items-center gap-3">
                    <span className="h-px flex-1 bg-outline-variant/50" />
                    <span className="text-xs font-semibold uppercase tracking-wider text-secondary">
                        Or continue with
                    </span>
                    <span className="h-px flex-1 bg-outline-variant/50" />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <SocialButton>
                        <img
                            src="/google.png"
                            alt=""
                            className="h-4 w-4 shrink-0 object-contain"
                        />
                        Google
                    </SocialButton>
                    <SocialButton>
                        <img
                            src="/42.png"
                            alt=""
                            className="h-5 w-5 shrink-0 object-contain"
                        />
                        Network
                    </SocialButton>
                </div>

                <p className="mt-7 text-center text-sm text-secondary">
                    Don't have an account? {' '}
                    <a
                        href="/sign-up"
                        className="font-bold text-[#10131A] no-underline hover:underline"
                    >
                        Create an account
                    </a>
                </p>
            </div>
            <AuthFooter />
        </section>
    );
}
