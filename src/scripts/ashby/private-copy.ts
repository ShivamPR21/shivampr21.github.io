// Only authenticated ciphertext is persistent. There is no remote storage, account,
// password reset, fixed password or bundled copy of Design for a Brain.
const heading = new TextEncoder().encode('ASHBY01\n');
type Bytes = Uint8Array<ArrayBuffer>;

async function derive(password: string, salt: Bytes) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {name: 'PBKDF2', hash: 'SHA-256', iterations: 1000000, salt}, material,
    {name:'AES-GCM', length:256}, false, ['decrypt'],
  );
}

export async function decrypt(file: Blob, password: string) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  // Pin the encrypted edition, never the plaintext PDF or a password hash.
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  if (Array.from(digest, n => n.toString(16).padStart(2,'0')).join('') !==
    '36c40da8992f15d284494da64e589b2937852523813b25d3bf7c83a339591b51') throw new Error('Unexpected edition');
  if (!heading.every((v,i) => v === bytes[i])) throw new Error('Unknown file type');
  const key = await derive(password, bytes.slice(8,24));
  const data = await crypto.subtle.decrypt({
    name:'AES-GCM', iv: bytes.slice(24,36), additionalData: heading,
  }, key, bytes.subarray(36));
  return new Uint8Array(data);
}

export function storedCopy(action: 'read' | 'remove' | 'add', file?: Blob): Promise<Blob | undefined> {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open('ashby-reading-room',1);
    request.onupgradeneeded = () => request.result.createObjectStore('books');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('books', action === 'read' ? 'readonly' : 'readwrite');
      const store = tx.objectStore('books');
      const read = action === 'read' ? store.get('brain') : null;
      if (action === 'remove') store.delete('brain');
      if (action === 'add') store.add(file,'brain');
      tx.oncomplete = () => { db.close(); resolve(read?.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}
