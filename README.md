# Nest

A minimal, offline-first, **infinitely nestable** todo list — a lightweight,
self-owned alternative to Todoist. Everything is stored on the client by
default, so your data is never lost; optional sync (Google Drive) is planned.

## Status

MVP core is working end-to-end:

- ✅ Infinitely nestable tasks (add / edit / complete / delete)
- ✅ Outliner interaction — collapse/expand + **zoom-in** with breadcrumbs
- ✅ Keyboard-first editing (see shortcuts below)
- ✅ Reorder via fractional indexing (conflict-friendly for sync)
- ✅ Frictionless capture (instant add, no required fields)
- ✅ Offline-first PWA — Automerge CRDT in IndexedDB + service-worker app shell
- ✅ Lightweight natural-language due dates (`tomorrow`, `fri`, `next mon`)
- ✅ Optional sync, lossless CRDT merge — Google Drive (OAuth) **or** a
  local/synced file (zero-setup, File System Access API)

## Architecture

| Concern         | Choice                                                              |
| --------------- | ------------------------------------------------------------------ |
| UI              | React 19 + Vite + TypeScript                                       |
| Source of truth | **Automerge** CRDT document, persisted to **IndexedDB**            |
| Offline         | `vite-plugin-pwa` (Workbox) precaches app shell + Automerge wasm    |
| Ordering        | Fractional indexing (`fractional-indexing`) per sibling group      |
| Data model      | Flat `tasks` map keyed by id; each task has `parentId` + `position` |

**Why a CRDT?** The two hardest requirements — *never lose data* and *survive
race conditions* — are exactly what CRDTs solve. When sync lands, two devices
that edited offline will **merge** rather than clobber each other. The CRDT also
means the sync backend can be a dumb blob store (hence Google Drive is viable).

**Why flat + `parentId` + fractional `position`** (not a nested tree)?
Infinite nesting is free (follow `parentId`), moving a subtree is one field
write, and concurrent reorders on two devices merge cleanly because there's no
shared array to conflict over. See `src/types.ts`.

## Sync (optional)

Sync is **optional** and **local-first stays the default** — the app is fully
usable with no account. There are two backends behind one interface
(`src/sync/syncBackend.ts`); the user picks one from *Connect sync*:

| Backend | Setup | Works on | How it moves data |
| ------- | ----- | -------- | ----------------- |
| **Google Drive** | One-time OAuth client id (below) | Every browser, incl. mobile | Stored in Drive's hidden `appDataFolder` |
| **Local / synced file** | None | Chromium desktop only | You pick a file in a folder your OS already syncs (Drive Desktop / Dropbox / iCloud), and that tool moves it |

The **file** backend needs zero registration and no cloud project — it just
reads/writes an Automerge file via the File System Access API and piggybacks on
whatever folder-sync you already run. The **Drive** backend is more portable
(any browser, phones) at the cost of a one-time setup.

**How it stays lossless.** Every install boots from the same constant *genesis*
document (`src/sync/genesis.ts`), so a local document and a remote document
always share history. Connecting a device that already has local tasks to a
remote that already has tasks is therefore a clean 3-way **merge** — the union
of both, no data lost, no duplicates (task IDs are UUIDs). Covered by
`src/sync/merge.test.ts` and `src/sync/protocol.test.ts` (two-device
convergence, fixed point, and clobber self-healing).

**When it syncs.** There is no background polling. It *reads* the remote only on
page load, on connect, and when you click **Sync now** (a full pull → merge →
push). Local edits *write* automatically — a push-only upload a couple of
seconds after you change a task. The tradeoff of not polling: two devices left
open simultaneously won't see each other's edits until one reloads or hits Sync
now. Convergence is still lossless whenever a full sync runs.

**Drive auth.** Google Identity Services token flow — click *Connect*, approve a
consent popup. No API keys, no passwords, no backend. Tokens are short-lived and
silently renewed while the Google session is active.

### Google Drive setup (one-time, by the deployer)

1. In [Google Cloud Console](https://console.cloud.google.com/): create a
   project and **enable the Google Drive API**.
2. **OAuth consent screen** → External. Add the scope
   `.../auth/drive.appdata`. While in *Testing* mode, add your Google account
   under *Test users* (no Google verification needed for personal use).
3. **Credentials → Create OAuth client ID → Web application**. Under
   *Authorized JavaScript origins* add your app origin(s), e.g.
   `http://localhost:5174` and your production URL.
4. Copy the **Client ID** into `.env` (see `.env.example`):
   `VITE_GOOGLE_CLIENT_ID=…`. Restart the dev server.

The Client ID is public and safe to ship in the bundle. Without it the app runs
offline-only and the sync control shows a setup hint.

## Keyboard shortcuts

| Key                 | Action                    |
| ------------------- | ------------------------- |
| `Enter`             | New task below            |
| `Tab` / `Shift+Tab` | Indent / outdent          |
| `Alt+↑` / `Alt+↓`   | Move task up / down       |
| `↑` / `↓`           | Move cursor between tasks |
| `Cmd/Ctrl+Enter`    | Toggle complete           |
| `Backspace` (empty) | Delete task               |
| Click a bullet      | Zoom into that task       |

## Develop

```bash
npm install
npm run dev      # dev server
npm test         # unit tests (Vitest) — logic in src/lib
npm run build    # typecheck + production PWA build
```

## Roadmap (deferred, in rough priority order)

1. Projects / areas & labels
2. Saved filters + a small query language
3. Recurring tasks (incl. completion-anchored `every!`, RRULE engine)
4. Reminders / notifications; auto-rollover of overdue tasks
5. Today / Upcoming smart views
6. Fuller Todoist-grade natural-language quick-add (times, `#project`, `@label`)
7. Sync polish: `If-Match` optimistic concurrency, other backends (Cloudflare /
   Supabase) behind the same interface, sharing lists with other people
