import "dotenv/config";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { PrismaClient } from "../../src/generated/prisma/client.js";

export function createTestDatabase() {
    const databaseUrl = process.env.DATABASE_URL;
    assert.ok(databaseUrl, "Set DATABASE_URL for the local Communication database");
    const testUrl = new URL(databaseUrl);
    assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(testUrl.hostname), "Use a local database for integration tests");

    const schema = `communication_test_${randomUUID().replaceAll("-", "")}`;
    testUrl.searchParams.set("schema", schema);
    const database = new PrismaClient({ datasourceUrl: databaseUrl });
    let schemaCreated = false;
    let prisma: PrismaClient | undefined;

    return {
        async connect() {
            await database.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
            schemaCreated = true;

            const cli = fileURLToPath(new URL("../../node_modules/prisma/build/index.js", import.meta.url));
            await promisify(execFile)(process.execPath, [cli, "migrate", "deploy"], {
                cwd: new URL("../..", import.meta.url),
                env: { ...process.env, DATABASE_URL: testUrl.href },
            });

            process.env.DATABASE_URL = testUrl.href;
            ({ prisma } = await import("../../src/lib/prisma.js"));
            const [target] = await prisma.$queryRaw<{ schema: string }[]>`SELECT current_schema() AS schema`;
            assert.equal(target?.schema, schema);
            return prisma;
        },
        async close() {
            try {
                await prisma?.$disconnect();
            } finally {
                process.env.DATABASE_URL = databaseUrl;
                try {
                    if (schemaCreated) await database.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
                } finally {
                    await database.$disconnect();
                }
            }
        },
    };
}
