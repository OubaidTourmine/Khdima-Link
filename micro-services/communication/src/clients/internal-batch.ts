export function asRecord(value: unknown): Record<string, unknown> | undefined {
    return typeof value === "object" && value !== null && !Array.isArray(value)
        ? value as Record<string, unknown>
        : undefined;
}

export async function fetchInternalBatch<Id extends number | string, Row extends { id: Id }>(
    url: string | undefined,
    token: string | undefined,
    path: string,
    requestKey: string,
    responseKey: string,
    ids: Id[],
    parseRow: (value: unknown) => Row | undefined,
): Promise<Map<Id, Row> | undefined> {
    const result = new Map<Id, Row>();
    const uniqueIds = [...new Set(ids)];
    if (uniqueIds.length === 0) return result;
    if (!url?.trim() || !token?.trim()) return undefined;

    try {
        for (let offset = 0; offset < uniqueIds.length; offset += 1000) {
            const batch = uniqueIds.slice(offset, offset + 1000);
            const requested = new Set(batch);
            const response = await fetch(new URL(path, url.trim()), {
                method: "POST",
                headers: { Authorization: `Bearer ${token.trim()}`, "Content-Type": "application/json" },
                body: JSON.stringify({ [requestKey]: batch }),
                cache: "no-store",
                redirect: "error",
                signal: AbortSignal.timeout(2_000),
            });
            if (!response.ok) {
                await response.body?.cancel();
                return undefined;
            }
            const rows = asRecord(await response.json())?.[responseKey];
            if (!Array.isArray(rows)) return undefined;
            for (const value of rows) {
                const row = parseRow(value);
                if (!row || !requested.has(row.id) || result.has(row.id)) return undefined;
                result.set(row.id, row);
            }
        }
        return result;
    } catch {
        return undefined;
    }
}
