import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../lib/auth.js', () => ({
  getAgentVerseToken: vi.fn(),
  evictToken: vi.fn(),
  AGENTVERSE_API_URL: 'http://api.test',
}));

vi.mock('../lib/agentverse-client.js', () => ({
  submitTask: vi.fn(),
  uploadContext: vi.fn(),
  pollUntilDone: vi.fn(),
  fetchPricing: vi.fn(),
}));

import * as auth from '../lib/auth.js';
import * as client from '../lib/agentverse-client.js';
import { handleCopilotRequest } from './copilot-handler.js';
import type { Request, Response } from 'express';
import type { CopilotRequest } from '../types.js';

// ── mock helpers ──────────────────────────────────────────────────────────────

function mockRes() {
  const written: string[] = [];
  return {
    write: vi.fn((chunk: string) => { written.push(chunk); }),
    setHeader: vi.fn(),
    flushHeaders: vi.fn(),
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
    end: vi.fn(),
    written,
  } as unknown as Response & { written: string[] };
}

function makeReq(payload: Partial<CopilotRequest>): Request {
  const defaults: CopilotRequest = {
    copilot_thread_id: 'thread-1',
    messages: [{ role: 'user', content: 'submit hello world' }],
    references: [],
    agent: { login: 'nexvora' },
    github_user: {
      login: 'octocat',
      id: 1,
      avatar_url: 'https://github.com/octocat.png',
      access_token: 'ghu_test',
    },
  };
  return {
    body: JSON.stringify({ ...defaults, ...payload }),
    headers: {},
  } as unknown as Request;
}

// ── tests ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('handleCopilotRequest', () => {
  it('returns help text when no prompt is given', async () => {
    const req = makeReq({ messages: [{ role: 'user', content: '@nexvora' }] });
    const res = mockRes();

    await handleCopilotRequest(req, res);

    const output = res.written.join('');
    expect(output).toContain('AgentVerse');
    expect(output).toContain('[DONE]');
    expect(client.submitTask).not.toHaveBeenCalled();
  });

  it('returns error when auth fails', async () => {
    vi.mocked(auth.getAgentVerseToken).mockRejectedValueOnce(new Error('GitHub token exchange failed (401)'));

    const req = makeReq({});
    const res = mockRes();

    await handleCopilotRequest(req, res);

    const output = res.written.join('');
    expect(output).toContain('Authentication failed');
    expect(output).toContain('[DONE]');
    expect(client.submitTask).not.toHaveBeenCalled();
  });

  it('submits task and streams completed result', async () => {
    vi.mocked(auth.getAgentVerseToken).mockResolvedValueOnce('jwt-token');
    vi.mocked(client.fetchPricing).mockResolvedValueOnce({ estimatedCoins: 5, modelId: 'default' });
    vi.mocked(client.submitTask).mockResolvedValueOnce('task-abc');
    vi.mocked(client.pollUntilDone).mockImplementationOnce(async (_jwt, _id, onToken) => {
      onToken('Hello ');
      onToken('world ');
      return 'completed';
    });

    const req = makeReq({});
    const res = mockRes();
    const promise = handleCopilotRequest(req, res);
    await vi.runAllTimersAsync();
    await promise;

    expect(client.submitTask).toHaveBeenCalledWith('jwt-token', { prompt: 'hello world' });
    const output = res.written.join('');
    expect(output).toContain('Hello');
    expect(output).toContain('world');
    expect(output).toContain('Task complete');
    expect(output).toContain('[DONE]');
  });

  it('shows pricing estimate before submitting', async () => {
    vi.mocked(auth.getAgentVerseToken).mockResolvedValueOnce('jwt');
    vi.mocked(client.fetchPricing).mockResolvedValueOnce({ estimatedCoins: 10, modelId: 'gpt-4o' });
    vi.mocked(client.submitTask).mockResolvedValueOnce('task-price');
    vi.mocked(client.pollUntilDone).mockResolvedValueOnce('completed');

    const req = makeReq({});
    const res = mockRes();
    const promise = handleCopilotRequest(req, res);
    await vi.runAllTimersAsync();
    await promise;

    const output = res.written.join('');
    expect(output).toContain('10 coins');
  });

  it('streams task failure message', async () => {
    vi.mocked(auth.getAgentVerseToken).mockResolvedValueOnce('jwt');
    vi.mocked(client.fetchPricing).mockResolvedValueOnce(null);
    vi.mocked(client.submitTask).mockResolvedValueOnce('task-fail');
    vi.mocked(client.pollUntilDone).mockResolvedValueOnce('failed');

    const req = makeReq({});
    const res = mockRes();
    const promise = handleCopilotRequest(req, res);
    await vi.runAllTimersAsync();
    await promise;

    const output = res.written.join('');
    expect(output).toContain('Task failed');
  });

  it('streams timeout message with task id hint', async () => {
    vi.mocked(auth.getAgentVerseToken).mockResolvedValueOnce('jwt');
    vi.mocked(client.fetchPricing).mockResolvedValueOnce(null);
    vi.mocked(client.submitTask).mockResolvedValueOnce('task-timeout');
    vi.mocked(client.pollUntilDone).mockResolvedValueOnce('timeout');

    const req = makeReq({});
    const res = mockRes();
    const promise = handleCopilotRequest(req, res);
    await vi.runAllTimersAsync();
    await promise;

    const output = res.written.join('');
    expect(output).toContain('task-timeout');
    expect(output).toContain('agentverse status');
  });

  it('uploads file context when references are present', async () => {
    vi.mocked(auth.getAgentVerseToken).mockResolvedValueOnce('jwt');
    vi.mocked(client.fetchPricing).mockResolvedValueOnce(null);
    vi.mocked(client.submitTask).mockResolvedValueOnce('task-ctx');
    vi.mocked(client.uploadContext).mockResolvedValueOnce();
    vi.mocked(client.pollUntilDone).mockResolvedValueOnce('completed');

    const req = makeReq({
      references: [
        {
          type: 'file',
          id: 'r1',
          data: { type: 'file', name: 'app.ts', content: 'export {}', language: 'ts' },
        },
      ],
    });
    const res = mockRes();
    const promise = handleCopilotRequest(req, res);
    await vi.runAllTimersAsync();
    await promise;

    expect(client.uploadContext).toHaveBeenCalledWith('jwt', 'task-ctx', expect.stringContaining('app.ts'));
  });

  it('evicts cached token and writes error on 401 from submitTask', async () => {
    vi.mocked(auth.getAgentVerseToken).mockResolvedValueOnce('jwt');
    vi.mocked(client.fetchPricing).mockResolvedValueOnce(null);
    vi.mocked(client.submitTask).mockRejectedValueOnce(new Error('Task submission failed (401): Unauthorized'));

    const req = makeReq({});
    const res = mockRes();

    await handleCopilotRequest(req, res);

    expect(auth.evictToken).toHaveBeenCalledWith('octocat');
    const output = res.written.join('');
    expect(output).toContain('Failed to submit task');
  });

  it('returns 400 on unparseable body', async () => {
    const req = { body: '{bad json', headers: {} } as unknown as Request;
    const res = mockRes();

    await handleCopilotRequest(req, res);

    const output = res.written.join('');
    expect(output).toContain('parse');
    expect(output).toContain('[DONE]');
  });
});
