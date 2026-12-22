import { gate, gated } from "../gate.ts";
export const Nodstack = async ({ directory }: { directory: string }) => ({
  "tool.execute.before": async (
    input: { tool: string; sessionID: string; callID: string },
    output: { args: Record<string, unknown> },
  ) => {
    if (!gated(input.tool)) return;
    const ok = await gate(
      {
        agent: "OpenCode",
        session: input.sessionID,
        invocation: input.callID,
        tool: input.tool,
        input: output.args,
        directory,
      },
      AbortSignal.timeout(245000),
    ).catch(() => false);
    if (!ok)
      throw new Error("Nodstack: no current approval. Do not retry or bypass.");
  },
});
