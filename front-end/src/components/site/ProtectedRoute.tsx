import { useContext, useEffect } from 'react';
import type { ReactNode } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { workspaceHome } from '../../utils/navigation';

type ProtectedRouteProps = {
    allowedRole: 'CANDIDATE' | 'RECRUITER';
    children: ReactNode;
};

export function ProtectedRoute({
    allowedRole,
    children,
}: ProtectedRouteProps) {
    const auth = useContext(AuthContext);
    const session = auth?.session;

    let redirectTo = '';

    if (!session) {
        redirectTo = '/sign-in';
    } else if (session.user.role !== allowedRole) {
        redirectTo = workspaceHome(session.user.role);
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
