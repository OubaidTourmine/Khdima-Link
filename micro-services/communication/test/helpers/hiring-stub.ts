import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import type { ApplicationStatus } from "../../src/chat-access-policy.js";

const statuses: Record<number, ApplicationStatus> = {
    1: "UNDER_REVIEW", 2: "SHORTLISTED", 3: "INTERVIEW", 4: "ACCEPTED", 5: "REJECTED",
};

export function createHiringStub() {
    const token = "test-hiring-internal-token";
    const previousUrl = process.env.HIRING_SERVICE_URL;
    const previousToken = process.env.HIRING_INTERNAL_TOKEN;
    const overrides = new Map<number, () => { status?: number; body: unknown }>();
    const batchRequests: number[][] = [];
    let batchStatus = 200;
    function context(applicationId: number) {
        const override = overrides.get(applicationId);
        if (override) return override();
        const status = statuses[applicationId];
        return status
            ? { status: 200, body: { applicationId, candidateId: 10, recruiterId: 20, status } }
            : { status: 404, body: {} };
    }

    const server = createServer(async (req, res) => {
        res.setHeader("Content-Type", "application/json");
        if (req.headers.authorization !== `Bearer ${token}`) {
            res.writeHead(401).end("{}");
            return;
        }
        if (req.method === "POST" && req.url === "/internal/applications/chat-contexts") {
            let body = "";
            for await (const chunk of req) body += chunk;
            const { applicationIds } = JSON.parse(body) as { applicationIds: number[] };
            batchRequests.push(applicationIds);
            const contexts = applicationIds.flatMap(id => {
                const row = context(id);
                return (row.status ?? 200) === 200 ? [{ jobId: id, ...(row.body as object) }] : [];
            });
            res.writeHead(batchStatus).end(JSON.stringify({ contexts }));
            return;
        }
        const applicationId = Number(/^\/internal\/applications\/(\d+)\/chat-context$/.exec(req.url ?? "")?.[1]);
        const { status = 200, body } = context(applicationId);
        res.writeHead(status).end(JSON.stringify(body));
    });

    async function stop() {
        if (!server.listening) return;
        const closed = once(server, "close");
        server.close();
        await closed;
    }

    return {
        overrides,
        batchRequests,
        setBatchStatus(status: number) { batchStatus = status; },
        stop,
        async start() {
            server.listen(0, "127.0.0.1");
            await once(server, "listening");
            const address = server.address();
            assert.ok(address && typeof address !== "string");
            process.env.HIRING_SERVICE_URL = `http://127.0.0.1:${address.port}`;
            process.env.HIRING_INTERNAL_TOKEN = token;
        },
        async close() {
            if (previousUrl === undefined) delete process.env.HIRING_SERVICE_URL;
            else process.env.HIRING_SERVICE_URL = previousUrl;
            if (previousToken === undefined) delete process.env.HIRING_INTERNAL_TOKEN;
            else process.env.HIRING_INTERNAL_TOKEN = previousToken;
            await stop();
        },
    };
}
