# ADR 0001: Vite Stability & Contracts-First Type Architecture

## Status
Accepted

## Context
Previous iterations suffered from recurring Vite transformer/oxc cache corruption during prolonged development sessions, alongside weak `any` type escapes between client and server boundaries.

## Decision
1. **Vite Deterministic Caching**: `vite.config.ts` isolates dependency optimization in `.vite-cache`, pins core packages in `optimizeDeps.include`, targets `es2022` via `esbuildOptions`, and disables experimental compiler transforms.
2. **Strict TypeScript**: `tsconfig.json` enforces `strict`, `noImplicitAny`, `alwaysStrict`, and `strictNullChecks`. Zero `any` types and zero `!` non-null assertions are permitted.
3. **Contracts-First**: `src/contracts/` holds all domain enums, RBAC permissions, and Zod schemas so Express API handlers and React Query consumers share identical compile-time and runtime contracts.
