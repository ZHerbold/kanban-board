// How urgent a due date is, from two YYYY-MM-DD dates in local time.
// "soon" is today through two days out: those cards get a paperclip tag.
export type Due = {kind: 'overdue' | 'soon' | 'later'; label: string};

export function dueStatus(due: string, today: string): Due {
  const days = Math.round((Date.parse(due) - Date.parse(today)) / 86_400_000);
  const date = new Date(`${due}T00:00`);
  const short = date.toLocaleDateString(undefined, {month: 'short', day: 'numeric'});
  if (days < 0) return {kind: 'overdue', label: `Overdue ${short}`};
  if (days === 0) return {kind: 'soon', label: 'Due today'};
  if (days === 1) return {kind: 'soon', label: 'Due tomorrow'};
  if (days === 2) return {kind: 'soon', label: `Due ${date.toLocaleDateString(undefined, {weekday: 'long'})}`};
  return {kind: 'later', label: `Due ${short}`};
}
