import { closeSync, constants, fstatSync, lstatSync, openSync, readSync } from "node:fs";
import { isAbsolute } from "node:path";

export function readOperatorFile(path: string, limit: number, { privateFile = false } = {}) {
  if (!isAbsolute(path)) throw new Error("Absolute operator file required");
  if (privateFile && !lstatSync(path).isFile()) throw new Error("Private operator file must be regular");
  const flags = privateFile ? constants.O_NOFOLLOW ?? 0 : 0;
  const fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK | flags);
  try {
    const file = fstatSync(fd);
    if (!file.isFile() || (privateFile && process.platform !== "win32" && (file.mode & 0o077) !== 0)) {
      throw new Error("Operator file mode is invalid");
    }
    const bytes = Buffer.alloc(limit + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const received = readSync(fd, bytes, offset, bytes.length - offset, null);
      if (received === 0) return bytes.subarray(0, offset);
      offset += received;
    }
    throw new Error("Operator file exceeds size limit");
  } finally {
    closeSync(fd);
  }
}
