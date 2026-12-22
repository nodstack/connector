import { gate, gated } from "../gate.ts";
import { z } from "zod";
const schema = z.object({
  hook_event_name: z.literal("PreToolUse"),
  session_id: z.string().min(1),
  tool_use_id: z.string().min(1),
  cwd: z.string().min(1),
  tool_name: z.string(),
  tool_input: z.record(z.string(), z.unknown()),
});
async function main() {
  let raw = "";
  for await (const chunk of process.stdin.setEncoding("utf8")) {
    raw += chunk;
    if (raw.length > 65536) throw Error();
  }
  const input = schema.parse(JSON.parse(raw));
  if (!gated(input.tool_name)) return;
  const permitted = await gate(
    {
      agent: "Claude Code",
      session: input.session_id,
      invocation: input.tool_use_id,
      tool: input.tool_name,
      input: input.tool_input,
      directory: input.cwd,
    },
    AbortSignal.timeout(245000),
  );
  if (!permitted) throw Error();
  // No 'allow' override: Claude's own permission checks remain in force.
}
main().catch(() => {
  console.error("Nodstack: no current approval. Do not retry or bypass.");
  process.exitCode = 2;
});
