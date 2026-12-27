import { brainEdition, format } from '../../../../../src/lib/qr-edition';
import type { APIRoute } from 'astro';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

// Never serve a replacement, unverified backup, PDF, or raw transcription.
export const GET: APIRoute = async () => {
  const bytes = await readFile('content/editions/brain.ashby');
  if (!bytes.subarray(0,8).equals(Buffer.from(format)) ||
      createHash('sha256').update(bytes).digest('hex') !== brainEdition.digest) {
    throw new Error('Expected the owner’s authenticated encrypted edition.');
  }
  return new Response(new Uint8Array(bytes), {headers:{'Content-Type':'application/octet-stream'}});
};
