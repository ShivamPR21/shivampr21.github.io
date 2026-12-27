import { formatNotes, importNotes, maxBytes, parseNotes, shareableNotes, type Incoming, type ShareNote } from '../lib/note-transfer';

const dialog = document.querySelector<HTMLDialogElement>('#note-transfer')!;
const site = dialog.dataset.site!;
const catalog = JSON.parse(dialog.dataset.catalog!);
const button = (id:string) => dialog.querySelector<HTMLButtonElement>('#' + id)!;
const status = dialog.querySelector<HTMLElement>('#transfer-status')!;
const outgoing = dialog.querySelector<HTMLElement>('[data-outgoing]')!;
const incoming = dialog.querySelector<HTMLElement>('[data-incoming]')!;
const review = dialog.querySelector<HTMLElement>('#transfer-review')!;
const paste = dialog.querySelector<HTMLTextAreaElement>('#notes-paste')!;
const file = dialog.querySelector<HTMLInputElement>('#notes-file')!;
const fallback = dialog.querySelector<HTMLTextAreaElement>('#notes-copy-fallback')!;
let available:ShareNote[] = [];
let pending:Incoming[] = [];

function choices(list:HTMLElement, items:{title:string;text:string}[]) {
  list.replaceChildren(...items.map(({title,text},index) => {
    const row = document.createElement('label');
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.value = String(index);
    check.checked = list === incoming;
    const description = document.createElement('span');
    const name = document.createElement('strong');
    name.textContent = title;
    description.append(name,text);
    row.append(check,description);
    return row;
  }));
  list.scrollTop = 0;
}
function selected<T>(list:HTMLElement, items:T[]) {
  return Array.from(list.querySelectorAll<HTMLInputElement>('input:checked'),box => items[Number(box.value)]);
}
function updateSelection() {
  const count = selected(outgoing,available).length;
  const tooLarge = count > 1000 || new Blob([message()]).size > maxBytes;
  for (const id of ['notes-share','notes-copy','notes-download']) button(id).disabled = !count || tooLarge;
  button('notes-import').disabled = !incoming.querySelector(':checked');
  fallback.hidden = true;
  fallback.value = '';
  status.textContent = dialog.querySelector<HTMLElement>('#notes-send')!.hidden ? '' :
    tooLarge ? 'Select fewer notes to keep the message under 1 MB and 1,000 entries.' : count ? count + ' selected' : '';
}

function chooseTab(receive:boolean) {
  dialog.querySelector<HTMLElement>('#notes-send')!.hidden = receive;
  dialog.querySelector<HTMLElement>('#notes-receive')!.hidden = !receive;
  button('share-tab').setAttribute('aria-pressed',String(!receive));
  button('import-tab').setAttribute('aria-pressed',String(receive));
  if (!receive) {
    available = shareableNotes(site);
    choices(outgoing,available);
    if (!available.length) outgoing.textContent = 'Save a note first, or import a message from a friend.';
  }
  updateSelection();
  dialog.scrollTop = 0;
}
for (const trigger of document.querySelectorAll<HTMLElement>('[data-note-transfer]')) {
  trigger.onclick = () => { chooseTab(false); dialog.showModal(); };
}
button('transfer-close').onclick = () => dialog.close();
dialog.onclose = () => {
  available = []; pending = [];
  outgoing.replaceChildren(); incoming.replaceChildren();
  file.value = paste.value = fallback.value = '';
  review.hidden = true;
};
button('import-tab').onclick = () => chooseTab(true);
button('share-tab').onclick = () => chooseTab(false);
incoming.onchange = outgoing.onchange = updateSelection;
const message = () => formatNotes(site,selected(outgoing,available));
button('notes-share').hidden = typeof navigator.share !== 'function';
button('notes-share').onclick = async () => {
  try { await navigator.share({text:message()}); }
  catch (error) {
    if (!(error instanceof DOMException && error.name === 'AbortError')) status.textContent = 'Use Copy text or download the file to share.';
  }
};
button('notes-copy').onclick = async () => {
  const text = message();
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = 'Copied. Paste the message into WhatsApp or another app.';
  } catch {
    fallback.hidden = false;
    fallback.value = text;
    fallback.select();
    status.textContent = 'Copy the selected text to share it.';
  }
};
button('notes-download').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([message()],{type:'text/plain;charset=utf-8'}));
  a.download = 'reading-notes-' + site + '.txt';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href),1500);
};

function resetReview() {
  pending = [];
  incoming.replaceChildren();
  review.hidden = true;
  status.textContent = '';
}
function preview() {
  resetReview();
  try {
    pending = parseNotes(paste.value,site,catalog);
    choices(incoming,pending);
    review.hidden = false;
    updateSelection();
    button('notes-import').scrollIntoView({block:'nearest'});
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : 'Check the notes message.';
  }
}
paste.oninput = resetReview;
button('notes-preview').onclick = preview;
file.onchange = async () => {
  const pick = file.files?.[0];
  if (!pick) return;
  file.value = '';
  resetReview();
  if (pick.size > maxBytes) {status.textContent = 'Use a file under 1 MB.';return;}
  try {
    const text = await pick.text();
    if (!dialog.open) return;
    paste.value = text;
    preview();
  } catch {status.textContent = 'Could not read that file. Try pasting the text.';}
};
button('notes-import').onclick = () => {
  const {added,saved} = importNotes(selected(incoming,pending));
  window.dispatchEvent(new Event('reading-notes-changed'));
  resetReview();
  paste.value = '';
  status.textContent = !saved ? 'Storage unavailable. Imported notes last only on this page.' :
    !added ? 'These notes are already saved.' : 'Imported ' + added + (added === 1 ? ' note.' : ' notes.');
};
