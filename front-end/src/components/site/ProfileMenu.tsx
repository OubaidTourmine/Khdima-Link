import { useContext, useEffect, useId, useRef, useState } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { logout } from '../../services/auth';
import { Icon } from '../ui/Icon';
import { MfaEnrollmentDialog } from './MfaEnrollmentDialog';
import { MfaManageDialog } from './MfaManageDialog';
import { useAuthenticatedApi } from '../../hooks/useAuthenticatedApi';
import { getMfaStatus } from '../../services/mfa';
import { loadWorkspace, recruiterCompanyPath, workspaceApi } from '../../recruiter/services/recruiterWorkspace';

function CompanyProfileLink({ onClose }: { onClose: () => void }) {
    const { request } = useAuthenticatedApi(workspaceApi);
    const [status, setStatus] = useState<'loading' | 'member' | 'unlinked' | 'error'>('loading');

    useEffect(() => {
        const controller = new AbortController();
        loadWorkspace(request, recruiterCompanyPath, controller.signal)
            .then(({ company }) => {
                if (!controller.signal.aborted) setStatus(company ? 'member' : 'unlinked');
            })
            .catch(() => {
                if (!controller.signal.aborted) setStatus('error');
            });
        return () => controller.abort();
    }, [request]);

    const content = (
        <>
            <span aria-hidden="true"><Icon name="business" className="text-[18px]" /></span>
            Company Profile
        </>
    );
    const style = 'flex w-full items-center gap-2.5 px-4 py-3 text-left text-sm font-semibold text-secondary';
    if (status === 'member') {
        return <a href={recruiterCompanyPath} onClick={onClose} className={style + ' hover:bg-surface focus-visible:bg-surface'}>{content}</a>;
    }
    const title = status === 'loading' ? 'Checking company membership...'
        : status === 'error' ? 'Could not verify membership. Reopen the menu to retry.'
        : 'Accept an invitation or create a company to view its profile.';
    return <button type="button" disabled title={title} className={style + ' cursor-not-allowed opacity-60'}>{content}</button>;
}

type ProfileMenuProps = {
    settings?: boolean;
    profileHref?: string;
    showInitials?: boolean;
};

