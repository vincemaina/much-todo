/**
 * The document model.
 *
 * We store tasks as a flat map keyed by id, rather than a nested tree. Each
 * task points at its parent (`parentId`, null for a top-level task) and carries
 * a fractional-index `position` string that orders it among its siblings.
 *
 * Why flat + parentId + fractional position, and not a nested tree or a
 * `childIds: string[]` array?
 *   - Infinite nesting falls out for free (just follow parentId).
 *   - Moving a whole subtree is a single field write (repoint parentId).
 *   - Fractional positions let two offline devices insert/reorder siblings
 *     concurrently without stepping on each other — the CRDT merges each task
 *     independently and there is no shared array to conflict over. This is what
 *     keeps reordering race-safe once Google Drive sync lands.
 */
export interface Task {
  id: string;
  text: string;
  completed: boolean;
  /** Whether this task's children are hidden in the outline. */
  collapsed: boolean;
  /** null = top-level task. */
  parentId: string | null;
  /** Fractional index; siblings are sorted by this string. */
  position: string;
  createdAt: number;
  /** Optional due date as an ISO date string (YYYY-MM-DD). */
  dueDate?: string;
}

export interface TodoDoc {
  tasks: Record<string, Task>;
}
