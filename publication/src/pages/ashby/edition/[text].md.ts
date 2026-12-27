import type { APIRoute } from 'astro';
import { readFile } from 'node:fs/promises';

export function getStaticPaths() {
  return import.meta.env.ASHBY_NONPROFIT === 'false' ? [] : [{ params: { text: 'cybernetics' } }];
}
export const GET: APIRoute = async ({ params }) => {
  if (params.text !== 'cybernetics' || import.meta.env.ASHBY_NONPROFIT === 'false') {
    return new Response(null, { status: 404 });
  }
  const md = await readFile('content/editions/cybernetics.md','utf8');
  if (!md.includes('The Estate of W. Ross Ashby') || !md.includes('providing this copyright statement is included')) {
    throw new Error('Missing rights notice.');
  }
  return new Response(md, {headers:{'Content-Type':'text/markdown; charset=utf-8'}});
};
