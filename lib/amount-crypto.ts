import crypto from "crypto";

const PREFIX = "enc_v1:";

function getSecretKey(): Buffer {
  const raw =
    process.env.AMOUNT_ENCRYPTION_KEY ||
    process.env.JWT_SECRET ||
    process.env.CLERK_SECRET_KEY ||
    "money-manager-default-amount-secret-key-2026";
  return crypto.createHash("sha256").update(raw).digest();
}

export function computeAmountHash(amount: number): string {
  const normalized = Number(amount).toFixed(2);
  const mac = crypto
    .createHmac("sha256", getSecretKey())
    .update(`mm-amount:${normalized}`)
    .digest("hex");
  return `sha256:${mac}`;
}

export function encryptAmount(value: unknown): string {
  if (typeof value === "string" && value.startsWith(PREFIX)) {
    return value;
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return value as string;
  }

  const normalized = num.toFixed(2);
  const key = getSecretKey();
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv("aes-256-ctr", key, iv);
  const encrypted = Buffer.concat([cipher.update(normalized, "utf8"), cipher.final()]).toString("hex");
  const mac = crypto
    .createHmac("sha256", key)
    .update(`${iv.toString("hex")}:${encrypted}`)
    .digest("hex");

  return `${PREFIX}${iv.toString("hex")}:${encrypted}:${mac}`;
}

export function decryptAmount(stored: unknown): number {
  if (typeof stored === "number") {
    return Number.isFinite(stored) ? stored : 0;
  }
  if (typeof stored !== "string") {
    return 0;
  }
  if (!stored.startsWith(PREFIX)) {
    const parsed = Number(stored);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  try {
    const payload = stored.slice(PREFIX.length);
    const [ivHex, cipherHex, macHex] = payload.split(":");
    if (!ivHex || !cipherHex || !macHex) return 0;

    const key = getSecretKey();
    const expectedMac = crypto
      .createHmac("sha256", key)
      .update(`${ivHex}:${cipherHex}`)
      .digest("hex");

    if (expectedMac !== macHex) {
      console.error("Amount integrity hash mismatch detected!");
      return 0;
    }

    const decipher = crypto.createDecipheriv("aes-256-ctr", key, Buffer.from(ivHex, "hex"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(cipherHex, "hex")),
      decipher.final(),
    ]).toString("utf8");

    const num = Number(decrypted);
    return Number.isFinite(num) ? num : 0;
  } catch {
    return 0;
  }
}

export function isHashedAmount(stored: unknown): boolean {
  return typeof stored === "string" && stored.startsWith(PREFIX);
}
