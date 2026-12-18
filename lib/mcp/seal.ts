/**
 * WEB-28: sealed values for the hosted connector. Everything the connector needs between requests (the registered client,
 * the sign-in in progress, the code, the tokens the AI app holds) travels inside the value itself, encrypted and signed with
 * AES-256-GCM under a key derived from SESSION_SECRET. So the site stores nothing: no database, no cache, no log.
 *
 * Each value has a kind and an expiry; a value sealed for one kind never opens as another (the kind is authenticated data).
 */
const enc = new TextEncoder();
const dec = new TextDecoder();

export type SealKind = "client" | "flow" | "code" | "access" | "refresh";

let cached: { secret: string; key: Promise<CryptoKey> } | null = null;

function secret(): string {
  const s = process.env.SESSION_SECRET ?? "";
  if (s.length < 16) throw new Error("not_configured");
  return s;
}

/** HKDF-SHA256 from SESSION_SECRET, with its own label, so connector values never open as site sessions or the reverse. */
function key(): Promise<CryptoKey> {
  const s = secret();
  if (cached?.secret === s) return cached.key;
  const k = (async () => {
    const base = await crypto.subtle.importKey("raw", enc.encode(s), "HKDF", false, ["deriveKey"]);
    return crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt: enc.encode("fantasy-survivors"), info: enc.encode("hosted-connector-v1") },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  })();
  cached = { secret: s, key: k };
  return k;
}

const b64 = (b: ArrayBuffer | Uint8Array) => Buffer.from(b instanceof Uint8Array ? b : new Uint8Array(b)).toString("base64url");
const unb64 = (s: string) => new Uint8Array(Buffer.from(s, "base64url"));

/** Seals `data` for `kind`, good for `ttlSeconds`. */
export async function seal(kind: SealKind, data: Record<string, unknown>, ttlSeconds: number, now = Date.now()): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = enc.encode(JSON.stringify({ ...data, exp: Math.floor(now / 1000) + ttlSeconds }));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(kind) }, await key(), body);
  return `fs1.${b64(iv)}.${b64(ct)}`;
}

/** Opens a value sealed for `kind`; null when it is not ours, was changed, is another kind, or has expired. */
export async function unseal<T extends Record<string, unknown>>(kind: SealKind, value: unknown, now = Date.now()): Promise<(T & { exp: number }) | null> {
  if (typeof value !== "string" || value.length > 8192) return null;
  const [v, iv, ct] = value.split(".");
  if (v !== "fs1" || !iv || !ct) return null;
  try {
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv), additionalData: enc.encode(kind) }, await key(), unb64(ct));
    const data = JSON.parse(dec.decode(pt)) as T & { exp: number };
    if (typeof data.exp !== "number" || data.exp * 1000 <= now) return null;
    return data;
  } catch {
    return null;
  }
}
