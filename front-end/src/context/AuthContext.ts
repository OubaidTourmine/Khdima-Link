import { createContext } from 'react';
import type { AuthSession } from '../types/auth';

type AuthContextValue = {
    session: AuthSession | null;
    setSession: (session: AuthSession | null) => void;
};

export const AuthContext = createContext<AuthContextValue | undefined>(
    undefined,
);