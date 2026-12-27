import { getBookNotes, getPostNotes, savePostNote, type PostNote } from '../lib/reading-notes';

function attachNotes(root: HTMLElement) {
  const path = location.pathname.replace(/\/?$/, '/');
  const title = root.dataset.title!;
  const trigger = root.querySelector<HTMLButtonElement>('.notes-trigger')!;
  const dialog = root.querySelector('dialog')!;
  const local = dialog.querySelector<HTMLElement>('#notes-local')!;
  const localMessage = local.textContent;
  const section = dialog.querySelector('select')!;
  const form = dialog.querySelector('form')!;
  const editor = form.querySelector('textarea')!;
  const save = form.querySelector<HTMLButtonElement>('[type=submit]')!;
  const remove = form.querySelector<HTMLButtonElement>('[data-delete]')!;
  const status = form.querySelector<HTMLElement>('[role=status]')!;
  const list = dialog.querySelector('ul')!;
  const template = dialog.querySelector('template')!;
  const empty = dialog.querySelector<HTMLElement>('[data-empty]')!;
  const drafts = new Map<string, string>();
  const headings = Array.from(root.closest('article')!.querySelectorAll<HTMLElement>(
    '.prose :is(h1,h2,h3,h4,h5,h6)[id]',
  ));
  for (const heading of headings) {
    section.add(new Option(heading.textContent?.trim() || heading.id, heading.id));
  }

  // Allow for a second row of links on small screens or with enlarged text.
  const nav = document.querySelector('.site-header nav');
  if (nav && 'ResizeObserver' in window) {
    new ResizeObserver(() => {
      trigger.style.setProperty('--nav-height', nav.getBoundingClientRect().height + 'px');
    }).observe(nav);
  }

  function readingPosition() {
    const line = Math.min(220, window.innerHeight / 3);
    let anchor = '';
    for (const heading of headings) {
      const top = heading.getBoundingClientRect().top;
      // Prefer the linked section even if its first child is also above the reading line.
      if (heading.matches(':target') && top >= -1 && top < window.innerHeight &&
        (top <= line || window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1)) return heading.id;
      if (top <= line) anchor = heading.id;
    }
    return anchor;
  }

  let saved: PostNote | undefined;
  function actions() {
    save.disabled = !editor.value.trim() || editor.value.trim() === saved?.text;
    remove.hidden = !saved;
    save.textContent = saved ? 'Save changes' : 'Save note';
    status.textContent = drafts.has(section.value) ? 'Unsaved draft' : '';
  }

  function compose(posts = getPostNotes()) {
    saved = posts.find(note => note.path === path && note.anchor === section.value);
    editor.value = drafts.get(section.value) ?? saved?.text ?? '';
    actions();
  }

  function history(posts: PostNote[]) {
    const articles = posts
      .filter(note => note.path.startsWith('/posts/'))
      .map(({ title, heading, path, anchor, text, updated }) => ({
        title, heading, href: path + '#' + encodeURIComponent(anchor), text, updated,
      }));
    const books = getBookNotes().map(note => ({ ...note, heading: null }));
    const notes = [...articles, ...books].sort((a, b) => b.updated - a.updated);
    empty.hidden = notes.length > 0;
    list.replaceChildren();
    for (const note of notes) {
      const row = template.content.cloneNode(true) as DocumentFragment;
      const link = row.querySelector('a')!;
      link.href = note.href;
      link.onclick = () => dialog.close();
      const article = note.heading !== null;
      row.querySelector('small')!.textContent = article ? note.title : 'Book';
      row.querySelector('strong')!.textContent = article ? note.heading || 'Article opening' : note.title;
      const body = row.querySelector('p')!;
      const more = row.querySelector('button')!;
      const preview = note.text.slice(0, 180).trimEnd();
      body.textContent = note.text;
      if (preview.length < note.text.length) {
        more.hidden = false;
        const show = (full: boolean) => {
          more.setAttribute('aria-expanded', String(full));
          more.textContent = full ? 'Show less' : 'Show more';
          body.textContent = full ? note.text : preview + '…';
        };
        more.onclick = () => show(more.getAttribute('aria-expanded') !== 'true');
        show(false);
      }
      list.append(row);
    }
  }

  function update(text: string) {
    const heading = section.selectedOptions[0].text;
    const persisted = savePostNote({ path, title, heading, anchor: section.value, text, updated: Date.now() });
    local.toggleAttribute('data-temporary', !persisted);
    local.textContent = persisted ? localMessage : 'Browser storage unavailable. Changes last only on this page.';
    drafts.delete(section.value);
    const posts = getPostNotes();
    compose(posts);
    history(posts);
    status.textContent = !persisted ? 'Changes kept in memory only.' : text ? 'Note saved.' : 'Note deleted.';
  }

  editor.oninput = () => {
    if (editor.value.trim() === (saved?.text ?? '')) drafts.delete(section.value);
    else drafts.set(section.value, editor.value);
    actions();
  };
  editor.onkeydown = event => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      if (!save.disabled) form.requestSubmit();
    }
  };
  form.onsubmit = event => {
    event.preventDefault();
    if (!save.disabled) update(editor.value.trim());
  };
  remove.onclick = () => {
    if (window.confirm('Delete this section note?')) update('');
  };
  section.onchange = () => compose();
  trigger.onclick = () => {
    section.value = readingPosition();
    const posts = getPostNotes();
    compose(posts);
    history(posts);
    dialog.showModal();
    dialog.scrollTop = 0;
  };
  dialog.querySelector<HTMLButtonElement>('[data-close]')!.onclick = () => dialog.close();
  function refresh() {
    if (!dialog.open) return;
    const posts = getPostNotes();
    history(posts);
    if (!drafts.has(section.value)) compose(posts);
  }
  window.addEventListener('reading-notes-changed', refresh);
  window.addEventListener('storage', refresh);
  trigger.hidden = false;
}

document.querySelectorAll<HTMLElement>('[data-article-notes]').forEach(attachNotes);
