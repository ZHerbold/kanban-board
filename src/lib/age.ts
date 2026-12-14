// How long a card has sat in its column. After 3 days the paper starts to yellow; after 7 it curls.
export type Age = 'fresh' | 'aging' | 'old';
export function paperAge(movedAt: string, now: number): {age: Age; days: number} {
  const days = Math.floor((now - Date.parse(movedAt)) / 86_400_000);
  return {age: days >= 7 ? 'old' : days >= 3 ? 'aging' : 'fresh', days};
}
