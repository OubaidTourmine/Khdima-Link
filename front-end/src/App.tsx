import { useContext, useEffect, useSyncExternalStore } from 'react';
import { AuthContext } from './context/AuthContext';
import { Home } from './pages/Home';
import { SignUp } from './pages/SignUp';
import { SignIn } from './pages/SignIn';
import { CandidateJobs } from './pages/CandidateJobs';
import { CandidateJobDetails } from './pages/CandidateJobDetails';
import { Dashboard }  from './pages/Dashboard';
import { mockJobs } from './data/mockJobs';
import ApplicationForm from './components/candidate/ApplicationForm';
import CandidateJobApply from './pages/CandidateJobApply';

function readLocation() {
  return window.location.href;
}

function subscribeToLocation(onChange: () => void) {
  window.addEventListener('popstate', onChange);
  window.addEventListener('app:navigate', onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener('app:navigate', onChange);
  };
}

function navigate(path: string, replace = false) {
  if (replace) window.history.replaceState(null, '', path);
  else window.history.pushState(null, '', path);
  window.dispatchEvent(new Event('app:navigate'));
}

function App() {
  const location = useSyncExternalStore(subscribeToLocation, readLocation);
  const { pathname, searchParams } = new URL(location);
  const jobDetailsMatch = pathname.match(/^\/candidate\/jobs\/(\d+)$/);
  const jobApplyMatch = pathname.match(/^\/candidate\/jobs\/(\d+)\/apply$/);

  const auth = useContext(AuthContext);
  const applyJobId = jobApplyMatch?.[1];
  const signInUrl = applyJobId && !auth?.session
    ? `/sign-in?jobId=${applyJobId}`
    : null;
  const returnJobId = searchParams.get('jobId');
  const jobId = returnJobId && /^\d+$/.test(returnJobId) ? Number(returnJobId) : 0;
  const jobDetailsUrl = pathname === '/sign-in' && auth?.session && jobId > 0 && jobId <= 2147483647
    ? `/candidate/jobs/${jobId}`
    : null;
  const redirectUrl = signInUrl ?? jobDetailsUrl;

  useEffect(() => {
    if (redirectUrl) navigate(redirectUrl, true);
  }, [redirectUrl]);

  if (redirectUrl) return null;
  if (pathname === '/sign-in')
    return <SignIn />
  if (pathname === '/sign-up')
    return <SignUp />
  if (pathname === '/candidate/jobs')
    return <CandidateJobs />
  if (jobDetailsMatch)
    return <CandidateJobDetails jobId={Number(jobDetailsMatch[1])} onApply={navigate} />
  if (pathname === '/candidate/dashboard')
    return < Dashboard
      jobs= {mockJobs}
      appliedJobIds={[]}
    />
  if (pathname === '/candidate/application-preview')
    return (
      <ApplicationForm
        job={mockJobs[0]}
        onSubmit={(data) => console.log('Application:', data)}
        onCancel={() => {
        window.location.href = '/candidate/jobs';
      }}
    />
    )
  if (applyJobId && auth?.session) {
    return (
      <CandidateJobApply
        key={applyJobId}
        jobId={Number(applyJobId)}
        accessToken={auth.session.accessToken}
      />
    );
  }
  return <Home />;
}

export default App;
