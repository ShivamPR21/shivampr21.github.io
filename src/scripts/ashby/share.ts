import { books, leaves, type Book } from '../../lib/ashby';

const home = 'https://immortalmachine.co/ashby/';
type Mode = 'guide' | 'book' | 'text';

// Build links from public metadata only. The reader URL may contain local state.
function destination(id?: Book, page = 1, mode: Mode = 'text') {
  if (!id) return {
    url: home, kind: 'Immortal Machine', title: 'The reading room',
    detail: 'Scan to explore the books of Ashby and Wiener.', filename: 'reading-room',
  };

  const { title, chapters } = books[id];
  if (id === 'brain' || mode === 'guide') {
    const index = Math.max(0, chapters.filter(c => c.page <= page).length - 1);
    const chapter = chapters[index];
    const folio = id === 'brain' ? chapter.page : page;
    return {
      url: home + `#${id}/${folio}/guide`,
      kind: `Public guide · Chapter ${index + 1}`, title, detail: chapter.title,
      filename: `${id}-guide-${index + 1}`,
    };
  }

  const leaf = leaves[id].find(item => item.page === page) ?? leaves[id].find(item => item.page === 1)!;
  return {
    url: home + `#${id}/${leaf.page}/${mode}`,
    kind: mode === 'book' ? 'Original scan' : 'Digital text',
    title, detail: leaf.page > 0 ? 'Page ' + leaf.label : 'Front matter · ' + leaf.label,
    filename: `${id}-${mode}-${leaf.label}`,
  };
}

let revision = 0;
export function showShare(id?: Book, page?: number, mode?: Mode): void {
  const current = ++revision;
  const target = destination(id, page, mode);
  const field = document.querySelector<HTMLTextAreaElement>('#share-url')!;
  const download = document.querySelector<HTMLAnchorElement>('#share-download')!;
  const image = document.querySelector<HTMLImageElement>('#share-qr')!;
  const loading = document.getElementById('share-loading')!;
  const status = document.getElementById('share-status')!;
  document.getElementById('share-kind')!.textContent = target.kind;
  document.getElementById('share-title')!.textContent = target.title;
  document.getElementById('share-detail')!.textContent = target.detail;
  field.value = target.url;
  status.textContent = '';
  image.hidden = download.hidden = true;
  image.removeAttribute('src');
  download.removeAttribute('href');
  loading.hidden = false;
  loading.textContent = 'Preparing QR code…';

  document.getElementById('share-copy')!.onclick = async () => {
    try {
      await navigator.clipboard.writeText(target.url);
      if (current === revision) status.textContent = 'Link copied.';
    } catch {
      if (current !== revision) return;
      field.focus();
      field.select();
      status.textContent = 'Automatic copy failed. Use Copy on the selected link.';
    }
  };
  download.onclick = () => { status.textContent = 'PNG download requested.'; };

  // One print-size PNG serves as preview and download. Keep five clear modules
  // around the code and use fixed ink and paper colours in both reader themes.
  void import('qrcode').then(({ default: QRCode }) => QRCode.toDataURL(target.url, {
    type: 'image/png', errorCorrectionLevel: 'Q', margin: 5, scale: 32,
    color: { dark: '#142925', light: '#ffffff' },
  })).then(png => {
    if (current !== revision) return;
    image.src = download.href = png;
    download.download = target.filename + '-qr.png';
    image.hidden = download.hidden = false;
    loading.hidden = true;
  }).catch(() => {
    if (current === revision) loading.textContent = 'QR code unavailable. You can still copy the link.';
  });
}
