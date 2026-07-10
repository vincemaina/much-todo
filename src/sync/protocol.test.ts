import { describe, expect, it } from "vitest";
import * as A from "@automerge/automerge";
import type { TodoDoc } from "../types";
import { GENESIS_BINARY } from "./genesis";
import * as ops from "../lib/tasks";
import { docToBinary, loadDoc, mergeRemoteIntoDoc } from "./merge";

/**
 * Simulates the engine's pull → merge → push cycle against a shared in-memory
 * "remote" blob, to prove two devices converge under interleaved edits. This
 * mirrors SyncEngine.cycle() without needing a real repo/IndexedDB/backend.
 */

interface Remote {
  blob: Uint8Array | null;
}
interface Device {
  doc: A.Doc<TodoDoc>;
  pushedHeads: A.Heads;
}

function newDevice(): Device {
  return { doc: loadDoc(GENESIS_BINARY), pushedHeads: [] };
}

function edit(dev: Device, fn: (d: TodoDoc) => void): void {
  dev.doc = A.change(dev.doc, fn);
}

function headsEqual(a: A.Heads, b: A.Heads): boolean {
  return a.length === b.length && a.every((h, i) => h === b[i]);
}

/** One sync cycle — kept faithful to SyncEngine.cycle(). */
function cycle(dev: Device, remote: Remote): void {
  if (remote.blob) dev.doc = mergeRemoteIntoDoc(dev.doc, remote.blob);
  const heads = A.getHeads(dev.doc);
  if (!remote.blob || !headsEqual(heads, dev.pushedHeads)) {
    remote.blob = docToBinary(dev.doc);
  }
  dev.pushedHeads = heads;
}

function texts(dev: Device): string[] {
  return Object.values(dev.doc.tasks)
    .map((t) => t.text)
    .sort();
}

describe("two-device sync protocol", () => {
  it("converges with no data loss under interleaved offline edits", () => {
    const remote: Remote = { blob: null };
    const a = newDevice();
    const b = newDevice();

    // A works offline and syncs first (creates the remote).
    edit(a, (d) => ops.addSiblingAfter(d, null, null, "A-1"));
    cycle(a, remote);

    // B had its own local work before ever syncing.
    edit(b, (d) => ops.addSiblingAfter(d, null, null, "B-1"));
    // B connects: pulls A's data, merges, pushes union.
    cycle(b, remote);
    expect(texts(b)).toEqual(["A-1", "B-1"]);

    // More interleaved edits.
    edit(a, (d) => ops.addSiblingAfter(d, null, null, "A-2"));
    edit(b, (d) => ops.addSiblingAfter(d, null, null, "B-2"));
    cycle(a, remote); // A pushes A-2 (still missing B's latest)
    cycle(b, remote); // B pulls A-2, pushes everything
    cycle(a, remote); // A pulls the union

    const expected = ["A-1", "A-2", "B-1", "B-2"];
    expect(texts(a)).toEqual(expected);
    expect(texts(b)).toEqual(expected);
  });

  it("reaches a fixed point — idle devices stop pushing", () => {
    const remote: Remote = { blob: null };
    const a = newDevice();
    const b = newDevice();
    edit(a, (d) => ops.addSiblingAfter(d, null, null, "x"));

    cycle(a, remote);
    cycle(b, remote);
    cycle(a, remote);
    cycle(b, remote);

    // Both converged; a further cycle changes nothing and pushes nothing.
    const before = remote.blob;
    cycle(a, remote);
    expect(A.getHeads(a.doc)).toEqual(A.getHeads(b.doc));
    expect(remote.blob).toBe(before); // no redundant push once quiesced
  });

  it("self-heals a clobber: a device that got overwritten restores its data", () => {
    const remote: Remote = { blob: null };
    const a = newDevice();
    const b = newDevice();

    // Both sync an initial shared state.
    edit(a, (d) => ops.addSiblingAfter(d, null, null, "shared"));
    cycle(a, remote);
    cycle(b, remote);

    // Both edit offline; then A blindly overwrites the remote (no pull) —
    // simulating a lost race. B's blob is momentarily gone from the remote.
    edit(a, (d) => ops.addSiblingAfter(d, null, null, "from-A"));
    edit(b, (d) => ops.addSiblingAfter(d, null, null, "from-B"));
    remote.blob = docToBinary(a.doc); // clobber, B's push lost
    a.pushedHeads = A.getHeads(a.doc);

    // B's next normal cycle pulls, re-merges its still-local change, re-pushes.
    cycle(b, remote);
    cycle(a, remote);

    const expected = ["from-A", "from-B", "shared"];
    expect(texts(a)).toEqual(expected);
    expect(texts(b)).toEqual(expected);
  });
});
