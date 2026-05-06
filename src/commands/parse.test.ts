import { describe, it, expect } from 'vitest';
import { parseCommand } from './parse.js';
import type { CopilotMessage, CopilotReference } from '../types.js';

const userMsg = (content: string): CopilotMessage => ({ role: 'user', content });

describe('parseCommand', () => {
  it('returns help when no messages', () => {
    const result = parseCommand([]);
    expect(result.kind).toBe('help');
  });

  it('returns help when last user message is empty after stripping @nexvora', () => {
    const result = parseCommand([userMsg('@nexvora')]);
    expect(result.kind).toBe('help');
  });

  it('parses submit subcommand', () => {
    const result = parseCommand([userMsg('@nexvora submit refactor this function')]);
    expect(result.kind).toBe('submit');
    expect(result.prompt).toBe('refactor this function');
  });

  it('parses submit without @nexvora prefix', () => {
    const result = parseCommand([userMsg('submit fix the null pointer')]);
    expect(result.kind).toBe('submit');
    expect(result.prompt).toBe('fix the null pointer');
  });

  it('parses ask subcommand and prepends prefix', () => {
    const result = parseCommand([userMsg('@nexvora ask what does this do')]);
    expect(result.kind).toBe('ask');
    expect(result.prompt).toBe('Answer this question: what does this do');
  });

  it('treats unknown subcommand as submit with full message as prompt', () => {
    const result = parseCommand([userMsg('explain this pattern')]);
    expect(result.kind).toBe('submit');
    expect(result.prompt).toBe('explain this pattern');
  });

  it('subcommand matching is case-insensitive', () => {
    const result = parseCommand([userMsg('SUBMIT write unit tests')]);
    expect(result.kind).toBe('submit');
  });

  it('uses last user message when multiple messages present', () => {
    const messages: CopilotMessage[] = [
      userMsg('submit first'),
      { role: 'assistant', content: 'done' },
      userMsg('ask what is the complexity'),
    ];
    const result = parseCommand(messages);
    expect(result.kind).toBe('ask');
    expect(result.prompt).toContain('what is the complexity');
  });

  it('extracts file context from references', () => {
    const refs: CopilotReference[] = [
      {
        type: 'file',
        id: 'ref-1',
        data: {
          type: 'file',
          name: 'main.ts',
          content: 'const x = 1;',
          language: 'typescript',
        },
      },
    ];
    const result = parseCommand([userMsg('submit review this')], refs);
    expect(result.fileContext).toContain('main.ts');
    expect(result.fileContext).toContain('const x = 1;');
    expect(result.fileContext).toContain('typescript');
  });

  it('concatenates multiple file references', () => {
    const refs: CopilotReference[] = [
      {
        type: 'file',
        id: '1',
        data: { type: 'file', name: 'a.ts', content: 'fileA', language: 'ts' },
      },
      {
        type: 'file',
        id: '2',
        data: { type: 'file', name: 'b.ts', content: 'fileB', language: 'ts' },
      },
    ];
    const result = parseCommand([userMsg('submit review')], refs);
    expect(result.fileContext).toContain('a.ts');
    expect(result.fileContext).toContain('b.ts');
  });

  it('returns undefined fileContext when no file references', () => {
    const result = parseCommand([userMsg('submit hello')], []);
    expect(result.fileContext).toBeUndefined();
  });
});
