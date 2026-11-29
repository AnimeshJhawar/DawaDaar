export type RelayRequest = { method: string; path: string; ip: string; body: string };
export type RelayResponse = { status: number; headers: Record<string, string>; body: string };
export function createHandler(opts?: { fetchImpl?: typeof fetch; env?: Record<string, string | undefined>; now?: () => number; log?: (message: string) => void }): (req: RelayRequest) => Promise<RelayResponse>;
