import { Icon } from '../ui/Icon';
import { FormField } from '../ui/FormField';
import { FortyTwoAuthButton } from '../ui/FortyTwoAuthButton';
import { AuthFooter } from './AuthFooter';
import { useContext, useState } from 'react';
import type { FormEvent } from 'react';
import { navigate } from '../../utils/navigation';
import { validateSignUp } from '../../utils/validateSignUp';
import type { SignUpErrors } from '../../utils/validateSignUp';
import { SignUpRoleSelector } from '../ui/SignUpRoleSelector';

import type { AuthSession, RegisterData } from '../../types/auth';
import { register, login, googleLogin } from '../../services/auth';
import { MfaChallengeForm } from './MfaChallengeForm';
import type { MfaChallenge } from '../../types/mfa';
import { AuthContext } from '../../context/AuthContext';
import { GoogleAuthButton } from '../ui/GoogleAuthButton';

type SignUpFormProps = {
  role: 'CANDIDATE' | 'RECRUITER';
};

export function SignUpForm({ role }: SignUpFormProps) {
  const [selectedRole, setSelectedRole] =
    useState<RegisterData['role']>(role);
  // Keep the sign-up errors from the latest submit in React state.
  const [errors, setErrors] = useState<SignUpErrors>({});
  const [serverError, setServerError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [challenge, setChallenge] = useState<MfaChallenge | null>(null);

  // about auth google
  const auth = useContext(AuthContext);
  if (auth === undefined) {
    throw new Error('SignUpForm must be inside AuthProvider.');
  }
  const { setSession } = auth;

  // Validate the form before sending a registration request to the API.
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSubmitting) {
      return;
    }

    setServerError('');

    const nextErrors = validateSignUp(event.currentTarget);

    // Show new messages and clear old errors from fixed fields.
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    const form = event.currentTarget;

    const firstNameInput = form.elements.namedItem('firstName') as HTMLInputElement;
    const lastNameInput = form.elements.namedItem('lastName') as HTMLInputElement;
    const emailInput = form.elements.namedItem('email') as HTMLInputElement;
    const passwordInput = form.elements.namedItem('password') as HTMLInputElement;

    const data: RegisterData = {
      firstName: firstNameInput.value.trim(),
      lastName: lastNameInput.value.trim(),
      email: emailInput.value.trim(),
      password: passwordInput.value,
      role: selectedRole,
    };

    setIsSubmitting(true);

    try {
      const response = await register(data);

      if (response.status === 409) {
        setServerError('This email already has an account.');
        return;
      }

      if (response.status !== 201) {
        setServerError('Could not create your account. Please try again.');
        return;
      }

      if (data.role === 'RECRUITER') {
        try {
          const signIn = await login(data.email, data.password, false);
          if (signIn.status === 200) {
            setSession(await signIn.json());
            return;
          }
        } catch {
          // Registration succeeded. The sign-in page can retry starting the session.
        }
      }
      navigate('/sign-in', { replace: true });
    } catch {
      setServerError('Something went wrong. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  }

  // about auth google
  async function handleGoogleSignUp(googleCode: string) {
    if (isSubmitting) return;
    setServerError('');
    setIsSubmitting(true);

    try {
      const response = await googleLogin(googleCode, selectedRole);
      if (response.status === 202) {
        setChallenge(await response.json());
        return;
      }

      if (response.status === 409) {
        setServerError('This email already has an account. Please sign in instead.');
        return;
      }

      if (!response.ok) {
        setServerError('Could not sign up with Google. Please try again.');
        return;
      }

      const data: AuthSession = await response.json();
      setSession(data);
    } catch {
      setServerError('Something went wrong. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  }

  if (challenge) {
    return <MfaChallengeForm challenge={challenge} onSuccess={setSession} onCancel={() => setChallenge(null)} />;
  }

  return (
    <section className="flex w-full flex-col items-center justify-center px-2 py-6 sm:px-8 lg:w-1/2 lg:px-12">
      <div className="my-auto w-full max-w-md">
        <div className="mb-4">
          <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-primary-container/30 px-3 py-1 text-xs font-bold uppercase tracking-wide text-on-primary-container">            <Icon name="person_add" className="text-[14px]" />
            <span>Join KhdimaLink</span>
          </div>
          <h1 className="mb-2 text-2xl font-extrabold tracking-tight text-[#10131A] sm:text-3xl">
            Create an account
          </h1>
          <p className="text-sm leading-relaxed text-secondary">
            KhdimaLink uses your name, email and role to create your account. Learn how to{' '}
            <a href="/privacy-policy#sec-9" className="font-semibold underline underline-offset-2">
              access, correct or object to the use of your data
            </a>.
          </p>
        </div>
        <form className="space-y-4" onSubmit={handleSubmit} noValidate>
          {serverError && (
            <p
              role="alert"
              className="rounded-lg bg-linear-to-r from-primary-container/60 to-primary-container/20 p-3 text-sm text-on-surface"
            >
              {serverError}
            </p>
          )}

          {/* selector sign-up */}
          <SignUpRoleSelector
            selectedRole={selectedRole}
            onRoleChange={setSelectedRole}
            disabled={isSubmitting} // stop switching in Submitting
          />

          <input type="hidden" name="role" value={selectedRole} />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              id="first-name"
              name="firstName"
              label="First Name"
              icon="person"
              type="text"
              placeholder="Jane"
              autoComplete="given-name"
              error={errors.firstName}
            />

            <FormField
              id="last-name"
              name="lastName"
              label="Last Name"
              icon="person"
              type="text"
              placeholder="Doe"
              autoComplete="family-name"
              error={errors.lastName}
            />
          </div>
          <FormField
            id="signup-email"
            name="email"
            label="Email"
            icon="mail"
            type="email"
            placeholder="name@example.com"
            autoComplete="email"
            error={errors.email}
          />
          <FormField
            id="signup-password"
            name="password"
            label="Create Password"
            icon="lock"
            type="password"
            placeholder="12–128 characters"
            autoComplete="new-password"
            error={errors.password}
          />
          <FormField
            id="confirm-password"
            name="confirmPassword"
            label="Confirm Password"
            icon="lock"
            type="password"
            placeholder="Repeat your password"
            autoComplete="new-password"
            error={errors.confirmPassword}
          />

          <div className="flex items-start gap-2">
            <input
              id="signup-terms"
              name="terms"
              type="checkbox"
              required
              className="mt-1 accent-primary"
              aria-invalid={Boolean(errors.terms)}
              aria-describedby={errors.terms ? 'signup-terms-error' : undefined}
            />

            <label htmlFor="signup-terms" className="text-sm text-secondary">
              I agree to the {' '}
              <a href="/terms" className="font-bold text-[#10131A] no-underline hover:underline">
                Terms of Service
              </a>
              {' and consent to the use of my account details as explained in the '}
              <a href="/privacy-policy" className="font-bold text-[#10131A] no-underline hover:underline">
                Privacy Policy.
              </a>
            </label>
          </div>
          {/* Terms is not a FormField, so show its error separately. */}
          {errors.terms && (
            <p id="signup-terms-error" className="mt-2 rounded-lg bg-linear-to-r from-primary-container/60 to-primary-container/20 px-3 py-2 text-sm text-on-surface">
              {errors.terms}
            </p>
          )}
          <button
            type="submit"
            disabled={isSubmitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#10131A] px-4 py-3 font-bold text-white transition-colors hover:bg-[#20242E] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? 'Creating account...' : 'Create account'}
            <Icon name="arrow_forward" className="text-[20px]" />
          </button>
        </form>

        <div className="my-4 flex items-center gap-3">
          <span className="h-px flex-1 bg-outline-variant/50" />
          <span className="text-xs text-secondary">
            OR CONTINUE WITH
          </span>
          <span className="h-px flex-1 bg-outline-variant/50" />
        </div>

        <div className={`grid grid-cols-1 gap-3 ${selectedRole === 'CANDIDATE' ? 'sm:grid-cols-2' : ''}`}>
          <GoogleAuthButton
            onCode={handleGoogleSignUp}
            disabled={isSubmitting}
          />
          {selectedRole === 'CANDIDATE' && (
            <FortyTwoAuthButton disabled={isSubmitting} />
          )}
        </div>

        <p className="mt-4 text-center text-sm text-secondary">
          Already have an account? {' '}
          <a href="/sign-in" className="font-bold text-[#10131A] no-underline hover:underline">
            Sign in
          </a>
        </p>
      </div>

      <AuthFooter />
    </section>
  );
}
