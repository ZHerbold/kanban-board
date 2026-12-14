// Lanes as {column id: card ids in order}. Used for the instant on-screen move while dragging;
// the database's move_card() saves the same order.
export type Lanes = Record<string, string[]>;

export function laneOf(lanes: Lanes, id: string): string | undefined {
  return id in lanes ? id : Object.keys(lanes).find(col => lanes[col].includes(id));
}

export function moveItem(lanes: Lanes, id: string, toLane: string, toIndex: number): Lanes {
  const from = laneOf(lanes, id);
  if (!from || !(toLane in lanes)) return lanes;
  const next = {...lanes, [from]: lanes[from].filter(x => x !== id)};
  const target = [...next[toLane]];
  target.splice(Math.max(0, Math.min(toIndex, target.length)), 0, id);
  return {...next, [toLane]: target};
}
