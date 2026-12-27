import cybernetics from '../../content/cybernetics.json' with { type: 'json' };
import wiener from '../../content/wiener.json' with { type: 'json' };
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
  wiener: {
    title: 'God & Golem, Inc.', year: 1964, chapters: wiener,
    description: 'If a machine learns to win by doing something its maker never imagined, who is responsible for the outcome?',
    url: 'https://mitpress.mit.edu/9780262730112/god-and-golem-inc/',
    sheets: 111, last: 99,
  },
};
export type Book = keyof typeof books;
export const bookIDs = Object.keys(books) as Book[];
export type OpenBook = Exclude<Book,'brain'>;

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
  if (id === 'wiener') {
    // The MIT Press edition has eleven preliminary sheets, including four blanks.
    const labels = ['Cover','Title','Rights','','','Dedication','','vii','viii','ix',''];
    const leaves: Leaf[] = [];
    for (let sheet = 1; sheet <= books.wiener.sheets; sheet++) {
      const page = sheet - 11;
      const label = page <= 0 ? labels[sheet-1] : String(page);
      if (label && ![10,70,86,94,96,100].includes(page)) leaves.push({page, label, sheet, side:'full'});
    }
    return leaves;
  }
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
export const leaves = { cybernetics: leavesFor('cybernetics'), brain: leavesFor('brain'), wiener: leavesFor('wiener') };

// Retain every source sheet for attribution and export, but navigate only the
// numbered book. The original sheet offsets must never be recalculated.
export const readingPages = {
  cybernetics: leaves.cybernetics.filter(l => l.page > 0),
  brain: leaves.brain.filter(l => l.page > 0),
  wiener: leaves.wiener.filter(l => l.page > 0),
};

export function resolvePage(id:Book, requested:number) {
  if (requested === 0 || (requested < 0 && leaves[id].some(l => l.page===requested))) return readingPages[id][0];
  return readingPages[id].find(l => l.page===requested);
}
