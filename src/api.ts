export type SessionView = {
  authenticated: true; expiresAt: number; recent: boolean;
  passkeys: { id: string; name: string; createdAt: number; backedUp: boolean; current: boolean }[];
  sessions: { id: string; createdAt: number; lastSeenAt: number; current: boolean }[];
};
export class ApiError extends Error { constructor(readonly status: number, message: string) { super(message); } }
export async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new ApiError(response.status, result.error ?? 'La demande a échoué.');
  return result as T;
}
