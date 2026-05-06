import type { Request, Response } from 'express';
import { parseCommand } from '../commands/parse.js';
import { getAgentVerseToken, evictToken } from '../lib/auth.js';
import {
  submitTask,
  uploadContext,
  pollUntilDone,
  fetchPricing,
} from '../lib/agentverse-client.js';
import { setSseHeaders, writeToken, writeDone, writeError } from '../lib/sse.js';
import type { CopilotRequest } from '../types.js';

const HELP_TEXT = `
**AgentVerse** — AI task delegation from Copilot Chat

**Commands:**
- \`@nexvora submit <prompt>\` — Submit a task to an AgentVerse agent
- \`@nexvora ask <question>\` — Ask a question; result streamed back here
- \`@nexvora <prompt>\` — Shorthand for submit

**Tips:**
- Open a file in the editor and Copilot will attach it as context automatically
- Long-running tasks time out after 5 minutes
`.trim();

/**
 * Main webhook handler for GitHub Copilot Chat agent messages.
 *
 * Reads the raw body (already buffered by express.raw middleware),
 * parses the Copilot request payload, resolves/refreshes the AgentVerse JWT,
 * then submits a task and streams the result back as SSE.
 */
export async function handleCopilotRequest(req: Request, res: Response): Promise<void> {
  setSseHeaders(res);

  let payload: CopilotRequest;
  try {
    payload = JSON.parse(req.body as string) as CopilotRequest;
  } catch {
    writeError(res, 'Could not parse request body.');
    return;
  }

  const { messages, references = [], github_user: githubUser } = payload;
  const command = parseCommand(messages, references);

  if (command.kind === 'help') {
    writeToken(res, HELP_TEXT);
    writeDone(res);
    return;
  }

  // Resolve AgentVerse JWT, re-exchanging via /auth/github if needed
  let jwt: string;
  try {
    jwt = await getAgentVerseToken(githubUser.login, githubUser.access_token);
  } catch (err) {
    writeError(res, `Authentication failed: ${(err as Error).message}. Ensure your GitHub account has a public email address.`);
    return;
  }

  // Show pricing estimate before submission (non-blocking; skip on error)
  const pricing = await fetchPricing(jwt);
  if (pricing) {
    writeToken(res, `📊 Estimated cost: **${pricing.estimatedCoins} coins**\n\n`);
  }

  writeToken(res, `⏳ Submitting task to AgentVerse…\n\n`);

  let taskId: string;
  try {
    taskId = await submitTask(jwt, { prompt: command.prompt });
  } catch (err) {
    const message = (err as Error).message;
    if (message.includes('401')) {
      evictToken(githubUser.login);
    }
    writeError(res, `Failed to submit task: ${message}`);
    return;
  }

  // Upload file context if Copilot provided any references
  if (command.fileContext) {
    try {
      await uploadContext(jwt, taskId, command.fileContext);
      writeToken(res, `📎 File context attached.\n\n`);
    } catch {
      writeToken(res, `⚠️ Could not attach file context — proceeding without it.\n\n`);
    }
  }

  writeToken(res, `🔍 Task queued (id: \`${taskId}\`). Waiting for an agent…\n\n`);

  const outcome = await pollUntilDone(
    jwt,
    taskId,
    (token) => writeToken(res, token),
    (status) => {
      if (status === 'RUNNING') {
        writeToken(res, `🤖 Agent is processing…\n\n`);
      }
    },
  );

  if (outcome === 'failed') {
    writeToken(res, `\n\n❌ Task failed. Check \`agentverse status ${taskId}\` for details.`);
  } else if (outcome === 'timeout') {
    writeToken(res, `\n\n⏱️ Task timed out — check status with: \`agentverse status ${taskId}\``);
  } else {
    writeToken(res, `\n\n✅ Task complete.`);
  }

  writeDone(res);
}
