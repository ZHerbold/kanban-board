# Corkboard: a team Kanban board

ITS 252 Web Development, Final Project 1. A multi-user task board that saves everything to a Supabase (Postgres) database.

- **Live site:** https://its252-kanban.vercel.app
- **Stack:** Next.js 16 (App Router, client components) · Supabase (Postgres, Auth, Row Level Security, Realtime) · dnd-kit · Vercel

## Features

| Requirement | Where |
| --- | --- |
| Sign up and log in; users see only their own boards | `src/app/login/page.tsx`, RLS policies in `supabase/migrations/001_kanban.sql` |
| Extra: forgot password | **Forgot your password?** on the sign-in card emails a reset link (Supabase Auth). The link opens `src/app/reset-password/page.tsx`, where you choose a new password. The answer is the same whether or not the email has an account. |
| Boards start with To Do / In Progress / Done; add and rename columns | `create_board()` RPC; `src/components/Lane.tsx` |
| Cards with title, description, assignee and due date | `src/components/CardDialog.tsx` |
| Drag cards between columns and reorder them; the order is saved | `src/app/board/[id]/board-view.tsx` (dnd-kit), `move_card()` RPC |
| Invite a teammate to a board | Team panel → `invite_member()` RPC |
| Deployed at a public URL | Vercel |
| Stretch: activity log ("Ana moved "Login" to Done") | `cards_activity` trigger, Activity panel |
| Stretch: live updates when a teammate moves a card | Supabase Realtime subscription in `board-view.tsx` |
| Stretch: comments on cards, as **notes** | `card_notes` table (migration `002_notes_colors.sql`), Notes section of `src/components/CardDialog.tsx`. Notes show up live, are logged in Activity, and only their author can delete them. |
| Stretch: work-in-progress limit per column | `columns.wip_limit` (migration `003_wip_limits.sql`). Click a column's card count to set it. Over the limit, the count reads "4/3" in red and the column's tape turns pink. It warns rather than blocking the move. |
| Extra: paper colors | White, yellow, blue or manila index cards (`cards.color`), picked in the card editor |
| Extra: progress | Masking tape colored in with green highlighter, "12 of 18 done" (`src/components/ProgressTape.tsx`), on each board and on the boards list. Done means in the last column. |
| Extra: due soon | Cards due today through two days out get a paper tag held on with a paperclip (`src/lib/due.ts`); overdue ones get a red stamp. Cards in the last column hide their due date. |
| Extra: who's here now | Supabase Realtime presence. A teammate with the board open gets a green pin on their avatar, and a card they are dragging lifts off your board with "Ana is moving this". Presence sends only the user id and the dragged card's id. |
| Extra: checklists | Steps inside a card (`card_checks`), ticked live; the card front shows "2/5". Each item is its own row, so two people ticking at once don't overwrite each other. |
| Extra: label flags and filters | Bug, Design, Docs, Feature, Urgent (`cards.labels`). Click a flag to fade every card without it; "My cards" fades cards not assigned to you. Faded cards still drag. |
| Extra: old paper | Cards that haven't changed column in 3 days start to yellow; after 7 days they curl at the corner (`cards.moved_at`, set by the server, `src/lib/age.ts`). Cards in the last column don't age. |
| Extra: undo delete | A deleted card drops off the board and an Undo note shows for 6 seconds; the real delete happens after that. |
| Extra: file away | "File away" moves finished cards into an envelope (`cards.filed_at`). They stay in the database and still count as done; "Put back" returns one, and "Put all back" empties the envelope. |

Drag and drop works with a mouse, touch (press and hold), or the keyboard (Tab to a card, Space to pick up, arrow keys, Space to drop).

## Schema

| Table | Key fields | Notes |
| --- | --- | --- |
| `profiles` | id, email, name | The assignment's "users" table. A trigger fills it from Supabase Auth on sign-up. |
| `boards` | id, name, owner_id | Created only through `create_board()`. |
| `board_members` | board_id, user_id, role | `owner` or `member`. This is what shares a board. |
| `columns` | id, board_id, title, position, wip_limit | `position` keeps columns in order. |
| `cards` | id, column_id, board_id, title, description, assignee_id, due_date, position, color, labels, moved_at, filed_at | Moving a card updates `column_id` and `position`. `board_id` is copied from the column by a trigger so security rules and Realtime can filter by board. |
| `activity` | id, board_id, actor_id, message, created_at | Written by triggers only. |
| `card_notes` | id, card_id, board_id, author_id, body, created_at | A trigger sets the author, time and board, so nobody can post as someone else. |
| `card_checks` | id, card_id, board_id, body, done, created_at | Checklist items. Only `done` can change after an item is added. |

