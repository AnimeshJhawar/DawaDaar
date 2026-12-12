// The two node:fs calls the catalogue tests use (the app itself has no Node types).
declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string;
  export function existsSync(path: string): boolean;
  export function readdirSync(path: string, opts: { withFileTypes: true }): { name: string; isDirectory(): boolean }[];
}
// Node's Buffer, as the brain tests use it.
declare const Buffer: {
  from(data: string | ArrayLike<number> | ArrayBuffer, encoding?: string): Uint8Array & { equals(o: Uint8Array): boolean; toString(encoding?: string): string };
  alloc(size: number): Uint8Array;
};
declare function setImmediate(cb: (...args: unknown[]) => void): unknown;
// Node's process, as the exam's AI step uses it.
declare module 'node:process' {
  const process: { env: Record<string, string | undefined>; loadEnvFile(path: string): void };
  export default process;
}
