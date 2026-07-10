import { useEffect, useState } from "react";
import { syncEngine, type SyncState } from "./syncEngine";

export interface UseSync extends SyncState {
  connect: (backendId: string) => void;
  disconnect: () => void;
  syncNow: () => void;
}

/** Subscribe to the sync engine and resume syncing on mount if connected. */
export function useSync(): UseSync {
  const [state, setState] = useState<SyncState>(() => syncEngine.getState());

  useEffect(() => {
    const unsubscribe = syncEngine.subscribe(setState);
    void syncEngine.init();
    return unsubscribe;
  }, []);

  return {
    ...state,
    connect: (backendId: string) => void syncEngine.connect(backendId),
    disconnect: () => syncEngine.disconnect(),
    syncNow: () => void syncEngine.syncNow(),
  };
}
