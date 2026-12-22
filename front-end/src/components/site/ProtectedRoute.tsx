import { useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { workspaceHome } from '../../utils/navigation';
import { useLatestNotificationId } from '../../hooks/useNotifications';
import { notificationKind } from '../../utils/notificationPath';
import { useAuthenticatedApi } from '../../hooks/useAuthenticatedApi';
import { redirectToRecruiterSetup, workspaceApi } from '../../recruiter/services/recruiterWorkspace';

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

    if (allowedRole === 'RECRUITER' && session) {
        return <RecruiterCompanyGate key={window.location.pathname} userId={session.user.id}>{children}</RecruiterCompanyGate>;
    }

    return <>{children}</>;
}

function RecruiterCompanyGate({ children, userId }: { children: ReactNode; userId: string }) {
    const { request } = useAuthenticatedApi(workspaceApi);
    const pathname = window.location.pathname;
    const isSetupRoute = pathname === '/recruiter/setup' || pathname.startsWith('/recruiter/setup/');
    const isCompanyRoute = ['/recruiter/profile', '/recruiter/company', '/recruiter/company/edit', '/recruiter/team'].includes(pathname);
    // A delayed removal can arrive after joining a new company. Recheck with the API.
    const removalId = useLatestNotificationId(item => notificationKind(item.type) === 'COMPANY_MEMBER_REMOVED');
    const shouldCheckMembership = !isSetupRoute && !isCompanyRoute;
    const [status, setStatus] = useState<'checking' | 'ready' | 'error'>('checking');
    const [message, setMessage] = useState('');
    const [retry, setRetry] = useState(0);

    useEffect(() => {
        if (!shouldCheckMembership) return;
        const controller = new AbortController();

        async function checkMembership() {
            try {
                const response = await request('/companies/me', { signal: controller.signal });
                if (!response.ok) {
                    const body = await response.json().catch(() => null);
                    throw new Error(typeof body?.error === 'string' ? body.error : 'Could not verify your company membership.');
                }
                const { company } = await response.json();
                if (controller.signal.aborted) return;
                if (company === null) {
                    redirectToRecruiterSetup(userId);
                    return;
                }
                setStatus('ready');
            } catch (cause) {
                if (!controller.signal.aborted) {
                    setMessage(cause instanceof Error ? cause.message : 'Could not verify your company membership.');
                    setStatus('error');
                }
            }
        }

        void checkMembership();
        return () => controller.abort();
    }, [request, shouldCheckMembership, retry, userId, removalId]);

    if (!shouldCheckMembership || status === 'ready') return <>{children}</>;
    if (status === 'checking') return <p role="status" className="p-8 text-sm text-secondary">Checking your recruiter workspace…</p>;

    return (
        <main className="mx-auto flex min-h-[50vh] max-w-2xl flex-col items-start justify-center gap-4 p-6 sm:p-10">
            <h1 className="text-2xl font-bold tracking-tight">Your recruiter workspace needs a company</h1>
            <p role="alert" className="text-sm text-secondary">{message}</p>
            <p className="text-sm text-secondary">Create a company or accept an invitation before using recruiter tools.</p>
            <div className="flex flex-wrap gap-3">
                <a className="rounded-xl bg-primary-container px-5 py-3 text-sm font-bold text-on-surface" href="/recruiter/setup">Go to recruiter setup</a>
                <button className="rounded-xl border border-outline-variant px-5 py-3 text-sm font-semibold" type="button" onClick={() => { setMessage(''); setStatus('checking'); setRetry(value => value + 1); }}>Retry</button>
            </div>
        </main>
    );
}
