// Only this public metadata is bundled. The random key for each edition lives
// in its owner's QR image and is never part of a link or a build variable.
export const format = 'IMREAD02';
export const brainEdition = {
  id: 'brain',
  src: '/ashby/edition/brain.ashby',
  digest: '436ef1c5e9413249b3bfd4f9a2eedf024bbca9d0c1f275fb9b10456a0e78f31b',
};

export async function readKey(id: string, code: string): Promise<CryptoKey | null> {
  const parts = /^IMREAD02:([a-z][a-z0-9-]{0,63}):([A-Za-z0-9_-]{43})$/.exec(code);
  if (!parts || parts[1] !== id) return null;
  const raw = Uint8Array.from(atob(parts[2].replace(/-/g,'+').replace(/_/g,'/') + '='), c => c.charCodeAt(0));
  try {
    return await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  } finally { raw.fill(0); }
}

export async function decryptEdition(id: string, digest: string, key: CryptoKey, file: ArrayBuffer) {
  const bytes = new Uint8Array(file);
  if (bytes.length < 36 || new TextDecoder().decode(bytes.subarray(0,8)) !== format) {
    throw new Error('Unknown encrypted file');
  }
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  if (Array.from(hash, b => b.toString(16).padStart(2, '0')).join('') !== digest) {
    throw new Error('Unexpected edition');
  }
  const data = await crypto.subtle.decrypt({
    name:'AES-GCM', iv:bytes.subarray(8,20), additionalData:new TextEncoder().encode(format + ':' + id),
  }, key, bytes.subarray(20));
  return new Uint8Array(data);
}
