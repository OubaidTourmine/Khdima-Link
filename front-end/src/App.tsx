import { useEffect, useState } from 'react';
import { AuthProvider } from './context/AuthProvider';
import { CandidateCompanyProfile } from './candidate/pages/CandidateCompanyProfile';
import { NotificationsProvider } from './components/site/NotificationsMenu';
import { handleInternalLink } from './utils/navigation';
import { Home } from './pages/Home';
import { SignUp } from './pages/SignUp';
import { SignIn } from './pages/SignIn';
import { fortyTwoError } from './services/fortyTwo';
import { PrivacyPolicy } from './pages/legal-support/privacyPolicy';
import { TermsOfService } from './pages/legal-support/TermsofService';
import { HelpFAQ } from './pages/legal-support/HelpFAQ';
import { ContactUs } from './pages/legal-support/ContactUs';
import { Messages } from './candidate/pages/Messages';
import { RecruiterMessages } from './recruiter/pages/Messages';
import { Interviews } from './candidate/pages/Interviews';
import { InterviewDetails } from './candidate/pages/InterviewDetails';
import { RecruiterInterviews } from './recruiter/pages/Interviews';
import { RecruiterInterviewDetailsPage } from './recruiter/pages/InterviewDetails';
import { ProtectedRoute } from './components/site/ProtectedRoute';

import { CandidateApplications } from './candidate/pages/CandidateApplications';
import { CandidateProfile } from './candidate/pages/CandidateProfile';
import { CandidateApplicationDetails } from './candidate/pages/CandidateApplicationDetails';
import { CandidateJobs } from './candidate/pages/CandidateJobs';
import { CandidateJobDetails } from './candidate/pages/CandidateJobDetails';
import CandidateJobApply from './candidate/pages/CandidateJobApply';
import { RecruiterJobs } from './recruiter/pages/RecruiterJobs';
import { RecruiterProfile } from './recruiter/pages/RecruiterProfile';
import { RecruiterCompanyWorkspace } from './recruiter/pages/RecruiterCompanyWorkspace';
import { companyInvitationsPath, createCompanyPath } from './recruiter/pages/RecruiterSetup';
import { recruiterCompanyEditPath, recruiterCompanyPath, recruiterSetupPath, recruiterTeamPath } from './recruiter/services/recruiterWorkspace';
import { RecruiterJobApplicants } from './recruiter/pages/RecruiterJobApplicants';
import { RecruiterApplications } from './recruiter/pages/RecruiterApplications';
import { RecruiterApplicationDetails } from './recruiter/pages/RecruiterApplicationDetails';

function App() {
  const [route, setRoute] = useState(window.location.pathname + window.location.search);
  const [missingCompanyFor, setMissingCompanyFor] = useState<string>();
  const pathName = route.split('?')[0];

  useEffect(() => {
    function updatePath(event?: PopStateEvent) {
      setMissingCompanyFor(event?.state?.missingCompanyFor);
      setRoute(window.location.pathname + window.location.search);
    }

    window.addEventListener('popstate', updatePath);
    document.addEventListener('click', handleInternalLink);
    // A restored session may redirect before this parent effect subscribes.
    updatePath();
    return () => {
      window.removeEventListener('popstate', updatePath);
      document.removeEventListener('click', handleInternalLink);
    };
  }, []);
  // Reading either policy must work even when Identity is unavailable.
  if (pathName === '/privacy-policy') return <PrivacyPolicy />;
  if (pathName === '/terms') return <TermsOfService />;

  return (
    <AuthProvider>
      <NotificationsProvider>
        <SessionRoutes pathName={pathName} route={route} missingCompanyFor={missingCompanyFor} />
      </NotificationsProvider>
    </AuthProvider>
  );
}

