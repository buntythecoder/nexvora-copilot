import type { CopilotMessage, CopilotReference, ParsedCommand } from '../types.js';

/**
 * Parse the last user message and any attached file references into a command intent.
 *
 * Supported syntax (case-insensitive subcommand):
 *   @nexvora submit <prompt>
 *   @nexvora ask <question>
 *   @nexvora            → help
 *
 * Anything else is returned as 'unknown'.
 */
export function parseCommand(
  messages: CopilotMessage[],
  references: CopilotReference[] = [],
): ParsedCommand {
  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
  if (!lastUser) {
    return { kind: 'help', prompt: '' };
  }

  // Strip leading @nexvora mention if present (Copilot may or may not strip it)
  const raw = lastUser.content.replace(/^@nexvora\s*/i, '').trim();

  if (!raw) {
    return { kind: 'help', prompt: '' };
  }

  const [subcommand, ...rest] = raw.split(/\s+/);
  const prompt = rest.join(' ');

  const fileContext = extractFileContext(references);

  switch (subcommand.toLowerCase()) {
    case 'submit':
      return { kind: 'submit', prompt, fileContext };
    case 'ask':
      return { kind: 'ask', prompt: `Answer this question: ${prompt}`, fileContext };
    default:
      // No subcommand — treat entire message as a submit prompt
      return { kind: 'submit', prompt: raw, fileContext };
  }
}

/** Concatenate all file reference contents into a single context string. */
function extractFileContext(references: CopilotReference[]): string | undefined {
  const fileRefs = references.filter((r) => r.type === 'file');
  if (fileRefs.length === 0) return undefined;

  return fileRefs
    .map((r) => `### ${r.data.name}\n\`\`\`${r.data.language ?? ''}\n${r.data.content}\n\`\`\``)
    .join('\n\n');
}
