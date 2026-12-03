# Changelog

All notable changes to Lume are listed here. Versions follow [Semantic Versioning](https://semver.org/).

## [0.3.0] - 2026-12-03

Personalization and monthly rituals. First version with installers and automatic updates.

### Added

- Recurrences: weekly, monthly and yearly detection, automatic linking and follow-up in the inbox.
- Transfers between your own accounts: suggested pairs in the inbox.
- Backup before imports and restores, export everything as JSON or transactions as CSV, restore a backup with undo.
- Month close: a retrospective of where the money went compared with the month before.
- Split a transaction across categories.
- Theme editor (colors, font, corners, gradient, contrast checks, theme files) and a liquid glass toggle.
- Choose, reorder and hide transaction list columns and home widgets.
- Custom fields on transactions.
- Signed installers for Windows and Linux, and update checks on launch.

### Changed

- Licensed under GPL-3.0.

### Fixed

- The import review table keeps its layout when the list columns change.

## [0.2.0] - 2026-12-03

Statement import: the app fills the data, you review it.

### Added

- Statement parsers for Nubank account CSV, Nubank card CSV and OFX, with per-line issues instead of failures.
- Merchant names normalized for matching (`IFOOD *IFD*RESTAURANTE 12` becomes `ifood restaurante`).
- Duplicate detection by bank id or by date, amount and merchant; a file imported twice is flagged.
- Category suggestions from your rules, learned rules, merchant memory and built-in words, each showing why it was suggested.
- Import staging and a review screen: inline edits, bulk category, filters, keyboard shortcuts, confirm in one step and undo the whole batch.
- Inbox with pending imports, uncategorized transactions and rule suggestions.
- Category rules in Settings.

### Fixed

- Generic payments are no longer read as salary, and `.com` is dropped from merchant names.

## [0.1.0] - 2026-12-03

First desktop version: local-first foundation.

### Added

- Local SQLite database with versioned migrations, WAL and a backup before each migration.
- Every synced write is recorded in a change log, ready for future sync.
- Onboarding in three steps: theme with live preview, first account, ready.
- Home with the month summary and the light strip of the month.
- Transactions list (virtualized) with editor, delete and undo.
- Quick add from anywhere with Ctrl+N: type `32,90 ifood` and the app reads amount, description and category.
- Command palette with Ctrl+K.
- Accounts and default categories, editable in Settings.
- Theme presets (pastel and black and white, flat or with gradient), dense and comfortable density.
- Portuguese (Brazil) and English.
