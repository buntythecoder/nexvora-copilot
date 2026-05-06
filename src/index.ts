import express from 'express';
import { Webhooks } from '@octokit/webhooks';
import { handleCopilotRequest } from './handlers/copilot-handler.js';

const PORT = parseInt(process.env['PORT'] ?? '3000', 10);
const WEBHOOK_SECRET = process.env['GITHUB_WEBHOOK_SECRET'] ?? '';

const app = express();

// Buffer the raw body so we can verify the GitHub webhook signature
app.use('/agent', express.raw({ type: 'application/json', limit: '1mb' }));

const webhooks = new Webhooks({ secret: WEBHOOK_SECRET });

/**
 * POST /agent — receives GitHub Copilot Chat messages.
 *
 * GitHub sends a signed POST with the conversation payload.
 * We verify the signature then stream the AgentVerse result back as SSE.
 */
app.post('/agent', async (req, res) => {
  // Verify GitHub webhook signature when a secret is configured
  if (WEBHOOK_SECRET) {
    const signature = req.headers['x-hub-signature-256'] as string | undefined;
    const body = req.body as Buffer;

    const valid = await webhooks.verify(body.toString(), signature ?? '');
    if (!valid) {
      res.status(401).json({ error: 'Invalid webhook signature' });
      return;
    }
  }

  // Convert Buffer to string for JSON parsing in the handler
  req.body = (req.body as Buffer).toString('utf8');

  await handleCopilotRequest(req, res);
});

/** Health check */
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', version: '0.1.0' });
});

app.listen(PORT, () => {
  console.log(`nexvora-copilot extension listening on :${PORT}`);
});

export { app };
