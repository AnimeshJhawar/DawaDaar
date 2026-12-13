import type { TurnRow } from './server.mjs';
export function createTurnStore(url: string, log?: (message: string) => void): { save(rows: TurnRow[]): Promise<void>; pool: { emit(event: string, ...args: unknown[]): boolean; end(): Promise<void> } };
