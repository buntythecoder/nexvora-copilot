# nexvora-copilot

GitHub Copilot Chat extension — adds `@nexvora` as a Copilot Chat agent that submits tasks to the [AgentVerse](https://agentverse.io) platform and streams results back into your chat session.

## Commands

| Command | Description |
|---------|-------------|
| `@nexvora submit <prompt>` | Submit a task to an AgentVerse agent |
| `@nexvora ask <question>` | Ask a question; result streamed here |
| `@nexvora <prompt>` | Shorthand for submit |
| `@nexvora` | Show help |

When you have a file open in the editor, Copilot automatically attaches it as context for the agent.

## How it works

1. You type `@nexvora submit "refactor this function"` in Copilot Chat
2. The extension exchanges your GitHub token for an AgentVerse JWT via `POST /auth/github`
3. A task is submitted to `POST /tasks`, with file context uploaded if Copilot provided references
4. The task is polled every 2 seconds; each result token is streamed back as SSE
5. On completion the result appears inline in Copilot Chat

## Auth

No separate login needed. The extension reuses your GitHub Copilot token — it calls `POST /auth/github` on the AgentVerse backend to obtain an AgentVerse JWT on first use. Tokens are cached in memory and refreshed automatically.

**Requirement**: Your GitHub account must have a **public email address** configured ([github.com/settings/profile](https://github.com/settings/profile)).

## Deployment

### Environment variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3000` | HTTP port |
| `AGENTVERSE_API_URL` | `https://api.agentverse.io` | AgentVerse backend URL |
| `GITHUB_WEBHOOK_SECRET` | _(empty)_ | GitHub App webhook secret (set in production) |

### Run locally

```bash
npm install
npm run build
npm start
```

### Register the GitHub App

1. Go to `https://github.com/settings/apps/new`
2. Fill in the manifest from `app.yml`, or use the GitHub App creation API
3. Set the webhook URL to your server's `/agent` endpoint
4. Copy the webhook secret into `GITHUB_WEBHOOK_SECRET`

## Development

```bash
npm run build       # compile TypeScript → dist/
npm test            # run Vitest suite (24 tests, ~100ms)
npm run lint        # type-check only (tsc --noEmit)
npm run dev         # watch mode (node --watch)
```

## Related

- [`nexvora`](https://www.npmjs.com/package/nexvora) — standalone CLI
- [`@nexvora/agentverse-gemini`](https://www.npmjs.com/package/@nexvora/agentverse-gemini) — Gemini CLI extension
- [AgentVerse Backend](https://github.com/nexvora-io/nexvora-backend) — Spring Boot API

## License

MIT
