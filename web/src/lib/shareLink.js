const MAX_CODE_BYTES = 50 * 1024;
const HASH_PREFIX = '#share=';

function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function compressUtf8(text) {
  const rawBytes = new TextEncoder().encode(text);
  if (typeof CompressionStream === 'undefined') {
    return { kind: 'u', bytes: rawBytes };
  }
  try {
    const cs = new CompressionStream('deflate');
    const writer = cs.writable.getWriter();
    await writer.write(rawBytes);
    await writer.close();
    const outBuf = await new Response(cs.readable).arrayBuffer();
    const compressed = new Uint8Array(outBuf);
    if (compressed.length < rawBytes.length) {
      return { kind: 'z', bytes: compressed };
    }
  } catch {
    // Fallback to raw UTF-8
  }
  return { kind: 'u', bytes: rawBytes };
}

async function decompressUtf8(kind, bytes) {
  if (kind === 'z' && typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('deflate');
    const writer = ds.writable.getWriter();
    await writer.write(bytes);
    await writer.close();
    const outBuf = await new Response(ds.readable).arrayBuffer();
    return new TextDecoder().decode(outBuf);
  }
  return new TextDecoder().decode(bytes);
}

export async function encodeShareHash(state) {
  const code = typeof state?.code === 'string' ? state.code : '';
  const codeBytes = new TextEncoder().encode(code).length;
  if (codeBytes > MAX_CODE_BYTES) {
    throw new Error('Code exceeds the 50KB share link limit.');
  }

  const payload = JSON.stringify({
    v: 1,
    code,
    lang: state.lang === 'cpp' ? 'cpp' : 'c',
    optLevel: ['O0', 'O1', 'O2', 'O3', 'Os'].includes(state.optLevel) ? state.optLevel : 'O0',
    activeTab: typeof state.activeTab === 'string' ? state.activeTab : 'watch',
    activeStageId: typeof state.activeStageId === 'string' ? state.activeStageId : 'assembly',
    beginnerMode: state.beginnerMode !== false
  });

  const { kind, bytes } = await compressUtf8(payload);
  return `${HASH_PREFIX}${kind}.${bytesToBase64Url(bytes)}`;
}

export async function decodeShareHash(hashString) {
  if (!hashString || typeof hashString !== 'string' || !hashString.startsWith(HASH_PREFIX)) {
    return null;
  }
  const token = hashString.slice(HASH_PREFIX.length);
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;

  const kind = token.slice(0, dotIdx);
  const b64 = token.slice(dotIdx + 1);
  if (kind !== 'z' && kind !== 'u') return null;

  try {
    const bytes = base64UrlToBytes(b64);
    const jsonText = await decompressUtf8(kind, bytes);
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed.code !== 'string') return null;
    if (new TextEncoder().encode(parsed.code).length > MAX_CODE_BYTES) return null;
    return {
      code: parsed.code,
      lang: parsed.lang === 'cpp' ? 'cpp' : 'c',
      optLevel: ['O0', 'O1', 'O2', 'O3', 'Os'].includes(parsed.optLevel) ? parsed.optLevel : 'O0',
      activeTab: ['watch', 'graph', 'compare', 'passes'].includes(parsed.activeTab)
        ? parsed.activeTab
        : 'watch',
      activeStageId: typeof parsed.activeStageId === 'string' ? parsed.activeStageId : 'assembly',
      beginnerMode: parsed.beginnerMode !== false
    };
  } catch {
    return null;
  }
}
