import { API_BASE_URL } from '../config/api';

export async function startFortyTwo(rememberMe: boolean) {
    const url = `${API_BASE_URL}/auth/42?rememberMe=${rememberMe}`;

    // Check availability without storing a state cookie or following the redirect.
    // Only the browser navigation below should start the actual OAuth session.
    const response = await fetch(url, {
        method: 'HEAD',
        redirect: 'manual',
        credentials: 'omit',
        cache: 'no-store',
        signal: AbortSignal.timeout(10_000),
    });

    if (response.type !== 'opaqueredirect') {
        throw new Error('42 sign-in unavailable');
    }
    window.location.assign(url);
}

export function fortyTwoError(code: string | null) {
    switch (code) {
        case 'oauth_denied':
            return '42 sign-in was cancelled.';
        case 'oauth_state_mismatch':
            return 'Your 42 sign-in expired. Please start again.';
        case 'oauth_email_missing':
            return '42 did not provide an email address. Try a different sign-in method.';
        case 'oauth_email_already_registered':
            return 'This email is already registered. Use your original sign-in method.';
        case 'account_disabled':
            return 'This account is disabled. Please contact support.';
        default:
            return 'Could not complete 42 sign-in. Please try again.';
    }
}
