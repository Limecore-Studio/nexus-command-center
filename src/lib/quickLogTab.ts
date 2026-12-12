/** NCC#424: the Quick Log tab that matches the page the FAB was tapped on.
 *  From Tasks it opens on Task; elsewhere on Expense, as before. */
export function quickLogTabFor(pathname: string): 'expense' | 'task' {
  return pathname === '/tasks' || pathname.startsWith('/tasks/') ? 'task' : 'expense';
}

/** v1.24 (NCC#425): pages and the desktop header's "+ Log" open Quick Log
 *  through the shell, which owns the sheet. No tab means the page's own. */
export const QUICK_LOG_EVENT = 'nexus:quick-log';
export function openQuickLog(tab?: 'expense' | 'task'): void {
  window.dispatchEvent(new CustomEvent(QUICK_LOG_EVENT, { detail: tab }));
}

/** The pages that offer Quick Log: the FAB on the phone, "+ Log" wider up. */
export function hasQuickLog(pathname: string): boolean {
  return pathname === '/' || pathname === '/tasks' || pathname === '/finance';
}
