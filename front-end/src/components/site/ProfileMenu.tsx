import { useContext, useEffect, useId, useRef, useState } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { logout } from '../../services/auth';
import { Icon } from '../ui/Icon';

type ProfileMenuProps = {
    profileHref?: string;
    showInitials?: boolean;
};

export function ProfileMenu({ profileHref, showInitials = false }: ProfileMenuProps) {
    const auth = useContext(AuthContext);
    const [isOpen, setIsOpen] = useState(false);
    const [isLoggingOut, setIsLoggingOut] = useState(false);
    const [error, setError] = useState('');
    const containerRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const logoutPendingRef = useRef(false);
    const panelId = useId();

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
                aria-label="User menu"
                aria-expanded={isOpen}
                aria-controls={isOpen ? panelId : undefined}
                onClick={() => setIsOpen((open) => !open)}
                className={`flex h-9 w-9 items-center justify-center rounded-full border border-outline-variant/40 text-sm font-bold shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-container focus-visible:ring-offset-2 ${avatarStyle}`}
            >
                <span aria-hidden="true">{initials || <Icon name="person" className="text-[20px]" />}</span>
            </button>

            {isOpen && (
                <div
                    ref={panelRef}
                    id={panelId}
                    className="absolute right-0 top-full z-50 mt-2 w-44 overflow-hidden rounded-xl border border-outline-variant/20 bg-white py-1 shadow-lg"
                >
                    <nav aria-label="Account actions">
                        {profileHref ? (
                            <a href={profileHref} className="flex items-center gap-2.5 px-4 py-3 text-sm font-semibold text-secondary hover:bg-surface focus-visible:bg-surface focus-visible:outline-none">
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
        </div>
    );
}
