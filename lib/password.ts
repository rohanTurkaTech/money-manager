import bcrypt from "bcryptjs";

const ITERATIONS = 100_000;
const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - (normalized.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function derivePbkdf2Fallback(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const saltBlock = new Uint8Array(salt.length + 4);
  saltBlock.set(salt);
  saltBlock[salt.length + 3] = 1;
  let u = new Uint8Array(await crypto.subtle.sign("HMAC", key, saltBlock));
  const out = new Uint8Array(u);
  for (let i = 1; i < iterations; i++) {
    u = new Uint8Array(await crypto.subtle.sign("HMAC", key, u));
    for (let j = 0; j < out.length; j++) out[j] ^= u[j];
  }
  return out;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS },
    key,
    256
  );
  return `pbkdf2$${ITERATIONS}$${toBase64Url(salt)}$${toBase64Url(new Uint8Array(bits))}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (/^\$2[ab]\$/.test(stored)) return bcrypt.compare(password, stored);
  const [scheme, rounds, saltText, digestText] = stored.split("$");
  if (scheme !== "pbkdf2" || !/^\d+$/.test(rounds || "") || !saltText || !digestText) return false;
  const iterations = Number(rounds);
  if (iterations < 1 || iterations > 1_000_000) return false;
  const salt = new Uint8Array(fromBase64Url(saltText));
  let actual: Uint8Array;
  if (iterations <= 100_000) {
    const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt: salt.buffer, iterations },
      key,
      256
    );
    actual = new Uint8Array(bits);
  } else {
    actual = await derivePbkdf2Fallback(password, salt, iterations);
  }
  const expected = fromBase64Url(digestText);
  if (actual.length !== expected.length) return false;
  let mismatch = 0;
  for (let i = 0; i < actual.length; i++) mismatch |= actual[i] ^ expected[i];
  return mismatch === 0;
}

export function isLegacyBcryptHash(stored: string): boolean {
  return /^\$2[ab]\$/.test(stored) || /^pbkdf2\$(1[0-9]{5}|[2-9]\d{5,})\$/.test(stored);
}
