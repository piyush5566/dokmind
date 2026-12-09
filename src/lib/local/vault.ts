/** Optional passphrase lock: encrypts everything the Local edition stores on this device (AES-GCM). The key lives only in memory. */
import { deriveKey } from "./backup";
import { APP_NAME } from "../edition";

const META = "docmind-lock";
type Meta = { salt: string; iv: string; check: string };
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
let key: CryptoKey | null = null;

export const lockEnabled = () => typeof localStorage !== "undefined" && !!localStorage.getItem(META);
export const isUnlocked = () => !lockEnabled() || !!key;
export function currentKey() {
  if (!key) throw new Error(`${APP_NAME} Local is locked. Unlock it with your passphrase.`);
  return key;
}
export async function seal(data: Uint8Array, k = currentKey()) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv, ct: await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, data as BufferSource) };
}
export async function unseal(s: { iv: Uint8Array; ct: ArrayBuffer }, k = currentKey()) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: s.iv as BufferSource }, k, s.ct));
}
export async function unlock(pass: string) {
  const m = JSON.parse(localStorage.getItem(META) ?? "null") as Meta | null;
  if (!m) return true;
  const k = await deriveKey(pass, unb64(m.salt));
  try { await unseal({ iv: unb64(m.iv), ct: unb64(m.check).buffer as ArrayBuffer }, k); } catch { return false; }
  key = k;
  return true;
}
/** Creates a new lock and keeps it unlocked. */
export async function createLock(pass: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const k = await deriveKey(pass, salt);
  const c = await seal(new TextEncoder().encode("docmind"), k);
  localStorage.setItem(META, JSON.stringify({ salt: b64(salt), iv: b64(c.iv), check: b64(new Uint8Array(c.ct)) } satisfies Meta));
  key = k;
}
export function lock() { key = null; }
export function removeLock() { localStorage.removeItem(META); key = null; }
