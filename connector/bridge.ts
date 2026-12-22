import { createServer, type Socket } from "node:net";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import { channel } from "@nodstack/sdk-typescript/socket";
import { proposal, result, type Decision } from "@nodstack/sdk-typescript/wire";
import type { remote } from "@nodstack/sdk-typescript/remote";

export function bridge(api: ReturnType<typeof remote>, interval = 1000) {
  async function session(socket: Socket) {
    const io = channel(socket),
      stop = new AbortController();
    socket.on("close", () => stop.abort());
    socket.on("end", () => stop.abort());
    const input = await io.read();
    if (input === "doctor") {
      await api.call("decisions?after=999999999999999999");
      io.send("ready");
      return;
    }
    if (input === "preferences") {
      io.send(await api.call("preferences", undefined, stop.signal));
      return;
    }
    const p = proposal.parse(input);
    if (
      (p.project !== "Nodstack demo" && p.operation?.name !== "toolGate") ||
      p.ttlSeconds > 900
    )
      throw Error("Project excluded");
    let d: Decision | undefined;
    const until = performance.now() + p.ttlSeconds * 1000;
    const binding = (x: Decision) => ({
      sessionId: p.sessionId,
      invocationId: p.invocationId,
      expectedRevision: x.revision,
    });
    const live = (x: Decision) => {
      stop.signal.throwIfAborted();
      if (
        performance.now() >= until ||
        Date.parse(x.expiresAt) <= Date.now() ||
        !isDeepStrictEqual(x.request, p)
      )
        throw Error("Stale");
    };
    try {
      d = await api.create(p);
      const id = d.id;
      while (d.status === "pending") {
        live(d);
        await delay(interval, undefined, { signal: stop.signal });
        d = await api.get(id, stop.signal);
      }
      live(d);
      if (d.status !== "answered" || d.delivery !== "waiting") return;
      const challenge = randomUUID();
      io.send({ d, challenge });
      if ((await io.read()) !== challenge) throw Error("No receipt");
      live(d);
      d = await api.update(id, "ack", binding(d), stop.signal);
      live(d);
      if (d.delivery !== "acknowledged") return;
      io.send({ received: challenge });
      const outcome = result
        .pick({ execution: true, summary: true })
        .parse(await io.read());
      await api.update(id, "outcome", { ...binding(d), ...outcome });
      io.send("saved");
    } finally {
      if (d?.delivery === "waiting") {
        try {
          const current = await api.get(d.id);
          if (current.delivery === "waiting")
            await api.update(d.id, "cancel", binding(current));
        } catch {
          /* expiry remains authoritative */
        }
      }
    }
  }
  return createServer((socket) => {
    session(socket)
      .catch(() => {})
      .finally(() => socket.end());
  });
}
