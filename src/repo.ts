import { Repo, type AutomergeUrl, isValidAutomergeUrl } from "@automerge/automerge-repo";
import { IndexedDBStorageAdapter } from "@automerge/automerge-repo-storage-indexeddb";
import type { TodoDoc } from "./types";
import { GENESIS_BINARY } from "./sync/genesis";

/**
 * The single source of truth lives in IndexedDB via Automerge.
 *
 * No network adapter — the app is fully local-first. Google Drive sync is a
 * separate layer (`src/sync`) that reads, merges, and writes this same
 * document's binary; nothing here needs to change for it.
 */
export const repo = new Repo({
  storage: new IndexedDBStorageAdapter(),
});

// Bumped to v2 when the document model moved to a shared genesis (required so
// local and Drive documents share history and merge without data loss).
const ROOT_URL_KEY = "nest.rootDocUrl.v2";

/**
 * Resolve the URL of the one root document, creating it on first run by
 * importing the shared {@link GENESIS_BINARY} (NOT `repo.create()`).
 *
 * The URL is persisted in localStorage so every reload reopens the same doc;
 * all task data itself lives in IndexedDB.
 */
export function getRootDocUrl(): AutomergeUrl {
  const stored = localStorage.getItem(ROOT_URL_KEY);
  if (stored && isValidAutomergeUrl(stored)) {
    return stored;
  }

  const handle = repo.import<TodoDoc>(GENESIS_BINARY);
  localStorage.setItem(ROOT_URL_KEY, handle.url);
  return handle.url;
}
