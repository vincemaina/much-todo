import { describe, expect, it } from "vitest";
import * as A from "@automerge/automerge";
import type { TodoDoc } from "../types";
import { GENESIS_BINARY } from "./genesis";
import * as ops from "../lib/tasks";
import { docToBinary, loadDoc, mergeRemoteIntoDoc } from "./merge";

/** A fresh, empty, genesis-based document — how every install boots. */
function fresh(): A.Doc<TodoDoc> {
  return loadDoc(GENESIS_BINARY);
}

function change(
  doc: A.Doc<TodoDoc>,
  fn: (d: TodoDoc) => void,
): A.Doc<TodoDoc> {
  return A.change(doc, fn);
}

function texts(doc: A.Doc<TodoDoc>): string[] {
  return Object.values(doc.tasks)
    .map((t) => t.text)
    .sort();
}

describe("genesis-based merge (the connect-to-Drive scenario)", () => {
  it("unions local-only and Drive-only tasks with NO data loss", () => {
    // User worked locally...
    let local = change(fresh(), (d) => {
      ops.addSiblingAfter(d, null, null, "buy milk");
      ops.addSiblingAfter(d, null, null, "walk dog");
    });
    // ...and their Drive already had tasks from another device.
    let remote = change(fresh(), (d) => {
      ops.addSiblingAfter(d, null, null, "file taxes");
    });

    const merged = mergeRemoteIntoDoc(local, docToBinary(remote));
    expect(texts(merged)).toEqual(["buy milk", "file taxes", "walk dog"]);
  });

  it("first sync (empty Drive) keeps all local tasks", () => {
    let local = change(fresh(), (d) => {
      ops.addSiblingAfter(d, null, null, "only local");
    });
    const emptyRemote = fresh(); // nothing in Drive yet
    const merged = mergeRemoteIntoDoc(local, docToBinary(emptyRemote));
    expect(texts(merged)).toEqual(["only local"]);
  });

  it("preserves nesting (parentId) from both sides", () => {
    let local = change(fresh(), (d) => {
      const parent = ops.addSiblingAfter(d, null, null, "project");
      ops.addChild(d, parent, "local subtask");
    });
    let remote = change(fresh(), (d) => {
      ops.addSiblingAfter(d, null, null, "remote top-level");
    });
    const merged = mergeRemoteIntoDoc(local, docToBinary(remote));
    expect(texts(merged)).toEqual(["local subtask", "project", "remote top-level"]);
    // the subtask still points at a real parent
    const sub = Object.values(merged.tasks).find((t) => t.text === "local subtask")!;
    expect(sub.parentId).not.toBeNull();
    expect(merged.tasks[sub.parentId!].text).toBe("project");
  });

  it("converges regardless of merge direction (commutative)", () => {
    let local = change(fresh(), (d) => ops.addSiblingAfter(d, null, null, "L"));
    let remote = change(fresh(), (d) => ops.addSiblingAfter(d, null, null, "R"));
    const a = mergeRemoteIntoDoc(local, docToBinary(remote));
    const b = mergeRemoteIntoDoc(remote, docToBinary(local));
    expect(texts(a)).toEqual(texts(b));
    expect(texts(a)).toEqual(["L", "R"]);
  });

  it("is idempotent — re-merging the same remote adds nothing", () => {
    let local = change(fresh(), (d) => ops.addSiblingAfter(d, null, null, "L"));
    let remote = change(fresh(), (d) => ops.addSiblingAfter(d, null, null, "R"));
    const bin = docToBinary(remote);
    const once = mergeRemoteIntoDoc(local, bin);
    const twice = mergeRemoteIntoDoc(once, bin);
    expect(texts(twice)).toEqual(["L", "R"]);
    expect(Object.keys(twice.tasks).length).toBe(2);
  });

  it("a completion on one side and an edit on the other both stick", () => {
    // Shared starting point with one task, then it's synced to both sides.
    let base = change(fresh(), (d) => ops.addSiblingAfter(d, null, null, "shared"));
    const id = Object.keys(base.tasks)[0];
    const baseBin = docToBinary(base);

    let deviceA = loadDoc(baseBin);
    deviceA = change(deviceA, (d) => ops.toggleCompleted(d, id)); // A completes it
    let deviceB = loadDoc(baseBin);
    deviceB = change(deviceB, (d) => ops.setText(d, id, "shared (edited)")); // B renames

    const merged = mergeRemoteIntoDoc(deviceA, docToBinary(deviceB));
    expect(merged.tasks[id].completed).toBe(true);
    expect(merged.tasks[id].text).toBe("shared (edited)");
  });

  it("a delete on one side wins over a concurrent edit on the other", () => {
    let base = change(fresh(), (d) => ops.addSiblingAfter(d, null, null, "doomed"));
    const id = Object.keys(base.tasks)[0];
    const baseBin = docToBinary(base);

    let deviceA = change(loadDoc(baseBin), (d) => ops.deleteTask(d, id));
    let deviceB = change(loadDoc(baseBin), (d) => ops.setText(d, id, "still here?"));

    const merged = mergeRemoteIntoDoc(deviceA, docToBinary(deviceB));
    expect(merged.tasks[id]).toBeUndefined();
  });
});
