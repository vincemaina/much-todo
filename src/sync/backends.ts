import type { SyncBackend } from "./syncBackend";
import { driveBackend } from "./driveBackend";
import { fileBackend } from "./fileBackend";

/** All known backends, in the order they appear in the connect menu. */
export const BACKENDS: SyncBackend[] = [driveBackend, fileBackend];

export function backendById(id: string): SyncBackend | undefined {
  return BACKENDS.find((b) => b.id === id);
}

/** Backends usable in this browser/config right now. */
export function availableBackends(): SyncBackend[] {
  return BACKENDS.filter((b) => b.isAvailable());
}
