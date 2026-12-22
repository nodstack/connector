import { mkdirSync, lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { home } from "@nodstack/sdk-typescript/socket";
import { z } from "zod";
import { pairing } from "@nodstack/sdk-typescript/wire";
export const configPath = join(home, "host.json");
export function ensurePrivate() {
  mkdirSync(home, { mode: 0o700, recursive: true });
  const st = lstatSync(home);
  if (
    !st.isDirectory() ||
    st.uid !== process.getuid!() ||
    (st.mode & 0o077) !== 0
  )
    throw Error("Use an owner-only Nodstack directory");
}
export function config() {
  ensurePrivate();
  const st = lstatSync(configPath);
  if (!st.isFile() || st.uid !== process.getuid!() || (st.mode & 0o077) !== 0)
    throw Error("Unsafe credential file");
  return pairing
    .extend({ origin: z.string() })
    .parse(JSON.parse(readFileSync(configPath, "utf8")));
}
