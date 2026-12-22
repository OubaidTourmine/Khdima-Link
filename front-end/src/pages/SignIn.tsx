import { useContext, useEffect } from 'react';
import { AuthContext } from '../context/AuthContext';
import { recruiterSetupPath } from '../recruiter/services/recruiterWorkspace';
import { AuthVisual } from '../components/site/AuthVisual';
import { SignInForm } from '../components/site/SignInForm';
import { navigate, workspaceHome } from '../utils/navigation';

export function SignIn({ initialError = '' }: { initialError?: string }) {
  const auth = useContext(AuthContext);

  const session = auth?.session;

  useEffect(() => {
    if (!session) {
      // Keep the form's initial error, but don't replay it after a reload.
      if (window.location.pathname !== '/sign-in') {
        navigate('/sign-in', { replace: true });
      }
      return;
    }
    if (session.user.role === 'ADMIN') return;

    const destination =
        session.user.role === 'RECRUITER'
            ? recruiterSetupPath
            : workspaceHome(session.user.role);

    navigate(destination, { replace: true });
  }, [session]);

  if (auth === undefined) throw new Error('SignIn must be inside AuthProvider.');

  return (
    <main className="flex min-h-screen flex-col bg-surface p-3 font-body-md text-on-surface sm:p-4 lg:flex-row">
      <AuthVisual
        badge="For Candidates & Recruiters"
        title="One Platform. Every Opportunity."
        description="Find your next role or connect with the talent your company needs."
        imageSrc="/signup-recruiting.jpg"
        desktopOnly
      />

      {session ? (
        <section className="flex w-full flex-col items-center justify-center gap-3 px-6 py-8 lg:w-1/2">
          <h1 className="text-3xl font-bold">
            Welcome, {session.user.firstName}!
          </h1>

          <p className="text-secondary">{session.user.email}</p>

          <p role="status" className="text-sm text-secondary">
            You are signed in.
          </p>
        </section>
      ) : (
        <SignInForm initialError={initialError} />
      )}
    </main>
  );
}
