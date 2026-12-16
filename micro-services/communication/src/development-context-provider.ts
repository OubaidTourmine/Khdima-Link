import process from "node:process";
import type { ChatActor } from "./chat-access-policy.js";

const candidate = { userId: 10, role: "CANDIDATE" } satisfies ChatActor;
const recruiter = { userId: 20, role: "RECRUITER" } satisfies ChatActor;

const mockActors = new Map<string, ChatActor>([
    ["mock-candidate", candidate],
    ["mock-recruiter", recruiter],
]);

function isMockAuthEnabled(): boolean {
    return process.env.NODE_ENV === "development" && process.env.MOCK_AUTH_ENABLED === "true";
}

export function resolveMockActor(credential: unknown): ChatActor | undefined {
    if (!isMockAuthEnabled() || typeof credential !== "string") {
        return undefined;
    }

    const actor = mockActors.get(credential);
    return actor ? { ...actor } : undefined;
}
