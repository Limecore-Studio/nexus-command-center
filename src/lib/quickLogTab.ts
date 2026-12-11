/** NCC#424: the Quick Log tab that matches the page the FAB was tapped on.
 *  From Tasks it opens on Task; elsewhere on Expense, as before. */
export function quickLogTabFor(pathname: string): 'expense' | 'task' {
  return pathname === '/tasks' || pathname.startsWith('/tasks/') ? 'task' : 'expense';
}
