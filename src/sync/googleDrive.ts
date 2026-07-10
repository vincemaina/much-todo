/**
 * Google Drive REST calls, scoped to the hidden per-app `appDataFolder`.
 *
 * The document is stored as a single file (`nest.automerge`) whose contents are
 * the Automerge binary. We only ever read/replace that one blob — the CRDT does
 * the reconciling, so Drive is just dumb storage.
 */

const FILE_NAME = "nest.automerge";
const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";

export interface DriveFile {
  id: string;
  /** Monotonic version, used to detect that another device wrote since we read. */
  version: string;
}

function authHeaders(token: string): HeadersInit {
  return { Authorization: `Bearer ${token}` };
}

/**
 * Copy into a fresh, plain-ArrayBuffer-backed Uint8Array. Automerge returns
 * `Uint8Array<ArrayBufferLike>`, which the DOM's BlobPart/BodyInit types reject
 * (it could in theory be SharedArrayBuffer-backed); this normalizes it.
 */
function toBody(content: Uint8Array): Uint8Array<ArrayBuffer> {
  return new Uint8Array(content);
}

async function ensureOk(res: Response, action: string): Promise<Response> {
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Drive ${action} failed (${res.status}): ${body.slice(0, 200)}`);
  }
  return res;
}

/** Locate the app's document file, or null if it doesn't exist yet. */
export async function findFile(token: string): Promise<DriveFile | null> {
  const params = new URLSearchParams({
    spaces: "appDataFolder",
    q: `name='${FILE_NAME}' and trashed=false`,
    fields: "files(id,version)",
    pageSize: "1",
  });
  const res = await ensureOk(
    await fetch(`${API}/files?${params}`, { headers: authHeaders(token) }),
    "list",
  );
  const data: { files?: DriveFile[] } = await res.json();
  return data.files && data.files.length > 0 ? data.files[0] : null;
}

/** Download the raw Automerge binary for a file. */
export async function download(token: string, id: string): Promise<Uint8Array> {
  const res = await ensureOk(
    await fetch(`${API}/files/${id}?alt=media`, { headers: authHeaders(token) }),
    "download",
  );
  return new Uint8Array(await res.arrayBuffer());
}

/** Create the document file in the app-data folder; returns its new id. */
export async function createFile(
  token: string,
  content: Uint8Array,
): Promise<string> {
  const boundary = "nest-boundary-8f3a1c";
  const metadata = { name: FILE_NAME, parents: ["appDataFolder"] };
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,
    JSON.stringify(metadata),
    `\r\n--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`,
    toBody(content),
    `\r\n--${boundary}--`,
  ]);
  const res = await ensureOk(
    await fetch(`${UPLOAD}/files?uploadType=multipart&fields=id`, {
      method: "POST",
      headers: {
        ...authHeaders(token),
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body,
    }),
    "create",
  );
  const data: { id: string } = await res.json();
  return data.id;
}

/** Overwrite an existing document file's contents. */
export async function updateFile(
  token: string,
  id: string,
  content: Uint8Array,
): Promise<void> {
  await ensureOk(
    await fetch(`${UPLOAD}/files/${id}?uploadType=media`, {
      method: "PATCH",
      headers: {
        ...authHeaders(token),
        "Content-Type": "application/octet-stream",
      },
      body: toBody(content),
    }),
    "update",
  );
}
