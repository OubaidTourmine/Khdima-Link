import { createContext } from 'react';
import type { AuthSession } from '../types/auth';

type AuthContextValue = {
    session: AuthSession | null;
    setSession: (session: AuthSession | null) => void;
    updateUserName: (userId: string, displayName: string) => void;
    getSessionVersion: () => number;
    updateSessionFromRefresh: (
        session: AuthSession,
        expectedVersion: number,
    ) => boolean;
};

export const AuthContext = createContext<AuthContextValue | undefined>(
    undefined,
);
