import { useCallback, useContext, useEffect, useRef } from 'react';
import { AuthContext } from '../context/AuthContext';
import { apiFetch, type ApiOptions } from '../services/apiClient';
import { refreshSession } from '../services/session';

export function useAuthenticatedApi(baseUrl?: string) {
    const auth = useContext(AuthContext);
    const authRef = useRef(auth);

    // Keep request stable across token refreshes, while reading the latest session.
    useEffect(() => {
        authRef.current = auth;
    }, [auth]);

    const request = useCallback(async (
        path: string,
        options: ApiOptions = {},
    ) => {
        const currentAuth = authRef.current;
        if (!currentAuth) {
            throw new Error('useAuthenticatedApi must be inside AuthProvider.');
        }

        const {
            session,
            setSession,
            getSessionVersion,
            updateSessionFromRefresh,
        } = currentAuth;

        if (!session) {
            throw new Error('Please sign in first.');
        }

        const requestVersion = getSessionVersion();

        function checkSessionVersion() {
            if (getSessionVersion() !== requestVersion) {
                throw new Error('Session changed. Request cancelled.');
            }
        }

        const response = await apiFetch(
            path,
            session.accessToken,
            options,
            baseUrl,
        );

        checkSessionVersion();

        if (response.status !== 401) {
            return response;
        }

        options.signal?.throwIfAborted();

        const refreshedSession = await refreshSession();

        checkSessionVersion();
        options.signal?.throwIfAborted();

        if (!refreshedSession) {
            setSession(null);
            throw new Error('Your session expired. Please sign in again.');
        }

        const sessionUpdated = updateSessionFromRefresh(
            refreshedSession,
            requestVersion,
        );

        if (!sessionUpdated) {
            throw new Error('Session changed. Request cancelled.');
        }

        const retryResponse = await apiFetch(
            path,
            refreshedSession.accessToken,
            options,
            baseUrl,
        );

        checkSessionVersion();

        if (retryResponse.status === 401) {
            setSession(null);
            throw new Error('Please sign in again.');
        }

        return retryResponse;
    }, [baseUrl]);

    if (auth === undefined) {
        throw new Error('useAuthenticatedApi must be inside AuthProvider.');
    }

    return { request };
}
