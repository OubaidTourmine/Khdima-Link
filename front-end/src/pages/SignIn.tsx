import { useContext, useEffect } from 'react';
import { AuthContext } from '../context/AuthContext';
import { AuthVisual } from '../components/site/AuthVisual';
import { SignInForm } from '../components/site/SignInForm';

export function SignIn() {
  const auth = useContext(AuthContext);

  const session = auth?.session;


  
  useEffect(() => {
    if (!session) {
      return;
    }

    if (session.user.role === 'CANDIDATE') {
      const next = new URLSearchParams(window.location.search).get('next');
      const destination = next === '/candidate/jobs' ? next : '/candidate/interviews';
      window.history.replaceState(null, '', destination);
      window.dispatchEvent(new PopStateEvent('popstate'));
      return;
    }

    if (session.user.role === 'RECRUITER') {
      window.history.replaceState(null, '', '/recruiter/interviews');
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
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
        <SignInForm />
      )}
    </main>
  );
}
