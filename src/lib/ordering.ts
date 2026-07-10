import { generateKeyBetween } from "fractional-indexing";
import type { Task, TodoDoc } from "../types";

/**
 * Return the direct children of `parentId` (null = top level), sorted by their
 * fractional `position`. Sorting is a plain string comparison by design — that
 * is exactly what fractional indexing guarantees.
 */
export function childrenOf(doc: TodoDoc, parentId: string | null): Task[] {
  const out: Task[] = [];
  for (const id in doc.tasks) {
    if (doc.tasks[id].parentId === parentId) out.push(doc.tasks[id]);
  }
  out.sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0));
  return out;
}

/** A position that sorts after every current child of `parentId` (append). */
export function positionAtEnd(doc: TodoDoc, parentId: string | null): string {
  const siblings = childrenOf(doc, parentId);
  const last = siblings[siblings.length - 1];
  return generateKeyBetween(last ? last.position : null, null);
}

/** A position that sorts immediately after `afterId` among its siblings. */
export function positionAfter(doc: TodoDoc, afterId: string): string {
  const after = doc.tasks[afterId];
  const siblings = childrenOf(doc, after.parentId);
  const idx = siblings.findIndex((t) => t.id === afterId);
  const next = siblings[idx + 1];
  return generateKeyBetween(after.position, next ? next.position : null);
}
