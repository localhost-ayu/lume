# Lume sync server

A small server that carries Lume's change packages between your devices. It runs on Cloudflare Workers with a D1 database, written with [Hono](https://hono.dev) so it can move to another host later.

The server never reads your data. Each device encrypts its changes with a key that only your devices hold, and the server stores the encrypted batches in order. It knows only which space and device a batch came from, its size and when it arrived. Devices sign in with a random token; the server keeps only its SHA-256 hash.

## Deploy

You need a Cloudflare account (the free plan is enough).

1. Sign in:

   ```sh
   npx wrangler login
   ```

2. Create the database and copy the `database_id` it prints into `wrangler.toml`:

   ```sh
   npx wrangler d1 create lume-sync
   ```

3. Create the tables:

   ```sh
   npx wrangler d1 migrations apply lume-sync --remote
   ```

4. Publish:

   ```sh
   npx wrangler deploy
   ```

   Wrangler prints the address, something like `https://lume-sync.<your-name>.workers.dev`. Paste it in Lume under Ajustes → Sincronização.

Run the commands from `apps/api`.

## Limits

- At most 4 spaces per server, so a stranger who finds the address cannot fill it. Change it with the `MAX_SPACES` variable (`npx wrangler secret put MAX_SPACES` or `[vars]` in `wrangler.toml`).
- One batch is at most 1.5 MB; Lume splits larger sets of changes into several batches.
- Invites last 10 minutes and work once.

## API

| Method and path         | Auth  | What it does                                                       |
| ----------------------- | ----- | ------------------------------------------------------------------ |
| `POST /spaces`          | none  | Creates a space and its first device. Returns the device token.    |
| `POST /invites`         | token | Stores a one-time invite: the code's hash and the wrapped key.     |
| `POST /invites/redeem`  | none  | Trades the code's hash for a new device token and the wrapped key. |
| `POST /sync/push`       | token | Stores an encrypted batch.                                         |
| `GET /sync/pull?after=` | token | Lists other devices' batches after a cursor, 50 at a time.         |
| `GET /devices`          | token | Lists the devices of the space.                                    |
| `DELETE /devices/:id`   | token | Turns a device off for good.                                       |

## Develop

Tests run with the rest of the repository (`pnpm test`) against an in-memory SQLite that behaves like D1. To try it locally, run `npx wrangler d1 migrations apply lume-sync --local` and then `npx wrangler dev`.
