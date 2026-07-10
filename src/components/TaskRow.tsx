import { useEffect, useRef, type KeyboardEvent } from "react";
import type { Actions } from "../App";
import type { Task, TodoDoc } from "../types";
import { childrenOf } from "../lib/ordering";
import { formatDueDate, parseDueDate } from "../lib/parseDate";
import { Outliner } from "./Outliner";

interface Props {
  doc: TodoDoc;
  task: Task;
  actions: Actions;
  focusRequest: string | null;
  onFocused: () => void;
}

/** All task inputs in visual (document) order — used for arrow-key navigation. */
function allInputs(): HTMLInputElement[] {
  return Array.from(document.querySelectorAll<HTMLInputElement>("input[data-taskid]"));
}

function focusRelative(currentId: string, offset: number): void {
  const inputs = allInputs();
  const idx = inputs.findIndex((el) => el.dataset.taskid === currentId);
  const target = inputs[idx + offset];
  if (target) {
    target.focus();
    const len = target.value.length;
    target.setSelectionRange(len, len);
  }
}

function previousTaskId(currentId: string): string | null {
  const inputs = allInputs();
  const idx = inputs.findIndex((el) => el.dataset.taskid === currentId);
  const prev = inputs[idx - 1];
  return prev ? (prev.dataset.taskid ?? null) : null;
}

export function TaskRow({ doc, task, actions, focusRequest, onFocused }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const children = childrenOf(doc, task.id);
  const hasChildren = children.length > 0;

  useEffect(() => {
    if (focusRequest === task.id && inputRef.current) {
      const el = inputRef.current;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
      onFocused();
    }
  }, [focusRequest, task.id, onFocused]);

  /** Extract a trailing natural-language date (e.g. "… tomorrow") into dueDate. */
  function commitDate(): void {
    const parsed = parseDueDate(task.text);
    if (parsed.dueDate) actions.setText(task.id, parsed.text, parsed.dueDate);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>): void {
    const meta = e.metaKey || e.ctrlKey;

    if (e.key === "Enter" && meta) {
      e.preventDefault();
      actions.toggleCompleted(task.id);
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      commitDate();
      actions.createSiblingAfter(task.id, task.parentId);
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      if (e.shiftKey) actions.outdent(task.id);
      else actions.indent(task.id);
      return;
    }
    if (e.key === "ArrowUp" && e.altKey) {
      e.preventDefault();
      actions.move(task.id, -1);
      return;
    }
    if (e.key === "ArrowDown" && e.altKey) {
      e.preventDefault();
      actions.move(task.id, 1);
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      focusRelative(task.id, -1);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      focusRelative(task.id, 1);
      return;
    }
    // Backspace on an empty, childless task deletes it and moves focus up.
    if (e.key === "Backspace" && task.text === "" && !hasChildren) {
      e.preventDefault();
      actions.remove(task.id, previousTaskId(task.id));
      return;
    }
  }

  return (
    <li className="task-row">
      <div className="task-line" data-completed={task.completed || undefined}>
        <button
          className="collapse"
          aria-label={task.collapsed ? "Expand" : "Collapse"}
          onClick={() => actions.toggleCollapsed(task.id)}
          style={{ visibility: hasChildren ? "visible" : "hidden" }}
        >
          {task.collapsed ? "▸" : "▾"}
        </button>

        <button
          className={
            hasChildren && task.collapsed ? "bullet bullet-ringed" : "bullet"
          }
          aria-label="Zoom in"
          onClick={() => actions.zoomInto(task.id)}
        >
          •
        </button>

        <input
          type="checkbox"
          className="check"
          checked={task.completed}
          onChange={() => actions.toggleCompleted(task.id)}
          aria-label="Complete task"
        />

        <input
          ref={inputRef}
          data-taskid={task.id}
          className="task-text"
          value={task.text}
          placeholder="New task"
          onChange={(e) => actions.setText(task.id, e.target.value)}
          onBlur={commitDate}
          onKeyDown={onKeyDown}
        />

        {task.dueDate && (
          <button
            className="due-chip"
            title="Clear due date"
            onClick={() => actions.setText(task.id, task.text, "")}
          >
            {formatDueDate(task.dueDate)}
          </button>
        )}
      </div>

      {hasChildren && !task.collapsed && (
        <Outliner
          doc={doc}
          parentId={task.id}
          actions={actions}
          focusRequest={focusRequest}
          onFocused={onFocused}
        />
      )}
    </li>
  );
}
