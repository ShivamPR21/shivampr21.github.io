// Keep the existing reader's keys and shape so old notebooks survive the upgrade.
export type BookNote = {
  page: number; mode: 'guide' | 'text' | 'book'; pinned: boolean; text: string; updated?: number;
};
export type PostNote = {
  path: string; title: string; anchor: string; heading: string; text: string; updated: number;
};
export const bookKey = 'ashby:notes';
export const postKey = 'reading:post-notes:v1';
export const bookNames = {
  cybernetics: 'An Introduction to Cybernetics',
  brain: 'Design for a Brain',
  wiener: 'God & Golem, Inc.',
};
const temporary = new Map<string,string>();

function read(key: string) {
  try {
    return JSON.parse(temporary.get(key) ?? localStorage.getItem(key) ?? 'null');
  } catch { return null; }
}

function write(key: string, data: unknown) {
  const encoded = JSON.stringify(data);
  try {
    localStorage.setItem(key,encoded);
    temporary.delete(key);
    return true;
  } catch {
    temporary.set(key,encoded);
    return false;
  }
}

export function readBooks(): Record<string,BookNote> {
  const data = read(bookKey);
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  const entries: Record<string,BookNote> = {};
  for (const [key,note] of Object.entries(data as Record<string,BookNote>)) {
    if (/^(brain|cybernetics|wiener)\/-?\d{1,3}$/.test(key) && note &&
        note.page === Number(key.split('/')[1]) && typeof note.text === 'string' &&
        ['guide','text','book'].includes(note.mode)) entries[key] = note;
  }
  return entries;
}

export function saveBooks(books: Record<string,BookNote>) { return write(bookKey,books); }

export function getBookNotes() {
  return Object.entries(readBooks()).flatMap(([key,note]) => {
    if (!note.text) return [];
    const id = key.split('/')[0] as keyof typeof bookNames;
    return [{
      title: bookNames[id] + ' · p. ' + note.page, text: note.text, updated: note.updated ?? 0,
      href: '/ashby/#' + key + '/' + note.mode,
    }];
  });
}

export function getPostNotes(): PostNote[] {
  const notes = read(postKey);
  if (!Array.isArray(notes)) return [];
  return notes.filter(n => n && /^\/posts\/[a-zA-Z0-9_-]+\/$/.test(n.path) &&
    [n.path,n.title,n.heading,n.anchor,n.text].every(s => typeof s === 'string') &&
    Number.isFinite(n.updated)).sort((a,b) => b.updated - a.updated);
}

export function savePostNote(note: PostNote) {
  const notes = getPostNotes().filter(n => n.path !== note.path || n.anchor !== note.anchor);
  if (note.text) notes.unshift(note);
  return write(postKey,notes);
}

export function savePosts(notes: PostNote[]) { return write(postKey,notes); }
