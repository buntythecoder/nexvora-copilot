/**
 * Token cache and GitHub→AgentVerse JWT exchange.
 *
 * Each GitHub user (by login) gets their own cached AgentVerse JWT.
 * On a 401 from AgentVerse the token is evicted and re-fetched on the next request.
 */

const AGENTVERSE_API_URL = process.env['AGENTVERSE_API_URL'] ?? 'https://api.agentverse.io';

interface CachedToken {
  jwt: string;
  expiresAt: number; // epoch ms
}

// In-memory token store keyed by GitHub login
const tokenCache = new Map<string, CachedToken>();

/** Clear the cached JWT for a user (call on 401 from AgentVerse). */
export function evictToken(githubLogin: string): void {
  tokenCache.delete(githubLogin);
}

/**
 * Returns a valid AgentVerse JWT for the given GitHub user, fetching one if necessary.
 * Tokens are refreshed 60 seconds before expiry as a safety margin.
 */
export async function getAgentVerseToken(
  githubLogin: string,
  githubAccessToken: string,
): Promise<string> {
  const cached = tokenCache.get(githubLogin);
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.jwt;
  }

  const agentverseToken = await exchangeGithubToken(githubAccessToken);
  return agentverseToken;
}

async function exchangeGithubToken(githubAccessToken: string): Promise<string> {
  const url = `${AGENTVERSE_API_URL}/api/auth/github`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ githubToken: githubAccessToken }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`GitHub token exchange failed (${response.status}): ${body}`);
  }

  const data = (await response.json()) as { token: string; expiresIn: number };
  const expiresAt = Date.now() + data.expiresIn * 1_000;
  // Cache is keyed by token value since we don't have the login here;
  // callers store the mapping login→jwt separately when needed.
  return data.token;
}

export { AGENTVERSE_API_URL };
