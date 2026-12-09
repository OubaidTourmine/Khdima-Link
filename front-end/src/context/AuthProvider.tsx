import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { AuthSession } from '../types/auth';
import { AuthContext } from './AuthContext';
import { refreshSession } from '../services/auth';

type AuthProviderProps = {
    children: ReactNode;
};

export function AuthProvider({ children }: AuthProviderProps) {
    const [session, setSession] = useState<AuthSession | null>(null);

    const [isRestoring, setIsRestoring] = useState(true);
    const [restoreError, setRestoreError] = useState('');

    const refreshRequestRef =
        useRef<Promise<AuthSession | null> | null>(null);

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
        <AuthContext.Provider value={{ session, setSession }}>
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