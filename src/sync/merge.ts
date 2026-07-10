import * as A from "@automerge/automerge";
import type { TodoDoc } from "../types";

/**
 * The merge primitives shared by the sync engine and its tests.
 *
 * Both the local document and the Drive document descend from the same
 * {@link GENESIS_BINARY}, so `A.merge` is always a common-ancestor merge: the
 * union of both sides' task maps, with per-field conflicts resolved
 * deterministically by Automerge rather than either side being dropped.
 */

/** Merge a remote document's saved binary into a local Automerge doc. */
export function mergeRemoteIntoDoc(
  local: A.Doc<TodoDoc>,
  remoteBinary: Uint8Array,
): A.Doc<TodoDoc> {
  return A.merge(local, A.load<TodoDoc>(remoteBinary));
}

/** Serialize an Automerge doc to the binary we store in Drive. */
export function docToBinary(doc: A.Doc<TodoDoc>): Uint8Array {
  return A.save(doc);
}

/** Load a saved binary back into an Automerge doc. */
export function loadDoc(binary: Uint8Array): A.Doc<TodoDoc> {
  return A.load<TodoDoc>(binary);
}
