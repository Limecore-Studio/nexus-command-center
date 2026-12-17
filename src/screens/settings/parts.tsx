// Building blocks shared by the Settings screen and its section files.
// Moved out of Settings.tsx unchanged (limecore#12). v1.24 (NCC#423): both
// now draw the pass-2 patterns (rows.tsx), so every section file picks up
// the group header and the switch without being rewritten.

import type { ReactNode } from 'react';
import { Group, SwitchRow } from './rows';

export function Section({ title, foot, children }: { title?: string; foot?: ReactNode; children: ReactNode }) {
  return (
    <Group label={title} foot={foot}>
      {children}
    </Group>
  );
}

export function Toggle({
  label,
  sub,
  value,
  onChange,
  locked,
  indent,
}: {
  label: string;
  sub?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  locked?: boolean;
  indent?: boolean;
}) {
  return <SwitchRow title={label} sub={sub} checked={value} onChange={onChange} disabled={locked} indent={indent} />;
}
