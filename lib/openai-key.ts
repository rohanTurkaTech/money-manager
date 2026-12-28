import crypto from "crypto";
import mongoose from "mongoose";
import Workspace from "@/models/Workspace";

const SECRET_PREFIX = "sk_enc_v1:";

function getCipherKey(): Buffer {
  const raw =
    process.env.AMOUNT_ENCRYPTION_KEY ||
    process.env.JWT_SECRET ||
    process.env.CLERK_SECRET_KEY ||
    "money-manager-default-openai-secret-2026";
  return crypto.createHash("sha256").update(raw).digest();
}

export function encryptOpenAiKey(plainKey: string): string {
  const clean = plainKey.trim();
  if (!clean) return "";
  if (clean.startsWith(SECRET_PREFIX)) return clean;

  const key = getCipherKey();
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv("aes-256-ctr", key, iv);
  const encrypted = Buffer.concat([cipher.update(clean, "utf8"), cipher.final()]).toString("hex");
  const mac = crypto
    .createHmac("sha256", key)
    .update(`${iv.toString("hex")}:${encrypted}`)
    .digest("hex");

  return `${SECRET_PREFIX}${iv.toString("hex")}:${encrypted}:${mac}`;
}

export function decryptOpenAiKey(stored: unknown): string | null {
  if (typeof stored !== "string" || !stored.trim()) return null;
  if (!stored.startsWith(SECRET_PREFIX)) return stored.trim();

  try {
    const payload = stored.slice(SECRET_PREFIX.length);
    const [ivHex, cipherHex, macHex] = payload.split(":");
    if (!ivHex || !cipherHex || !macHex) return null;

    const key = getCipherKey();
    const expectedMac = crypto
      .createHmac("sha256", key)
      .update(`${ivHex}:${cipherHex}`)
      .digest("hex");

    if (expectedMac !== macHex) return null;

    const decipher = crypto.createDecipheriv("aes-256-ctr", key, Buffer.from(ivHex, "hex"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(cipherHex, "hex")),
      decipher.final(),
    ]).toString("utf8");

    return decrypted.trim() || null;
  } catch {
    return null;
  }
}

export function maskOpenAiKey(plainKey: string | null): string | null {
  if (!plainKey) return null;
  const clean = plainKey.trim();
  if (clean.length <= 10) return "sk-••••••••";
  return `${clean.slice(0, 7)}••••••••${clean.slice(-4)}`;
}

export async function resolveWorkspaceOpenAiKey(workspaceId?: string | null): Promise<{
  apiKey: string | null;
  source: "workspace" | "env" | "none";
}> {
  if (workspaceId && mongoose.Types.ObjectId.isValid(workspaceId)) {
    const ws = await Workspace.findById(workspaceId)
      .select("+openaiApiKeyEncrypted")
      .lean();
    const encrypted = (ws as { openaiApiKeyEncrypted?: string } | null)?.openaiApiKeyEncrypted;
    const decrypted = decryptOpenAiKey(encrypted);
    if (decrypted) {
      return { apiKey: decrypted, source: "workspace" };
    }
  }

  const envKey = process.env.OPENAI_API_KEY?.trim();
  if (envKey) {
    return { apiKey: envKey, source: "env" };
  }

  return { apiKey: null, source: "none" };
}
