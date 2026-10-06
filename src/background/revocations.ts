/**
 * The signed list of revoked licence keys, checked (the background worker,
 * worker.ts). Pure but for Web Crypto: nothing here touches storage or the
 * network.
 */

const MAX_AGE_S = 30 * 24 * 60 * 60; // a list older than 30 days is not taken
const SKEW_S = 5 * 60; // nor one from more than 5 minutes in the future

/** base64url to bytes. */
export function b64urlToBytes(s: string): Uint8Array<ArrayBuffer> {
  let t = String(s).replace(/-/g, "+").replace(/_/g, "/");
  while (t.length % 4) t += "=";
  const bin = atob(t);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export interface RevocationList {
  iat: number;
  revoked: string[];
}

/** A fetched list, if it is genuine and newer than the last one seen:
    { iat, revoked } or null. The signature is over the payload text as
    sent (the base64url string), as with licence keys, against `publicKey`
    (the licences' own). */
export function checkList(
  json: unknown,
  nowMs: number,
  keptIat: unknown,
  publicKey: string,
): Promise<RevocationList | null> {
  const j = json as { payload?: unknown; sig?: unknown } | null;
  if (
    !j ||
    typeof j.payload !== "string" ||
    typeof j.sig !== "string" ||
    j.payload.length > 1000000
  )
    return Promise.resolve(null);
  const payload = j.payload;
  const sig = j.sig;
  return crypto.subtle
    .importKey("raw", b64urlToBytes(publicKey), { name: "Ed25519" }, false, [
      "verify",
    ])
    .then((key) =>
      crypto.subtle.verify(
        { name: "Ed25519" },
        key,
        b64urlToBytes(sig),
        new TextEncoder().encode(payload),
      ),
    )
    .then((ok) => {
      if (!ok) return null;
      const p = JSON.parse(
        new TextDecoder().decode(b64urlToBytes(payload)),
      ) as { typ?: unknown; iat?: unknown; revoked?: unknown } | null;
      const now = Math.floor(nowMs / 1000);
      if (!p || p.typ !== "tee-revocations") return null;
      if (typeof p.iat !== "number" || p.iat !== Math.floor(p.iat)) return null;
      if (p.iat > now + SKEW_S || now - p.iat > MAX_AGE_S) return null;
      if (typeof keptIat === "number" && keptIat > 0 && p.iat <= keptIat)
        return null;
      if (!Array.isArray(p.revoked)) return null;
      for (const r of p.revoked as unknown[])
        if (typeof r !== "string" || !/^[0-9a-f]{64}$/.test(r)) return null;
      return { iat: p.iat, revoked: (p.revoked as string[]).slice() };
    })
    .catch(() => null);
}

/** SHA-256 of a text, as lower-case hex. */
export function sha256Hex(text: string): Promise<string> {
  return crypto.subtle
    .digest("SHA-256", new TextEncoder().encode(text))
    .then((buf) => {
      const b = new Uint8Array(buf);
      let h = "";
      for (let i = 0; i < b.length; i++)
        h += (b[i]! < 16 ? "0" : "") + b[i]!.toString(16);
      return h;
    });
}
