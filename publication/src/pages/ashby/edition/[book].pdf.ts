import type { APIRoute } from 'astro';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

// Only these two original editions are cleared for this nonprofit project.
// Verify the publisher's bytes before shipping. See content/editions/README.md.
const scans = {
  cybernetics: '26bd434d9b5d8e430c9b6aea107983249a7196b438502d4624847ab7b8c15da6',
  wiener: '5954cbdab11e13cfdb271b985291dcf214933c2807dd5b380940a8949a9a259d',
};
export function getStaticPaths() {
  return import.meta.env.ASHBY_NONPROFIT === 'false' ? [] :
    Object.keys(scans).map(book => ({params:{book}}));
}
export const GET: APIRoute = async ({ params }) => {
  const id = params.book;
  if ((id !== 'cybernetics' && id !== 'wiener') || import.meta.env.ASHBY_NONPROFIT === 'false') {
    return new Response(null, { status: 404 });
  }
  const data = await readFile(`content/editions/${id}.pdf`);
  if (createHash('sha256').update(data).digest('hex') !== scans[id]) {
    throw new Error('The source changed. Verify this edition and its rights before distributing.');
  }
  return new Response(new Uint8Array(data), { headers: { 'Content-Type': 'application/pdf' } });
};
