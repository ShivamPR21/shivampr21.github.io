import { books, bookIDs, leaves, type Book } from '../../lib/ashby';

type Mode = 'book' | 'guide' | 'text';
interface Entry { page: number; mode: Mode; pinned: boolean; text: string }
type Notes = Record<string, Entry>;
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
  const notes = load<Notes>('notes', {});
  const field = el('thought') as HTMLTextAreaElement;
  const panel = el('panel') as HTMLDialogElement;
  const hasEntry = (id: Book, page: number) => notes[key(id, page)];
  function list() {
    const list = el('saved-list');
    list.replaceChildren();
    let markdown = '# Immortal Machine reading notebook\n';
    for (const id of bookIDs) {
      for (const leaf of leaves[id]) {
        const note = hasEntry(id, leaf.page);
        if (!note) continue;
        const href = '#' + key(id, note.page) + '/' + note.mode;
        const title = books[id].title + ' · p. ' + leaf.label;
        list.append(row(href, note.pinned ? '★' : '✎', title, note.text));
        markdown += '\n## ' + title + '\n\n' + location.origin + location.pathname + href + '\n\n' + note.text + '\n';
      }
    }
    el('export').hidden = !list.childElementCount;
    if (!list.childElementCount) list.textContent = 'Open a book or chapter guide to bookmark a page or add a note.';
    el('export').onclick = () => {
      const a = document.createElement('a');
      a.download = 'Ashby-notebook.md';
      a.href = URL.createObjectURL(new Blob([markdown], {type:'text/markdown'}));
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
  }
  function bind(id: Book, page: number, mode: Mode, label: string) {
    const entry = hasEntry(id, page) || { page, mode, text:'', pinned:false };
    const sync = () => {
      el('mark').setAttribute('aria-pressed', String(entry.pinned));
      el('note').classList.toggle('active', !!entry.text);
      el('mark').title = entry.pinned ? 'Remove bookmark' : 'Bookmark this page';
    };
    const update = (message: string) => {
      entry.mode = mode;
      if (entry.pinned || entry.text) notes[key(id,page)] = entry;
      else delete notes[key(id,page)];
      sync();
      if (save('notes',notes)) toast(message);
    };
    sync();
    el('mark').onclick = () => {
      entry.pinned = !entry.pinned;
      update(entry.pinned ? 'Page bookmarked' : 'Bookmark removed');
    };
    el('note').onclick = () => {
      el('note-title').textContent = books[id].title + ' · p. ' + label;
      field.value = entry.text;
      el('clear').hidden = !entry.text;
      open('writing');
      field.focus();
      el('save').onclick = () => {
        entry.text = field.value.trim();
        panel.close();
        update('Notebook updated');
      };
      el('clear').onclick = () => {
        if (confirm('Delete this note?')) {
          entry.text = '';
          panel.close();
          update('Note deleted');
        }
      };
    };
  }
  return { bind, list };
}
