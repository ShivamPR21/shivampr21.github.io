import type { APIRoute } from 'astro';
import { readFile } from 'node:fs/promises';

export function getStaticPaths() {
  return import.meta.env.ASHBY_NONPROFIT === 'false' ? [] :
    ['cybernetics', 'wiener'].map(text => ({params:{text}}));
}
export const GET: APIRoute = async ({ params }) => {
  const id = params.text;
  if ((id !== 'cybernetics' && id !== 'wiener') || import.meta.env.ASHBY_NONPROFIT === 'false') {
    return new Response(null, { status: 404 });
  }
  const md = await readFile(`content/editions/${id}.md`,'utf8');
  const notices = id === 'cybernetics'
    ? ['The Estate of W. Ross Ashby', 'providing this copyright statement is included']
    : ['Norbert Wiener', 'Massachusetts Institute of Technology', 'https://creativecommons.org/licenses/by-nc-nd/4.0/', '10.7551/mitpress/3316.001.0001'];
  if (!notices.every(value => md.includes(value))) throw new Error('Missing rights notice.');
  return new Response(md, {headers:{'Content-Type':'text/markdown; charset=utf-8'}});
};
