import { useState } from 'react';
import type { ReactNode } from 'react';
import type { AuthSession } from '../types/auth';
import { AuthContext } from './AuthContext';

type AuthProviderProps = {
    children: ReactNode;
};

export function AuthProvider({ children }: AuthProviderProps) {
    const [session, setSession] = useState<AuthSession | null>(null);

    return (
        <AuthContext.Provider value={{ session, setSession }}>
            {children}
        </AuthContext.Provider>
    );
}