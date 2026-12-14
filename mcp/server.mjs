// Corkboard MCP server: lets Claude (or any MCP client) read and change boards.
// It signs in as an ordinary board member with the public anon key, so row-level security
// decides what it can see and do, and the activity log credits its changes to that member.
// Run: node mcp/server.mjs   (stdio; see README "Talk to the board from Claude")
import {fileURLToPath} from 'node:url';
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';
import {createClient} from '@supabase/supabase-js';
import {z} from 'zod';

const here = p => fileURLToPath(new URL(p, import.meta.url));
process.loadEnvFile(here('../.env.local'));                 // project URL and public anon key
if (!process.env.CORKBOARD_EMAIL) process.loadEnvFile(here('.env'));  // the member account (git-ignored)

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  {auth: {persistSession: false, autoRefreshToken: true}});
const {data: signIn, error: signInError} = await supabase.auth.signInWithPassword({
  email: process.env.CORKBOARD_EMAIL, password: process.env.CORKBOARD_PASSWORD,
});
if (signInError) { console.error(`Corkboard sign-in failed: ${signInError.message}`); process.exit(1); }

const LABELS = ['bug', 'design', 'docs', 'feature', 'urgent'];
const ok = value => ({content: [{type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 1)}]});
const fail = message => ({content: [{type: 'text', text: message}], isError: true});
// Every tool returns the database's own error message, so RLS refusals read plainly.
const tool = (name, description, inputSchema, run) =>
  server.registerTool(name, {description, inputSchema}, async args => {
    try { return await run(args); } catch (e) { return fail(e.message ?? String(e)); }
  });
const must = ({data, error}) => { if (error) throw new Error(error.message); return data; };

const server = new McpServer({name: 'corkboard', version: '1.0.0'});

tool('list_boards', 'List the Corkboard boards this account is a member of.', {}, async () =>
  ok(must(await supabase.from('boards').select('id, name, created_at').order('created_at'))));

tool('read_board',
  'Read a board: its columns in order, each with its cards (filed cards left out), plus the members. Use the ids for the other tools.',
  {board_id: z.uuid()},
  async ({board_id}) => {
    const [board, columns, cards, members, checks] = await Promise.all([
      supabase.from('boards').select('id, name').eq('id', board_id).maybeSingle(),
      supabase.from('columns').select('id, title, wip_limit').eq('board_id', board_id).order('position'),
      supabase.from('cards').select('id, column_id, title, description, assignee_id, due_date, labels')
        .eq('board_id', board_id).is('filed_at', null).order('position').order('created_at'),
      supabase.from('board_members').select('user_id, role, profiles(name)').eq('board_id', board_id),
      supabase.from('card_checks').select('id, card_id, body, done').eq('board_id', board_id).order('created_at'),
    ]).then(rs => rs.map(must));
    if (!board) return fail('No such board, or this account is not a member of it.');
    return ok({
      ...board,
      members: members.map(m => ({id: m.user_id, name: m.profiles?.name, role: m.role})),
      columns: columns.map(col => ({
        ...col,
        cards: cards.filter(c => c.column_id === col.id).map(({column_id, ...c}) =>
          ({...c, checklist: checks.filter(k => k.card_id === c.id).map(({card_id, ...k}) => k)})),
      })),
    });
  });

tool('add_card', 'Add a card to the bottom of a column.',
  {column_id: z.uuid(), title: z.string().trim().min(1).max(120), description: z.string().max(2000).optional(),
   due_date: z.iso.date().optional().describe('YYYY-MM-DD'), labels: z.array(z.enum(LABELS)).optional()},
  async ({column_id, ...fields}) => {
    const {count} = await supabase.from('cards').select('id', {count: 'exact', head: true})
      .eq('column_id', column_id).is('filed_at', null);
    return ok(must(await supabase.from('cards').insert({column_id, position: count ?? 0, ...fields})
      .select('id, title').single()));
  });

tool('update_card', 'Change a card\'s title, description, due date, flags or assignee. Leave out what should stay; null clears due date or assignee.',
  {card_id: z.uuid(), title: z.string().trim().min(1).max(120).optional(), description: z.string().max(2000).optional(),
   due_date: z.iso.date().nullable().optional(), labels: z.array(z.enum(LABELS)).optional(),
   assignee_id: z.uuid().nullable().optional().describe('a member id from read_board')},
  async ({card_id, ...changes}) => {
    if (!Object.keys(changes).length) return fail('Nothing to change.');
    const rows = must(await supabase.from('cards').update(changes).eq('id', card_id).select('id, title'));
    return rows.length ? ok(rows[0]) : fail('No such card, or this account cannot edit it.');
  });

tool('move_card', 'Move a card to a column (it can be the same one) at a position; 0 is the top. Leave out index for the bottom.',
  {card_id: z.uuid(), column_id: z.uuid(), index: z.number().int().min(0).optional()},
  async ({card_id, column_id, index}) => {
    must(await supabase.rpc('move_card', {p_card: card_id, p_column: column_id, p_index: index ?? 100000}));
    return ok('Moved.');
  });

tool('add_note', 'Leave a note (comment) on a card.',
  {card_id: z.uuid(), body: z.string().trim().min(1).max(500)},
  async ({card_id, body}) => ok(must(await supabase.from('card_notes').insert({card_id, body}).select('id').single())));

tool('add_checklist_item', 'Add an item to a card\'s checklist.',
  {card_id: z.uuid(), body: z.string().trim().min(1).max(200)},
  async ({card_id, body}) => ok(must(await supabase.from('card_checks').insert({card_id, body}).select('id, body').single())));

tool('check_item', 'Tick or untick a checklist item.',
  {check_id: z.uuid(), done: z.boolean()},
  async ({check_id, done}) => {
    const rows = must(await supabase.from('card_checks').update({done}).eq('id', check_id).select('id'));
    return rows.length ? ok(done ? 'Ticked.' : 'Unticked.') : fail('No such checklist item.');
  });

await server.connect(new StdioServerTransport());
console.error('Corkboard MCP server ready.');
