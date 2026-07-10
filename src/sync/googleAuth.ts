/**
 * Google OAuth via Google Identity Services (GIS), token flow.
 *
 * No API keys and no backend: the only credential is a *public* OAuth Client ID
 * that the deployer sets in `VITE_GOOGLE_CLIENT_ID`. End users click "Connect"
 * and approve a Google consent popup for the `drive.appdata` scope (a hidden,
 * per-app folder — it can't see or touch the rest of their Drive).
 *
 * Access tokens are short-lived (~1h). With no backend there's no refresh
 * token, so we silently re-request a token (no popup) when the app reloads or
 * the token expires, which GIS allows while the Google session is active.
 */

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const SCOPE = "https://www.googleapis.com/auth/drive.appdata";
const GIS_SRC = "https://accounts.google.com/gsi/client";
const CONNECTED_KEY = "nest.drive.connected";

let tokenClient: TokenClient | null = null;
let accessToken: string | null = null;
let tokenExpiry = 0;
let scriptPromise: Promise<void> | null = null;

/** Whether Drive sync is available at all (deployer configured a Client ID). */
export function isConfigured(): boolean {
  return typeof CLIENT_ID === "string" && CLIENT_ID.length > 0;
}

/** Whether the user previously connected (so we can silently reconnect). */
export function wasConnected(): boolean {
  return localStorage.getItem(CONNECTED_KEY) === "1";
}

function loadGisScript(): Promise<void> {
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<void>((resolve, reject) => {
    if (window.google?.accounts?.oauth2) {
      resolve();
      return;
    }
    const el = document.createElement("script");
    el.src = GIS_SRC;
    el.async = true;
    el.onload = () => resolve();
    el.onerror = () => reject(new Error("Failed to load Google sign-in."));
    document.head.appendChild(el);
  });
  return scriptPromise;
}

async function ensureTokenClient(): Promise<TokenClient> {
  if (!isConfigured()) throw new Error("Google Drive sync is not configured.");
  await loadGisScript();
  const oauth2 = window.google!.accounts.oauth2;
  if (!tokenClient) {
    tokenClient = oauth2.initTokenClient({
      client_id: CLIENT_ID!,
      scope: SCOPE,
      callback: () => {}, // replaced per-request below
    });
  }
  return tokenClient;
}

function requestToken(interactive: boolean): Promise<string> {
  return ensureTokenClient().then(
    (client) =>
      new Promise<string>((resolve, reject) => {
        client.callback = (resp) => {
          if (resp.error) {
            reject(new Error(resp.error_description || resp.error));
            return;
          }
          accessToken = resp.access_token;
          // Refresh a minute early to avoid using an about-to-expire token.
          tokenExpiry = Date.now() + (resp.expires_in - 60) * 1000;
          localStorage.setItem(CONNECTED_KEY, "1");
          resolve(accessToken);
        };
        // "" = silent (no popup) when possible; "consent" forces the dialog.
        client.requestAccessToken({ prompt: interactive ? "consent" : "" });
      }),
  );
}

/** Interactive connect — shows the Google consent popup. */
export function connect(): Promise<string> {
  return requestToken(true);
}

/** A valid access token, silently renewing if the cached one has expired. */
export function getValidToken(): Promise<string> {
  if (accessToken && Date.now() < tokenExpiry) {
    return Promise.resolve(accessToken);
  }
  return requestToken(false);
}

export function disconnect(): void {
  if (accessToken && window.google?.accounts?.oauth2) {
    window.google.accounts.oauth2.revoke(accessToken);
  }
  accessToken = null;
  tokenExpiry = 0;
  localStorage.removeItem(CONNECTED_KEY);
}
