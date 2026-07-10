import { Repo, type AutomergeUrl, isValidAutomergeUrl } from "@automerge/automerge-repo";
import { IndexedDBStorageAdapter } from "@automerge/automerge-repo-storage-indexeddb";
import type { TodoDoc } from "./types";

/**
 * The single source of truth lives in IndexedDB via Automerge.
 *
 * No network adapter yet — the app is fully local-first. When we add Google
 * Drive sync it will be a separate adapter that reads/merges/writes this same
 * document, so nothing here needs to change.
 */
export const repo = new Repo({
  storage: new IndexedDBStorageAdapter(),
});

const ROOT_URL_KEY = "nest.rootDocUrl";

/**
 * Resolve the URL of the one root document, creating it on first run.
 *
 * We persist the URL in localStorage so every reload reopens the same doc.
 * (localStorage only holds this pointer; all task data lives in IndexedDB.)
 */
export function getRootDocUrl(): AutomergeUrl {
  const stored = localStorage.getItem(ROOT_URL_KEY);
  if (stored && isValidAutomergeUrl(stored)) {
    return stored;
  }

  const handle = repo.create<TodoDoc>({ tasks: {} });
  localStorage.setItem(ROOT_URL_KEY, handle.url);
  return handle.url;
}
