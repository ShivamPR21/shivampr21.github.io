import { bookNames, getBookNotes, getPostNotes, readBooks, saveBooks, savePosts, type BookNote, type PostNote } from './reading-notes.ts';

export type Catalog = Record<string,{title:string; sections:Record<string,string>}>;
export type ShareNote = {title:string; href:string; text:string; updated:number};
type Destination = {kind:'book'; key:string; mode:BookNote['mode']; page:number}
  | {kind:'post'; post:Omit<PostNote,'text'|'updated'>};
export type Incoming = {title:string; text:string; destination:Destination};
const version = 'Reading notes v1';
export const maxBytes = 1024 * 1024;
const separator = '\n\n— Imported note —\n';
const instructions = (site: string) => site === 'immortalmachine.co'
  ? 'Paste this whole message in Notebook or Notes → Share / import → Import notes.'
  : 'Paste this whole message in Notes → Share / import → Import notes.';
const invalid = 'Use the complete message or text file from Share notes.';

export function shareableNotes(site:string): ShareNote[] {
  const articles = getPostNotes().map(note => ({
    title:note.title + ' · ' + note.heading,
    href:note.path + (note.anchor ? '#' + encodeURIComponent(note.anchor) : ''),
    updated:note.updated, text:note.text,
  }));
  const books = site === 'immortalmachine.co' ? getBookNotes() : [];
  // Derive every link from the saved location, never the address bar or a private unlock URL.
  return articles.concat(books).sort((a,b) => b.updated - a.updated).map(note => ({
    ...note, href: 'https://' + site + note.href.replace(/^(\/ashby\/#brain\/\d+\/)\w+$/, '$1guide'),
  }));
}

export function formatNotes(site:string, notes:ShareNote[]) {
  const blocks = notes.map(note => [
    note.title.replace(/[\r\n]+/g,' '),note.href,
    ...note.text.replace(/\r\n?/g,'\n').split('\n').map(line => '| ' + line),
  ].join('\n'));
  return [version + ' · ' + site + '\n' + instructions(site), ...blocks, 'End notes (' + blocks.length + ')'].join('\n\n');
}

function target(url:string,site:string, catalog:Catalog): Omit<Incoming,'text'> {
  const prefix = 'https://' + site;
  if (!url.startsWith(prefix + '/')) throw Error(invalid);
  const path = url.slice(prefix.length);
  const book = /^\/ashby\/#(brain|cybernetics|wiener)\/([1-9]\d{0,2})\/(guide|text|book)$/.exec(path);
  if (book && site === 'immortalmachine.co') {
    const id = book[1] as keyof typeof bookNames;
    const page = Number(book[2]);
    if (page > {brain:286,cybernetics:295,wiener:99}[id] ||
        {brain:[240],cybernetics:[8,118,120,192,194,288],wiener:[10,70,86,94,96,100]}[id].includes(page)) {
      throw Error('This edition has no such page.');
    }
    const mode = id === 'brain' ? 'guide' : book[3] as BookNote['mode'];
    return {title:bookNames[id] + ' · p. ' + page, destination:{kind:'book',key:id + '/' + page,page,mode}};
  }
  const [slug,hash='',extra] = path.split('#');
  if (extra !== undefined || !Object.hasOwn(catalog,slug)) throw Error('Unrecognised article link.');
  const {title,sections} = catalog[slug];
  const anchor = decodeURIComponent(hash);
  if (!Object.hasOwn(sections,anchor)) throw Error('This article section is unavailable.');
  const heading = sections[anchor];
  return {title:title + ' · ' + heading,destination:{kind:'post',post:{path:slug,title,anchor,heading}}};
}

export function parseNotes(message:string,site:string,catalog:Catalog): Incoming[] {
  if (new Blob([message]).size > maxBytes) throw Error('Use a file under 1 MB or share fewer notes.');
  const blocks = message.trim().replace(/\r\n?/g,'\n').split(/\n[ \t]*\n+/);
  const [header,help,extra] = (blocks.shift() ?? '').split('\n');
  if (header !== version + ' · ' + site) {
    for (const other of ['immortalmachine.co','shivampr21.com']) {
      if (header === version + ' · ' + other) throw Error('Open Notes on ' + other + ' to import this message.');
    }
    throw Error(invalid);
  }
  if (extra !== undefined || (help && help !== instructions(site))) throw Error(invalid);
  const end = blocks.pop();
  if (!blocks.length || blocks.length > 1000 || end !== 'End notes (' + blocks.length + ')') throw Error(invalid);
  return blocks.map(block => {
    // Display titles come from the local catalogue. The message supplies only a location and text.
    const [,url,...lines] = block.split('\n');
    if (!url || !lines.length || !lines.every(line => line.startsWith('|'))) throw Error(invalid);
    const text = lines.map(line => line.replace(/^\| ?/,'')).join('\n').trim();
    if (!text) throw Error(invalid);
    return {...target(url,site,catalog),text};
  });
}

// Re-read just before applying so another tab's saves are retained. An existing
// note and its bookmark always survive, including when a sender used another view.
export function importNotes(items:Incoming[]) {
  const books = readBooks();
  const posts = getPostNotes();
  let bookChanges = 0, postChanges = 0;
  for (const {destination:d,text} of items) {
    const old = d.kind === 'book' ? books[d.key] :
      posts.find(n => n.path === d.post.path && n.anchor === d.post.anchor);
    const previous = old?.text;
    if (previous && (previous === text || previous.endsWith(separator + text) ||
        previous.split(separator).includes(text))) continue;
    const changes = {text:previous ? previous + separator + text : text, updated:Date.now()};
    if (d.kind === 'book') {
      books[d.key] = {...(books[d.key] ?? {page:d.page,pinned:false,mode:d.mode}), ...changes};
      bookChanges++;
    } else {
      if (old) Object.assign(old,changes);
      else posts.push({...d.post,...changes});
      postChanges++;
    }
  }
  const booksSaved = !bookChanges || saveBooks(books);
  const postsSaved = !postChanges || savePosts(posts);
  return {added:bookChanges + postChanges, saved:booksSaved && postsSaved};
}
