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

const POLL_MS = 20_000;
const DEBOUNCE_MS = 2_000;
const BACKEND_KEY = "nest.sync.backend";

/**
 * Drives the sync loop for the one root document against a pluggable
 * {@link SyncBackend} (Google Drive or a local/synced file).
 *
 * Each cycle is pull → merge-into-local → push. Because every replica shares
 * the genesis document, the merge is lossless; and because devices poll and
 * re-push, a momentary overwrite self-heals on the next cycle.
 */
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
  private queued = false;
  private applyingRemote = false;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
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
        if (!this.applyingRemote) this.schedule();
      });
    });
    this.pollTimer = setInterval(() => this.schedule(), POLL_MS);
    window.addEventListener("online", this.onOnline);
    window.addEventListener("focus", this.onFocus);
  }

  private stop(): void {
    this.started = false;
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.pollTimer = null;
    this.debounceTimer = null;
    window.removeEventListener("online", this.onOnline);
    window.removeEventListener("focus", this.onFocus);
  }

  private onOnline = () => this.schedule(0);
  private onFocus = () => this.schedule();

  private schedule(delay = DEBOUNCE_MS): void {
    if (!this.started) return;
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => void this.syncNow(), delay);
  }

  /** Run one sync cycle now (coalescing concurrent requests). */
  async syncNow(): Promise<void> {
    if (!this.backend) return;
    if (this.running) {
      this.queued = true;
      return;
    }
    this.running = true;
    this.setState({ status: "syncing", error: null });
    try {
      await this.cycle(this.backend);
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
        this.queued = false;
        this.schedule(0);
      }
    }
  }

  private async cycle(backend: SyncBackend): Promise<void> {
    const handle = await this.getHandle();

    const remote = await backend.pull();
    if (remote) {
      this.applyingRemote = true;
      try {
        handle.update((doc) => mergeRemoteIntoDoc(doc, remote));
      } finally {
        this.applyingRemote = false;
      }
    }

    const doc = handle.doc();
    const heads = A.getHeads(doc);
    // Push on first sync (nothing remote yet) or whenever our state advanced.
    if (!remote || !headsEqual(heads, this.lastPushedHeads)) {
      await backend.push(docToBinary(doc));
    }
    this.lastPushedHeads = heads;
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
