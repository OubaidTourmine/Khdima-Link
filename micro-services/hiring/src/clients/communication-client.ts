import { setTimeout as delay } from "node:timers/promises";

// The decision is already committed. Retry chat separately without repeating the decision.
export async function syncApplicationChat(applicationId: number) {
    const base = process.env.COMMUNICATION_SERVICE_URL?.trim();
    const token = process.env.HIRING_INTERNAL_TOKEN?.trim();
    if (!base || !token) {
        console.warn("Application chat is not configured");
        return;
    }

    async function provision() {
        const response = await fetch(new URL(`/internal/conversations/${applicationId}`, base), {
            method: "PUT",
            headers: { Authorization: `Bearer ${token}` },
            redirect: "error",
            signal: AbortSignal.timeout(3000),
        });
        await response.body?.cancel();
        if (!response.ok) throw new Error(`Chat provisioning failed: ${response.status}`);
    }

    try {
        await provision();
    } catch {
        void retry();
    }

    async function retry() {
        for (const wait of [1000, 5000, 15000]) {
            await delay(wait);
            try {
                await provision();
                return;
            } catch {
                // The idempotent PUT is safe even if only the response was lost.
            }
        }
        console.error("Could not sync chat for application", applicationId);
    }
}
