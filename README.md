# Nest

A minimal, offline-first, **infinitely nestable** todo list — a lightweight,
self-owned alternative to Todoist. Everything is stored on the client by
default, so your data is never lost; optional sync (Google Drive) is planned.

## Status

MVP core is working end-to-end:

- ✅ Infinitely nestable tasks (add / edit / complete / delete)
- ✅ Outliner interaction — collapse/expand + **zoom-in** with breadcrumbs
- ✅ Keyboard-first editing (see shortcuts below)
- ✅ Reorder via fractional indexing (conflict-friendly for future sync)
- ✅ Frictionless capture (instant add, no required fields)
- ✅ Offline-first PWA — Automerge CRDT in IndexedDB + service-worker app shell
- ✅ Lightweight natural-language due dates (`tomorrow`, `fri`, `next mon`)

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

1. **Google Drive sync adapter** — OAuth + `appDataFolder`, download→merge→upload
   with `If-Match` etag retry. The CRDT foundation is already in place; this is a
   self-contained `SyncAdapter` that reads/merges/writes the same document.
2. Projects / areas & labels
3. Saved filters + a small query language
4. Recurring tasks (incl. completion-anchored `every!`, RRULE engine)
5. Reminders / notifications; auto-rollover of overdue tasks
6. Today / Upcoming smart views
7. Fuller Todoist-grade natural-language quick-add (times, `#project`, `@label`)
