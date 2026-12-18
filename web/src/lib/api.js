const API_BASE = (import.meta.env?.VITE_API_URL || 'http://localhost:8080').replace(/\/+$/, '');

const responseCache = new Map();
const inFlightCompiles = new Map();
const summaryCache = new Map();
const inFlightSummaries = new Map();
const MAX_CLIENT_CACHE = 80;

function cacheKey(code, lang, optLevel) {
  return `${lang}:${optLevel}:${code}`;
}

function setBoundedCache(map, key, value) {
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= MAX_CLIENT_CACHE) {
    const oldest = map.keys().next().value;
    map.delete(oldest);
  }
  map.set(key, value);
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

  if (inFlightCompiles.has(key)) {
    return inFlightCompiles.get(key);
  }

  const promise = (async () => {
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
        if (res.status === 429) {
          const body = await res.json().catch(() => ({}));
          return {
            ok: false,
            errorCode: 'RATE_LIMITED',
            errors:
              body.errors ||
              'You compiled many times quickly. Wait a few seconds before trying again.'
          };
        }
        if (res.status === 503) {
          const body = await res.json().catch(() => ({}));
          return {
            ok: false,
            errorCode: 'BUSY',
            errors:
              body.errors ||
              'Compiler server is busy helping other users right now. Please try again in a few seconds.'
          };
        }
        if (!res.ok) {
          throw new Error(`API returned status ${res.status}`);
        }
        const data = await res.json();
        if (data.ok) {
          setBoundedCache(responseCache, key, data);
        }
        return data;
      } catch (err) {
        lastErr = err;
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 1200));
        }
      }
    }

    if (lastErr?.name === 'AbortError') {
      throw new Error('The compiler request took too long to respond (timeout). Check your connection and retry.');
    }
    throw new Error('Cannot reach the compiler server right now (offline or starting up). Please retry.');
  })();

  inFlightCompiles.set(key, promise);
  try {
    return await promise;
  } finally {
    inFlightCompiles.delete(key);
  }
}

export async function compileSummary({ code, lang }) {
  const key = `${lang}:${code}`;
  if (summaryCache.has(key)) {
    return summaryCache.get(key);
  }

  if (inFlightSummaries.has(key)) {
    return inFlightSummaries.get(key);
  }

  const promise = (async () => {
    const reqInit = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, lang })
    };

    try {
      const res = await fetchWithTimeout(`${API_BASE}/api/summary`, reqInit);
      if (res.ok) {
        const data = await res.json();
        if (data.ok && data.counts) {
          setBoundedCache(summaryCache, key, data);
        }
        return data;
      }
    } catch {
      // Fall back to /api/compile per level below if summary route fails transiently
    }

    const levels = ['O0', 'O1', 'O2', 'O3', 'Os'];
    const entries = await Promise.all(
      levels.map(async (level) => {
        const data = await compileSource({ code, lang, optLevel: level });
        return [level, data.ok ? data.stats?.asmInstructions ?? 0 : null, data.errors];
      })
    );
    const failed = entries.find(([, count]) => count === null);
    if (failed) {
      return { ok: false, errors: failed[2] || 'Compilation failed.' };
    }
    const counts = Object.fromEntries(entries.map(([lvl, cnt]) => [lvl, cnt]));
    const fallbackData = { ok: true, counts, errors: '' };
    setBoundedCache(summaryCache, key, fallbackData);
    return fallbackData;
  })();

  inFlightSummaries.set(key, promise);
  try {
    return await promise;
  } finally {
    inFlightSummaries.delete(key);
  }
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
