import { AuthVisual } from '../components/site/AuthVisual';
import { SignUpForm } from '../components/site/SignUpForm';

export function SignUp() {
  return (
    <main className="flex min-h-screen flex-col bg-surface p-4 font-body-md text-on-surface lg:flex-row">
      <AuthVisual
        description="Create your account and take the next step in your professional journey."
      />
      <SignUpForm role="CANDIDATE" />
    </main>
  );
}