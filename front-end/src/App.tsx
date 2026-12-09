import { Home } from './pages/Home';
import { SignUp } from './pages/SignUp';
import { SignIn } from './pages/SignIn';
import { Messages } from './candidate/pages/Messages';
import { RecruiterMessages } from './recruiter/pages/Messages';
import { Interviews } from './candidate/pages/Interviews';
import { InterviewDetails } from './candidate/pages/InterviewDetails';
import { RecruiterInterviews } from './recruiter/pages/Interviews';

function App() {
  const pathName = window.location.pathname;
  if (pathName === '/sign-in')
    return <SignIn />
  if (pathName === '/sign-up')
    return <SignUp />
  if (pathName === '/candidate/messages')
    return <Messages />
  if (pathName === '/candidate/interviews')
    return <Interviews />
  if (pathName.startsWith('/candidate/interviews/')) {
    const interviewId = pathName.slice(
      '/candidate/interviews/'.length,
    );
    return <InterviewDetails interviewId={interviewId} />;
  }
  if (pathName === '/recruiter/messages') {
    return <RecruiterMessages />;
  }

  if (pathName === '/recruiter/interviews') {
    return <RecruiterInterviews />;
  }
  return <Home />;
}

export default App;
