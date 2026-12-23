// limecore#147 — the two form helpers the sign-in screens share.

/** Enough to catch a typo before the server is asked; the server decides. */
export const looksLikeEmail = (s: string) => /^\S+@\S+\.\S+$/.test(s);

/** After a refused submit: put the cursor in the first field that has a problem. */
export function focusProblem(form: HTMLElement | null) {
  requestAnimationFrame(() => form?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus());
}
