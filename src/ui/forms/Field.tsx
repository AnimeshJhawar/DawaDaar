import type { ReactNode } from 'react';

export const inputCls = 'min-h-[44px] w-full rounded-xl border border-line bg-bg px-3';

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm text-muted">{label}</span>
      {children}
    </label>
  );
}
