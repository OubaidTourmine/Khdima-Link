import { API_BASE_URL } from '../config/api';
import { apiFetch, type AuthenticatedRequest } from './apiClient';
import type { AuthSession } from '../types/auth';
import type { MfaChallenge, MfaEnrollment, MfaStatus } from '../types/mfa';

type EnrollmentProof = { password: string } | { googleIdToken: string };

async function readResponse<T>(response: Response): Promise<T> {
    if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(typeof body?.error === 'string' ? body.error : 'MFA request failed.');
    }
    return response.json();
}

function jsonPost(body: object): RequestInit {
    return {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    };
}

//	Check MFA status
export async function getMfaStatus(request: AuthenticatedRequest) {
    return readResponse<MfaStatus>(await request('/auth/mfa', { cache: 'no-store' }));
}

// A wrong password or code also returns 401. Never auto-retry these submissions.
export async function enrollMfa(accessToken: string, proof: EnrollmentProof) {
    const response = await apiFetch('/auth/mfa/enroll', accessToken, jsonPost(proof));
    const { secret } = await readResponse<MfaEnrollment>(response);
    return { secret };
}

// Activate MFA
export async function enableMfa(accessToken: string, code: string) {
    const response = await apiFetch('/auth/mfa/enable', accessToken, jsonPost({ code }));
    const { enabled } = await readResponse<MfaStatus>(response);
    return { enabled };
}

// Login is still pending: use the challenge token, not a Bearer token.
export async function verifyMfaChallenge(
    challengeToken: MfaChallenge['challengeToken'],
    code: string,
    rememberMe: boolean,
) {
    const response = await fetch(`${API_BASE_URL}/auth/mfa/challenge`, {
        ...jsonPost({ challengeToken, code, rememberMe }),
        credentials: 'include',
        signal: AbortSignal.timeout(10_000),
    });
    return readResponse<AuthSession>(response);
}

export async function disableMfa(accessToken: string, code: string) {
    const response = await apiFetch('/auth/mfa/disable', accessToken, jsonPost({ code }));
    return readResponse<{ enabled: false }>(response);
}
