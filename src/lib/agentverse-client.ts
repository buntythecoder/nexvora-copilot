import { AGENTVERSE_API_URL } from './auth.js';

export interface TaskSubmitRequest {
  prompt: string;
  modelPreference?: string;
}

export interface TaskResponse {
  taskId: string;
  status: 'PENDING' | 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';
  result?: string;
  errorMessage?: string;
  costCoins?: number;
}

export interface PricingResponse {
  estimatedCoins: number;
  modelId: string;
}

const POLL_INTERVAL_MS = 2_000;
const TIMEOUT_MS = 5 * 60 * 1_000;
const MAX_RETRIES = 3;
const BASE_BACKOFF_MS = 500;

function authHeaders(jwt: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${jwt}`,
  };
}

async function fetchWithRetry(url: string, init: RequestInit, attempt = 0): Promise<Response> {
  try {
    const res = await fetch(url, init);
    if (res.status >= 500 && attempt < MAX_RETRIES) {
      await sleep(BASE_BACKOFF_MS * Math.pow(2, attempt));
      return fetchWithRetry(url, init, attempt + 1);
    }
    return res;
  } catch (err) {
    if (attempt < MAX_RETRIES) {
      await sleep(BASE_BACKOFF_MS * Math.pow(2, attempt));
      return fetchWithRetry(url, init, attempt + 1);
    }
    throw err;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Submit a new task to AgentVerse. */
export async function submitTask(jwt: string, request: TaskSubmitRequest): Promise<string> {
  const res = await fetchWithRetry(`${AGENTVERSE_API_URL}/api/tasks`, {
    method: 'POST',
    headers: authHeaders(jwt),
    body: JSON.stringify(request),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Task submission failed (${res.status}): ${body}`);
  }

  const data = (await res.json()) as TaskResponse;
  return data.taskId;
}

/** Upload text context to an existing task. */
export async function uploadContext(jwt: string, taskId: string, content: string): Promise<void> {
  const res = await fetchWithRetry(`${AGENTVERSE_API_URL}/api/tasks/${taskId}/context`, {
    method: 'POST',
    headers: authHeaders(jwt),
    body: JSON.stringify({ content }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Context upload failed (${res.status}): ${body}`);
  }
}

/** Poll GET /tasks/{id} until COMPLETED or FAILED, or until timeout. */
export async function pollUntilDone(
  jwt: string,
  taskId: string,
  onToken: (token: string) => void,
  onStatus: (status: string) => void,
): Promise<'completed' | 'failed' | 'timeout'> {
  const deadline = Date.now() + TIMEOUT_MS;
  let lastStatus = '';

  while (Date.now() < deadline) {
    const res = await fetchWithRetry(`${AGENTVERSE_API_URL}/api/tasks/${taskId}`, {
      method: 'GET',
      headers: authHeaders(jwt),
    });

    if (!res.ok) {
      throw new Error(`Failed to poll task (${res.status})`);
    }

    const task = (await res.json()) as TaskResponse;

    if (task.status !== lastStatus) {
      lastStatus = task.status;
      onStatus(task.status);
    }

    if (task.status === 'COMPLETED') {
      const result = task.result ?? '';
      for (const token of result.split(' ')) {
        onToken(token + ' ');
      }
      return 'completed';
    }

    if (task.status === 'FAILED') {
      return 'failed';
    }

    await sleep(POLL_INTERVAL_MS);
  }

  return 'timeout';
}

/** Fetch estimated cost for a prompt. Returns null on any error (non-critical). */
export async function fetchPricing(
  jwt: string,
  modelPreference?: string,
): Promise<PricingResponse | null> {
  try {
    const url = modelPreference
      ? `${AGENTVERSE_API_URL}/api/tasks/pricing?model=${encodeURIComponent(modelPreference)}`
      : `${AGENTVERSE_API_URL}/api/tasks/pricing`;

    const res = await fetch(url, { headers: authHeaders(jwt) });
    if (!res.ok) return null;
    return (await res.json()) as PricingResponse;
  } catch {
    return null;
  }
}
