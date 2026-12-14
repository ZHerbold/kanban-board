-- Checklists, label flags, "old paper" ageing, and filing away finished cards.
-- Run once in the Supabase SQL editor, after 003_wip_limits.sql.

-- Label flags come from a fixed set, so every board shares the same colors.
alter table public.cards add column labels text[] not null default '{}'
  check (labels <@ array['bug', 'design', 'docs', 'feature', 'urgent']);

-- When the card last changed column. Cards that sit still slowly yellow on the board.
alter table public.cards add column moved_at timestamptz not null default now();
update public.cards set moved_at = created_at;

-- Filed cards leave the board but stay in the database, in their column, and still count as done.
alter table public.cards add column filed_at timestamptz;

-- The server decides moved_at: now on insert and on a column change, otherwise unchanged.
create function public.cards_moved_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.column_id is distinct from old.column_id then
    new.moved_at := now();
  else
    new.moved_at := old.moved_at;
  end if;
  return new;
end $$;
create trigger cards_moved_at before insert or update on public.cards
  for each row execute function public.cards_moved_at();

-- move_card again, now leaving filed cards out of the renumbering: the index the board sends
-- counts only the cards it shows.
create or replace function public.move_card(p_card uuid, p_column uuid, p_index int) returns void
language plpgsql security invoker set search_path = '' as $$
declare i int := 0; r record;
begin
  update public.cards set column_id = p_column where id = p_card and column_id is distinct from p_column;
  if not exists (select 1 from public.cards where id = p_card and column_id = p_column) then
    raise exception 'Card not found';
  end if;
  for r in select id from public.cards
           where column_id = p_column and id <> p_card and filed_at is null
           order by position, created_at loop
    if i = p_index then i := i + 1; end if;
    update public.cards set position = i where id = r.id and position <> i;
    i := i + 1;
  end loop;
  update public.cards set position = least(greatest(p_index, 0), i) where id = p_card;
end $$;

-- Checklist items: their own rows, so two teammates ticking at once don't overwrite each other.
create table public.card_checks (
  id         uuid primary key default gen_random_uuid(),
  card_id    uuid not null references public.cards on delete cascade,
  board_id   uuid not null references public.boards on delete cascade,
  body       text not null check (length(trim(body)) between 1 and 200),
  done       boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.card_checks (card_id, created_at);
create index on public.card_checks (board_id);

create function public.card_checks_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.board_id   := (select board_id from public.cards where id = new.card_id);
  new.created_at := now();
  new.body       := trim(new.body);
  return new;
end $$;
create trigger card_checks_before_insert before insert on public.card_checks
  for each row execute function public.card_checks_before_insert();

alter table public.card_checks enable row level security;
create policy "members manage checklists" on public.card_checks for all to authenticated
  using (public.is_board_member(board_id)) with check (public.is_board_member(board_id));

revoke all on public.card_checks from anon, authenticated;
grant select, delete on public.card_checks to authenticated;
grant insert (card_id, body) on public.card_checks to authenticated;
grant update (done) on public.card_checks to authenticated;
revoke execute on function public.card_checks_before_insert(), public.cards_moved_at() from public, anon, authenticated;

alter publication supabase_realtime add table public.card_checks;
