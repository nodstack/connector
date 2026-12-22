# Nodstack connector

Local foreground connector and CLI for a paired Nodstack server. Node 26, pnpm 11, Unix socket. Clone [sdk-typescript](https://github.com/nodstack/sdk-typescript) next to this checkout as `../sdk-typescript`. Run `pnpm --dir ../sdk-typescript install --frozen-lockfile` and `pnpm install --frozen-lockfile`, then `pnpm pair https://your-server.example studio`. Confirm on your signed-in phone. In another terminal run `pnpm nodstack doctor`.

[Setup, security limits and agent configuration](https://github.com/nodstack/docs). Pi, Claude Code and OpenCode adapters are opt-in checks, not a sandbox. Tool arguments are sent to the server. Use only non-sensitive personal workspaces. Codex is not implemented.
