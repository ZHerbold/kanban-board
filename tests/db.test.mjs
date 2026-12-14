// Runs the real migration in PGlite (in-process Postgres) and checks the security rules and RPCs.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const db = new PGlite();
await db.exec(await readFile(new URL('./supabase-stub.sql', import.meta.url), 'utf8'));
for (const m of ['001_kanban.sql', '002_notes_colors.sql', '003_wip_limits.sql', '004_checklists_labels_filing.sql']) {
  await db.exec(await readFile(new URL(`../supabase/migrations/${m}`, import.meta.url), 'utf8'));
}

const signUp = async (email, name) =>
  (await db.query(`insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
    [email, JSON.stringify({name})])).rows[0].id;

// Run one query as a signed-in user, with Row Level Security applied.
async function as(uid, sql, params = []) {
  await db.exec(`select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`);
  try { return (await db.query(sql, params)).rows; }
  finally { await db.exec('reset role'); }
}

const A = await signUp('Ana@Example.com', 'Ana');
const B = await signUp('ben@example.com', 'Ben');
const C = await signUp('cy@example.com', 'Cy');
const anonymous = (await db.query(`insert into auth.users (email) values (null) returning id`)).rows[0].id;

const board = (await as(A, `select public.create_board('Project 2') as id`))[0].id;
const cols = await as(A, `select id, title from public.columns where board_id = $1 order by position`, [board]);
const [todo, , done] = cols.map(c => c.id);
const order = col => as(A, `select title from public.cards where column_id = $1 order by position`, [col])
  .then(rows => rows.map(r => r.title));
const addCard = (uid, col, title, position) =>
  as(uid, `insert into public.cards (column_id, title, position) values ($1, $2, $3) returning id`,
    [col, title, position]).then(r => r[0].id);

test('sign-up makes a profile; anonymous poll students do not get one', async () => {
  const rows = (await db.query(`select id, email, name from public.profiles where id in ($1, $2)`, [A, anonymous])).rows;
  assert.deepEqual(rows, [{id: A, email: 'ana@example.com', name: 'Ana'}]);
});

test('create_board seeds To Do / In Progress / Done', () => {
  assert.deepEqual(cols.map(c => c.title), ['To Do', 'In Progress', 'Done']);
});

test('non-members cannot see the board, its columns or its cards', async () => {
  await addCard(A, todo, 'Secret', 0);
  assert.equal((await as(B, `select * from public.boards`)).length, 0);
  assert.equal((await as(B, `select * from public.columns`)).length, 0);
  assert.equal((await as(B, `select * from public.cards`)).length, 0);
  await assert.rejects(addCard(B, todo, 'Sneaky', 0), /row-level security/);
  await assert.rejects(as(B, `select public.invite_member($1, 'ben@example.com')`, [board]), /Only the board owner/);
});

test('move_card reorders within a column and between columns, and the order is saved', async () => {
  const one = await addCard(A, todo, 'One', 1);
  const two = await addCard(A, todo, 'Two', 2);
  await as(A, `select public.move_card($1, $2, 0)`, [two, todo]);
  assert.deepEqual(await order(todo), ['Two', 'Secret', 'One']);
  await as(A, `select public.move_card($1, $2, 0)`, [one, done]);
  assert.deepEqual(await order(done), ['One']);
  assert.deepEqual(await order(todo), ['Two', 'Secret']);
  const log = (await as(A, `select message from public.activity where board_id = $1 order by id`, [board])).map(r => r.message);
  assert.ok(log.includes('Ana moved "One" to Done'), log.join('\n'));
  await assert.rejects(as(B, `select public.move_card($1, $2, 0)`, [two, done]), /Card not found/);
});

test('invite by email lets a teammate in; only members can be assignees', async () => {
  await assert.rejects(as(A, `select public.invite_member($1, 'nobody@example.com')`, [board]), /sign up first/);
  await as(A, `select public.invite_member($1, ' BEN@example.com ')`, [board]);
  assert.equal((await as(B, `select name from public.boards`))[0].name, 'Project 2');
  const card = await addCard(B, todo, 'Ben card', 9);
  await as(B, `update public.cards set assignee_id = $1 where id = $2`, [B, card]);
  await assert.rejects(as(A, `update public.cards set assignee_id = $1 where id = $2`, [C, card]), /Assignee must be a member/);
  // Teammates see each other's names, strangers do not.
  assert.deepEqual((await as(B, `select name from public.profiles order by name`)).map(r => r.name), ['Ana', 'Ben']);
  assert.deepEqual((await as(C, `select name from public.profiles`)).map(r => r.name), ['Cy']);
});

test('notes: teammates add them, strangers cannot see or add, authors delete only their own', async () => {
  const card = await addCard(A, todo, 'Noted', 20);
  const [note] = await as(A, `insert into public.card_notes (card_id, body) values ($1, '  Check the RLS  ') returning id, body, author_id`, [card]);
  assert.equal(note.body, 'Check the RLS');
  assert.equal(note.author_id, A);
  // Teammate sees it and adds one; a faked author is not possible (column not writable).
  assert.equal((await as(B, `select body from public.card_notes where card_id = $1`, [card])).length, 1);
  await assert.rejects(as(B, `insert into public.card_notes (card_id, body, author_id) values ($1, 'x', $2)`, [card, A]), /permission denied/);
  await as(B, `insert into public.card_notes (card_id, body) values ($1, 'On it')`, [card]);
  // Strangers.
  assert.equal((await as(C, `select * from public.card_notes`)).length, 0);
  await assert.rejects(as(C, `insert into public.card_notes (card_id, body) values ($1, 'hi')`, [card]), /row-level security/);
  // Ben cannot delete Ana's note; Ana can.
  assert.equal((await as(B, `delete from public.card_notes where id = $1 returning id`, [note.id])).length, 0);
  assert.equal((await as(A, `delete from public.card_notes where id = $1 returning id`, [note.id])).length, 1);
  await assert.rejects(as(A, `insert into public.card_notes (card_id, body) values ($1, '   ')`, [card]), /check constraint/);
  const log = (await as(A, `select message from public.activity where board_id = $1`, [board])).map(r => r.message);
  assert.ok(log.includes('Ben left a note on "Noted"'), log.join('\n'));
});

test('cards take one of four paper colors', async () => {
  const card = await addCard(A, todo, 'Colorful', 21);
  assert.equal((await as(A, `select color from public.cards where id = $1`, [card]))[0].color, 'white');
  await as(B, `update public.cards set color = 'yellow' where id = $1`, [card]);
  await assert.rejects(as(A, `update public.cards set color = 'neon' where id = $1`, [card]), /check constraint/);
});

test('members set a work-in-progress limit per column; strangers cannot', async () => {
  const [{id: doing}] = await as(A, `select id from public.columns where board_id = $1 and title = 'In Progress'`, [board]);
  await as(B, `update public.columns set wip_limit = 3 where id = $1`, [doing]);
  assert.equal((await as(A, `select wip_limit from public.columns where id = $1`, [doing]))[0].wip_limit, 3);
  await assert.rejects(as(A, `update public.columns set wip_limit = 0 where id = $1`, [doing]), /check constraint/);
  assert.equal((await as(C, `update public.columns set wip_limit = 9 where id = $1 returning id`, [doing])).length, 0);
  await as(A, `update public.columns set wip_limit = null where id = $1`, [doing]);
});

test('checklists: teammates add and tick items; strangers cannot see or touch them', async () => {
  const card = await addCard(A, todo, 'Checked', 22);
  const [item] = await as(A, `insert into public.card_checks (card_id, body) values ($1, '  Write tests  ') returning id, body, board_id, done`, [card]);
  assert.deepEqual([item.body, item.board_id, item.done], ['Write tests', board, false]);
  assert.equal((await as(B, `update public.card_checks set done = true where id = $1 returning id`, [item.id])).length, 1);
  // Only "done" is writable after insert.
  await assert.rejects(as(B, `update public.card_checks set body = 'x' where id = $1`, [item.id]), /permission denied/);
  assert.equal((await as(C, `select * from public.card_checks`)).length, 0);
  assert.equal((await as(C, `update public.card_checks set done = false where id = $1 returning id`, [item.id])).length, 0);
  await assert.rejects(as(C, `insert into public.card_checks (card_id, body) values ($1, 'hi')`, [card]), /row-level security/);
  await assert.rejects(as(A, `insert into public.card_checks (card_id, body) values ($1, '  ')`, [card]), /check constraint/);
  assert.equal((await as(A, `delete from public.card_checks where id = $1 returning id`, [item.id])).length, 1);
});

test('label flags come from the fixed set', async () => {
  const card = await addCard(A, todo, 'Flagged', 23);
  await as(B, `update public.cards set labels = '{bug,urgent}' where id = $1`, [card]);
  await assert.rejects(as(A, `update public.cards set labels = '{bug,shiny}' where id = $1`, [card]), /check constraint/);
});

test('moved_at changes only when a card changes column, and the server sets it', async () => {
  const card = await addCard(A, todo, 'Ageing', 24);
  await as(A, `update public.cards set moved_at = '2020-01-01', title = 'Aged' where id = $1`, [card]);
  const [{moved_at: before}] = await as(A, `select moved_at from public.cards where id = $1`, [card]);
  assert.ok(before > new Date('2026-01-01'), 'a client cannot backdate moved_at');
  await as(A, `select public.move_card($1, $2, 0)`, [card, done]);
  const [{moved_at: after}] = await as(A, `select moved_at from public.cards where id = $1`, [card]);
  assert.ok(after >= before);
});

test('filed cards are skipped when move_card renumbers a column', async () => {
  const [{id: col}] = await as(A, `insert into public.columns (board_id, title, position) values ($1, 'Shipped', 9) returning id`, [board]);
  const old = await addCard(A, col, 'Old', 0);
  await addCard(A, col, 'Kept', 1);
  await as(B, `update public.cards set filed_at = now() where id = $1`, [old]);
  const moved = await addCard(A, todo, 'New', 30);
  // The board shows one card in Shipped; dropping after it is index 1.
  await as(A, `select public.move_card($1, $2, 1)`, [moved, col]);
  const shown = await as(A, `select title from public.cards where column_id = $1 and filed_at is null order by position`, [col]);
  assert.deepEqual(shown.map(r => r.title), ['Kept', 'New']);
  assert.equal((await as(C, `update public.cards set filed_at = null where id = $1 returning id`, [old])).length, 0);
});

test('only the owner can delete the board, and it deletes cleanly', async () => {
  assert.equal((await as(B, `delete from public.boards where id = $1 returning id`, [board])).length, 0);
  assert.equal((await as(A, `delete from public.boards where id = $1 returning id`, [board])).length, 1);
  assert.equal((await db.query(`select count(*)::int as n from public.cards`)).rows[0].n, 0);
});
