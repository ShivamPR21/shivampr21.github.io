import { readKey, decryptEdition } from '../../lib/qr-edition';
import { scanQR, readQRFile } from './qr-camera';

type Open = (bytes: Uint8Array<ArrayBuffer>, signal: AbortSignal) => Promise<void>;

// One instance per protected work. No credentials, QR values or plaintext
// are persisted, even when several readers use the same browser.
export function bindUnlock(root: HTMLElement, open: Open) {
  const id = root.dataset.work!;
  const asset = new URL(root.dataset.src!, location.origin);
  const digest = root.dataset.digest!;
  const camera = root.querySelector<HTMLButtonElement>('[data-camera]')!;
  const choose = root.querySelector<HTMLButtonElement>('[data-choose]')!;
  const cancel = root.querySelector<HTMLButtonElement>('[data-cancel]')!;
  const input = root.querySelector('input')!;
  const video = root.querySelector('video')!;
  const status = root.querySelector<HTMLElement>('[role=status]')!;
  let pending: AbortController | undefined;
  function message(text = '', error = false) {
    status.toggleAttribute('data-error', error);
    status.textContent = text;
  }
  function reset() {
    pending?.abort();
    pending = undefined;
    video.hidden = cancel.hidden = true;
    camera.hidden = choose.hidden = false;
    input.value = '';
    message();
  }
  reset();
  if (!crypto.subtle || asset.origin !== location.origin) {
    message('Open this page on its secure site to unlock it.', true);
    camera.hidden = choose.hidden = true;
    return reset;
  }
  async function unlock(image?: File) {
    if (pending) return;
    pending = new AbortController();
    const { signal } = pending;
    camera.hidden = choose.hidden = true;
    cancel.hidden = false;
    video.hidden = !!image;
    message(image ? 'Reading image…' : 'Point your camera at the private code.');
    let failure = image ? 'Choose a clear PNG or JPEG of your private QR.' :
      'Camera unavailable. Allow camera access or choose a QR image.';
    try {
      const key = await readKey(id, await (image ? readQRFile(image,signal) : scanQR(video,signal)));
      if (signal.aborted) return;
      video.hidden = true;
      if (!key) {
        message('Use the private QR for this edition. A public sharing code opens a link.', true);
        return;
      }
      message('Opening encrypted edition…');
      failure = 'The encrypted file could not be loaded. Check your connection and try again.';
      asset.searchParams.set('v',digest.slice(0,16));
      const response = await fetch(asset, { mode:'same-origin', credentials:'omit', redirect:'error', signal });
      if (!response.ok) throw new Error();
      const ciphertext = await response.arrayBuffer();
      if (signal.aborted) return;
      failure = 'Unable to unlock this edition. Check that you have its current private QR.';
      const bytes = await decryptEdition(id,digest,key,ciphertext);
      try {
        if (signal.aborted) return;
        failure = 'The edition could not be displayed. Try reopening it.';
        await open(bytes, signal);
        if (!signal.aborted) message();
      } finally { bytes.fill(0); }
    } catch (error) {
      if (!signal.aborted) {
        if (error instanceof DOMException && error.name === 'AbortError') message();
        else message(failure,true);
      }
    } finally {
      if (!signal.aborted) {
        pending = undefined;
        video.hidden = cancel.hidden = true;
        camera.hidden = choose.hidden = false;
      }
    }
  }
  camera.onclick = () => void unlock();
  choose.onclick = () => input.click();
  cancel.onclick = () => { reset(); camera.focus(); };
  input.onchange = () => {
    const file = input.files?.[0];
    input.value = '';
    if (file) void unlock(file);
  };
  return () => {
    reset();
    camera.onclick = choose.onclick = cancel.onclick = input.onchange = null;
  };
}
