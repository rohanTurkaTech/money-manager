import { buildWorkspaceChunks, cosineSimilarity, generateEmbeddings } from "../lib/rag";

async function runEvaluation() {
  console.log("=== Money Manager RAG Evaluation Suite ===\n");

  const sampleTransactions = [
    { _id: "tx1", title: "Client Lunch at Taj", amount: 2450, type: "expense", category: "Food & Dining", subCategory: "Lunch", paymentMode: "UPI", date: "2026-12-10", createdByName: "Rohan" },
    { _id: "tx2", title: "AWS Cloud Server Bill", amount: 4200, type: "expense", category: "Software & Cloud", subCategory: "Hosting", paymentMode: "Credit Card", date: "2026-12-12", createdByName: "Rohan" },
    { _id: "tx3", title: "Website Retainer Payment", amount: 35000, type: "income", category: "Client Revenue", subCategory: "Retainer", paymentMode: "Bank Transfer", date: "2026-12-15", createdByName: "Rohan" },
    { _id: "tx4", title: "Flight to Bengaluru", amount: 7800, type: "expense", category: "Travel", subCategory: "Flights", paymentMode: "UPI", date: "2026-12-18", createdByName: "Gourav" },
  ];

  const sampleLogs = [
    { _id: "log1", action: "DELETE", summary: "Deleted expense: Old Printer (₹5000)", actorName: "Rohan", actorRole: "admin", createdAt: "2026-12-19" },
  ];

  // 1. Chunking & Metadata Check
  const chunks = buildWorkspaceChunks(sampleTransactions, sampleLogs);
  console.log(`1. Chunking Check: Generated ${chunks.length} chunks (${chunks.filter(c => c.sourceType === "transaction").length} tx, ${chunks.filter(c => c.sourceType === "summary").length} summary, ${chunks.filter(c => c.sourceType === "audit_log").length} audit_log)`);

  // 2. Cosine Math & Self-Similarity Check
  const vA = [1, 0, 0];
  const vB = [0, 1, 0];
  const selfSim = cosineSimilarity(vA, vA);
  const orthoSim = cosineSimilarity(vA, vB);
  console.log(`2. Vector Similarity Math: self=${selfSim.toFixed(4)} (expected 1.0000), orthogonal=${orthoSim.toFixed(4)} (expected 0.0000)`);

  // 3. Live Embedding Retrieval Recall@1 Test (if OPENAI_API_KEY is present)
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    console.log("3. Live Embedding Test: Skipped (set OPENAI_API_KEY in .env to run live semantic recall benchmark).");
    return;
  }

  const testCases = [
    { query: "How much did we spend on client lunch?", expectedId: "tx1", allowAudit: false },
    { query: "What was our software and cloud hosting expense?", expectedId: "2026-12|expense|Software & Cloud", allowAudit: false },
    { query: "How much income came from website retainer?", expectedId: "tx3", allowAudit: false },
    { query: "Who deleted the old printer entry?", expectedId: "log1", allowAudit: true },
  ];

  const docVectors = await generateEmbeddings(chunks.map((c) => c.content), apiKey);
  let passed = 0;

  for (const tc of testCases) {
    const [qVec] = await generateEmbeddings([tc.query], apiKey);
    const ranked = chunks
      .map((c, i) => ({ ...c, score: cosineSimilarity(qVec, docVectors[i]) }))
      .filter((c) => tc.allowAudit || c.sourceType !== "audit_log")
      .sort((a, b) => b.score - a.score);

    const top = ranked[0];
    const hit = top?.sourceId === tc.expectedId;
    if (hit) passed++;
    console.log(`   [${hit ? "PASS" : "FAIL"}] "${tc.query}" -> Top-1: ${top?.sourceId} (score=${top?.score.toFixed(4)})`);
  }

  console.log(`\n3. Live Semantic Recall@1: ${passed}/${testCases.length} (${Math.round((passed / testCases.length) * 100)}%)`);
}

runEvaluation().catch((err) => {
  console.error("Evaluation failed:", err);
  process.exit(1);
});
