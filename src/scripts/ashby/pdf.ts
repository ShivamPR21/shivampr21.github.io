import {
  getDocument, GlobalWorkerOptions, Util,
  type PDFDocumentProxy, type PDFPageProxy,
} from 'pdfjs-dist';
import workerURL from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import faxURL from 'pdfjs-dist/wasm/jbig2.wasm?url';
import symbolFontURL from 'pdfjs-dist/standard_fonts/FoxitSymbol.pfb?url';
import { books, type Book, type Leaf } from '../../lib/ashby';
import '../../styles/leaf.css';

GlobalWorkerOptions.workerSrc = workerURL;

// This edition does not embed its mathematical symbols. Resolve PDF.js's
// standard Symbol font from this build, including when reading a local file.
// The font is distributed under pdfjs-dist/standard_fonts/LICENSE_FOXIT.
class EditionAssets {
  async fetch({ filename }: { filename: string }) {
    const url = filename === 'jbig2.wasm' ? faxURL : filename === 'FoxitSymbol.pfb' ? symbolFontURL : undefined;
    if (!url) throw new Error('Unexpected asset in this edition.');
    const response = await fetch(url);
    if (!response.ok) throw new Error('Unable to load the edition assets.');
    return new Uint8Array(await response.arrayBuffer());
  }
}

export async function openPDF(id: Book, data: Uint8Array<ArrayBuffer>): Promise<PDFDocumentProxy> {
  const edition = books[id];
  if (new TextDecoder().decode(data.subarray(0, 5)) !== '%PDF-') {
    throw new Error('This file is not a PDF.');
  }
  const task = getDocument({
    data, BinaryDataFactory: EditionAssets, useSystemFonts: true,
    disableWorkerRendering: true, useWorkerFetch: false,
  });
  try {
    const doc = await task.promise;
    const view = (await doc.getPage(1)).getViewport({ scale: 1 });
    const [width, height] = id === 'brain' ? [337, 536] : id === 'wiener' ? [364, 576] : [842, 595];
    if (doc.numPages !== edition.sheets || Math.abs(view.width - width) > 1 ||
        Math.abs(view.height - height) > 1) {
      throw new Error(`Please choose the ${edition.sheets}-sheet archive PDF of ${edition.title}.`);
    }
    return doc;
  } catch (error) {
    await task.destroy();
    throw error;
  }
}

// All coordinates are in displayed points, after PDF.js applies the page's
// intrinsic rotation. The answer scans extend closer to the gutter than the
// typeset pages. The left-hand chapter openings shift 20 points outwards.
function frame(page: PDFPageProxy, leaf: Leaf) {
  const { width, height } = page.getViewport({ scale: 1 });
  if (leaf.side === 'full') return { x: 0, y: 0, width, height };
  const left = leaf.side === 'left';
  if (leaf.page >= 274 && leaf.page <= 287) {
    return { x: left ? 74 : 421, y: 10, width: 340, height: 572 };
  }
  const opening = books.cybernetics.chapters.some(c => c.page === leaf.page);
  return { x: left ? (opening ? 48 : 68) : 452, y: 20, width: 310, height: 535 };
}

interface Run {
  x: number;
  y: number;
  angle: number;
  width: number;
  height: number;
  text: string;
}

async function sheetText(page: PDFPageProxy) {
  const viewport = page.getViewport({ scale: 1 });
  const { items } = await page.getTextContent();
  const sides: Record<'left' | 'right', Run[]> = { left: [], right: [] };
  for (const item of items) {
    if (!('str' in item) || !item.str.trim() || !item.width) continue;
    const [a, b, , , x, y] = Util.transform(viewport.transform, item.transform);
    const side = x < viewport.width / 2 ? 'left' : 'right';
    sides[side].push({
      x, y, angle: Math.atan2(b, a) * 180 / Math.PI,
      width: item.width, height: item.height, text: item.str,
    });
  }
  // In the source stream each folio precedes the body. Preserve the rest of
  // that order for equations, superscripts and the two-column index.
  for (const runs of Object.values(sides)) {
    if (runs[0]?.y > 510) runs.push(runs.shift()!);
  }
  return sides;
}

function textLayer(runs: Run[], box: ReturnType<typeof frame>) {
  const namespace = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(namespace, 'svg');
  svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  for (const run of runs) {
    const text = document.createElementNS(namespace, 'text');
    text.setAttribute('x', String(run.x));
    text.setAttribute('y', String(run.y));
    text.setAttribute('font-size', String(run.height));
    text.setAttribute('textLength', String(run.width));
    text.setAttribute('lengthAdjust', 'spacingAndGlyphs');
    if (run.angle) text.setAttribute('transform', `rotate(${run.angle} ${run.x} ${run.y})`);
    text.textContent = run.text;
    svg.append(text);
  }
  return svg;
}

export async function renderLeaf(doc: PDFDocumentProxy, leaf: Leaf): Promise<HTMLElement> {
  const page = await doc.getPage(leaf.sheet);
  try {
    const box = frame(page, leaf);
    const scale = 1800 / box.width;
    const viewport = page.getViewport({ scale, offsetX: -box.x * scale, offsetY: -box.y * scale });
    const result = document.createElement('div');
    result.className = 'leaf';
    const canvas = document.createElement('canvas');
    canvas.width = 1800;
    canvas.height = Math.ceil(box.height * scale);
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `Scanned page ${leaf.label}`);
    result.append(canvas);
    await page.render({ canvas, viewport }).promise;

    if (leaf.side !== 'full') {
      const runs = (await sheetText(page))[leaf.side];
      if (runs.length) {
        canvas.setAttribute('aria-hidden', 'true');
        result.append(textLayer(runs, box));
      }
    }
    return result;
  } finally {
    // Release the decoded 500 dpi scan rather than retaining an entire book.
    page.cleanup();
  }
}
