// import { AuthVisual } from '../components/site/AuthVisual';
// import { SignInForm } from '../components/site/SignInForm';

// export function SignIn() {
//   return (
//     <main className="flex min-h-screen flex-col bg-surface p-4 font-body-md text-on-surface lg:flex-row">
//       <AuthVisual
//         description="Sign in to access curated executive roles, manage applications, and connect directly with hiring teams."
//       />
//       <SignInForm />
//     </main>
//   );
// }

import { useContext } from 'react';
import { AuthContext } from '../context/AuthContext';
import { AuthVisual } from '../components/site/AuthVisual';
import { SignInForm } from '../components/site/SignInForm';

export function SignIn() {
  const auth = useContext(AuthContext);

  if (auth === undefined) {
    throw new Error('SignIn must be inside AuthProvider.');
  }

  const { session } = auth;

  return (
    <main className="flex min-h-screen flex-col bg-surface p-4 font-body-md text-on-surface lg:flex-row">
      <AuthVisual
        description="Sign in to access curated executive roles, manage applications, and connect directly with hiring teams."
      />

      {session ? (
        <section className="flex w-full flex-col items-center justify-center gap-3 px-6 py-8 lg:w-1/2">
          <h1 className="text-3xl font-bold">
            Welcome, {session.user.firstName}!
          </h1>

          <p className="text-secondary">{session.user.email}</p>

          <p role="status" className="text-sm text-secondary">
            Mock session is active.
          </p>
        </section>
      ) : (
        <SignInForm />
      )}
    </main>
  );
}