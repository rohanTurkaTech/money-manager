import mongoose from "mongoose";

const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  throw new Error("Please define MONGODB_URI in .env.local");
}

declare global {
  var _mongooseConn: Promise<typeof mongoose> | undefined;
}

export async function connectDB() {
  if (!global._mongooseConn) {
    global._mongooseConn = mongoose.connect(MONGODB_URI!);
  }
  return global._mongooseConn;
}