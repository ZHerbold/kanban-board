-- Work-in-progress limit per column (stretch goal). Null means no limit.
-- The board warns when a column goes over; it doesn't block the move.
-- Run once in the Supabase SQL editor, after 002_notes_colors.sql.

alter table public.columns add column wip_limit int check (wip_limit between 1 and 99);
