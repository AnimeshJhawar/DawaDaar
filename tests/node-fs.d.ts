// The two node:fs calls the catalogue tests use (the app itself has no Node types).
declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string;
  export function existsSync(path: string): boolean;
}
