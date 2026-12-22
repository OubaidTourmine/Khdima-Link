import { useContext, useEffect } from 'react';
import { AuthContext } from '../context/AuthContext';
import { recruiterSetupPath } from '../recruiter/services/recruiterWorkspace';
import { AuthVisual } from '../components/site/AuthVisual';
import { SignUpForm } from '../components/site/SignUpForm';
import { workspaceHome } from '../utils/navigation';

export function SignUp() {
  const auth = useContext(AuthContext);
  const session = auth?.session;
  const role = new URLSearchParams(window.location.search).get('role');

useEffect(() => {
    if (!session || session.user.role === 'ADMIN') {
        return;
    }

    const destination =
        session.user.role === 'RECRUITER'
            ? recruiterSetupPath
            : workspaceHome(session.user.role);

    window.history.replaceState(null, '', destination);
    window.dispatchEvent(new PopStateEvent('popstate'));
}, [session]);

  return (
    <main className="flex min-h-screen flex-col bg-surface p-4 font-body-md text-on-surface lg:flex-row">
      <AuthVisual
        description="One platform for professionals seeking their next role and companies building great teams."
        title="Connecting Talent & Opportunity"
        imageSrc="/signup-recruiting.jpg"
        compact
      />
      <SignUpForm role={role === 'RECRUITER' ? 'RECRUITER' : 'CANDIDATE'} />
    </main>
  );
}
