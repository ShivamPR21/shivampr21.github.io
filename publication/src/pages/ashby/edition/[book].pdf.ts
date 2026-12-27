import type { APIRoute } from 'astro';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { books } from '../../../../../src/lib/ashby';

// This site is a nonprofit education/research build. The unmodified
// 1999 edition includes the Estate's notice on sheet 1. Never mirror other files.
export function getStaticPaths() {
  return import.meta.env.ASHBY_NONPROFIT !== 'false' ? [{ params: { book: 'cybernetics' } }] : [];
}

export const GET: APIRoute = async ({ params }) => {
  if (params.book !== 'cybernetics' || import.meta.env.ASHBY_NONPROFIT === 'false') {
    return new Response(null, { status: 404 });
  }
  const data = await readFile('tmp/pdfs/cybernetics.pdf').catch(async () => {
    const response = await fetch(books.cybernetics.url);
    if (!response.ok) throw new Error('Could not load the Ashby archive edition.');
    return new Uint8Array(await response.arrayBuffer());
  });
  const expected = '26bd434d9b5d8e430c9b6aea107983249a7196b438502d4624847ab7b8c15da6';
  if (createHash('sha256').update(data).digest('hex') !== expected) {
    throw new Error('The source changed. Verify this edition and its rights before distributing.');
  }
  return new Response(new Uint8Array(data), { headers: { 'Content-Type': 'application/pdf' } });
};
