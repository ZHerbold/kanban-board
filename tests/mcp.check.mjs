// End-to-end check of mcp/server.mjs: a throwaway account and board in the Supabase project
// from .env.local, driven through a real MCP client. Run: npm run test:mcp
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {createClient} from '@supabase/supabase-js';

process.loadEnvFile(fileURLToPath(new URL('../.env.local', import.meta.url)));
const run = Date.now().toString(36);
const email = `mcp-${run}@kanban-test.dev`, password = `pw-${crypto.randomUUID()}`;

const owner = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  {auth: {persistSession: false}});
const {error: signUpError} = await owner.auth.signUp({email, password, options: {data: {name: 'MCP Check'}}});
assert.ifError(signUpError);
const {data: boardId, error: boardError} = await owner.rpc('create_board', {p_name: `MCP check ${run}`});
assert.ifError(boardError);

const client = new Client({name: 'mcp-check', version: '1.0.0'});
await client.connect(new StdioClientTransport({
  command: process.execPath, args: [fileURLToPath(new URL('../mcp/server.mjs', import.meta.url))],
  env: {...process.env, CORKBOARD_EMAIL: email, CORKBOARD_PASSWORD: password},
}));
const call = async (name, args = {}) => {
  const r = await client.callTool({name, arguments: args});
  assert.ok(!r.isError, `${name}: ${r.content[0].text}`);
  const text = r.content[0].text;
  try { return JSON.parse(text); } catch { return text; }
};

try {
  const tools = (await client.listTools()).tools.map(t => t.name).sort();
  assert.deepEqual(tools, ['add_card', 'add_checklist_item', 'add_note', 'check_item', 'list_boards', 'move_card', 'read_board', 'update_card']);

  assert.ok((await call('list_boards')).some(b => b.id === boardId));
  let board = await call('read_board', {board_id: boardId});
  const [todo, doing, done] = board.columns;
  assert.deepEqual(board.columns.map(c => c.title), ['To Do', 'In Progress', 'Done']);

  const a = await call('add_card', {column_id: todo.id, title: 'First', labels: ['docs']});
  const b = await call('add_card', {column_id: todo.id, title: 'Second', due_date: '2026-12-17'});
  await call('update_card', {card_id: b.id, title: 'Second, renamed', labels: ['urgent']});
  await call('move_card', {card_id: b.id, column_id: doing.id});
  await call('move_card', {card_id: a.id, column_id: doing.id, index: 0});
  const item = await call('add_checklist_item', {card_id: a.id, body: 'Write it'});
  await call('check_item', {check_id: item.id, done: true});
  await call('add_note', {card_id: a.id, body: 'Started on this.'});

  board = await call('read_board', {board_id: boardId});
  assert.deepEqual(board.columns[0].cards, []);
  assert.deepEqual(board.columns[1].cards.map(c => c.title), ['First', 'Second, renamed']);
  assert.deepEqual(board.columns[1].cards[1].labels, ['urgent']);
  assert.equal(board.columns[1].cards[1].due_date, '2026-12-17');
  assert.deepEqual(board.columns[1].cards[0].checklist.map(k => [k.body, k.done]), [['Write it', true]]);
  assert.equal(board.columns[2].id, done.id);

  // The activity log credits the member the server signed in as.
  const {data: log} = await owner.from('activity').select('message').eq('board_id', boardId);
  assert.ok(log.some(r => r.message === 'MCP Check moved "First" to In Progress'), JSON.stringify(log));

  // Bad input and other people's boards are refused, not crashed on.
  const bad = await client.callTool({name: 'add_card', arguments: {column_id: todo.id, title: 'x', labels: ['nope']}});
  assert.ok(bad.isError);
  const other = await client.callTool({name: 'read_board', arguments: {board_id: crypto.randomUUID()}});
  assert.ok(other.isError && /not a member/.test(other.content[0].text));

  console.log('MCP check passed: 8 tools, cards added, edited, moved, checklist, note, activity credited, bad input refused.');
} finally {
  await client.close();
  await owner.from('boards').delete().eq('id', boardId);
}
