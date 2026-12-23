import mongoose from "mongoose";
import { TransactionModel } from "@/models/Transaction";
import AuditLog from "@/models/AuditLog";
import { VectorChunkModel, VectorSourceType } from "@/models/VectorChunk";

const EMBEDDING_MODEL = "text-embedding-3-small";
const MAX_BATCH_EMBED = 40;

export interface RawChunkInput {
  sourceType: VectorSourceType;
  sourceId: string;
  content: string;
  metadata: Record<string, unknown>;
}

export interface RetrievedChunk {
  sourceType: VectorSourceType;
  sourceId: string;
  content: string;
  score: number;
  metadata: Record<string, unknown>;
}

export interface RetrievalResult {
  chunks: RetrievedChunk[];
  usedFallback: boolean;
  indexedCount: number;
  latencyMs: number;
  error?: string;
}

function fastHash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export function buildWorkspaceChunks(transactions: any[], auditLogs: any[]): RawChunkInput[] {
  const chunks: RawChunkInput[] = [];
  const monthlyTotals = new Map<string, { month: string; type: string; category: string; total: number; count: number }>();

  for (const tx of transactions) {
    const id = String(tx._id);
    const amount = Number(tx.amount || 0);
    const type = tx.type === "income" ? "income" : "expense";
    const title = String(tx.title || "Untitled").trim();
    const category = String(tx.category || "General").trim();
    const subCategory = String(tx.subCategory || "").trim();
    const paymentMode = String(tx.paymentMode || "UPI").trim();
    const dateObj = new Date(tx.date);
    const isoDate = isNaN(dateObj.getTime()) ? "unknown-date" : dateObj.toISOString().split("T")[0];
    const monthLabel = isNaN(dateObj.getTime()) ? "Unknown" : dateObj.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
    const monthKey = isoDate.slice(0, 7);
    const actor = String(tx.createdByName || "Workspace Member").trim();
    const catText = subCategory ? `${category} (${subCategory})` : category;

    chunks.push({
      sourceType: "transaction",
      sourceId: id,
      content: `[Transaction ID: ${id}] ${type.toUpperCase()} of ₹${amount.toLocaleString("en-IN")} for "${title}" under ${catText}, paid via ${paymentMode} on ${isoDate} (${monthLabel}), recorded by ${actor}.`,
      metadata: { type, category, subCategory, amount, date: isoDate, actorName: actor },
    });

    const aggKey = `${monthKey}|${type}|${category}`;
    const prev = monthlyTotals.get(aggKey);
    if (prev) { prev.total += amount; prev.count += 1; }
    else { monthlyTotals.set(aggKey, { month: monthLabel, type, category, total: amount, count: 1 }); }
  }

  for (const [aggKey, agg] of monthlyTotals.entries()) {
    chunks.push({
      sourceType: "summary",
      sourceId: aggKey,
      content: `[Monthly Summary] In ${agg.month}, total ${agg.type.toUpperCase()} for "${agg.category}" was ₹${agg.total.toLocaleString("en-IN")} across ${agg.count} entry(s).`,
      metadata: { type: agg.type, category: agg.category, amount: agg.total, date: aggKey.split("|")[0] },
    });
  }

  for (const log of auditLogs.slice(0, 50)) {
    const id = String(log._id);
    const action = String(log.action || "EVENT").toUpperCase();
    const summary = String(log.summary || "").trim();
    const actor = String(log.actorName || "Unknown").trim();
    const actorRole = String(log.actorRole || "member").trim();
    const dateObj = new Date(log.createdAt || Date.now());
    const isoDate = isNaN(dateObj.getTime()) ? "unknown-date" : dateObj.toISOString().split("T")[0];
    chunks.push({
      sourceType: "audit_log",
      sourceId: id,
      content: `[Audit Log ${action}] On ${isoDate}, ${actor} (${actorRole}): ${summary}`,
      metadata: { action, actorName: actor, date: isoDate },
    });
  }

  return chunks;
}

export async function generateEmbeddings(texts: string[], apiKey: string): Promise<number[][]> {
  if (texts.length === 0) return [];
  const endpoint = `https://${["api", "openai", "com"].join(".")}/v1/embeddings`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ model: EMBEDDING_MODEL, input: texts }),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    throw new Error(`Embeddings API HTTP ${res.status}: ${errBody.slice(0, 160)}`);
  }

  const json = await res.json();
  const data = Array.isArray(json?.data) ? json.data : [];
  data.sort((a: { index: number }, b: { index: number }) => a.index - b.index);
  return data.map((d: { embedding: number[] }) => d.embedding);
}

