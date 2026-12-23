# Money Manager (MM) — Vector RAG Architecture

## 1. Overview
Money Manager uses a **Retrieval-Augmented Generation (RAG)** pipeline (`lib/rag.ts`, `models/VectorChunk.ts`, `/api/rag/sync`, `/api/ai-chat`) to ground conversational AI responses in each workspace's actual financial records while enforcing multi-tenant isolation and role-based access control (RBAC).

---

## 2. Data Ingestion & Chunking Approach (`buildWorkspaceChunks`)
Instead of splitting raw JSON dumps by arbitrary token windows, MM generates **self-contained semantic chunks** across three structured document types:
1. **Transaction Chunks (`sourceType: "transaction"`):**
   - Format: `[Transaction ID: <id>] <EXPENSE|INCOME> of ₹<amount> for "<title>" under <category (subCategory)>, paid via <paymentMode> on <YYYY-MM-DD> (<Month Year>), recorded by <actor>.`
   - Metadata: `{ type, category, subCategory, amount, date, actorName }`.
2. **Monthly Category Rollup Chunks (`sourceType: "summary"`):**
   - Aggregates transactions per `(YYYY-MM, type, category)` so analytical questions (e.g., *"How much did we spend on Food in December?"*) match exact pre-summed totals.
3. **Audit Log Chunks (`sourceType: "audit_log"`):**
   - Captures the latest 50 workspace activity logs (`CREATE`, `UPDATE`, `DELETE`, `AUTH`) for Admin/Manager accountability queries.

---

## 3. Embedding Generation & Storage
- **Model:** OpenAI `text-embedding-3-small` (1536-dimensional dense vectors) via `generateEmbeddings()`.
- **Vector Store (`models/VectorChunk.ts`):** MongoDB `VectorChunk` collection indexed uniquely on `(workspaceId, sourceType, sourceId)`.
- **Incremental Deduplication & Pruning (`syncWorkspaceVectors`):**
  - Each chunk is fingerprinted with a deterministic 64-bit `contentHash`. Only new or modified chunks are sent to the Embeddings API (up to `MAX_BATCH_EMBED = 40` per sync), and deleted transactions are automatically pruned from `VectorChunk`.

---

## 4. Retrieval Flow & Context Injection
1. **Tenant & RBAC Pre-Filtering:** Queries are strictly scoped to `workspaceId`. Users with `employee` or `guest` roles automatically exclude `audit_log` vectors (`allowedTypes = ["transaction", "summary"]`).
2. **Semantic Scoring:** The user query is embedded and ranked against workspace vectors using exact `cosineSimilarity(queryVector, doc.embedding)` with threshold `minScore = 0.20` and `topK = 8`.
3. **Prompt Grounding (`/api/ai-chat`):** Top matches are injected into the system prompt as `[Source #N | score=0.xxxx | <sourceType>] <content>` with strict instructions to rely on retrieved facts rather than fabricating figures.

---

## 5. Error Handling & Graceful Degradation
- **Embeddings API Failure / Rate Limit:** `retrieveRelevantContext()` catches upstream API errors and falls back to lexical keyword + recency scoring over the latest 40 workspace transactions (`usedFallback: true`) so chat never breaks.
- **Empty Workspace:** Returns an empty retrieval set cleanly without throwing errors.

---

## 6. Evaluation (`scripts/eval-rag.ts`)
Run `bun run scripts/eval-rag.ts` to verify:
1. Semantic chunk generation counts (`transaction`, `summary`, `audit_log`).
2. Cosine similarity mathematical invariants (`self = 1.0000`, `orthogonal = 0.0000`).
3. End-to-end **Semantic Recall@1** and RBAC filtering across benchmark financial & audit queries.
