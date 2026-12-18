const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8080').replace(/\/+$/, '');

const responseCache = new Map();
const MAX_CLIENT_CACHE = 80;

function cacheKey(code, lang, optLevel) {
  return `${lang}:${optLevel}:${code}`;
}

function setCache(key, value) {
  if (responseCache.has(key)) {
    responseCache.delete(key);
  } else if (responseCache.size >= MAX_CLIENT_CACHE) {
    const oldest = responseCache.keys().next().value;
    responseCache.delete(oldest);
  }
  responseCache.set(key, value);
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 20000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchHealth() {
  const res = await fetchWithTimeout(`${API_BASE}/health`, {}, 8000);
  if (!res.ok) throw new Error(`Health check failed (${res.status})`);
  return res.json();
}

export async function compileSource({ code, lang, optLevel }) {
  const key = cacheKey(code, lang, optLevel);
  if (responseCache.has(key)) {
    return responseCache.get(key);
  }

  const payload = JSON.stringify({ code, lang, optLevel });
  const reqInit = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: payload
  };

  let lastErr;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetchWithTimeout(`${API_BASE}/api/compile`, reqInit);
      if (!res.ok) {
        throw new Error(`API returned status ${res.status}`);
      }
      const data = await res.json();
      if (data.ok) {
        setCache(key, data);
      }
      return data;
    } catch (err) {
      lastErr = err;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 1200));
      }
    }
  }

  throw lastErr || new Error('Failed to reach compiler API.');
}

export function parseGccErrorLocation(errorText) {
  if (!errorText) return null;
  const match = errorText.match(/main\.(?:c|cpp):(\d+):(?:(\d+):)?\s*(?:fatal\s+)?error:/i)
    || errorText.match(/main\.(?:c|cpp):(\d+):(?:(\d+):)?/);
  if (!match) return null;
  return {
    line: Number(match[1]),
    column: match[2] ? Number(match[2]) : 1
  };
}
