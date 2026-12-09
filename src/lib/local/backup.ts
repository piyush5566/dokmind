/** Passphrase-encrypted backups (AES-GCM, PBKDF2-SHA256). */
const enc = new TextEncoder();
const ITER = 250_000;

export async function deriveKey(pass: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: salt as BufferSource, iterations: ITER, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function encryptBytes(data: Uint8Array, pass: string): Promise<Uint8Array> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await deriveKey(pass, salt), data as BufferSource));
  const out = new Uint8Array(4 + 16 + 12 + ct.length);
  out.set(enc.encode("DMB1"), 0); out.set(salt, 4); out.set(iv, 20); out.set(ct, 32);
  return out;
}

export async function decryptBytes(blob: Uint8Array, pass: string): Promise<Uint8Array> {
  if (new TextDecoder().decode(blob.slice(0, 4)) !== "DMB1") throw new Error("This isn't a backup file created by this app");
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: blob.slice(20, 32) }, await deriveKey(pass, blob.slice(4, 20)), blob.slice(32)));
  } catch { throw new Error("Wrong passphrase or damaged file"); }
}
