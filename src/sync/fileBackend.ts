import type { SyncBackend } from "./syncBackend";
import { clearHandle, loadHandle, saveHandle } from "./handleStore";

const FILE_NAME = "nest.automerge";

/**
 * File System Access backend — zero OAuth, zero setup.
 *
 * The user picks a file (ideally inside a folder their OS already syncs — Google
 * Drive Desktop, Dropbox, iCloud Drive…), and we read/write the Automerge
 * binary there. Their existing sync tool moves it between devices. Chromium
 * desktop only; the caller gates on {@link isAvailable}.
 */
class FileBackend implements SyncBackend {
  readonly id = "file" as const;
  readonly label = "Local / synced file";
  private handle: FileSystemFileHandle | null = null;

  isAvailable(): boolean {
    return typeof window !== "undefined" && "showSaveFilePicker" in window;
  }

  async connect(): Promise<void> {
    // Prefer re-granting an already-chosen file over forcing a re-pick.
    const existing = await loadHandle();
    if (existing && (await this.requestPermission(existing))) {
      this.handle = existing;
      return;
    }
    const handle = await window.showSaveFilePicker!({
      suggestedName: FILE_NAME,
      types: [
        { description: "Nest data", accept: { "application/octet-stream": [".automerge"] } },
      ],
    });
    if (!(await this.requestPermission(handle))) {
      throw new Error("Permission to the file was not granted.");
    }
    await saveHandle(handle);
    this.handle = handle;
  }

  async resume(): Promise<boolean> {
    const existing = await loadHandle();
    if (!existing) return false;
    this.handle = existing;
    // Silent path: only proceed if permission is already granted (no gesture).
    const perm = existing.queryPermission
      ? await existing.queryPermission({ mode: "readwrite" })
      : "granted";
    return perm === "granted";
  }

  async pull(): Promise<Uint8Array | null> {
    const handle = await this.ready();
    const file = await handle.getFile();
    if (file.size === 0) return null; // freshly-created empty file = no remote yet
    return new Uint8Array(await file.arrayBuffer());
  }

  async push(content: Uint8Array): Promise<void> {
    const handle = await this.ready();
    const writable = await handle.createWritable();
    await writable.write(new Uint8Array(content));
    await writable.close();
  }

  disconnect(): void {
    void clearHandle();
    this.handle = null;
  }

  /** Resolve the handle and assert we still hold readwrite permission. */
  private async ready(): Promise<FileSystemFileHandle> {
    const handle = this.handle ?? (await loadHandle()) ?? null;
    if (!handle) throw new Error("No file selected.");
    this.handle = handle;
    const perm = handle.queryPermission
      ? await handle.queryPermission({ mode: "readwrite" })
      : "granted";
    if (perm !== "granted") {
      throw new Error("File access needs re-granting — reconnect the file.");
    }
    return handle;
  }

  private async requestPermission(handle: FileSystemFileHandle): Promise<boolean> {
    if (!handle.requestPermission) return true;
    return (await handle.requestPermission({ mode: "readwrite" })) === "granted";
  }
}

export const fileBackend = new FileBackend();
