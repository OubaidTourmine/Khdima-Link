export async function requireSuccess(response: Response) {
  if (response.ok) return response;
  const body = await response.json().catch(() => null);
  const message = body?.message ?? body?.error;
  throw new Error(typeof message === 'string' ? message : `Request failed (${response.status}).`);
}

export function jsonBody(method: 'POST' | 'PATCH', body: object): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}
