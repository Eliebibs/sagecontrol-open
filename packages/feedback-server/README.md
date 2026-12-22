# feedback-server

A tiny HTTP + SQLite service that stores feedback filed from the app: a note, a
screenshot, and a **state bundle** an agent can use to reconstruct the view.

Zero framework — Node's built-in `http` + `better-sqlite3`. Screenshots live as
flat `.png` files next to the DB (never blobbed into SQLite), so the whole queue
is one movable folder and a human can `open` a png directly.

## Run

```bash
pnpm --filter feedback-server start
# or: node packages/feedback-server/src/server.js
```

Config (env):

| var | default | meaning |
|---|---|---|
| `FEEDBACK_PORT` | `4477` | listen port |
| `FEEDBACK_HOST` | `127.0.0.1` | bind address (`0.0.0.0` to expose) |
| `FEEDBACK_DATA_DIR` | `~/.sagecontrol/feedback` | holds `feedback.db` + `screenshots/` |

## Endpoints

| method | path | purpose |
|---|---|---|
| `GET` | `/health` | `{ ok, service, version, count }` |
| `POST` | `/feedback` | create — JSON `{ notes, screenshot, state, createdAt? }` |
| `GET` | `/feedback?limit=&since=` | list newest-first, **without** screenshot bytes |
| `GET` | `/feedback/:id` | full entry, screenshot inlined as a `data:` URL |
| `GET` | `/feedback/:id/screenshot` | raw `image/png` bytes |
| `PATCH` | `/feedback/:id` | `{ status }` → `new` \| `acknowledged` \| `done` |

`screenshot` in the POST body is a base64 string or a `data:image/png;base64,…`
data URL (both accepted). `state` is any JSON object.

## curl

```bash
curl -s localhost:4477/health | jq
curl -s localhost:4477/feedback | jq '.items[] | {id, createdAt, status, notes}'
curl -s localhost:4477/feedback/<id> | jq 'del(.screenshot)'
curl -s localhost:4477/feedback/<id>/screenshot > shot.png && open shot.png
curl -s -X PATCH localhost:4477/feedback/<id> -H 'content-type: application/json' -d '{"status":"done"}'
```

## Test

```bash
pnpm --filter feedback-server test   # node --test — CRUD round-trip + restart persistence
```

## Schema

`feedback` table: `id` (text pk, `fb_…`), `created_at` (int ms), `notes` (text),
`screenshot_file` (text, `<id>.png` under `screenshots/`, nullable), `state_json`
(text), `status` (text, default `new`). Index on `created_at DESC`.
