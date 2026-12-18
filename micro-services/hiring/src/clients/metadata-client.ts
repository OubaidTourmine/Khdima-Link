const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 2_147_483_647;
}

async function fetchInternalBatch<Id extends number | string, Row extends { id: Id }>(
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
        headers: {
          Authorization: `Bearer ${token.trim()}`,
          "Content-Type": "application/json",
        },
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

export function findDisplayNames(userIds: string[]) {
  const normalized = userIds
    .filter((id) => UUID_PATTERN.test(id))
    .map((id) => id.toLowerCase());
  return fetchInternalBatch(
    process.env.IDENTITY_SERVICE_URL,
    process.env.IDENTITY_DISPLAY_NAMES_TOKEN,
    "/internal/users/display-names",
    "userIds",
    "users",
    normalized,
    (value) => {
      const { id, firstName, lastName } = asRecord(value) ?? {};
      if (typeof id === "string" && UUID_PATTERN.test(id) && typeof firstName === "string" && typeof lastName === "string") {
        return { id: id.toLowerCase(), firstName, lastName };
      }
      return undefined;
    },
  );
}

export function findJobSummaries(jobIds: number[]) {
  return fetchInternalBatch(
    process.env.JOBS_SERVICE_URL,
    process.env.COMPANY_JOBS_INTERNAL_TOKEN,
    "/internal/jobs/summaries",
    "jobIds",
    "jobs",
    jobIds.filter(isPositiveInt),
    (value) => {
      const { id, title, company } = asRecord(value) ?? {};
      const { id: companyId, name } = asRecord(company) ?? {};
      if (isPositiveInt(id) && typeof title === "string" && isPositiveInt(companyId) && typeof name === "string") {
        return { id, title, companyName: name };
      }
      return undefined;
    },
  );
}
