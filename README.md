# Corkboard: a team Kanban board

ITS 252 Web Development, Final Project 1. A multi-user task board that saves everything to a Supabase (Postgres) database.

- **Live site:** https://its252-kanban.vercel.app
- **Stack:** Next.js 16 (App Router, client components) · Supabase (Postgres, Auth, Row Level Security, Realtime) · dnd-kit · Vercel

## Features

| Requirement | Where |
| --- | --- |
| Sign up and log in; users see only their own boards | `src/app/login/page.tsx`, RLS policies in `supabase/migrations/001_kanban.sql` |
| Boards start with To Do / In Progress / Done; add and rename columns | `create_board()` RPC; `src/components/Lane.tsx` |
| Cards with title, description, assignee and due date | `src/components/CardDialog.tsx` |
| Drag cards between columns and reorder them; the order is saved | `src/app/board/[id]/board-view.tsx` (dnd-kit), `move_card()` RPC |
| Invite a teammate to a board | Team panel → `invite_member()` RPC |
| Deployed at a public URL | Vercel |
| Stretch: activity log ("Ana moved "Login" to Done") | `cards_activity` trigger, Activity panel |
| Stretch: live updates when a teammate moves a card | Supabase Realtime subscription in `board-view.tsx` |

Drag and drop works with a mouse, touch (press and hold), or the keyboard (Tab to a card, Space to pick up, arrow keys, Space to drop).

## Schema

| Table | Key fields | Notes |
| --- | --- | --- |
| `profiles` | id, email, name | The assignment's "users" table. A trigger fills it from Supabase Auth on sign-up. |
| `boards` | id, name, owner_id | Created only through `create_board()`. |
| `board_members` | board_id, user_id, role | `owner` or `member`. This is what shares a board. |
| `columns` | id, board_id, title, position | `position` keeps columns in order. |
| `cards` | id, column_id, board_id, title, description, assignee_id, due_date, position | Moving a card updates `column_id` and `position`. `board_id` is copied from the column by a trigger so security rules and Realtime can filter by board. |
| `activity` | id, board_id, actor_id, message, created_at | Written by triggers only. |

**Security (Row Level Security):** every table has RLS on. A row is visible only if you are a member of its board (`is_board_member()`). Only the owner can invite, remove members, or delete the board. Assignees must be board members. The browser only ever has the public publishable key; there is no secret key in this app.

**RPCs:**
- `create_board(name)`
- `move_card(card, column, index)`: renumbers the column in one transaction.
- `invite_member(board, email)`

## Setup

1. Create a Supabase project. In **SQL Editor**, run `supabase/migrations/001_kanban.sql`.
2. In **Authentication → Sign In / Providers**, turn off **Confirm email**, so classmates can sign up without the free tier's email limit.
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
```

The database tests check:
- Strangers can't see or change a board.
- Only owners can invite or delete.
- Assignees must be members.
- `move_card` saves the order.

The end-to-end test signs up two users. User A invites user B, then A drags cards, and B's screen updates with no reload. It also checks the order survives a reload.

## How this was built

[Claude Code](https://claude.com/claude-code) (an AI coding agent, used in place of Codex) wrote the code from the assignment PDF, one feature per commit. I reviewed each step, ran the Supabase setup, and tested it.

**What I changed or decided:**
- The stack: Next.js + Supabase + Vercel, as in my pizza-site project.
- One Supabase project shared with Project 2.
- Keeping secrets out of the browser: only the publishable key is used.
