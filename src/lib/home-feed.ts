import { getCollection } from 'astro:content';
import { isPublicationPost, newestFirst, PERSONAL_ORIGIN, postPath, type SiteTarget } from './publication';

export const origins = { publication: 'https://immortalmachine.co', personal: PERSONAL_ORIGIN };
export type Update = {
  site: SiteTarget;
  kind: 'reading' | 'writing' | 'research' | 'feature';
  art: 'reader' | 'maps' | 'golem' | 'kernel' | 'calculus' | 'field' | 'notes';
  date: string;
  title: string;
  summary: string;
  action?: string;
  path: string;
};

// Non-article releases, most recent first within a day. Dates use UTC.
// Articles enter the timeline from the writing collection automatically.
const releases: Update[] = [
  {
    site: 'personal', kind: 'feature', art: 'notes', date: '2026-12-27',
    title: 'Notes in the margins', action: 'Try it on SoftMax',
    summary: 'Save a thought beside any section of a post. Jump back to it later or share a set of notes with a friend.',
    path: '/posts/softmax-30-3-2025-kernelized/',
  },
  {
    site: 'publication', kind: 'reading', art: 'reader', date: '2026-12-27',
    title: 'Cybernetics in full screen', action: 'Open reader',
    summary: 'Read W. Ross Ashby without distractions. Jump to any section and compare the text with the original scan.',
    path: '/ashby/#cybernetics/1/text',
  },
  {
    site: 'publication', kind: 'reading', art: 'maps', date: '2026-12-27',
    title: '44 chapters, 44 idea maps', action: 'Explore the guide',
    summary: 'Trace the connections across three books. Start inside Ashby’s Homeostat and follow the feedback loop.',
    path: '/ashby/#brain/100/guide',
  },
  {
    site: 'publication', kind: 'reading', art: 'golem', date: '2026-12-27',
    title: 'God & Golem, Inc.', action: 'Read the book',
    summary: 'Norbert Wiener joins the reading room with the MIT Press open edition and eight chapter guides.',
    path: '/ashby/#wiener/1/text',
  },
  {
    site: 'publication', kind: 'reading', art: 'notes', date: '2026-12-27',
    title: 'Take your notes with you', action: 'Open the notebook',
    summary: 'Select notes from books and posts, send them as a message or text file, then import them in another browser.',
    path: '/ashby/#notebook',
  },
  {
    site: 'publication', kind: 'reading', art: 'field', date: '2026-12-27',
    title: 'The Ashby reading room opens', action: 'Visit the library',
    summary: 'Read An Introduction to Cybernetics, explore Design for a Brain through its public guide and try the experiments.',
    path: '/ashby/',
  },
  {
    site: 'personal', kind: 'research', art: 'field', date: '2026-10-29',
    title: 'Explore the policy field', action: 'Try the simulation',
    summary: 'Move your pointer across the simulation and watch nearby trajectories respond to your intervention.',
    path: '/#policy-field',
  },
  {
    site: 'personal', kind: 'research', art: 'maps', date: '2026-10-29',
    title: 'Three directions in AI research', action: 'Explore research',
    summary: 'Follow my work from learning objectives and world models to the systems that test them.',
    path: '/research/',
  },
];

export async function updates() {
  const posts = (await getCollection('writing', ({data}) => !data.draft)).sort(newestFirst);
  const entries = posts.map((post): Update => ({
    site: isPublicationPost(post) ? 'publication' : 'personal',
    kind: 'writing',
    art: post.data.series === 'KERNELIZED' ? 'kernel' : 'calculus',
    date: (post.data.updated ?? post.data.date).toISOString().slice(0,10),
    title: post.data.title, summary: post.data.description, path: postPath(post),
  }));
  return [...releases, ...entries].sort((a,b) => b.date.localeCompare(a.date));
}

export function highlights(site: SiteTarget, items: Update[]) {
  const own = items.filter(i => i.site === site);
  const maps = items.find(i => i.kind === 'reading' && i.art === 'maps');
  const articles = items.filter(i => i.kind === 'writing');
  const latest = articles.find(i => i.site === site);
  const companion = articles.find(i => i.site !== site);
  const kernel = articles.find(i => i.path.includes('softmax-'));
  const picks = [
    { title:'An Introduction to Cybernetics', site:'publication', path:'/ashby/#cybernetics/1/text' },
    { title:'Design for a Brain · Guide', site:'publication', path:'/ashby/#brain/1/guide' },
    { title:'God & Golem, Inc.', site:'publication', path:'/ashby/#wiener/1/text' },
    { title:'Requisite variety', site:'publication', path:'/ashby/#cybernetics/202/guide' },
  ] as const;
  const featured = site === 'personal'
    ? [own.find(i => i.kind==='research'), latest, picks[0], maps, companion, picks[2], kernel]
    : [picks[0], latest, picks[1], companion, picks[2], picks[3], maps];
  const seen = new Set<string>();
  return featured.flatMap(item => {
    if (!item || seen.has(item.path)) return [];
    seen.add(item.path);
    const href = item.site === site ? item.path : origins[item.site] + item.path;
    const title = item.title
      .replace('Calculus: Integrals, Derivatives and Tensor Operators', 'Calculus & tensor operators')
      .replace('FlashAttention Kernel: Backward Pass (Parallelism)', 'FlashAttention · Parallel backward pass')
      .replace('SoftMax Kernel: Forward and Backward Pass (MATH)', 'The SoftMax kernel');
    return [{title, href}];
  });
}
