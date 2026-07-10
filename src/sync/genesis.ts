/**
 * The genesis document — a constant, pre-built Automerge binary for an empty
 * `{ tasks: {} }` document.
 *
 * Every install boots its local document by importing THIS exact binary, rather
 * than calling `repo.create()` (which would mint an independent document with
 * no shared history). Because all replicas descend from the same genesis
 * change, merging a local document with a Drive document is a proper 3-way
 * merge — the union of both sides' tasks, with no data loss.
 *
 * Why this matters: two *independently* created Automerge docs both assign the
 * root `tasks` map concurrently; merging them conflicts at the root and
 * silently discards one side's entire task list. The shared genesis creates
 * that root map exactly once, so devices only ever *add* keys to it.
 *
 * This binary must never change — regenerating it would fork existing installs.
 */
const GENESIS_BASE64 =
  "hW9Kg285QRkAcwEQG7iAHPN6xfybsmJzaikPLQHUXJZmH02Gqd/8bQfwQ7LjnzRxCg9rIEyksUDRlkbGjQYBAgMCEwIjBkACVgIHFQchAiMCNAFCAlYCgAECfwB/AX8Bf9qCxNIGfwB/B38FdGFza3N/AH8BAX8AfwB/AAA=";

export const GENESIS_BINARY: Uint8Array = Uint8Array.from(
  atob(GENESIS_BASE64),
  (c) => c.charCodeAt(0),
);
