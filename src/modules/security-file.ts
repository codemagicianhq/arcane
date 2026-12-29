import type { FileHandle } from "node:fs/promises";

/** Read at most the previously inspected size plus one byte to detect growth. */
export async function readSnapshotBytes(handle: FileHandle, size: bigint) {
  if (size < 0n || size > 5_000_000n) throw new Error("Incomplete snapshot coverage");
  const buffer = Buffer.alloc(Number(size) + 1);
  let read = 0;
  while (read < buffer.length) {
    const next = await handle.read(buffer, read, buffer.length - read, null);
    if (next.bytesRead === 0) break;
    read += next.bytesRead;
  }
  if (read !== Number(size)) throw new Error("Snapshot input changed");
  return buffer.subarray(0, read);
}
