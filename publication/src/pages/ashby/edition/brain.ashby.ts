import type { APIRoute } from 'astro';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

// Never serve a replacement, unverified backup, PDF, or raw transcription.
export const GET: APIRoute = async () => {
  const bytes = await readFile('content/editions/brain.ashby');
  if (!bytes.subarray(0,8).equals(Buffer.from('ASHBY01\n')) ||
      createHash('sha256').update(bytes).digest('hex') !==
        '36c40da8992f15d284494da64e589b2937852523813b25d3bf7c83a339591b51') {
    throw new Error('Expected the owner’s authenticated encrypted edition.');
  }
  return new Response(new Uint8Array(bytes), {headers:{'Content-Type':'application/octet-stream'}});
};