**Security (Row Level Security):** every table has RLS on. A row is visible only if you are a member of its board (`is_board_member()`). Only the owner can invite, remove members, or delete the board. Assignees must be board members. The browser only ever has the public publishable key; there is no secret key in this app.

**RPCs:**
- `create_board(name)`
- `move_card(card, column, index)`: renumbers the column in one transaction.
- `invite_member(board, email)`

## Setup

1. Create a Supabase project. In **SQL Editor**, run `supabase/migrations/001_kanban.sql`, then `002_notes_colors.sql`, then `003_wip_limits.sql`, then `004_checklists_labels_filing.sql`.
2. In **Authentication → Sign In / Providers**, turn off **Confirm email**, so classmates can sign up without the free tier's email limit.
   For password resets, add `https://<your-site>/reset-password` and `http://localhost:3000/reset-password` under **Authentication → URL Configuration → Redirect URLs**. Supabase's built-in email sender only delivers to the project team's own addresses; set up custom SMTP (**Authentication → Emails**) for reset emails to reach everyone.
3. Copy `.env.example` to `.env.local` and fill in the Project URL and the **publishable** key (Project Settings → API Keys).
4. Run the app:
   ```bash
   npm install
   npm run dev          # http://localhost:3000
   ```
5. Deploy: `npx vercel --prod`, with the same two `NEXT_PUBLIC_…` variables set in the Vercel project.

## Tests

```bash
npm test             # database rules + reorder logic (runs the real migration in PGlite)
npm run test:e2e     # the two-laptop test: two browsers, two accounts, live updates (uses .env.local's Supabase project)
npm run test:mcp     # the MCP server end to end: a throwaway account and board, every tool called through a real MCP client
```

The database tests check:
- Strangers can't see or change a board.
- Only owners can invite or delete.
- Assignees must be members.
- `move_card` saves the order.
- Strangers can't read or add notes, nobody can post a note as someone else, and only the author can delete a note.
- Paper colors are limited to the four choices.
- Members can set a column's limit (1 to 99); strangers can't.
- Strangers can't see or touch checklist items; labels must come from the fixed set; `moved_at` can't be backdated.
- `move_card` skips filed cards when it renumbers, so a drop lands where it looks like it does.

The end-to-end test signs up two users. User A invites user B, then A drags cards, and B's screen updates with no reload. It also checks the order survives a reload, and that a note and a paper color A adds show up on B's screen. A sets a card limit on a column and B sees the over-limit warning and the progress tape update live. Each sees the other's "here now" pin, and when A picks up a card it lifts on B's screen.

## Talk to the board from Claude (MCP)

`mcp/server.mjs` is a small [MCP](https://modelcontextprotocol.io) server, so Claude Code (or any MCP client) can work on a board directly instead of clicking through the site. Its tools:

| Tool | What it does |
| --- | --- |
| `list_boards` | Boards the account is a member of |
| `read_board` | Columns in order, their cards (with flags, due dates, checklists), and the members |
| `add_card`, `update_card` | Add a card; change its title, description, due date, flags or assignee |
| `move_card` | Move a card to a column and position, through the same `move_card` function the site uses |
| `add_note`, `add_checklist_item`, `check_item` | Notes and checklists |

It signs in as an ordinary member with the public anon key, so row-level security still decides what it can see and do. It never uses the service-role key. Give it its own account, so the activity log shows which changes it made:

1. On the site, create an account for it (for example named "Claude") and invite that email to the boards it should work on.
2. Copy `mcp/.env.example` to `mcp/.env` (git-ignored) and fill in that account's email and password.
3. Start Claude Code in this folder. It finds the server in `.mcp.json` and asks you to approve it once.

To take its access away, remove the account from the board. There is no delete tool on purpose: deleting stays a person's job in the site.

## How this was built

[Claude Code](https://claude.com/claude-code) (an AI coding agent, used in place of Codex) wrote the code from the assignment PDF, one feature per commit. I reviewed each step, ran the Supabase setup, and tested it.

**What I changed or decided:**
- The stack: Next.js + Supabase + Vercel, as in my pizza-site project.
- One Supabase project shared with Project 2.
- Keeping secrets out of the browser: only the publishable key is used.
