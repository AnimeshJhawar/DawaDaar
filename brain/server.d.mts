/** Bytes as Node passes them (a Buffer); declared here because the app has no Node types. */
export type Bytes = Uint8Array & { equals(other: Uint8Array): boolean; toString(encoding?: string): string };
/** One logged turn as the phone sends it. */
export type TurnIn = { id: string; at: number; lang: 'hi' | 'en'; kind: 'line' | 'tap' | 'voice'; said: string; reply: string; via: string | null; intent: string | null; saved: boolean; asked: boolean };
export type TurnRow = TurnIn & { phone: string; shop: string; version: string };
export type RelayRequest = { method: string; path: string; ip: string; body: string; raw?: Uint8Array; query?: string; type?: string; terms?: string };
/** body is a JSON string, except for /api/speak, which returns the MP3's bytes (read it as Bytes there). */
/** With stream, body is an async iterable of audio pieces passed on as they arrive. */
export type RelayResponse = { status: number; headers: Record<string, string>; body: string; stream?: boolean };
export function createHandler(opts?: { fetchImpl?: typeof fetch; env?: Record<string, string | undefined>; now?: () => number; log?: (message: string) => void; saveTurns?: (rows: TurnRow[]) => Promise<void> }): (req: RelayRequest) => Promise<RelayResponse>;