function SessionRoutes({ pathName, route, missingCompanyFor }: { pathName: string; route: string; missingCompanyFor?: string }) {
  if (pathName === '/sign-in')
    return <SignIn />
  // AuthProvider has already tried to restore the HttpOnly cookie on page load.
  if (pathName === '/oauth/callback')
    return <SignIn initialError="Could not restore your 42 session. Please sign in again." />
  if (pathName === '/login') {
    const error = new URLSearchParams(window.location.search).get('error');
    return <SignIn initialError={error ? fortyTwoError(error) : ''} />;
  }
  if (pathName === '/sign-up')
    return <SignUp />
  if (pathName === '/help-faq') return <HelpFAQ />;
  if (pathName === '/contact-us') return <ContactUs />;

  if (pathName === '/candidate/profile' || pathName === '/candidate/profile/edit') {
    return (
      <ProtectedRoute allowedRole="CANDIDATE">
        <CandidateProfile key={pathName} editing={pathName === '/candidate/profile/edit'} />
      </ProtectedRoute>
    );
  }

  if (pathName === '/candidate/messages') {
    return (
      <ProtectedRoute allowedRole="CANDIDATE">
        <Messages />
      </ProtectedRoute>
    );
  }

  if (pathName === '/candidate/interviews') {
    return (
      <ProtectedRoute allowedRole="CANDIDATE">
        <Interviews />
      </ProtectedRoute>
    );
  }

  if (pathName.startsWith('/candidate/interviews/')) {
    const interviewId = pathName.slice(
      '/candidate/interviews/'.length,
    );

    return (
      <ProtectedRoute allowedRole="CANDIDATE">
        <InterviewDetails key={interviewId} interviewId={interviewId} />
      </ProtectedRoute>
    );
  }
  if (pathName === '/recruiter/messages') {
    return (
      <ProtectedRoute allowedRole="RECRUITER">
        <RecruiterMessages />
      </ProtectedRoute>
    );
  }

  if ([recruiterSetupPath, createCompanyPath, companyInvitationsPath, recruiterCompanyPath, recruiterCompanyEditPath, recruiterTeamPath].includes(pathName)) {
    return (
      <ProtectedRoute allowedRole="RECRUITER">
        <RecruiterCompanyWorkspace path={pathName} missingCompanyFor={missingCompanyFor} />
      </ProtectedRoute>
    );
  }

  if (pathName === '/recruiter/interviews') {
    return (
      <ProtectedRoute allowedRole="RECRUITER">
        <RecruiterInterviews />
      </ProtectedRoute>
    );
  }

  if (pathName.startsWith('/recruiter/interviews/')) {
    const interviewId = pathName.slice('/recruiter/interviews/'.length);
    return (
      <ProtectedRoute allowedRole="RECRUITER">
        <RecruiterInterviewDetailsPage key={route} interviewId={interviewId} />
      </ProtectedRoute>
    );
  }

  if (pathName === '/candidate/applications') {
    return (
      <ProtectedRoute allowedRole="CANDIDATE">
        <CandidateApplications />
      </ProtectedRoute>
    );
  }

  const candidateApplication = pathName.match(/^\/candidate\/applications\/([^/]+)$/);
  if (candidateApplication) {
    return (
      <ProtectedRoute allowedRole="CANDIDATE">
        <CandidateApplicationDetails applicationId={candidateApplication[1]} />
      </ProtectedRoute>
    );
  }

  const candidateCompany = pathName.match(/^\/candidate\/companies\/([1-9]\d*)$/);
  if (candidateCompany) {
    return (
      <ProtectedRoute allowedRole="CANDIDATE">
        <CandidateCompanyProfile key={candidateCompany[1]} companyId={Number(candidateCompany[1])} />
      </ProtectedRoute>
    );
  }

  if (pathName === '/candidate/jobs') {
    return (
      <ProtectedRoute allowedRole="CANDIDATE">
        <CandidateJobs />
      </ProtectedRoute>
    );
  }

  const candidateJob = pathName.match(/^\/candidate\/jobs\/(\d+)(\/apply)?$/);
  if (candidateJob) {
    const jobId = Number(candidateJob[1]);
    return (
      <ProtectedRoute allowedRole="CANDIDATE">
        {candidateJob[2] ? (
          <CandidateJobApply key={jobId} jobId={jobId} />
        ) : (
          <CandidateJobDetails jobId={jobId} />
        )}
      </ProtectedRoute>
    );
  }

  if (pathName === '/recruiter/profile') {
    return (
      <ProtectedRoute allowedRole="RECRUITER">
        <RecruiterProfile />
      </ProtectedRoute>
    );
  }

  if (pathName === '/recruiter/jobs') {
    return (
      <ProtectedRoute allowedRole="RECRUITER">
        <RecruiterJobs />
      </ProtectedRoute>
    );
  }

  const recruiterJobApplicants = pathName.match(/^\/recruiter\/jobs\/(\d+)\/applications$/);
  if (recruiterJobApplicants) {
    const jobId = Number(recruiterJobApplicants[1]);
    return (
      <ProtectedRoute allowedRole="RECRUITER">
        <RecruiterJobApplicants key={jobId} jobId={jobId} />
      </ProtectedRoute>
    );
  }

  if (pathName === '/recruiter/applications') {
    return (
      <ProtectedRoute allowedRole="RECRUITER">
        <RecruiterApplications />
      </ProtectedRoute>
    );
  }

  const recruiterApplicationDetails = pathName.match(
    /^\/recruiter\/jobs\/(\d+)\/applications\/(\d+)$/,
  );
  if (recruiterApplicationDetails) {
    const [, jobId, applicationId] = recruiterApplicationDetails;

    return (
      <ProtectedRoute allowedRole="RECRUITER">
        <RecruiterApplicationDetails
          key={`${jobId}/${applicationId}`}
          jobId={Number(jobId)}
          applicationId={Number(applicationId)}
        />
      </ProtectedRoute>
    );
  }

  return <Home />;
}

export default App;
