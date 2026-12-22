import { getCloudflareEnv, type R2Bucket } from "@/lib/d1";

export async function getR2Bucket(): Promise<R2Bucket | null> {
  const env = await getCloudflareEnv();
  return env?.STORAGE_BUCKET ?? null;
}

export async function uploadToR2(
  key: string,
  body: string | ArrayBuffer | Uint8Array,
  contentType = "application/json"
): Promise<{ key: string; storedIn: "r2" }> {
  const bucket = await getR2Bucket();
  if (!bucket) {
    throw new Error("Cloudflare R2 binding (STORAGE_BUCKET) is not available in this runtime.");
  }

  await bucket.put(key, body, {
    httpMetadata: { contentType },
  });

  return { key, storedIn: "r2" };
}

export async function getFromR2(key: string): Promise<string | null> {
  const bucket = await getR2Bucket();
  if (!bucket) return null;

  const object = await bucket.get(key);
  if (!object) return null;

  return await object.text();
}

export async function listR2Objects(prefix: string): Promise<string[]> {
  const bucket = await getR2Bucket();
  if (!bucket) return [];

  const listed = await bucket.list({ prefix });
  return listed.objects.map((obj) => obj.key);
}
