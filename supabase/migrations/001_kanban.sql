-- Kanban board schema. Run once in the Supabase SQL editor.
-- Every table has Row Level Security: you only see boards you are a member of.

-- ── Tables ──────────────────────────────────────────────────────────────

-- "users" from the assignment: one row per signed-up account (auth.users is Supabase's own table).
create table public.profiles (
  id    uuid primary key references auth.users on delete cascade,
  email text not null unique,
  name  text not null default ''
);

create table public.boards (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) between 1 and 80),
  owner_id   uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now()
);

create table public.board_members (
  board_id uuid not null references public.boards on delete cascade,
  user_id  uuid not null references public.profiles on delete cascade,
  role     text not null default 'member' check (role in ('owner', 'member')),
  primary key (board_id, user_id)
);

create table public.columns (
  id       uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards on delete cascade,
  title    text not null check (length(trim(title)) between 1 and 40),
  position int  not null default 0
);

-- board_id is copied from the column by a trigger, so RLS and Realtime can filter cards by board.
create table public.cards (
  id          uuid primary key default gen_random_uuid(),
  column_id   uuid not null references public.columns on delete cascade,
  board_id    uuid not null references public.boards on delete cascade,
  title       text not null check (length(trim(title)) between 1 and 120),
  description text not null default '',
  assignee_id uuid references public.profiles on delete set null,
  due_date    date,
  position    int  not null default 0,
  created_at  timestamptz not null default now()
);

create table public.activity (
  id         bigint generated always as identity primary key,
  board_id   uuid not null references public.boards on delete cascade,
  actor_id   uuid references public.profiles on delete set null,
  message    text not null,
  created_at timestamptz not null default now()
);

create index on public.columns (board_id, position);
create index on public.cards (column_id, position);
create index on public.cards (board_id);
create index on public.activity (board_id, created_at desc);
create index on public.board_members (user_id);

-- ── Helpers ─────────────────────────────────────────────────────────────

-- security definer so policies can call it without recursing into board_members' own policy.
create function public.is_board_member(b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.board_members where board_id = b and user_id = auth.uid());
$$;

create function public.shares_board(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.board_members me
    join public.board_members them on them.board_id = me.board_id
    where me.user_id = auth.uid() and them.user_id = other
  );
$$;

create function public.display_name(u uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(name, ''), email, 'Someone') from public.profiles where id = u;
$$;

-- New sign-up → profile row. Anonymous users (Live Poll students) have no email and get no profile.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is not null and new.email <> '' then
    insert into public.profiles (id, email, name)
    values (new.id, lower(new.email),
            coalesce(nullif(trim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1)));
  end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep cards.board_id in step with its column, and only allow board members as assignees.
create function public.cards_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.board_id := (select board_id from public.columns where id = new.column_id);
  if new.assignee_id is not null and not exists (
    select 1 from public.board_members where board_id = new.board_id and user_id = new.assignee_id
  ) then
    raise exception 'Assignee must be a member of this board';
  end if;
  return new;
end $$;
create trigger cards_before_write before insert or update of column_id, assignee_id on public.cards
  for each row execute function public.cards_before_write();

-- Activity log: "Sam moved Login to Done".
create function public.cards_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  who text := coalesce(public.display_name(auth.uid()), 'Someone');
  col text;
begin
  if tg_op = 'INSERT' then
    select title into col from public.columns where id = new.column_id;
    insert into public.activity (board_id, actor_id, message)
    values (new.board_id, auth.uid(), format('%s added "%s" to %s', who, new.title, col));
  elsif tg_op = 'UPDATE' then
    if new.column_id is distinct from old.column_id then
      select title into col from public.columns where id = new.column_id;
      insert into public.activity (board_id, actor_id, message)
      values (new.board_id, auth.uid(), format('%s moved "%s" to %s', who, new.title, col));
    elsif (new.title, new.description, new.assignee_id, new.due_date)
          is distinct from (old.title, old.description, old.assignee_id, old.due_date) then
      insert into public.activity (board_id, actor_id, message)
      values (new.board_id, auth.uid(), format('%s edited "%s"', who, new.title));
    end if;
  elsif tg_op = 'DELETE' then
    -- Skip when the whole board is being deleted (the board row is already gone).
    if exists (select 1 from public.boards where id = old.board_id) then
      insert into public.activity (board_id, actor_id, message)
      values (old.board_id, auth.uid(), format('%s deleted "%s"', who, old.title));
    end if;
  end if;
  return null;
end $$;
create trigger cards_activity after insert or update or delete on public.cards
  for each row execute function public.cards_activity();

-- ── RPCs ────────────────────────────────────────────────────────────────

