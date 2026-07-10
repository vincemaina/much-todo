import * as A from "@automerge/automerge";
import type { DocHandle } from "@automerge/automerge-repo";
import { getRootDocUrl, repo } from "../repo";
import type { TodoDoc } from "../types";
import { backendById } from "./backends";
import type { SyncBackend } from "./syncBackend";
import { docToBinary, mergeRemoteIntoDoc } from "./merge";

export type SyncStatus =
  | "disconnected"
  | "connecting"
  | "syncing"
  | "synced"
  | "offline"
  | "error"
  | "needs-permission";

export interface SyncState {
  status: SyncStatus;
  /** The active (or remembered) backend id. */
  backendId: SyncBackend["id"] | null;
  lastSyncedAt: number | null;
  error: string | null;
}

type Listener = (state: SyncState) => void;

const PUSH_DEBOUNCE_MS = 2_500;
const BACKEND_KEY = "nest.sync.backend";

/**
 * Drives sync for the one root document against a pluggable
 * {@link SyncBackend} (Google Drive or a local/synced file).
 *
 * Two operations, deliberately separate:
 *  - **Full sync** (pull → merge → push) reads the remote. It runs only when
 *    coordination is worth the read: on page load, on connect, and on an
 *    explicit "Sync now". No background polling.
 *  - **Push** (upload only, no read) runs a couple of seconds after a local
 *    edit, so your changes reach the remote quickly and cheaply.
 *
 * Because every replica shares the genesis document the merge is lossless.
 * Cross-device convergence happens whenever either side does a full sync (load
 * or manual) — the tradeoff of not polling is that two devices left open at the
 * same time won't see each other's edits until one reloads or hits Sync now.
 */
type SyncMode = "full" | "push";
class SyncEngine {
  private state: SyncState = {
    status: "disconnected",
    backendId: null,
    lastSyncedAt: null,
    error: null,
  };
  private listeners = new Set<Listener>();
  private backend: SyncBackend | null = null;
  private handle: DocHandle<TodoDoc> | null = null;
  private handlePromise: Promise<DocHandle<TodoDoc>> | null = null;
  private lastPushedHeads: A.Heads = [];
  private running = false;
  /** A run requested while one was in flight; "full" wins over "push". */
  private queued: SyncMode | null = null;
  private applyingRemote = false;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private started = false;
  private initialized = false;

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }

  getState(): SyncState {
    return this.state;
  }

  private setState(patch: Partial<SyncState>): void {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn(this.state);
  }

  private async getHandle(): Promise<DocHandle<TodoDoc>> {
    if (this.handle) return this.handle;
    if (!this.handlePromise) {
      this.handlePromise = repo.find<TodoDoc>(getRootDocUrl());
    }
    this.handle = await this.handlePromise;
    return this.handle;
  }

  /** On app start: silently resume the remembered backend if possible. */
  async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    const id = localStorage.getItem(BACKEND_KEY);
    if (!id) return;
    const backend = backendById(id);
    if (!backend || !backend.isAvailable()) return;

    this.backend = backend;
    this.setState({ backendId: backend.id });
    try {
      if (await backend.resume()) {
        this.start();
        void this.syncNow();
      } else {
        // Remembered, but needs a user gesture (e.g. re-grant file permission).
        this.setState({ status: "needs-permission" });
      }
    } catch {
      this.setState({ status: "disconnected", backendId: null });
    }
  }

  /** Interactive connect to a chosen backend (OAuth popup or file picker). */
  async connect(backendId: string): Promise<void> {
    const backend = backendById(backendId);
    if (!backend) return;
    this.setState({ status: "connecting", backendId: backend.id, error: null });
    try {
      await backend.connect();
      this.backend = backend;
      localStorage.setItem(BACKEND_KEY, backend.id);
      this.start();
      await this.syncNow();
    } catch (e) {
      if (isAbort(e)) {
        // User dismissed the popup/picker — quietly return to disconnected.
        this.backend = null;
        this.setState({ status: "disconnected", backendId: null, error: null });
      } else {
        this.setState({ status: "error", error: describe(e) });
      }
    }
  }

  disconnect(): void {
    this.backend?.disconnect();
    localStorage.removeItem(BACKEND_KEY);
    this.backend = null;
    this.stop();
    this.lastPushedHeads = [];
    this.setState({
      status: "disconnected",
      backendId: null,
      error: null,
      lastSyncedAt: null,
    });
  }

  private start(): void {
    if (this.started) return;
    this.started = true;
    void this.getHandle().then((handle) => {
      handle.on("change", () => {
        if (!this.applyingRemote) this.schedulePush();
      });
    });
    // Flush pending writes when connectivity returns. Still no remote reads.
    window.addEventListener("online", this.onOnline);
  }

  private stop(): void {
    this.started = false;
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = null;
    window.removeEventListener("online", this.onOnline);
  }

  private onOnline = () => this.schedulePush(0);

  /** Debounced push-only, a couple of seconds after a local edit. */
  private schedulePush(delay = PUSH_DEBOUNCE_MS): void {
    if (!this.started) return;
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => void this.run("push"), delay);
  }

  /** Full sync (pull + push) — page load, connect, or explicit "Sync now". */
  syncNow(): Promise<void> {
    return this.run("full");
  }

  /** Run a sync cycle, coalescing concurrent requests (full supersedes push). */
  private async run(mode: SyncMode): Promise<void> {
    if (!this.backend) return;
    if (this.running) {
      this.queued = mode === "full" || this.queued === "full" ? "full" : "push";
      return;
    }
    this.running = true;
    this.setState({ status: "syncing", error: null });
    try {
      await this.cycle(this.backend, mode);
      this.setState({ status: "synced", lastSyncedAt: Date.now(), error: null });
    } catch (e) {
      const offline = !navigator.onLine || isNetworkError(e);
      this.setState({
        status: offline ? "offline" : "error",
        error: offline ? null : describe(e),
      });
    } finally {
      this.running = false;
      if (this.queued) {
        const next = this.queued;
        this.queued = null;
        if (next === "full") void this.run("full");
        else this.schedulePush(0);
      }
    }
  }

  private async cycle(backend: SyncBackend, mode: SyncMode): Promise<void> {
    const handle = await this.getHandle();

    // Only a full sync reads the remote; a push never does.
    let remoteMissing = false;
    if (mode === "full") {
      const remote = await backend.pull();
      remoteMissing = remote === null;
      if (remote) {
        this.applyingRemote = true;
        try {
          handle.update((doc) => mergeRemoteIntoDoc(doc, remote));
        } finally {
          this.applyingRemote = false;
        }
      }
    }

    const doc = handle.doc();
    const heads = A.getHeads(doc);
    // Push if nothing is stored remotely yet, or our state advanced since we
    // last pushed. Push mode relies purely on the heads check (no read).
    if (remoteMissing || !headsEqual(heads, this.lastPushedHeads)) {
      await backend.push(docToBinary(doc));
      this.lastPushedHeads = heads;
    }
  }
}

function headsEqual(a: A.Heads, b: A.Heads): boolean {
  return a.length === b.length && a.every((h, i) => h === b[i]);
}

function isNetworkError(e: unknown): boolean {
  return e instanceof TypeError; // fetch throws TypeError when offline
}

function isAbort(e: unknown): boolean {
  return e instanceof DOMException && e.name === "AbortError";
}

function describe(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export const syncEngine = new SyncEngine();