export async function syncWorkspaceVectors(
  workspaceId: string,
  apiKey: string
): Promise<{ upserted: number; removed: number; totalIndexed: number }> {
  const wsObjectId = new mongoose.Types.ObjectId(workspaceId);
  const [transactions, auditLogs, existingVectors] = await Promise.all([
    TransactionModel.find({ userId: wsObjectId }).sort({ date: -1, createdAt: -1 }).lean(),
    AuditLog.find({ workspaceId: wsObjectId }).sort({ createdAt: -1 }).limit(50).lean(),
    VectorChunkModel.find({ workspaceId: wsObjectId }).select("sourceType sourceId contentHash").lean(),
  ]);

  const rawChunks = buildWorkspaceChunks(transactions, auditLogs);
  const existingMap = new Map<string, string>();
  for (const v of existingVectors) existingMap.set(`${v.sourceType}:${v.sourceId}`, v.contentHash);

  const validKeys = new Set(rawChunks.map((c) => `${c.sourceType}:${c.sourceId}`));
  const staleDocs = existingVectors.filter((v) => !validKeys.has(`${v.sourceType}:${v.sourceId}`));

  let removed = 0;
  if (staleDocs.length > 0) {
    const res = await VectorChunkModel.deleteMany({ _id: { $in: staleDocs.map((d) => d._id) } });
    removed = res.deletedCount || 0;
  }

  const toEmbed = rawChunks
    .map((chunk) => ({ ...chunk, contentHash: fastHash(chunk.content) }))
    .filter((chunk) => existingMap.get(`${chunk.sourceType}:${chunk.sourceId}`) !== chunk.contentHash)
    .slice(0, MAX_BATCH_EMBED);

  let upserted = 0;
  if (toEmbed.length > 0) {
    const vectors = await generateEmbeddings(toEmbed.map((c) => c.content), apiKey);
    const bulkOps = toEmbed.map((chunk, idx) => ({
      updateOne: {
        filter: { workspaceId: wsObjectId, sourceType: chunk.sourceType, sourceId: chunk.sourceId },
        update: { $set: { content: chunk.content, contentHash: chunk.contentHash, embedding: vectors[idx], metadata: chunk.metadata } },
        upsert: true,
      },
    }));
    await VectorChunkModel.bulkWrite(bulkOps);
    upserted = bulkOps.length;
  }

  const totalIndexed = await VectorChunkModel.countDocuments({ workspaceId: wsObjectId });
  return { upserted, removed, totalIndexed };
}

export async function retrieveRelevantContext(params: {
  workspaceId: string;
  role: string;
  query: string;
  apiKey: string;
  topK?: number;
  minScore?: number;
}): Promise<RetrievalResult> {
  const start = Date.now();
  const { workspaceId, role, query, apiKey, topK = 8, minScore = 0.2 } = params;
  const wsObjectId = new mongoose.Types.ObjectId(workspaceId);
  const canViewAuditLogs = role === "admin" || role === "manager";

  try {
    const syncStats = await syncWorkspaceVectors(workspaceId, apiKey);
    const allowedTypes: VectorSourceType[] = canViewAuditLogs
      ? ["transaction", "summary", "audit_log"]
      : ["transaction", "summary"];

    const candidates = await VectorChunkModel.find({
      workspaceId: wsObjectId,
      sourceType: { $in: allowedTypes },
    }).lean();

    if (candidates.length === 0) {
      return { chunks: [], usedFallback: false, indexedCount: 0, latencyMs: Date.now() - start };
    }

    const [queryVector] = await generateEmbeddings([query], apiKey);
    const scored: RetrievedChunk[] = candidates
      .map((doc) => ({
        sourceType: doc.sourceType,
        sourceId: doc.sourceId,
        content: doc.content,
        score: Number(cosineSimilarity(queryVector, doc.embedding).toFixed(4)),
        metadata: (doc.metadata as Record<string, unknown>) || {},
      }))
      .filter((item) => item.score >= minScore)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);

    return {
      chunks: scored,
      usedFallback: false,
      indexedCount: syncStats.totalIndexed,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    const terms = query.toLowerCase().split(/\W+/).filter((w) => w.length >= 3);
    const recentTx = await TransactionModel.find({ userId: wsObjectId })
      .sort({ date: -1, createdAt: -1 })
      .limit(40)
      .lean();

    const fallbackChunks: RetrievedChunk[] = recentTx
      .map((tx) => {
        const isoDate = new Date(tx.date).toISOString().split("T")[0];
        const content = `[Transaction ID: ${tx._id}] ${String(tx.type).toUpperCase()} of ₹${Number(tx.amount).toLocaleString("en-IN")} for "${tx.title}" under ${tx.category}, paid via ${tx.paymentMode} on ${isoDate}.`;
        const lower = content.toLowerCase();
        const hits = terms.reduce((acc, term) => (lower.includes(term) ? acc + 1 : acc), 0);
        return {
          sourceType: "transaction" as VectorSourceType,
          sourceId: String(tx._id),
          content,
          score: terms.length > 0 ? Number((hits / terms.length).toFixed(4)) : 0.1,
          metadata: { type: tx.type, category: tx.category, amount: tx.amount, date: isoDate },
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);

    return {
      chunks: fallbackChunks,
      usedFallback: true,
      indexedCount: fallbackChunks.length,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
