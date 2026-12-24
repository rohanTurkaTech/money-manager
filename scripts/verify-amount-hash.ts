import mongoose from "mongoose";
import { connectDB } from "../lib/mongodb";
import { TransactionModel } from "../models/Transaction";
import { isHashedAmount } from "../lib/amount-crypto";

async function main() {
  await connectDB();

  const fakeUserId = new mongoose.Types.ObjectId();
  const created = await TransactionModel.create({
    userId: fakeUserId,
    title: "__HASH_VERIFY_TEST__",
    amount: 4321.5,
    type: "expense",
    category: "Testing",
    paymentMode: "UPI",
  });

  // 1. Inspect raw MongoDB storage (bypasses Mongoose getters)
  const rawStored = await TransactionModel.collection.findOne({ _id: created._id });
  console.log("1. RAW MONGODB DOCUMENT:", {
    amountType: typeof rawStored?.amount,
    rawAmountStored: rawStored?.amount,
    amountHash: rawStored?.amountHash,
  });

  if (typeof rawStored?.amount === "number" || !isHashedAmount(rawStored?.amount)) {
    throw new Error("FAIL: Amount was stored as plain number instead of hash!");
  }

  // 2. Read back via Mongoose (dashboard / API / analytics read path)
  const fetched = await TransactionModel.findById(created._id);
  const fetchedLean = await TransactionModel.findById(created._id).lean();
  console.log("2. APPLICATION READ PATH:", {
    mongooseGetterAmount: fetched?.amount,
    leanQueryAmount: (fetchedLean as any)?.amount,
  });

  if (fetched?.amount !== 4321.5 || (fetchedLean as any)?.amount !== 4321.5) {
    throw new Error("FAIL: Decrypted amount mismatch on read!");
  }

  // 3. Update path verification
  fetched!.amount = 9876.25;
  await fetched!.save();
  const rawAfterUpdate = await TransactionModel.collection.findOne({ _id: created._id });
  const fetchedAfterUpdate = await TransactionModel.findById(created._id);
  console.log("3. AFTER UPDATE:", {
    rawAmountStored: rawAfterUpdate?.amount,
    amountHash: rawAfterUpdate?.amountHash,
    decryptedAmount: fetchedAfterUpdate?.amount,
  });

  if (fetchedAfterUpdate?.amount !== 9876.25 || !isHashedAmount(rawAfterUpdate?.amount)) {
    throw new Error("FAIL: Update path did not re-hash amount!");
  }

  // Cleanup test record
  await TransactionModel.deleteOne({ _id: created._id });
  console.log("✅ ALL READ / WRITE / UPDATE HASH VERIFICATIONS PASSED!");
  process.exit(0);
}

main().catch((err) => {
  console.error("❌ Verification failed:", err);
  process.exit(1);
});
