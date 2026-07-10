import { useState } from "react";
import { useSync } from "../sync/useSync";
import { availableBackends, backendById } from "../sync/backends";

const CLOUD = (
  <svg viewBox="0 0 20 20" width="15" height="15" fill="none" aria-hidden="true">
    <path
      d="M6 15.5A3.5 3.5 0 0 1 5.6 8.6a4.5 4.5 0 0 1 8.7-1.1A3.25 3.25 0 0 1 14.5 15.5H6Z"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
  </svg>
);

function relTime(ts: number): string {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 10) return "just now";
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  return `${Math.round(m / 60)}h ago`;
}

const LABELS: Record<string, string> = {
  syncing: "Syncing…",
  synced: "Synced",
  offline: "Offline",
  error: "Sync error",
};

export function SyncStatus() {
  const sync = useSync();
  const [open, setOpen] = useState(false);
  const backends = availableBackends();
  const activeLabel = sync.backendId ? backendById(sync.backendId)?.label : null;

  // Nothing to sync to (Drive not configured AND File System API unavailable).
  if (backends.length === 0 && sync.status === "disconnected") {
    return (
      <div className="sync">
        <button className="sync-btn is-muted" onClick={() => setOpen((v) => !v)}>
          {CLOUD} Sync
        </button>
        {open && (
          <div className="sync-menu sync-hint">
            Sync isn't available here. Add <code>VITE_GOOGLE_CLIENT_ID</code> for
            Google Drive, or open in a Chromium browser for local-file sync — see
            the README.
          </div>
        )}
      </div>
    );
  }

  if (sync.status === "connecting") {
    return (
      <span className="sync-btn is-muted">
        {CLOUD} Connecting…
      </span>
    );
  }

  // Remembered a backend but it needs a fresh gesture (e.g. re-grant file access).
  if (sync.status === "needs-permission") {
    return (
      <div className="sync">
        <button
          className="sync-pill status-offline"
          onClick={() => sync.backendId && sync.connect(sync.backendId)}
          title={activeLabel ? `Reconnect ${activeLabel}` : "Reconnect"}
        >
          <span className="sync-dot" /> Reconnect
        </button>
      </div>
    );
  }

  if (sync.status === "disconnected") {
    const onClick = () =>
      backends.length === 1 ? sync.connect(backends[0].id) : setOpen((o) => !o);
    return (
      <div className="sync">
        <button className="sync-btn" onClick={onClick}>
          {CLOUD} Connect sync
        </button>
        {open && backends.length > 1 && (
          <div className="sync-menu" onMouseLeave={() => setOpen(false)}>
            {backends.map((b) => (
              <button
                key={b.id}
                onClick={() => {
                  sync.connect(b.id);
                  setOpen(false);
                }}
              >
                {b.label}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Connected: syncing / synced / offline / error.
  return (
    <div className="sync">
      <button
        className={`sync-pill status-${sync.status}`}
        onClick={() => setOpen((o) => !o)}
        title={activeLabel ?? undefined}
      >
        <span className="sync-dot" />
        {LABELS[sync.status] ?? "Synced"}
        {sync.status === "synced" && sync.lastSyncedAt && (
          <span className="sync-ago">· {relTime(sync.lastSyncedAt)}</span>
        )}
      </button>
      {open && (
        <div className="sync-menu" onMouseLeave={() => setOpen(false)}>
          {activeLabel && <div className="sync-menu-head">{activeLabel}</div>}
          <button
            onClick={() => {
              sync.syncNow();
              setOpen(false);
            }}
          >
            Sync now
          </button>
          <button
            onClick={() => {
              sync.disconnect();
              setOpen(false);
            }}
          >
            Disconnect
          </button>
          {sync.error && <div className="sync-error">{sync.error}</div>}
        </div>
      )}
    </div>
  );
}
