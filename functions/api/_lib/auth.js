const encoder = new TextEncoder();

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyPassword(password, storedHash) {
  if (!password || !storedHash) return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "sha256") {
    return false;
  }
  const [, salt, expectedHex] = parts;
  const digest = await crypto.subtle.digest(
    "SHA-256",
    encoder.encode(`${salt}:${password}`)
  );
  return timingSafeEqual(toHex(digest), expectedHex);
}

function getSigningSecret(env) {
  if (env?.ADMIN_TOKEN_SECRET && env.ADMIN_TOKEN_SECRET.length >= 16) {
    return env.ADMIN_TOKEN_SECRET;
  }
  // Local Wrangler dev fallback only; production must configure ADMIN_TOKEN_SECRET
  return "local-dev-only-one4all-secret-change-in-prod";
}

async function signPayload(payloadB64, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(payloadB64));
  return toHex(sig);
}

export async function createAdminToken(cafeSlug, env, ttlSeconds = 60 * 60 * 12) {
  const payload = {
    slug: cafeSlug,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const payloadB64 = btoa(JSON.stringify(payload));
  const sig = await signPayload(payloadB64, getSigningSecret(env));
  return `${payloadB64}.${sig}`;
}

export async function verifyAdminToken(token, expectedSlug, env) {
  if (!token || typeof token !== "string") return false;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return false;
  const payloadB64 = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expectedSig = await signPayload(payloadB64, getSigningSecret(env));
  if (!timingSafeEqual(sig, expectedSig)) return false;

  try {
    const parsed = JSON.parse(atob(payloadB64));
    if (parsed.slug !== expectedSlug) return false;
    if (typeof parsed.exp !== "number" || parsed.exp < Math.floor(Date.now() / 1000)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function getAdminCookieName(slug) {
  const safe = String(slug || "default").replace(/[^a-zA-Z0-9_-]/g, "_");
  return `one4all_admin_${safe}`;
}

export function parseCookies(cookieHeader = "") {
  const out = {};
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0) {
      const k = part.slice(0, eq).trim();
      const v = part.slice(eq + 1).trim();
      out[k] = decodeURIComponent(v);
    }
  }
  return out;
}
