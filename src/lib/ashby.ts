import cybernetics from '../../content/cybernetics.json' with { type: 'json' };
import brain from '../../content/brain.json' with { type: 'json' };

export const books = {
  cybernetics: {
    title: 'An Introduction to Cybernetics', year: 1956, chapters: cybernetics,
    description: 'How much control can a system achieve when its world keeps changing?',
    url: 'https://ashby.info/Ashby-Introduction-to-Cybernetics.pdf',
    sheets: 156, last: 295,
  },
  brain: {
    title: 'Design for a Brain', year: 1952, chapters: brain,
    description: 'How can a machine learn to keep itself within the limits it needs to survive?',
    url: 'https://ashby.info/bibliography.html',
    sheets: 293, last: 286,
  },
};
export type Book = keyof typeof books;
export const bookIDs = Object.keys(books) as Book[];
export const introFile = '/ashby/edition/cybernetics.pdf';

export interface Leaf {
  page: number;
  sheet: number;
  side: 'left' | 'right' | 'full';
  label: string;
}

const front = {
  cybernetics: ['Rights', 'Title', 'Imprint', 'v', 'vi', 'vii', 'viii', 'ix'],
  brain: ['Title', 'Rights', 'v', 'vi', 'vii', 'viii', 'ix'],
};

// Negative/zero page IDs identify the front matter. Positive IDs are printed folios.
// The double-page PDF inserts extra half sheets at four signature boundaries.
function leavesFor(id: Book) {
  const single = id === 'brain';
  const leaves: Leaf[] = front[id].map((label, i, items) => ({
    label, page: i + 1 - items.length,
    sheet: single ? i + 1 : Math.floor(i / 2) + 1,
    side: single ? 'full' : i % 2 ? 'right' : 'left',
  }));
  const blanks = single ? [240] : [8, 118, 120, 192, 194, 288];
  for (let p = 1; p <= books[id].last; p++) {
    if (blanks.includes(p)) continue;
    const sheet = single ? p + (p < 240 ? 8 : 7)
      : 5 + Math.floor(p / 2) + [73, 161, 219, 265].filter(at => p >= at).length;
    leaves.push({ page: p, label: String(p), sheet, side: single ? 'full' : p % 2 ? 'right' : 'left' });
  }
  return leaves;
}
export const leaves = { cybernetics: leavesFor('cybernetics'), brain: leavesFor('brain') };
