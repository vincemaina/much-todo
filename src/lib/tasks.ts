import { generateKeyBetween } from "fractional-indexing";
import type { TodoDoc } from "../types";
import { childrenOf, positionAfter, positionAtEnd } from "./ordering";

/**
 * Mutations operate on an Automerge *draft* of the document — the `d` you get
 * inside `changeDoc(d => ...)`. They mutate in place and return nothing (or the
 * new id, where the caller needs it for focus management).
 *
 * Every mutation must be expressible as granular field writes so that two
 * offline replicas merge cleanly. That's why, for example, deleting a subtree
 * deletes each descendant key individually rather than replacing a container.
 */

function newId(): string {
  return crypto.randomUUID();
}

/** Create a task as a sibling immediately after `afterId` (or at top level). */
export function addSiblingAfter(
  d: TodoDoc,
  afterId: string | null,
  parentId: string | null,
  text = "",
): string {
  const id = newId();
  const position =
    afterId != null ? positionAfter(d, afterId) : positionAtEnd(d, parentId);
  d.tasks[id] = {
    id,
    text,
    completed: false,
    collapsed: false,
    parentId,
    position,
    createdAt: Date.now(),
  };
  return id;
}

/** Create a task as the first/last child of `parentId`. */
export function addChild(d: TodoDoc, parentId: string, text = ""): string {
  const id = newId();
  d.tasks[parentId].collapsed = false;
  d.tasks[id] = {
    id,
    text,
    completed: false,
    collapsed: false,
    parentId,
    position: positionAtEnd(d, parentId),
    createdAt: Date.now(),
  };
  return id;
}

export function setText(d: TodoDoc, id: string, text: string): void {
  const t = d.tasks[id];
  if (t) t.text = text;
}

export function setDueDate(d: TodoDoc, id: string, iso: string | undefined): void {
  const t = d.tasks[id];
  if (!t) return;
  if (iso) t.dueDate = iso;
  else delete t.dueDate;
}

export function toggleCompleted(d: TodoDoc, id: string): void {
  const t = d.tasks[id];
  if (t) t.completed = !t.completed;
}

export function toggleCollapsed(d: TodoDoc, id: string): void {
  const t = d.tasks[id];
  if (t) t.collapsed = !t.collapsed;
}

/** Collect a task and all of its descendants (depth-first). */
function subtreeIds(doc: TodoDoc, id: string): string[] {
  const ids = [id];
  for (const child of childrenOf(doc, id)) {
    ids.push(...subtreeIds(doc, child.id));
  }
  return ids;
}

/** Delete a task and everything nested under it. */
export function deleteTask(d: TodoDoc, id: string): void {
  for (const descendantId of subtreeIds(d, id)) {
    delete d.tasks[descendantId];
  }
}

/**
 * Indent: make the task a child of its immediately-preceding sibling.
 * No-op if there is no previous sibling (nothing to nest under).
 */
export function indent(d: TodoDoc, id: string): boolean {
  const t = d.tasks[id];
  if (!t) return false;
  const siblings = childrenOf(d, t.parentId);
  const idx = siblings.findIndex((s) => s.id === id);
  if (idx <= 0) return false;

  const newParent = siblings[idx - 1];
  // Compute the target position while the task is still under its old parent,
  // so the new parent's child list doesn't yet contain this task (with its
  // now-stale position) and can't corrupt the fractional key.
  const newPos = positionAtEnd(d, newParent.id);
  newParent.collapsed = false;
  t.parentId = newParent.id;
  t.position = newPos;
  return true;
}

/**
 * Outdent: promote the task to sit immediately after its current parent, one
 * level up. No-op if it's already at the top level.
 */
export function outdent(d: TodoDoc, id: string): boolean {
  const t = d.tasks[id];
  if (!t || t.parentId == null) return false;

  const parent = d.tasks[t.parentId];
  const newParentId = parent.parentId;
  // Compute the slot right after the old parent *before* repointing, so the
  // task (still nested) isn't mixed into its future sibling list.
  const newPos = positionAfter(d, parent.id);
  t.parentId = newParentId;
  t.position = newPos;
  return true;
}

/** Move a task up or down among its direct siblings. */
export function moveVertically(d: TodoDoc, id: string, direction: -1 | 1): boolean {
  const t = d.tasks[id];
  if (!t) return false;
  const siblings = childrenOf(d, t.parentId);
  const idx = siblings.findIndex((s) => s.id === id);
  const swapWith = siblings[idx + direction];
  if (!swapWith) return false;

  // Land the task on the far side of its neighbour, between `swapWith` and
  // whatever lies beyond it in the direction of travel.
  const beyond = siblings[idx + direction * 2];
  const beyondPos = beyond ? beyond.position : null;
  t.position =
    direction === 1
      ? generateKeyBetween(swapWith.position, beyondPos) // down: after neighbour
      : generateKeyBetween(beyondPos, swapWith.position); // up: before neighbour
  return true;
}