-- Make a board, add the caller as owner, seed the three default columns.
create function public.create_board(p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare b uuid;
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid()) then
    raise exception 'Sign in first';
  end if;
  insert into public.boards (name, owner_id) values (trim(p_name), auth.uid()) returning id into b;
  insert into public.board_members (board_id, user_id, role) values (b, auth.uid(), 'owner');
  insert into public.columns (board_id, title, position)
  values (b, 'To Do', 0), (b, 'In Progress', 1), (b, 'Done', 2);
  return b;
end $$;

-- Move a card to p_column at index p_index and renumber that column, so the order is saved.
-- security invoker: Row Level Security decides whether the caller may touch these cards.
create function public.move_card(p_card uuid, p_column uuid, p_index int) returns void
language plpgsql security invoker set search_path = '' as $$
declare i int := 0; r record;
begin
  update public.cards set column_id = p_column where id = p_card and column_id is distinct from p_column;
  if not exists (select 1 from public.cards where id = p_card and column_id = p_column) then
    raise exception 'Card not found';
  end if;
  for r in select id from public.cards where column_id = p_column and id <> p_card order by position, created_at loop
    if i = p_index then i := i + 1; end if;
    update public.cards set position = i where id = r.id and position <> i;
    i := i + 1;
  end loop;
  update public.cards set position = least(greatest(p_index, 0), i) where id = p_card;
end $$;

-- Owner adds a teammate by the email they signed up with.
create function public.invite_member(p_board uuid, p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  if not exists (select 1 from public.boards where id = p_board and owner_id = auth.uid()) then
    raise exception 'Only the board owner can invite';
  end if;
  select id into u from public.profiles where email = lower(trim(p_email));
  if u is null then
    raise exception 'No account uses that email yet. Ask them to sign up first.';
  end if;
  insert into public.board_members (board_id, user_id) values (p_board, u) on conflict do nothing;
  if found then
    insert into public.activity (board_id, actor_id, message)
    values (p_board, auth.uid(), format('%s invited %s', public.display_name(auth.uid()), public.display_name(u)));
  end if;
end $$;

-- ── Row Level Security ──────────────────────────────────────────────────

alter table public.profiles      enable row level security;
alter table public.boards        enable row level security;
alter table public.board_members enable row level security;
alter table public.columns       enable row level security;
alter table public.cards         enable row level security;
alter table public.activity      enable row level security;

create policy "see self and teammates" on public.profiles for select to authenticated
  using (id = auth.uid() or public.shares_board(id));
create policy "edit own profile" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Boards are created only through create_board(); members read, the owner renames or deletes.
create policy "members read boards" on public.boards for select to authenticated
  using (public.is_board_member(id));
create policy "owner renames board" on public.boards for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "owner deletes board" on public.boards for delete to authenticated
  using (owner_id = auth.uid());

-- Members are added only through create_board() / invite_member().
create policy "members read members" on public.board_members for select to authenticated
  using (public.is_board_member(board_id));
create policy "owner removes members, members leave" on public.board_members for delete to authenticated
  using (role <> 'owner' and (user_id = auth.uid()
         or exists (select 1 from public.boards where id = board_id and owner_id = auth.uid())));

create policy "members manage columns" on public.columns for all to authenticated
  using (public.is_board_member(board_id)) with check (public.is_board_member(board_id));

create policy "members manage cards" on public.cards for all to authenticated
  using (public.is_board_member(board_id)) with check (public.is_board_member(board_id));

-- Written only by triggers and RPCs.
create policy "members read activity" on public.activity for select to authenticated
  using (public.is_board_member(board_id));

-- ── Grants ──────────────────────────────────────────────────────────────

revoke all on public.profiles, public.boards, public.board_members, public.columns, public.cards, public.activity from anon, authenticated;
grant select, update                 on public.profiles      to authenticated;
grant select, update, delete         on public.boards        to authenticated;
grant select, delete                 on public.board_members to authenticated;
grant select, insert, update, delete on public.columns       to authenticated;
grant select, insert, update, delete on public.cards         to authenticated;
grant select                         on public.activity      to authenticated;

revoke execute on function public.create_board(text), public.move_card(uuid, uuid, int),
  public.invite_member(uuid, text), public.is_board_member(uuid), public.shares_board(uuid),
  public.display_name(uuid) from public, anon;
grant execute on function public.create_board(text), public.move_card(uuid, uuid, int),
  public.invite_member(uuid, text), public.is_board_member(uuid), public.shares_board(uuid),
  public.display_name(uuid) to authenticated;

-- ── Realtime (live updates when a teammate moves a card) ────────────────

alter publication supabase_realtime add table public.cards, public.columns, public.activity, public.board_members;
