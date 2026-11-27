# CareerForge Task Workflow Guide (`scripts/work.mjs`)

Task cards live in `docs/work/tasks/*.md` across four streams (`contracts`, `backend`, `frontend`, `devops`) and four statuses (`todo`, `in_progress`, `review`, `done`).

## Commands

- `node scripts/work.mjs list` — List all task cards and statuses
- `node scripts/work.mjs next` — Show ready `todo` tasks whose dependencies are `done`
- `node scripts/work.mjs brief CF-001` — Print detailed task brief
- `node scripts/work.mjs start CF-001 --by alice` — Claim a task (enforces 1 in-progress task per stream)
- `node scripts/work.mjs finish CF-001` — Move task to `review`
- `node scripts/work.mjs block CF-001` — Return task to `todo`
- `node scripts/work.mjs done CF-001` — Mark task complete
- `node scripts/work.mjs guard` — Validate dependency DAG cycles and stream ownership locks
- `node scripts/work.mjs board --write` — Regenerate `docs/work/BOARD.md`
