import { decrypt, storedCopy } from './private-copy';
import { toast } from './notebook';
import type { PDFDocumentProxy } from 'pdfjs-dist';

const el = (id:string) => document.getElementById(id)!;
const form = el('unlock') as HTMLFormElement;
const picker = el('local-file') as HTMLInputElement;
const account = el('account') as HTMLInputElement;
const password = el('password') as HTMLInputElement;
const submit = el('unlock-btn') as HTMLButtonElement;
const error = el('file-error');
let attempt = 0;

export function clearAccess() {
  attempt++;
  form.reset();
  form.onsubmit = null;
  el('remove').onclick = null;
  form.hidden = true;
  error.textContent = '';
}

export async function askForCopy(ready: (doc: PDFDocumentProxy, pages: Record<string,string>) => void) {
  const token = ++attempt;
  el('access-title').textContent = 'Private reading';
  el('get-copy').hidden = false;
  el('privacy').hidden = false;
  el('get-pdf').hidden = true;
  el('load-instructions').textContent = 'Checking this browser…';
  if (!crypto.subtle) {
    el('load-instructions').textContent = 'Use HTTPS to read your encrypted book.';
    return;
  }
  let saved: Blob | undefined;
  try { saved = await storedCopy('read'); }
  catch { if (token === attempt) toast('Browser storage unavailable. Select the encrypted file to unlock.'); }
  if (token !== attempt) return;
  function fields() {
    form.hidden = false;
    el('file-label').hidden = !!saved;
    picker.required = !saved;
    el('remove').hidden = !saved;
    el('load-instructions').textContent = saved
      ? 'Sign in to unlock the encrypted copy on this device.'
      : 'The full book is for the site owner. On a new device, select the encrypted copy once, then enter your credentials.';
    submit.disabled = false;
    submit.textContent = 'Unlock book';
  }
  fields();
  el('remove').onclick = async () => {
    if (!confirm('Remove this browser’s copy? You will need the original encrypted file to sign in again.')) return;
    try {
      await storedCopy('remove');
      if (token !== attempt) return;
      form.reset();
      saved = undefined;
      error.textContent = '';
      fields();
    } catch { error.textContent = 'Could not remove the saved copy.'; }
  };
  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const file = saved || picker.files?.[0];
    if (!file || file.size > 25 * 1024 * 1024) {
      error.textContent = 'Select the encrypted .ashby file.';
      return;
    }
    const credentials = account.value.trim() + '\n' + password.value;
    password.value = '';
    error.textContent = '';
    submit.disabled = true;
    submit.textContent = 'Unlocking…';
    try {
      const bytes = await decrypt(file, credentials);
      if (token !== attempt) { bytes.fill(0); return; }
      const pdf = await import('./pdf');
      const split = 4 + new DataView(bytes.buffer).getUint32(0);
      const pages = JSON.parse(new TextDecoder().decode(bytes.subarray(4,split)));
      const scan = bytes.slice(split);
      bytes.fill(0);
      const doc = await pdf.openPDF('brain', scan);
      if (token !== attempt) { await doc.loadingTask.destroy(); return; }
      if (!saved) {
        try { await storedCopy('add',file); }
        catch { toast('Could not save on this device. Re-select your file next time.'); }
      }
      if (token !== attempt) { await doc.loadingTask.destroy(); return; }
      ready(doc,pages);
    } catch {
      if (token !== attempt) return;
      fields();
      error.textContent = 'Could not open the book. Check the encrypted file, username and password.';
    }
  };
}
