import { describe, expect, it } from "vitest";
import type { TodoDoc } from "../types";
import { childrenOf } from "./ordering";
import * as ops from "./tasks";

function emptyDoc(): TodoDoc {
  return { tasks: {} };
}

/** Convenience: the ordered text list of a parent's direct children. */
function childTexts(doc: TodoDoc, parentId: string | null): string[] {
  return childrenOf(doc, parentId).map((t) => t.text);
}

describe("adding tasks", () => {
  it("appends siblings in insertion order at the top level", () => {
    const d = emptyDoc();
    const a = ops.addSiblingAfter(d, null, null, "a");
    const b = ops.addSiblingAfter(d, a, null, "b");
    ops.addSiblingAfter(d, b, null, "c");
    expect(childTexts(d, null)).toEqual(["a", "b", "c"]);
  });

  it("inserts a sibling between two existing tasks", () => {
    const d = emptyDoc();
    const a = ops.addSiblingAfter(d, null, null, "a");
    ops.addSiblingAfter(d, a, null, "c");
    ops.addSiblingAfter(d, a, null, "b"); // after a, before c
    expect(childTexts(d, null)).toEqual(["a", "b", "c"]);
  });

  it("adds children under a parent and expands it", () => {
    const d = emptyDoc();
    const a = ops.addSiblingAfter(d, null, null, "a");
    d.tasks[a].collapsed = true;
    const child = ops.addChild(d, a, "a1");
    expect(d.tasks[a].collapsed).toBe(false);
    expect(d.tasks[child].parentId).toBe(a);
    expect(childTexts(d, a)).toEqual(["a1"]);
  });
});

describe("indent / outdent", () => {
  it("indents a task under its previous sibling", () => {
    const d = emptyDoc();
    const a = ops.addSiblingAfter(d, null, null, "a");
    const b = ops.addSiblingAfter(d, a, null, "b");
    expect(ops.indent(d, b)).toBe(true);
    expect(childTexts(d, null)).toEqual(["a"]);
    expect(childTexts(d, a)).toEqual(["b"]);
  });

  it("refuses to indent the first sibling", () => {
    const d = emptyDoc();
    const a = ops.addSiblingAfter(d, null, null, "a");
    expect(ops.indent(d, a)).toBe(false);
    expect(d.tasks[a].parentId).toBe(null);
  });

  it("outdents a task to sit right after its old parent", () => {
    const d = emptyDoc();
    const a = ops.addSiblingAfter(d, null, null, "a");
    ops.addSiblingAfter(d, a, null, "c");
    const b = ops.addChild(d, a, "b"); // a > b, then c at top
    expect(childTexts(d, null)).toEqual(["a", "c"]);
    expect(ops.outdent(d, b)).toBe(true);
    // b should now be top-level, between a and c
    expect(childTexts(d, null)).toEqual(["a", "b", "c"]);
    expect(childTexts(d, a)).toEqual([]);
  });

  it("refuses to outdent a top-level task", () => {
    const d = emptyDoc();
    const a = ops.addSiblingAfter(d, null, null, "a");
    expect(ops.outdent(d, a)).toBe(false);
  });
});

describe("moving", () => {
  it("moves a task down and back up among siblings", () => {
    const d = emptyDoc();
    const a = ops.addSiblingAfter(d, null, null, "a");
    const b = ops.addSiblingAfter(d, a, null, "b");
    ops.addSiblingAfter(d, b, null, "c");

    expect(ops.moveVertically(d, a, 1)).toBe(true);
    expect(childTexts(d, null)).toEqual(["b", "a", "c"]);

    expect(ops.moveVertically(d, a, -1)).toBe(true);
    expect(childTexts(d, null)).toEqual(["a", "b", "c"]);
  });

  it("won't move past the ends", () => {
    const d = emptyDoc();
    const a = ops.addSiblingAfter(d, null, null, "a");
    const b = ops.addSiblingAfter(d, a, null, "b");
    expect(ops.moveVertically(d, a, -1)).toBe(false);
    expect(ops.moveVertically(d, b, 1)).toBe(false);
  });
});

describe("deleting", () => {
  it("removes a task and its whole subtree", () => {
    const d = emptyDoc();
    const a = ops.addSiblingAfter(d, null, null, "a");
    const b = ops.addChild(d, a, "b");
    ops.addChild(d, b, "c"); // a > b > c
    const keep = ops.addSiblingAfter(d, a, null, "keep");

    ops.deleteTask(d, a);
    expect(Object.keys(d.tasks)).toEqual([keep]);
    expect(childTexts(d, null)).toEqual(["keep"]);
  });
});

describe("completion & collapse toggles", () => {
  it("toggles flags", () => {
    const d = emptyDoc();
    const a = ops.addSiblingAfter(d, null, null, "a");
    ops.toggleCompleted(d, a);
    expect(d.tasks[a].completed).toBe(true);
    ops.toggleCollapsed(d, a);
    expect(d.tasks[a].collapsed).toBe(true);
  });
});
