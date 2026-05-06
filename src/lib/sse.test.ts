import { describe, it, expect, vi } from 'vitest';
import { writeToken, writeDone, writeError, setSseHeaders } from './sse.js';
import type { Response } from 'express';

function mockRes() {
  const written: string[] = [];
  const headers: Record<string, string> = {};
  return {
    write: vi.fn((chunk: string) => { written.push(chunk); }),
    setHeader: vi.fn((name: string, value: string) => { headers[name] = value; }),
    flushHeaders: vi.fn(),
    written,
    headers,
  } as unknown as Response & { written: string[]; headers: Record<string, string> };
}

describe('writeToken', () => {
  it('writes a message SSE event with the token', () => {
    const res = mockRes();
    writeToken(res, 'hello ');
    const output = (res as unknown as { written: string[] }).written.join('');
    expect(output).toContain('event: message');
    expect(output).toContain('hello ');
  });
});

describe('writeDone', () => {
  it('writes a done SSE event with [DONE]', () => {
    const res = mockRes();
    writeDone(res);
    const output = (res as unknown as { written: string[] }).written.join('');
    expect(output).toContain('event: done');
    expect(output).toContain('[DONE]');
  });
});

describe('writeError', () => {
  it('writes error token then done', () => {
    const res = mockRes();
    writeError(res, 'something went wrong');
    const output = (res as unknown as { written: string[] }).written.join('');
    expect(output).toContain('something went wrong');
    expect(output).toContain('[DONE]');
  });
});

describe('setSseHeaders', () => {
  it('sets Content-Type to text/event-stream', () => {
    const res = mockRes();
    setSseHeaders(res);
    const headers = (res as unknown as { headers: Record<string, string> }).headers;
    expect(headers['Content-Type']).toBe('text/event-stream');
    expect(headers['Cache-Control']).toBe('no-cache');
  });
});
