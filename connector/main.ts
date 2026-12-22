import { existsSync, lstatSync, unlinkSync } from "node:fs";
import { connect } from "node:net";
import { once } from "node:events";
import { socketPath } from "@nodstack/sdk-typescript/socket";
import { remote } from "@nodstack/sdk-typescript/remote";
import { config } from "./config.ts";
import { bridge } from "./bridge.ts";
process.umask(0o077);
const { origin, secret } = config();
if (existsSync(socketPath)) {
  if (!lstatSync(socketPath).isSocket()) throw Error("Not a socket");
  const probe = connect(socketPath);
  try {
    await once(probe, "connect");
    throw Error("Already running");
  } catch (e: any) {
    if (e.code !== "ECONNREFUSED") throw e;
    unlinkSync(socketPath);
  } finally {
    probe.destroy();
  }
}
const server = bridge(remote(origin, secret));
server.listen(socketPath, () =>
  console.log("Nodstack foreground connector ready"),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => {
    server.close();
    process.exit();
  });
