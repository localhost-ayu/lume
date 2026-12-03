# Lume

Local-first personal finance app. Your data lives on your device, the app works fully offline, and sync between devices is an optional layer.

You don't fill in Lume. You review it.

Status: early development.

## Development

Requirements: Node 26, pnpm (via `corepack enable`), Rust stable and the [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/) for your OS.

```sh
pnpm install
pnpm dev          # desktop app with hot reload
pnpm lint
pnpm typecheck
pnpm test
pnpm e2e          # Playwright; first run: pnpm --filter @lume/desktop exec playwright install chromium
pnpm tauri build  # desktop installers
```

Repository layout:

- `apps/desktop` — Tauri 2 shell (Rust) and React entry point
- `packages/core` — pure TypeScript domain logic
- `packages/importers` — bank statement parsers
- `packages/ui` — shared components, tokens and themes
- `packages/db` — migrations and typed repositories

## License

Lume is free software under the [GNU General Public License v3.0](LICENSE).
