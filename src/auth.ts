const encoder = new TextEncoder();

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** True only when the request carries the bearer key whose hash was configured. */
export async function hasValidKey(request: Request, expectedHash: string): Promise<boolean> {
  const key = request.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!key || !/^[0-9a-f]{64}$/.test(expectedHash)) return false;
  const actual = encoder.encode(await sha256Hex(key));
  return crypto.subtle.timingSafeEqual(actual, encoder.encode(expectedHash));
}
