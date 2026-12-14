<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Project: Corkboard (ITS 252 Final Project 1, Kanban board)

Requirements (from the assignment):
- Sign up and log in; users see only their own boards.
- Boards with To Do / In Progress / Done; add and rename columns.
- Cards with title, description, assignee and due date.
- Drag cards between columns and reorder them; the order is saved.
- Invite a teammate to a board. Deployed at a public URL.

Rules:
- The schema lives in `supabase/migrations/001_kanban.sql`; README.md has the table summary. Change the schema only by adding a new numbered migration.
- Every table keeps Row Level Security on. Never put a secret or service-role key in this app; the browser uses only the publishable key.
- Run `npm test` and `npm run typecheck` before each commit; run `npm run test:e2e` for anything touching boards, cards or auth.
