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
let download: AbortController | undefined;

export function clearAccess() {
  attempt++;
  download?.abort();
  download = undefined;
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
  catch { if (token === attempt) toast('Local storage unavailable. The encrypted file can still be opened.'); }
  if (token !== attempt) return;
  function fields() {
    form.hidden = false;
    el('file-label').hidden = !!saved;
    picker.required = false;
    el('remove').hidden = !saved;
    el('load-instructions').textContent = saved
      ? 'Sign in to unlock the encrypted copy on this device.'
      : 'Sign in to read the owner’s edition. This browser will download the encrypted book (19 MB) and unlock it on your device.';
    submit.disabled = false;
    submit.textContent = 'Unlock book';
  }
  fields();
  el('remove').onclick = async () => {
    if (!confirm('Remove this browser’s copy? Signing in again will download the encrypted file.')) return;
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
    let file = saved || picker.files?.[0];
    if (file && file.size > 25 * 1024 * 1024) {
      error.textContent = 'Select the encrypted .ashby file.';
      return;
    }
    const credentials = account.value.trim() + '\n' + password.value;
    password.value = '';
    error.textContent = '';
    submit.disabled = true;
    if (!file) {
      submit.textContent = 'Downloading encrypted book…';
      download = new AbortController();
      try {
        const response = await fetch('/ashby/edition/brain.ashby', {
          signal:download.signal, mode:'same-origin', credentials:'omit', redirect:'error',
        });
        if (!response.ok) throw new Error('Missing encrypted edition');
        file = await response.blob();
      } catch {
        if (token !== attempt) return;
        fields();
        error.textContent = 'Download failed. Try again or select your encrypted file below.';
        return;
      }
      if (token !== attempt) return;
      download = undefined;
    }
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
        catch { toast('Local storage unavailable. You may need to download the book again.'); }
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
