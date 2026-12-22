# Changelog

All notable changes to Lume are listed here. Versions follow [Semantic Versioning](https://semver.org/).

## [0.7.0] - 2026-12-22

Lume shows what is still to come, not only what already happened.

### Added

- Planejamento: an amount for each category of the month, suggested from your last 3 months, next to what was spent and what is still to come.
- Home shows "livre até" the next payday: what is available, minus the card bills due and the recurring bills still expected. Open it to see the math and how much that gives per day.
- Cards show the closed and the open bill, the limit, and the installments already committed on the next bills. An installment purchase says which one it is and how much is left.
- "Vale conferir" in the inbox points out a repeated charge, a recurring bill that got more expensive and a purchase far above the usual. Each alert says why and can be dismissed.
- Assinaturas adds up your subscriptions by month and by year, and shows the ones that appear twice.
- The command palette answers questions like "Quanto gastei este mês?".
- Santander account CSV. Before the review, Lume says which bank and account the file looks like, and you confirm or correct it.
- When an entry typed by hand arrives in a statement, Lume uses it as the same purchase, or asks when it is not sure.
- Transfers show where the money left and where it went. When the other account does not exist yet, the review suggests creating it.

### Changed

- "livre até" replaces "livre depois da fatura".

### Fixed

- Statements can be confirmed, undone and moved to another account in any order without losing or doubling lines, transfers, fees or your corrections.
- The other side Lume makes for a bill payment or a transfer goes away when its statement is undone or its line moves to that account. The ones made from the inbox in earlier versions are not cleaned up.
- An IOF charge that shares an id with its purchase is imported.
- Salaries with extra payments and bills that vary are recognized as recurring.
- A bank transfer is named after who was paid, not after the bank.

## [0.6.8] - 2026-12-13

Linking a card bill payment never takes a regular expense.

### Fixed

- "Pago por" links a card bill payment only to a debit that says it is a bill payment. An expense of the same amount, like a market purchase, keeps its category. With two such debits, it links the one closest in date.
- The suggested salary day ignores card bill payments that are not linked yet.

## [0.6.7] - 2026-12-13

Paying the card bill is a transfer, not income.

### Fixed

- A card bill payment ("Pagamento recebido") no longer counts as income while it waits in the inbox, and the inbox calls it "Pagamento da fatura".
- When the paying account already has the matching debit, up to 7 days apart, "Pago por" links that line instead of creating a second one. Undo unlinks it.
- The account suggested for a bill payment is the one with the matching debit, then accounts from the card's bank, then checking accounts. Empty accounts come last.

## [0.6.6] - 2026-12-06

Balances you can trust: Lume asks how much there is today and keeps track from there.

### Added

- The month can start on payday: a fixed day (kept, or moved before or after weekends and bank holidays) or the nth business day, with Saturdays counted or not. When the salary arrives a few days off, the month follows the real deposit.
- Balances now come from balance checks. After an import, Lume asks "Quanto você tem hoje?" for each account with movement. You can skip it and fill it in later in the account panel. Thirty days later the inbox asks again, showing what was recorded, the transactions since then and what Lume sees, with "Bate", "Tem outro valor" and "Agora não".
- OFX statements with a bank balance record a check on their own. Undoing the import removes it.
- The account panel lists recorded balances, can remove them with undo, and can book an unexplained gain as yield.
- Savings can earn a percent of CDI, with Nubank products filled in. The estimate compounds on banking days. The CDI rate is built in and can be edited in the account panel; Lume never fetches it.
- Home shows Tudo, Conta or Guardado, and the amount in the account and the amount saved. It also shows when balances were last checked, or that the number is partial, with a button to check balances.
- Home shows what is left after the card bill, with the bill's closing and due dates.
- Each account shows which dates its statements cover and longer gaps, and can bring earlier months, which is optional.
- The first profile can be erased too. Its transactions and imports go, it leaves the profile list, and Lume starts over on a new profile that becomes the main one. No folder is removed.
- A new default category, Tarifas, for fees.

### Changed

- An opening balance becomes a balance check on the day of the account's last transaction.

### Fixed

- Pix on credit (limite convertido em saldo, pix no crédito) pairs with the credit in the account even when the card charged a fee. The fee goes to Tarifas, and the card side Lume made up for a top-up is replaced when the real bill line arrives instead of counting twice.
- A Pix with your own name comes back to the inbox unless the review declined it.
- Copying the big balance on the home screen gives the value, like "R$ 3.509,00", instead of a list of digits.

## [0.6.5] - 2026-12-06

Start over without losing how the app is set up.

### Added

- Backup e exportar can erase your data: transactions and imports always go, while accounts, categories, theme, layout and settings stay. Rules and what Lume learned, recurring, tags, custom fields and the profile's backups can go too.
- A backup is taken before erasing, and the toast can undo it. Erasing the backups or a whole profile has no undo and asks you to type the word to confirm.
- With sync on, the other devices erase too.
- Extra profiles can be removed from this device, keys included. The main profile stays.

### Fixed

- Import file names in the account panel no longer vanish behind the "Mover para" menu, and each import shows how many transactions it brought.

## [0.6.4] - 2026-12-06

Every account knows its bank, and money you send to yourself stops looking like spending.

### Added

- Each account can have a bank: Nubank, Santander, Itaú, Bradesco, Banco do Brasil, Caixa, Inter, C6, PicPay, Mercado Pago or any other name. Account pillars show it.
- Statements tell their bank when they can (Nubank CSVs, the bank code or name in OFX files, and taught formats once imported into an account with a bank). The import dialog suggests an account of that bank, and a new account comes with the bank filled in.
- The import dialog warns when a statement seems to be from another bank than the chosen account, or when its lines are already saved in another account, and offers to switch.
- A file imported again shows which account it went into and can undo that import.
- The profile keeps the names that show on your statements. A Pix or transfer sent or received with one of them becomes a transfer: the review lets you pick which of your accounts it goes to, or "Outra conta minha (sem extrato)", an account kept out of the total.
- The inbox finds Pix to yourself saved before this version and turns them into transfers in one go, with undo.
- The transaction list filters by bank once you have accounts in two banks.
- Wide and ultrawide screens use their room: pages grow and center above 1800 px, and the transaction panel and the review category column get wider.

## [0.6.3] - 2026-12-06

The money now closes with the bank.

### Added

- Home shows "Disponível agora": the balance carried over from earlier months in checking, savings and cash accounts. Card bills appear below it as an amount to pay, and the month's in and out become a small line.
- The month river starts from the real balance, and the projection counts card bills due this month.
- OFX and taught CSV statements keep their period, the bank balance and whether they are a card bill. Card bills go to a card account.
- The import review recognises savings (caixinha, RDB), money added from the credit card and loans. Savings and card top-ups become transfers to a savings or card account, created when missing; loans stay in the balance but don't count as income.
- Each account compares its balance with the bank's, explains the difference (a missing statement, the balance before the first statement, a bill from before Lume) and offers the fix, with undo.
- A whole import can be moved to another account, with undo.
- Savings accounts without statements can take today's value.
- The inbox finds savings, card top-ups and loans saved before this version and fixes them in one go, with undo, and lists accounts that don't match the bank. Nothing needs to be imported again.
- The month close shows the balance the month started and ended with.

### Fixed

- Applying line fixes before an import no longer drops the statement period and bank balance.
- A card bill imported during onboarding goes to a card account.
- Loans left out of income no longer show up as uncategorized.

## [0.6.2] - 2026-12-05

### Added

- Crop pictures before using them: drag to move, scroll or use the slider to zoom. Used for the profile picture, the Lume icon and the background photo, which now follows the shape of the window.
- Each profile's picture appears in the list of profiles on this computer.

### Fixed

- The profile picture can be chosen and removed again from the profile screen.

## [0.6.1] - 2026-12-05

### Fixed

- CSV statements that start with account details above the table (holder, branch, period) now open the screen to teach their columns instead of being refused.
- Descriptions split over two lines are joined, and debit card, Pix and card bill lines from these statements group the same shop across days.

## [0.6.0] - 2026-12-05

Encrypted local data, profiles, sync between devices and a new face for Lume.

### Added

- Local database encrypted with SQLCipher, with keys kept in the system credential store.
- Profiles on the same computer, each with its own encrypted data; switch with Ctrl+Shift+P.
- Sync between devices, end-to-end encrypted: through a small server you host yourself, or by exchanging files. Devices screen with invites and the option to turn a device off.
- Sync server (`apps/api`) for Cloudflare Workers and D1.
- New icon: a bunny asleep inside the crescent moon, following the theme colors.
- Screens rebuilt after the design boards: home and dashboard arrangement, transactions, inbox, import review, month close with the day map and a story image, quick add, command palette, onboarding in four steps, settings, profile and theme studio.
- Reports screen.
- Move import rows to another account while reviewing.
- Loading skeleton on screens that read the database.
- Bilingual README, contributing guide, code of conduct, security policy, terms of use and privacy notice.

### Fixed

- On Linux, keys are kept in the Secret Service keyring and no longer lost on reboot.
- Imports with unreadable amounts or broken accents.
- Home inbox no longer says "1 vezes seguidas" for a known subscription.

## [0.5.0] - 2026-12-04

New look from the design boards and a dedicated screen for every part of the app.

### Added

- Visual foundation from the design boards: new surfaces, type scale and navigation rail.
- Home rebuilt around the month flow, with the open card statement and the inbox side by side.
- Screens for recurrences, accounts, tags, categories and rules, transfers and splits, and backup and export.
- Backup timeline with rotation, comparison between snapshots and a copy of the database file.
- Transaction detail with history of changes, merchant memory and quick category switch.
- Search with filters, amount histogram and saved searches; suggests a corrected query when nothing is found.
- Take a transaction out of the month totals without deleting it.
- Teach Lume an unknown CSV format once and have it recognized from then on.
- Warning when the same statement file is imported again.
- Lines that failed to import are listed, with a suggested fix for impossible dates.
- A failed import save explains the cause, keeps the review intact and offers a retry.
- First-use state on the transactions screen and a loading skeleton on the home screen.

### Fixed

- Onboarding no longer says that statement import is coming in a later version.

## [0.4.0] - 2026-12-03

Moon identity, cards and a smarter review.

### Added

- Greeting by time of day with a local profile name and photo.
- Drag home widgets by their handle; arrows still work from the keyboard.
- New theme presets (sky, aqua, cotton, garden and two night presets), moon mark and app icon, adjustable glass opacity and blur.
- Credit cards with limit, closing day and due day, and the open statement on the home screen.
- Known subscriptions recognized from the first charge, with the billing day; add your own to the list.
- Optional PIN asked when the app opens.
- Tags in the transaction editor, the list, Settings, the CSV export and the import review.
- Custom fields as list columns and in the CSV export.
- Split a transaction from the import review.
- Statement lines already typed by hand are flagged as duplicates.
- Find and open transactions from the command palette.
- Lone card bill payments become transfers from the inbox.
- Opening balance and balance per account.
- Edit the words that suggest each default category.
- Save the month close as an image.
- Change the global keyboard shortcuts.

### Fixed

- Undoing an import also undoes the rule hits it counted.
- The description column stays visible next to the transaction editor.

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
