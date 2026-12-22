import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { AuthSession } from '../types/auth';
import { AuthContext } from './AuthContext';
import { refreshSession } from '../services/session';

type AuthProviderProps = {
    children: ReactNode;
};

export function AuthProvider({ children }: AuthProviderProps) {
    const [session, setSessionState] = useState<AuthSession | null>(null);
    const sessionVersionRef = useRef(0);

    const [isRestoring, setIsRestoring] = useState(true);
    const [restoreError, setRestoreError] = useState('');

    const refreshRequestRef = useRef<Promise<AuthSession | null> | null>(null);

    function setSession(nextSession: AuthSession | null) {
        sessionVersionRef.current += 1;
        setSessionState(nextSession);
    }

    function updateUserName(userId: string, displayName: string) {
        const [firstName, ...rest] = displayName.split(' ');
        setSessionState(current => current?.user.id === userId ? {
            ...current,
            user: { ...current.user, firstName, lastName: rest.join(' ') },
        } : current);
    }

    function getSessionVersion() {
        return sessionVersionRef.current;
    }

    function updateSessionFromRefresh(
        refreshedSession: AuthSession,
        expectedVersion: number,
    ): boolean {
        if (sessionVersionRef.current !== expectedVersion) {
            return false;
        }

        setSessionState(refreshedSession);
        return true;
    }

    useEffect(() => {
        let active = true;

        if (refreshRequestRef.current === null) {
            refreshRequestRef.current = refreshSession();
        }

        refreshRequestRef.current
            .then((restoredSession) => {
                if (active) {
                    setSession(restoredSession);
                }
            })
            .catch(() => {
                if (active) {
                    setRestoreError(
                        'Could not restore your session. Please sign in or try again later.',
                    );
                }
            })
            .finally(() => {
                if (active) {
                    setIsRestoring(false);
                }
            });

        return () => {
            active = false;
        };
    }, []);

    if (isRestoring) {
        return (
            <p role="status" className="p-6 text-sm text-secondary">
                Checking your session...
            </p>
        );
    }

    return (
        <AuthContext.Provider
            value={{
                session,
                setSession,
                updateUserName,
                getSessionVersion,
                updateSessionFromRefresh,
            }}
        >
            {restoreError && !session && (
                <p
                    role="alert"
                    className="bg-primary-container/30 p-4 text-sm text-on-surface"
                >
                    {restoreError}
                </p>
            )}

            {children}
        </AuthContext.Provider>
    );
}
