<div align="center">

<img src="apps/desktop/app-icon.svg" width="128" height="128" alt="Lume icon: a bunny asleep inside a crescent moon" />

# Lume

**Local-first personal finance. You don't fill in Lume, you review it.**

[![CI](https://github.com/localhost-ayu/lume/actions/workflows/ci.yml/badge.svg)](https://github.com/localhost-ayu/lume/actions/workflows/ci.yml)
[![License: GPL v3](https://img.shields.io/badge/license-GPL--3.0-8E7CC3)](LICENSE)
![Platforms](https://img.shields.io/badge/platforms-Windows%20%7C%20Linux-4E9C86)
![Local-first](https://img.shields.io/badge/local--first-offline%20by%20default-F6D3E8)
[![Built with Tauri](https://img.shields.io/badge/built%20with-Tauri%202-24C8DB)](https://v2.tauri.app)

English · [Português](README.pt-BR.md)

<img src=".github/assets/screenshot.png" width="900" alt="Lume home screen: the month's balance, the money flow chart and the review inbox" />

</div>

---

## What it is

Lume is a desktop app for personal finances that keeps your data on your own computer. It works fully offline, has no account, no telemetry and no ads. Syncing between devices is optional and end-to-end encrypted.

The idea is simple: instead of typing every expense, you import the statement your bank already gives you. Lume reads it, sorts out duplicates, suggests categories and spots recurring bills. Your job is to look it over and confirm.

## Features

- **Statement import with review.** Nubank account and card CSV, Santander account CSV, plus OFX from most Brazilian banks. Nothing becomes real data before you confirm it, and every import can be undone.
- **Categories that learn.** Your own rules, rules learned from your corrections and the memory of how you usually tag each merchant. Each suggestion shows why it was made.
- **Inbox.** Everything still waiting for you in one place: uncategorized items, new recurring bills, suggested rules.
- **Recurring bills and month close.** Recurring payments are detected on their own, and each month gets a look back at where the money went.
- **Quick add.** Type `32,90 ifood` and it's done. `Ctrl+N` from anywhere, `Ctrl+K` for the command palette.
- **Made to be yours.** Themes (pastel and black and white, flat or gradient), density, dashboard widgets, profiles for different people on the same computer.
- **Private by design.** The local database is encrypted with SQLCipher, with keys kept in the system's credential store. Automatic backups before imports and migrations, and full export at any time.
- **Optional sync.** Between your devices through a small server you run yourself, or by exchanging files. Data is encrypted on the device; the server can't read it.

## Status

Lume is in active development (`0.x`). Desktop builds are available for Windows and Linux; Android is planned. Expect breaking changes until `1.0`.

## Building from source

Requirements:

- Node.js 26 and pnpm (`corepack enable`)
- Rust stable
- The [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/) for your operating system

```sh
pnpm install
pnpm dev          # desktop app with hot reload
pnpm tauri build  # installers in apps/desktop/src-tauri/target/release/bundle
```

Checks:

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm e2e          # first run: pnpm --filter @lume/desktop exec playwright install chromium
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
```

The sync server lives in [`apps/api`](apps/api) (Hono on Cloudflare Workers and D1). Its README has the deploy steps.

### Repository layout

| Path                 | What's there                                      |
| -------------------- | ------------------------------------------------- |
| `apps/desktop`       | Tauri 2 shell (Rust) and the React app            |
| `apps/api`           | Optional sync server                              |
| `packages/core`      | Pure TypeScript domain logic                      |
| `packages/importers` | Bank statement parsers and synthetic fixtures     |
| `packages/db`        | Migrations and typed repositories                 |
| `packages/ui`        | Shared hooks, components, themes and translations |

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request, and follow the [Code of Conduct](CODE_OF_CONDUCT.md).

Please never attach real bank statements to issues or pull requests. Test files must be made-up data.

## Security and privacy

- Found a vulnerability? See [SECURITY.md](SECURITY.md) and report it privately.
- How Lume handles personal data, including under Brazil's LGPD: [PRIVACY.md](PRIVACY.md).
- Terms of use: [TERMS.md](TERMS.md).

## License

Lume is free software under the [GNU General Public License v3.0](LICENSE).
