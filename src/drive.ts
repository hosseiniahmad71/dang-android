// Read-only compatibility with earlier encrypted exports.
import { fromEnvelope } from './database';
import type { Store } from './types';
const encoder = new TextEncoder(),
  decoder = new TextDecoder();
const b64ToBytes = (s: string) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
async function keyFromPassword(password: string, salt: Uint8Array) {
  if (password.length < 10) throw Error('رمز پشتیبان حداقل ۱۰ نویسه باشد.');
  const base = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: new Uint8Array(salt), iterations: 310000, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}
type Encrypted = {
  format: 'dang-encrypted';
  version: 1;
  kdf: 'PBKDF2-SHA256';
  iterations: 310000;
  algorithm: 'AES-256-GCM';
  salt: string;
  nonce: string;
  data: string;
};
export async function decryptBackup(raw: unknown, password: string): Promise<Store> {
  if (!raw || typeof raw !== 'object') throw Error('قالب بک‌آپ رمزگذاری‌شده نامعتبر است.');
  const doc = raw as Partial<Encrypted>;
  if (
    doc.format !== 'dang-encrypted' ||
    doc.version !== 1 ||
    doc.iterations !== 310000 ||
    typeof doc.salt !== 'string' ||
    typeof doc.nonce !== 'string' ||
    typeof doc.data !== 'string'
  )
    throw Error('فرمت یا نسخه رمزگذاری ناشناخته است.');
  try {
    const salt = b64ToBytes(doc.salt),
      nonce = b64ToBytes(doc.nonce);
    const key = await keyFromPassword(password, salt);
    const result = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: nonce },
      key,
      b64ToBytes(doc.data)
    );
    return fromEnvelope(JSON.parse(decoder.decode(result)));
  } catch {
    throw Error('رمز اشتباه است یا فایل پشتیبان آسیب دیده است.');
  }
}
