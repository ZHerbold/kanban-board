export type Board = {id: string; name: string; owner_id: string; created_at: string};
export type Column = {id: string; board_id: string; title: string; position: number};
export type Card = {
  id: string; column_id: string; board_id: string; title: string; description: string;
  assignee_id: string | null; due_date: string | null; position: number;
};
export type Profile = {id: string; name: string; email: string};
export type Member = {user_id: string; role: 'owner' | 'member'; profiles: Profile};
export type Activity = {id: number; message: string; created_at: string};
