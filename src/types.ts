/**
 * GitHub Copilot Extensions API types.
 *
 * Reference: https://docs.github.com/en/copilot/building-copilot-extensions
 */

export interface CopilotMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface CopilotReference {
  type: 'file';
  id: string;
  data: {
    type: string;
    name: string;
    content: string;
    language?: string;
  };
}

export interface CopilotRequest {
  copilot_thread_id: string;
  messages: CopilotMessage[];
  references?: CopilotReference[];
  agent: {
    login: string;
  };
  github_user: {
    login: string;
    id: number;
    name?: string;
    email?: string;
    avatar_url: string;
    access_token: string;
  };
}

/** Parsed command intent extracted from the last user message. */
export interface ParsedCommand {
  kind: 'submit' | 'ask' | 'help' | 'unknown';
  prompt: string;
  fileContext?: string;
}

/** SSE event types used in GitHub Copilot streaming responses. */
export type SseEventType = 'copilot_confirmation' | 'copilot_errors' | 'message' | 'done';

export interface SseEvent {
  event: SseEventType;
  data: string;
}
