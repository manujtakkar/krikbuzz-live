# Decisions

Choices made where the brief was silent, and the trade-offs behind them.

## Tooling

- **TypeScript 6.0, not 7.** typescript-eslint supports TypeScript below 6.1 only. Type-aware tooling mattered more than the newer compiler.
- **Node 22 LTS.** Vitest 5 needs 22.12 or later. Development, tests and the Docker image all use 22.
- **`packages/shared` has no build step.** It exports TypeScript source. Vite, Vitest, tsx and esbuild all read it directly, so there is nothing to keep in sync.
