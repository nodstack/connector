import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, writeFileSync, unlinkSync } from "node:fs";
import { connect } from "node:net";
import { spawnSync } from "node:child_process";
import { hostname } from "node:os";
import { config, configPath, ensurePrivate } from "../connector/config.ts";
import { channel, socketPath } from "@nodstack/sdk-typescript/socket";
import { run } from "@nodstack/sdk-typescript/client";
import { remote } from "@nodstack/sdk-typescript/remote";
import { key } from "@nodstack/sdk-typescript/wire";
const [command, arg, ...args] = process.argv.slice(2);
const version = () =>
  spawnSync("pi", ["--version"], {
    encoding: "utf8",
    timeout: 4000,
  }).stdout?.trim();
async function main() {
  if (command === "setup" || command === "pair") {
    ensurePrivate();
    const origin = arg ?? "http://127.0.0.1:8787",
      host = key.parse(args[0] ?? hostname().split(".")[0]),
      secret = randomBytes(32).toString("hex");
    const info = existsSync(configPath) ? config() : { host, origin, secret };
    if (info.host !== host || info.origin !== origin)
      throw Error("Existing configuration does not match");
    const api = remote(origin, info.secret);
    console.log(
      "Pi",
      version() ?? "not found",
      "· explicit -e only; no terminal settings changed. Development: local owner-only credential file.",
    );
    if (existsSync(configPath)) {
      try {
        await api.call("decisions?after=999999999999999999");
        console.log("Already paired");
        if (command === "pair") await import("../connector/main.ts");
        return;
      } catch (e: any) {
        if (e.message !== "Nodstack HTTP 401") throw e;
      }
    } else
      writeFileSync(configPath, JSON.stringify(info), {
        flag: "wx",
        mode: 0o600,
      });
    const { code } = (await api.call("pairings", {
      host,
      secret: info.secret,
    })) as { code: string };
    console.log(
      `Confirm ${host} on ${origin} · ${code} · expires in 2 minutes`,
    );
    if (command === "pair") {
      const QR = (await import("qrcode")).default;
      const payload = JSON.stringify({
        type: "nodstack-pair-v1",
        origin,
        host,
        code,
      });
      console.log(
        await QR.toString(payload, { type: "terminal", small: true }),
      );
      const until = Date.now() + 120000;
      while (Date.now() < until) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        try {
          await api.call("decisions?after=999999999999999999");
        } catch (e: any) {
          if (e.message === "Nodstack HTTP 401") continue;
          throw e;
        }
        await import("../connector/main.ts");
        return;
      }
      throw Error("Pairing expired");
    }
    return;
  }
  if (command === "doctor") {
    const v = version();
    console.log(
      `Pi ${v ?? "missing"}: ${v === "1.10.0" ? "questions + dedicated demo gate (-e required)" : "unsupported"}`,
    );
    const s = connect(socketPath);
    try {
      const io = channel(s);
      s.setTimeout(8000);
      io.send("doctor");
      if ((await io.read()) !== "ready") throw Error("Not ready");
      console.log("Connector and host authentication ready");
    } finally {
      s.destroy();
    }
    return;
  }
  if (command === "uninstall" || command === "disconnect") {
    if (existsSync(socketPath)) throw Error("Stop connector first");
    if (existsSync(configPath)) {
      config();
      unlinkSync(configPath);
    }
    console.log(
      "Local credential removed. Revoke the host on the server separately.",
    );
    return;
  }
  if (command === "report" || command === "fixture" || command === "ask") {
    const labels = args.filter((_, i) => i % 2 === 1);
    if (args.some((s, i) => i % 2 === 0 && s !== "--option") || args.length % 2)
      throw Error("Use --option LABEL");
    const stop = new AbortController();
    process.once("SIGINT", () => stop.abort());
    process.once("SIGTERM", () => stop.abort());
    const res = await run(
      command === "ask"
        ? {
            title: arg,
            reason: "A human decision is needed.",
            context: "Requested by the local CLI.",
            consequences: "Returns the answer to this terminal only.",
            ...(labels.length && { options: labels }),
          }
        : command,
      randomUUID(),
      stop.signal,
      { agent: "CLI" },
    );
    console.log(JSON.stringify(res));
    if (res.execution === "skipped") process.exitCode = 2;
    if (res.execution === "failed") process.exitCode = 1;
    return;
  }
  throw Error("Expected setup, doctor, ask, report, fixture or uninstall");
}
main().catch(() => {
  console.error(
    "Nodstack unavailable or invalid input. No permission granted. Check setup and doctor.",
  );
  process.exitCode = 1;
});
