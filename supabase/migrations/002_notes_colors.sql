-- Paper colors for cards, and notes teammates leave on a card (the "comments on cards" stretch goal).
-- Run once in the Supabase SQL editor, after 001_kanban.sql.

alter table public.cards add column color text not null default 'white'
  check (color in ('white', 'yellow', 'blue', 'manila'));

-- board_id is copied from the card by a trigger, so RLS and Realtime can filter notes by board.
create table public.card_notes (
  id         uuid primary key default gen_random_uuid(),
  card_id    uuid not null references public.cards on delete cascade,
  board_id   uuid not null references public.boards on delete cascade,
  author_id  uuid not null default auth.uid() references public.profiles on delete cascade,
  body       text not null check (length(trim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index on public.card_notes (card_id, created_at);
create index on public.card_notes (board_id);

-- The server decides who wrote the note, when, and which board it is on.
create function public.card_notes_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.board_id   := (select board_id from public.cards where id = new.card_id);
  new.author_id  := auth.uid();
  new.created_at := now();
  new.body       := trim(new.body);
  return new;
end $$;
create trigger card_notes_before_insert before insert on public.card_notes
  for each row execute function public.card_notes_before_insert();

-- Activity log: "Ana left a note on "Login"".
create function public.card_notes_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.activity (board_id, actor_id, message)
  select new.board_id, auth.uid(),
         format('%s left a note on "%s"', coalesce(public.display_name(auth.uid()), 'Someone'), title)
  from public.cards where id = new.card_id;
  return null;
end $$;
create trigger card_notes_activity after insert on public.card_notes
  for each row execute function public.card_notes_activity();

alter table public.card_notes enable row level security;

create policy "members read notes" on public.card_notes for select to authenticated
  using (public.is_board_member(board_id));
create policy "members add notes" on public.card_notes for insert to authenticated
  with check (public.is_board_member(board_id) and author_id = auth.uid());
create policy "authors delete their notes" on public.card_notes for delete to authenticated
  using (author_id = auth.uid());

revoke all on public.card_notes from anon, authenticated;
grant select, delete on public.card_notes to authenticated;
grant insert (card_id, body) on public.card_notes to authenticated;
revoke execute on function public.card_notes_before_insert(), public.card_notes_activity() from public, anon, authenticated;

alter publication supabase_realtime add table public.card_notes;
