import mongoose from "mongoose";

declare global {
  var _mongooseConn: Promise<typeof mongoose> | undefined;
}

export async function connectDB() {
  const MONGODB_URI = process.env.MONGODB_URI;
  if (!MONGODB_URI) {
    throw new Error("Please define MONGODB_URI in .env");
  }

  if (mongoose.connection.readyState === 1) {
    return mongoose;
  }

  if (mongoose.connection.readyState === 2 && global._mongooseConn) {
    return global._mongooseConn;
  }

  global._mongooseConn = mongoose
    .connect(MONGODB_URI, {
      serverSelectionTimeoutMS: 6000,
      connectTimeoutMS: 6000,
      socketTimeoutMS: 10000,
      maxIdleTimeMS: 10000,
      maxPoolSize: 2,
      bufferCommands: false,
    })
    .catch((err) => {
      global._mongooseConn = undefined;
      throw err;
    });

  return global._mongooseConn;
}
