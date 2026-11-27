# Contributing to CareerForge

1. Run `node scripts/work.mjs next` to pick an unblocked task card and `node scripts/work.mjs start <ID> --by <name>` before branching.
2. Follow strict TypeScript rules: zero `any`, zero `!` non-null assertions, and zero silent `catch` blocks.
3. Import domain enums, permissions, and Zod schemas exclusively from `src/contracts/index.ts`.
4. Ensure all interactive controls support keyboard navigation, focus-visible rings, and disabled tooltips.
5. Before opening a PR, pass all local quality gates: `npm run typecheck`, `npm run test:coverage`, `npm run build`, and `node scripts/work.mjs guard`.
