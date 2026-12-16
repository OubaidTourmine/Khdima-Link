import { useContext, useEffect } from 'react';
import type { ReactNode } from 'react';
import { AuthContext } from '../../context/AuthContext';

type ProtectedRouteProps = {
    allowedRole: 'CANDIDATE' | 'RECRUITER';
    children: ReactNode;
    signInPath?: string;
};

export function ProtectedRoute({
    allowedRole,
    children,
    signInPath = '/sign-in',
}: ProtectedRouteProps) {
    const auth = useContext(AuthContext);
    const session = auth?.session;

    let redirectTo = '';

    if (!session) {
        redirectTo = signInPath;
    } else if (session.user.role !== allowedRole) {
        if (session.user.role === 'CANDIDATE') {
            redirectTo = '/candidate/interviews';
        } else if (session.user.role === 'RECRUITER') {
            redirectTo = '/recruiter/interviews';
        } else {
            redirectTo = '/';
        }
    }

    useEffect(() => {
        if (redirectTo === '') {
            return;
        }

        window.history.replaceState(null, '', redirectTo);
        window.dispatchEvent(new PopStateEvent('popstate'));
    }, [redirectTo]);

    if (auth === undefined) {
        throw new Error('ProtectedRoute must be inside AuthProvider.');
    }

    if (redirectTo !== '') {
        return null;
    }

    return <>{children}</>;
}