import { bindUnlock } from './qr-unlock';
import type { PDFDocumentProxy } from 'pdfjs-dist';

const el = (id:string) => document.getElementById(id)!;
const unlock = el('get-copy').querySelector<HTMLElement>('[data-qr-unlock]')!;
let cleanup: (() => void) | undefined;

export function clearAccess() {
  cleanup?.();
  cleanup = undefined;
  unlock.hidden = true;
}

export function askForCopy(ready: (doc: PDFDocumentProxy, pages: Record<string,string>) => void) {
  el('access-title').textContent = 'Unlock the full book';
  el('get-copy').hidden = false;
  el('privacy').hidden = false;
  el('get-pdf').hidden = true;
  el('load-instructions').textContent = 'Scan the owner’s private QR or choose its image on this device. Your browser reads the code locally and opens the encrypted edition (19 MB).';
  unlock.hidden = false;
  cleanup = bindUnlock(unlock, async (bytes, signal) => {
    const pdf = await import('./pdf');
    if (signal.aborted) return;
    const split = 4 + new DataView(bytes.buffer).getUint32(0);
    const pages = JSON.parse(new TextDecoder().decode(bytes.subarray(4,split)));
    const doc = await pdf.openPDF('brain', bytes.slice(split));
    if (signal.aborted) { await doc.loadingTask.destroy(); return; }
    ready(doc,pages);
  });
}
