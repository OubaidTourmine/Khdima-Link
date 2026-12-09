import { AuthVisual } from '../components/site/AuthVisual';
import { SignUpForm } from '../components/site/SignUpForm';

export function SignUp() {
  return (
    <main className="flex min-h-screen flex-col bg-surface p-4 font-body-md text-on-surface lg:flex-row">
      <AuthVisual
        description="One platform for professionals seeking their next role and companies building great teams."
        title="Connecting Talent & Opportunity"
        imageSrc="/signup-recruiting.jpg"
        compact
      />
      <SignUpForm role="CANDIDATE" />
    </main>
  );
}
