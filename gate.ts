import { createHash, randomUUID } from "node:crypto";
import { realpathSync, lstatSync } from "node:fs";
import { basename, relative, resolve, sep } from "node:path";
import { exchange, secret } from "@nodstack/sdk-typescript/client";
import { proposal, type Proposal } from "@nodstack/sdk-typescript/wire";

const actions = new Map<string, NonNullable<Proposal["operation"]>["action"]>([
  ["ls", "list"],
  ["list", "list"],
  ["read", "read"],
  ["edit", "edit"],
  ["multiedit", "edit"],
  ["write", "write"],
  ["bash", "shell"],
  ["shell", "shell"],
  ["apply_patch", "edit"],
]);
export const gated = (tool: string) => actions.has(tool.toLowerCase());
export type ToolCall = {
  agent: "Pi" | "Claude Code" | "OpenCode";
  tool: string;
  input: Record<string, unknown>;
  directory: string;
  session: string;
  invocation?: string;
};
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
// A gate is an extra veto, not an executor. Never interpret text as an approval.
export function describeCall(call: ToolCall): Proposal {
  const action = actions.get(call.tool.toLowerCase());
  if (!action || !call.session || !call.directory)
    throw Error("Missing tool binding");
  const root = realpathSync(call.directory);
  const body = JSON.stringify(call.input);
  if (
    secret.test(body) ||
    /(?:\.env\b|\.ssh\b|\.nodstack\b|\.aws\b|credentials|private[_-]?key|authorization|access[_-]?token|password)/i.test(
      body,
    )
  )
    throw Error("Sensitive input withheld");
  const path =
    call.input.path ??
    call.input.filePath ??
    call.input.file_path ??
    (action === "list" ? "." : undefined);
  let target = call.tool;
  let base = "Native tool checks still apply";
  if (action !== "shell") {
    if (typeof path !== "string" || !path) throw Error("Missing target");
    target = resolve(root, path);
    const rel = relative(root, target);
    if (
      rel.split(sep).some((part) => part.startsWith(".") && part !== ".") ||
      (action !== "list" && !rel)
    )
      throw Error("Outside workspace or hidden path");
    try {
      const st = lstatSync(target, { bigint: true });
      if (
        realpathSync(target) !== target ||
        (action === "list" ? !st.isDirectory() : !st.isFile())
      )
        throw Error("Unexpected target");
      base = `${st.dev}:${st.ino}:${st.size}:${st.mtimeNs}:${st.ctimeNs}`;
    } catch (e: any) {
      if (
        e.code !== "ENOENT" ||
        action !== "write" ||
        realpathSync(resolve(target, "..")) !== resolve(target, "..")
      )
        throw e;
      base = "absent";
    }
  }
  return proposal.parse({
    schemaVersion: 1,
    sessionId: digest(call.session),
    invocationId: call.invocation ? digest(call.invocation) : randomUUID(),
    agent: call.agent,
    project: basename(root) || "Workspace",
    kind: "approval",
    blocking: true,
    ttlSeconds: 240,
    title: `Allow ${call.tool} once?`,
    context: `${call.agent} · ${root}`,
    reason: "The agent is waiting before it calls this tool.",
    consequences:
      action === "shell"
        ? "Runs this command with the agent’s permissions. It can change files or external systems."
        : `Lets the native ${call.tool} request proceed to its own permission checks.`,
    operation: {
      name: "toolGate",
      action,
      cwd: root,
      target,
      content: body,
      base,
    },
  });
}
export async function gate(call: ToolCall, signal: AbortSignal, path?: string) {
  signal.throwIfAborted();
  const bound = { ...call, invocation: call.invocation || randomUUID() };
  const p = describeCall(bound);
  const result = await exchange(p, signal, path);
  signal.throwIfAborted();
  return (
    result.response.action === "approve" &&
    JSON.stringify(describeCall({ ...call, invocation: bound.invocation })) ===
      JSON.stringify(p)
  );
}
