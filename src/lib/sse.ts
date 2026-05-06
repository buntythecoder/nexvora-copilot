import type { Response } from 'express';
import type { SseEvent } from '../types.js';

/** Write a single SSE event to the Express response. */
export function writeSseEvent(res: Response, event: SseEvent): void {
  res.write(`event: ${event.event}\n`);
  res.write(`data: ${event.data}\n\n`);
}

/** Emit a partial text token as a Copilot message delta. */
export function writeToken(res: Response, token: string): void {
  const payload = JSON.stringify({
    choices: [{ delta: { role: 'assistant', content: token } }],
  });
  writeSseEvent(res, { event: 'message', data: payload });
}

/** Emit the final [DONE] event to close the SSE stream. */
export function writeDone(res: Response): void {
  writeSseEvent(res, { event: 'done', data: '[DONE]' });
}

/** Emit a user-visible error message followed by [DONE]. */
export function writeError(res: Response, message: string): void {
  writeToken(res, `\n\n⚠️ ${message}`);
  writeDone(res);
}

/** Set SSE-appropriate response headers. */
export function setSseHeaders(res: Response): void {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
}
