// Layout pieces shared by the screens.
import type { ReactNode } from 'react';

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg-sm seg-page" role="tablist" aria-label={label}>
      {options.map(([v, l]) => <button key={v} role="tab" aria-selected={value === v} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  );
}

export function SectionHead({ title, note, right }: { title: string; note?: ReactNode; right?: ReactNode }) {
  return (
    <div className="sec-head">
      <div><h2>{title}</h2>{note && <p className="small mute">{note}</p>}</div>
      {right}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty small mute">{children}</div>;
}

export function Loading() {
  return <div className="empty small mute" aria-busy="true">Loading the latest numbers…</div>;
}
