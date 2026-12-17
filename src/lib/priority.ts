/** v1.24 (NCC#425): a priority carries its word and a shape (▲ ● ▼), not
 *  colour alone. Shared by Quick Log and the task form. */
export type Priority = 'high' | 'medium' | 'low';
export function priorityOptions(t: (k: string) => string): { value: Priority; label: string }[] {
  return [
    { value: 'high', label: `▲ ${t('addtask.prHigh')}` },
    { value: 'medium', label: `● ${t('addtask.prMedium')}` },
    { value: 'low', label: `▼ ${t('addtask.prLow')}` },
  ];
}
