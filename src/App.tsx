import { useMemo, useState } from "react";
import { useDocument } from "@automerge/automerge-repo-react-hooks";
import { getRootDocUrl } from "./repo";
import type { Task, TodoDoc } from "./types";
import { childrenOf } from "./lib/ordering";
import * as ops from "./lib/tasks";
import { Outliner } from "./components/Outliner";
import { Breadcrumbs } from "./components/Breadcrumbs";
import { SyncStatus } from "./components/SyncStatus";
import "./App.css";

/** Actions handed down to every row. They wrap Automerge mutations and manage
 *  which input should receive focus next. */
export interface Actions {
  createSiblingAfter: (afterId: string | null, parentId: string | null) => void;
  setText: (id: string, text: string, dueDate?: string) => void;
  toggleCompleted: (id: string) => void;
  toggleCollapsed: (id: string) => void;
  indent: (id: string) => void;
  outdent: (id: string) => void;
  move: (id: string, direction: -1 | 1) => void;
  remove: (id: string, focusAfterDelete: string | null) => void;
  zoomInto: (id: string | null) => void;
}

const rootDocUrl = getRootDocUrl();

export default function App() {
  const [doc, change] = useDocument<TodoDoc>(rootDocUrl, { suspense: false });
  const [focusRootId, setFocusRootId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<string | null>(null);

  const actions: Actions = useMemo(
    () => ({
      createSiblingAfter(afterId, parentId) {
        let created = "";
        change((d) => {
          created = ops.addSiblingAfter(d, afterId, parentId);
        });
        setFocusRequest(created);
      },
      setText(id, text, dueDate) {
        change((d) => {
          ops.setText(d, id, text);
          if (dueDate !== undefined) ops.setDueDate(d, id, dueDate || undefined);
        });
      },
      toggleCompleted(id) {
        change((d) => ops.toggleCompleted(d, id));
      },
      toggleCollapsed(id) {
        change((d) => ops.toggleCollapsed(d, id));
      },
      indent(id) {
        change((d) => ops.indent(d, id));
        setFocusRequest(id);
      },
      outdent(id) {
        change((d) => ops.outdent(d, id));
        setFocusRequest(id);
      },
      move(id, direction) {
        change((d) => ops.moveVertically(d, id, direction));
        setFocusRequest(id);
      },
      remove(id, focusAfterDelete) {
        change((d) => ops.deleteTask(d, id));
        setFocusRequest(focusAfterDelete);
      },
      zoomInto(id) {
        setFocusRootId(id);
      },
    }),
    [change],
  );

  // Build the breadcrumb trail from the zoomed-in root up to the top.
  const trail = useMemo(() => {
    if (!doc || !focusRootId) return [] as Task[];
    const path: Task[] = [];
    let cur: string | null = focusRootId;
    while (cur && doc.tasks[cur]) {
      path.unshift(doc.tasks[cur]);
      cur = doc.tasks[cur].parentId;
    }
    return path;
  }, [doc, focusRootId]);

  if (!doc) {
    return <div className="app loading">Loading…</div>;
  }

  // If the zoomed-in task was deleted elsewhere, fall back to the top level.
  const effectiveRoot = focusRootId && doc.tasks[focusRootId] ? focusRootId : null;
  const topLevel = childrenOf(doc, effectiveRoot);

  return (
    <div className="app">
      <header className="app-header">
        <div className="app-brand">
          <span className="app-mark" aria-hidden="true" />
          <h1 className="app-title">Nest</h1>
        </div>
        <SyncStatus />
      </header>

      <Breadcrumbs trail={trail} onNavigate={actions.zoomInto} />

      <main>
        {topLevel.length === 0 ? (
          <button
            className="empty-add"
            onClick={() => actions.createSiblingAfter(null, effectiveRoot)}
          >
            + Add your first task
          </button>
        ) : (
          <Outliner
            doc={doc}
            parentId={effectiveRoot}
            actions={actions}
            focusRequest={focusRequest}
            onFocused={() => setFocusRequest(null)}
          />
        )}
      </main>
    </div>
  );
}
