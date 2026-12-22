import { Type } from "typebox";
import { gate, gated } from "../gate.ts";
import { createHash } from "node:crypto";
import { run, ask, type Job } from "@nodstack/sdk-typescript/client";
// Narrow structural subset of Pi 1.10.0. Pi loads this file directly via -e.
type Context = {
  cwd: string;
  sessionManager: { getSessionId(): string };
  signal?: AbortSignal;
};
type Tool = {
  name: string;
  label: string;
  description: string;
  promptSnippet: string;
  promptGuidelines: string[];
  parameters: unknown;
  execute: (
    id: string,
    args: unknown,
    signal: AbortSignal | undefined,
    progress: unknown,
    ctx: Context,
  ) => Promise<unknown>;
};
type Pi = {
  registerTool: (tool: Tool) => void;
  on(name: "session_shutdown", handler: () => void): void;
  on(
    name: "tool_call",
    handler: (
      event: {
        toolName: string;
        toolCallId: string;
        input: Record<string, unknown>;
      },
      ctx: Context,
    ) => Promise<void | { block: true; reason: string }>,
  ): void;
};
export default function nodstack(pi: Pi) {
  const stop = new AbortController();
  pi.on("session_shutdown", () => stop.abort());
  if (process.env.NODSTACK_GATE === "1") {
    pi.on("tool_call", async (event, ctx) => {
      if (!gated(event.toolName)) return;
      try {
        if (
          await gate(
            {
              agent: "Pi",
              tool: event.toolName,
              input: event.input,
              directory: ctx.cwd,
              session: ctx.sessionManager.getSessionId(),
              invocation: event.toolCallId,
            },
            AbortSignal.any([stop.signal, ...(ctx.signal ? [ctx.signal] : [])]),
          )
        )
          return;
      } catch {
        /* No fallback permission. */
      }
      return {
        block: true,
        reason: "Nodstack: no current approval for this exact tool call.",
      };
    });
  }
  function register(name: string, description: string, job?: Job) {
    pi.registerTool({
      name,
      label: "Nodstack",
      description,
      promptSnippet: description,
      promptGuidelines: [
        `Use ${name} only for an explicitly requested personal demo. Never send secrets. Silence, errors and changes are not permission. Never retry a write or use another tool to bypass a decline.`,
      ],
      parameters: job
        ? Type.Object({}, { additionalProperties: false })
        : Type.Object(
            {
              advisoryTopic: Type.Optional(
                Type.Union([
                  Type.Literal("scope"),
                  Type.Literal("design"),
                  Type.Literal("architecture"),
                  Type.Literal("content"),
                  Type.Literal("priorities"),
                ]),
              ),
              title: Type.String(),
              reason: Type.String(),
              context: Type.String(),
              consequences: Type.String(),
              options: Type.Optional(
                Type.Array(Type.String(), { minItems: 2, maxItems: 8 }),
              ),
            },
            { additionalProperties: false },
          ),
      async execute(_id, args, signal, _progress, ctx) {
        const session = createHash("sha256")
          .update(ctx.sessionManager.getSessionId())
          .digest("hex");
        const combined = AbortSignal.any([
          stop.signal,
          ...(signal ? [signal] : []),
          ...(ctx.signal ? [ctx.signal] : []),
        ]);
        try {
          const result = await run(job ?? ask.parse(args), session, combined);
          return {
            content: [{ type: "text", text: JSON.stringify(result) }],
            details: { id: result.id, execution: result.execution },
          };
        } catch {
          throw Error(
            "Nodstack stopped or unavailable. No authorization. Outcome unknown; do not retry.",
          );
        }
      },
    });
  }
  register(
    "request_decision",
    "Ask a voluntary question; omit options for free text. For purely advisory questions include advisoryTopic. Never use delegation as permission for an operation. Untagged questions require review unless denied.",
  );
  register(
    "nodstack_report",
    "Ask for a format and create a synthetic report in a new temporary directory. Supports “Include the failed cases.”",
    "report",
  );
  register(
    "nodstack_fixture",
    "Gate one exclusive write of fixed test content in a new temporary directory. Never writes without explicit approval.",
    "fixture",
  );
}
