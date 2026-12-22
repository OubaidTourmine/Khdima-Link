// Identity owns account status. Local JWT verification alone cannot revoke access.
export async function isCurrentIdentitySession(token: string, userId: string, role: string): Promise<boolean> {
    const url = process.env.IDENTITY_SESSION_CHECK_URL;
    // Isolated unit fixtures can verify synthetic tokens without a running Identity service.
    if (!url && (process.env.NODE_TEST_CONTEXT || process.env.NODE_ENV === "test")) return true;
    try {
        const response = await fetch(url || "http://identity:3000/auth/me", {
            headers: { Authorization: `Bearer ${token}` },
            redirect: "error",
            signal: AbortSignal.timeout(2000),
        });
        if (!response.ok) {
            await response.body?.cancel();
            return false;
        }
        const { user: account } = await response.json();
        return account?.id === userId && account.role === role;
    } catch {
        return false;
    }
}
