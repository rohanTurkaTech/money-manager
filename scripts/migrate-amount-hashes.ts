import { connectDB } from "../lib/mongodb";
import { TransactionModel } from "../models/Transaction";
import { computeAmountHash, decryptAmount, encryptAmount, isHashedAmount } from "../lib/amount-crypto";

async function main() {
  await connectDB();
  const rawDocs = await TransactionModel.collection.find({}).toArray();
  let migrated = 0;

  for (const doc of rawDocs) {
    if (!isHashedAmount(doc.amount) || !doc.amountHash) {
      const numeric = decryptAmount(doc.amount);
      const hashedValue = encryptAmount(numeric);
      const hashDigest = computeAmountHash(numeric);
      await TransactionModel.collection.updateOne(
        { _id: doc._id },
        { $set: { amount: hashedValue, amountHash: hashDigest } }
      );
      migrated++;
    }
  }

  console.log(`✅ Migration complete! Total documents: ${rawDocs.length}, Newly hashed: ${migrated}`);
  process.exit(0);
}

main().catch((err) => {
  console.error("❌ Migration failed:", err);
  process.exit(1);
});
