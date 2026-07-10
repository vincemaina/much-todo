import type { SyncBackend } from "./syncBackend";
import * as auth from "./googleAuth";
import * as drive from "./googleDrive";

/** Google Drive backend — OAuth token flow, stores the doc in appDataFolder. */
class DriveBackend implements SyncBackend {
  readonly id = "drive" as const;
  readonly label = "Google Drive";
  private fileId: string | null = null;

  isAvailable(): boolean {
    return auth.isConfigured();
  }

  async connect(): Promise<void> {
    await auth.connect();
  }

  async resume(): Promise<boolean> {
    if (!auth.wasConnected()) return false;
    try {
      await auth.getValidToken(); // silent renewal while the Google session lives
      return true;
    } catch {
      return false;
    }
  }

  async pull(): Promise<Uint8Array | null> {
    const token = await auth.getValidToken();
    const file = await drive.findFile(token);
    this.fileId = file?.id ?? null;
    if (!file) return null;
    return drive.download(token, file.id);
  }

  async push(content: Uint8Array): Promise<void> {
    const token = await auth.getValidToken();
    if (!this.fileId) {
      // Re-check in case another device created it since our last pull.
      this.fileId = (await drive.findFile(token))?.id ?? null;
    }
    if (this.fileId) {
      await drive.updateFile(token, this.fileId, content);
    } else {
      this.fileId = await drive.createFile(token, content);
    }
  }

  disconnect(): void {
    auth.disconnect();
    this.fileId = null;
  }
}

export const driveBackend = new DriveBackend();
