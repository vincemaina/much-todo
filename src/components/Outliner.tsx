import type { Actions } from "../App";
import type { TodoDoc } from "../types";
import { childrenOf } from "../lib/ordering";
import { TaskRow } from "./TaskRow";

interface Props {
  doc: TodoDoc;
  parentId: string | null;
  actions: Actions;
  focusRequest: string | null;
  onFocused: () => void;
}

/** Renders the direct children of `parentId`; each row recurses for its own
 *  children, giving the infinitely-nestable outline. */
export function Outliner({ doc, parentId, actions, focusRequest, onFocused }: Props) {
  const children = childrenOf(doc, parentId);

  return (
    <ul className="outline">
      {children.map((task) => (
        <TaskRow
          key={task.id}
          doc={doc}
          task={task}
          actions={actions}
          focusRequest={focusRequest}
          onFocused={onFocused}
        />
      ))}
    </ul>
  );
}
