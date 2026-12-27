import { books, bookIDs, leaves, type Book } from '../../lib/ashby';
import { getPostNotes, readBooks, saveBooks, type BookNote } from '../../lib/reading-notes';

const el = (id: string) => document.getElementById(id)!;
const key = (id: Book, page: number) => id + '/' + page;
export function load<T>(id: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem('ashby:' + id) || 'null') ?? fallback; }
  catch { return fallback; }
}
let timer: number;
export function toast(message: string) {
  clearTimeout(timer);
  el('toast').textContent = message;
  timer = window.setTimeout(() => el('toast').textContent = '', 3200);
}
export function save(id: string, value: unknown) {
  try { localStorage.setItem('ashby:' + id, JSON.stringify(value)); return true; }
  catch { toast('Browser storage unavailable. Changes last for this tab only.'); return false; }
}
export function row(hash: string, label: string, name: string, detail = '', end = '') {
  const link = document.createElement('a');
  link.className = 'row';
  link.href = hash;
  const prefix = document.createElement('small');
  const text = document.createElement('span');
  prefix.textContent = label;
  text.textContent = name;
  if (detail) {
    const extra = document.createElement('em');
    extra.textContent = detail;
    text.append(extra);
  }
  link.append(prefix, text);
  if (end) {
    const after = document.createElement('small');
    after.textContent = end;
    link.append(after);
  }
  return link;
}
export function notebook(open: (id: 'writing') => void) {
  let notes = readBooks();
  const field = el('thought') as HTMLTextAreaElement;
  const panel = el('panel') as HTMLDialogElement;
  const hasEntry = (id: Book, page: number) => notes[key(id, page)];
  let sync = () => {};
  function list() {
    notes = readBooks();
    const list = el('saved-list');
    list.replaceChildren();
    let markdown = '# Immortal Machine reading notebook\n';
    const history: { updated:number; star:string; title:string; href:string; text:string }[] = [];
    for (const post of getPostNotes()) {
      history.push({updated:post.updated, star:'✎', title:post.title + ' · ' + post.heading,
        href:post.path + '#' + encodeURIComponent(post.anchor), text:post.text});
    }
    for (const id of bookIDs) {
      for (const leaf of leaves[id]) {
        const note = hasEntry(id, leaf.page);
        if (!note) continue;
        const href = '#' + key(id, note.page) + '/' + note.mode;
        const title = books[id].title + ' · p. ' + leaf.label;
        history.push({ updated: note.updated ?? 0, star: note.pinned ? '★' : '✎', title, href, text:note.text });
      }
    }
    for (const item of history.sort((a,b) => b.updated - a.updated)) {
      list.append(row(item.href,item.star,item.title,item.text));
      markdown += '\n## ' + item.title + '\n\n' + new URL(item.href,location.href).href + '\n\n' + item.text + '\n';
    }
    el('export').hidden = !list.childElementCount;
    if (!list.childElementCount) list.textContent = 'Save a page, chapter or article note to find it here.';
    el('export').onclick = () => {
      const a = document.createElement('a');
      a.download = 'Ashby-notebook.md';
      a.href = URL.createObjectURL(new Blob([markdown], {type:'text/markdown'}));
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
  }
  function refresh() {
    notes = readBooks();
    sync();
    if (panel.open && !el('saved').hidden) list();
  }
  window.addEventListener('reading-notes-changed',refresh);
  window.addEventListener('storage',refresh);
  function bind(id: Book, page: number, mode: BookNote['mode'], label: string) {
    const current = (): BookNote => hasEntry(id,page) || {page,mode,text:'',pinned:false};
    sync = () => {
      const entry = current();
      el('mark').setAttribute('aria-pressed', String(entry.pinned));
      el('note').classList.toggle('active', !!entry.text);
      el('mark').title = entry.pinned ? 'Remove bookmark' : 'Bookmark this page';
    };
    const update = (change: Partial<BookNote>, message: string) => {
      notes = readBooks();
      const entry = {...current(),...change,mode,updated:Date.now()};
      if (entry.pinned || entry.text) notes[key(id,page)] = entry;
      else delete notes[key(id,page)];
      sync();
      toast(saveBooks(notes) ? message : 'Storage unavailable. Saved on this page only.');
    };
    sync();
    el('mark').onclick = () => {
      const pinned = !current().pinned;
      update({pinned},pinned ? 'Page bookmarked' : 'Bookmark removed');
    };
    el('note').onclick = () => {
      el('note-title').textContent = books[id].title + ' · p. ' + label;
      const entry = current();
      field.value = entry.text;
      el('clear').hidden = !entry.text;
      open('writing');
      field.focus();
      el('save').onclick = () => {
        panel.close();
        update({text:field.value.trim()},'Notebook updated');
      };
      el('clear').onclick = () => {
        if (confirm('Delete this note?')) {
          panel.close();
          update({text:''},'Note deleted');
        }
      };
    };
  }
  return { bind, list, hasEntry };
}