export function ProfileMenu({ profileHref, showInitials = false, settings = false }: ProfileMenuProps) {
    const auth = useContext(AuthContext);
    const [isOpen, setIsOpen] = useState(false);
    const { request } = useAuthenticatedApi();
    const [mfaAction, setMfaAction] = useState<'enable' | 'disable' | null>(null);
    const [mfaStatus, setMfaStatus] = useState<'loading' | 'enabled' | 'disabled' | 'error'>('loading');
    const [isLoggingOut, setIsLoggingOut] = useState(false);
    const [error, setError] = useState('');
    const containerRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const logoutPendingRef = useRef(false);
    const panelId = useId();

    async function loadMfaStatus() {
        setMfaStatus('loading');
        try {
            const status = await getMfaStatus(request);
            setMfaStatus(status.enabled ? 'enabled' : 'disabled');
        } catch {
            setMfaStatus('error');
        }
    }

    function closeMfa() {
        setMfaAction(null);
        requestAnimationFrame(() => triggerRef.current?.focus());
    }

    useEffect(() => {
        if (!isOpen) return;

        panelRef.current?.querySelector<HTMLElement>('a, button:not(:disabled)')?.focus();

        function handleOutside(event: Event) {
            if (event.target instanceof Node && !containerRef.current?.contains(event.target)) {
                setIsOpen(false);
            }
        }

        function handleKeyDown(event: KeyboardEvent) {
            if (event.key === 'Escape') {
                setIsOpen(false);
                triggerRef.current?.focus();
            }
        }

        document.addEventListener('pointerdown', handleOutside);
        document.addEventListener('focusin', handleOutside);
        document.addEventListener('keydown', handleKeyDown);

        return () => {
            document.removeEventListener('pointerdown', handleOutside);
            document.removeEventListener('focusin', handleOutside);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isOpen]);

    if (!auth) throw new Error('ProfileMenu must be inside AuthProvider.');
    const { setSession } = auth;
    const user = auth.session?.user;
    const resolvedProfileHref = profileHref ?? (user?.role === 'CANDIDATE' ? '/candidate/profile' : undefined);
    const initials = showInitials && user
        ? ((user.firstName?.[0] ?? '') + (user.lastName?.[0] ?? '') || user.email?.[0])?.toUpperCase()
        : '';
    const avatarStyle = !initials
        ? 'bg-surface-container text-secondary hover:bg-surface-container-high'
        : user?.role === 'RECRUITER' ? 'bg-on-surface text-white' : 'bg-primary-container text-on-surface';

    async function handleLogout() {
        if (logoutPendingRef.current) return;
        logoutPendingRef.current = true;
        setIsLoggingOut(true);
        setError('');

        try {
            const response = await logout();
            if (!response.ok) throw new Error('Logout failed');

            // Clear local auth only after the API confirms logout.
            setSession(null);
            window.location.assign('/sign-in');
        } catch {
            setError('Could not log out. Please try again.');
        } finally {
            logoutPendingRef.current = false;
            setIsLoggingOut(false);
        }
    }

    return (
        <div ref={containerRef} className="relative">
            <button
                ref={triggerRef}
                type="button"
                aria-label={settings ? 'Settings' : 'User menu'}
                aria-expanded={isOpen}
                aria-controls={isOpen ? panelId : undefined}
                onClick={() => {
                    if (settings && !isOpen) void loadMfaStatus();
                    setIsOpen(!isOpen);
                }}
                className={settings
                    ? 'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-secondary transition-colors hover:bg-surface aria-expanded:bg-primary-container aria-expanded:font-bold aria-expanded:text-on-surface'
                    : `flex h-9 w-9 items-center justify-center rounded-full border border-outline-variant/40 text-sm font-bold shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-container focus-visible:ring-offset-2 ${avatarStyle}`}
            >
                {settings ? (
                    <>
                        <Icon name="settings" className="text-[20px]" />
                        Settings
                    </>
                ) : (
                    <span aria-hidden="true">{initials || <Icon name="person" className="text-[20px]" />}</span>
                )}
            </button>

            {isOpen && (
                <div
                    ref={panelRef}
                    id={panelId}
                    className={`absolute right-0 z-50 overflow-hidden rounded-xl border border-outline-variant/20 bg-white py-1 shadow-lg ${settings ? 'bottom-full mb-2 w-full' : 'top-full mt-2 w-44'}`}
                >
                    <nav aria-label="Account actions">
                        {settings && mfaStatus === 'loading' && (
                            <p role="status" className="px-4 py-3 text-sm text-secondary">Checking 2FA...</p>
                        )}
                        {settings && mfaStatus === 'error' && (
                            <button type="button" onClick={loadMfaStatus} className="px-4 py-3 text-sm font-semibold">
                                Retry 2FA status
                            </button>
                        )}
                        {settings && (mfaStatus === 'enabled' || mfaStatus === 'disabled') && (
                            <button
                                type="button"
                                aria-haspopup="dialog"
                                onClick={() => {
                                    setIsOpen(false);
                                    setMfaAction(mfaStatus === 'enabled' ? 'disable' : 'enable');
                                }}
                                className="flex w-full items-center gap-2.5 px-4 py-3 text-sm font-semibold text-secondary hover:bg-surface focus-visible:bg-surface"
                            >
                                <span aria-hidden="true"><Icon name="shield_lock" className="text-[18px]" /></span>
                                {mfaStatus === 'enabled' ? 'Disable 2FA' : 'Enable 2FA'}
                            </button>
                        )}
                        {user?.role === 'RECRUITER' ? (
                            <CompanyProfileLink key={user.id} onClose={() => setIsOpen(false)} />
                        ) : resolvedProfileHref ? (
                            <a
                                href={resolvedProfileHref}
                                onClick={() => setIsOpen(false)}
                                className="flex items-center gap-2.5 px-4 py-3 text-sm font-semibold text-secondary hover:bg-surface focus-visible:bg-surface focus-visible:outline-none"
                            >
                                <span aria-hidden="true"><Icon name="person" className="text-[18px]" /></span>
                                My Profile
                            </a>
                        ) : (
                            <button type="button" disabled title="Profile page is not available yet" className="flex w-full cursor-not-allowed items-center gap-2.5 px-4 py-3 text-left text-sm font-semibold text-secondary/60">
                                <span aria-hidden="true"><Icon name="person" className="text-[18px]" /></span>
                                My Profile
                            </button>
                        )}

                        <div className="border-t border-outline-variant/20">
                            <button
                                type="button"
                                disabled={isLoggingOut}
                                onClick={handleLogout}
                                className="flex w-full items-center gap-2.5 px-4 py-3 text-left text-sm font-semibold text-red-500 transition-colors hover:bg-red-50 focus-visible:bg-red-50 focus-visible:outline-none disabled:cursor-wait disabled:opacity-60"
                            >
                                <span aria-hidden="true"><Icon name="logout" className="text-[18px]" /></span>
                                {isLoggingOut ? 'Logging out...' : 'Log out'}
                            </button>
                        </div>
                    </nav>
                    {error && <p role="alert" className="mx-2 mb-2 rounded-lg bg-primary-container/30 p-2 text-xs text-on-surface">{error}</p>}
                </div>
            )}
            {settings && mfaAction === 'enable' && auth.session && (
                <MfaEnrollmentDialog accessToken={auth.session.accessToken} onClose={closeMfa} />
            )}
            {settings && mfaAction === 'disable' && auth.session && (
                <MfaManageDialog accessToken={auth.session.accessToken} onClose={closeMfa} />
            )}
        </div>
    );
}
