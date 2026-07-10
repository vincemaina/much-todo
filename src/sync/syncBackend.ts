/**
 * A sync backend abstracts "the remote" — wherever the shared Automerge binary
 * lives. The engine only ever pulls a binary, merges it into the local CRDT,
 * and pushes the result, so any dumb blob store works behind this interface.
 *
 * Two implementations ship: Google Drive (OAuth, cross-platform) and the File
 * System Access API (zero-setup, writes into a folder the user already syncs).
 */
export interface SyncBackend {
  readonly id: "drive" | "file";
  /** Human label for the connect menu / status pill. */
  readonly label: string;

  /** Is this backend usable in this environment (API present / configured)? */
  isAvailable(): boolean;

  /** Interactive connect (OAuth popup or file picker). Requires a user gesture. */
  connect(): Promise<void>;

  /**
   * Silently re-establish access on app load without a user gesture.
   * Returns true if ready to sync, false if a fresh interactive connect (or
   * permission re-grant) is needed.
   */
  resume(): Promise<boolean>;

  /** Download the remote binary, or null if nothing has been stored yet. */
  pull(): Promise<Uint8Array | null>;

  /** Create or overwrite the remote binary. */
  push(content: Uint8Array): Promise<void>;

  /** Forget/revoke access. */
  disconnect(): void;
}
