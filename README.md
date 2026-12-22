# Nodstack connector

Connects coding agents on your computer to a paired [Nodstack](https://github.com/nodstack) server, so you can answer their questions on your iPhone.

> [!WARNING]
> Early development. The adapters are opt-in checks, not a sandbox, and tool arguments are sent to your server. Use only non-sensitive personal workspaces.

## Supported agents

| Agent | Adapter | Status |
| --- | --- | --- |
| Pi | [`pi/index.ts`](pi/index.ts) | Available |
| Claude Code | [`claude-code/pre-tool.ts`](claude-code/pre-tool.ts) | Available |
| OpenCode | [`opencode/index.ts`](opencode/index.ts) | Available |
| Codex | – | Not implemented |

For other clients, use the [MCP server](https://github.com/nodstack/mcp-server).

## Install

You need Node 26, pnpm 11 and access to a Nodstack server. The SDK must sit next to this checkout.

```sh
git clone https://github.com/nodstack/sdk-typescript.git
git clone https://github.com/nodstack/connector.git
pnpm --dir sdk-typescript install --frozen-lockfile
pnpm --dir connector install --frozen-lockfile
```

## Pair and run

```sh
cd connector
pnpm pair https://your-server.example studio
```

Confirm the host on your signed-in phone within two minutes. The connector then runs in this terminal until you press Ctrl-C.

## Commands

| Command | What it does |
| --- | --- |
| `pnpm pair <origin> <host>` | Pairs the host if needed, then starts the connector |
| `pnpm start` | Starts the connector for a paired host |
| `pnpm nodstack doctor` | Checks the connector and host authentication |
| `pnpm nodstack ask "Which format?" --option Markdown --option HTML` | Sends a question from the terminal |
| `pnpm nodstack uninstall` | Removes the local credential. Stop the connector first and revoke the host on the server separately |

## Documentation

[Agent configuration and security limits](https://github.com/nodstack/docs)

## License

[MIT](LICENSE)
