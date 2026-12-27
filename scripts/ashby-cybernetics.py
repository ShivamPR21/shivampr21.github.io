# /// script
# requires-python = ">=3.11"
# dependencies = ["pymupdf==2.3"]
# ///
"""Extract the 1999 educational edition. Run uv run scripts/ashby-cybernetics.py.

Requires content/editions/cybernetics.pdf from the W. Ross Ashby Digital Archive.
On macOS, Vision reads the scanned answer key. Elsewhere its pages link
back to the original. Keep the permission statement with any distribution.
"""
from __future__ import annotations

import hashlib
import json
import re
import shutil
import subprocess
import sys
import unicodedata
from pathlib import Path

import pymupdf as fitz

ROOT = Path(__file__).resolve().parents[1]
PDF = ROOT / 'content/editions/cybernetics.pdf'
CACHE = ROOT / 'tmp/cyber/answers'
OUT = ROOT / 'tmp/cybernetics.json'
SHA = '26bd434d9b5d8e430c9b6aea107983249a7196b438502d4624847ab7b8c15da6'
SCAN = '{{scan}}'

VISION = """
import Foundation
import Vision
for arg in CommandLine.arguments.dropFirst() {
    let source = URL(fileURLWithPath: arg)
    let request = VNRecognizeTextRequest()
    request.revision = VNRecognizeTextRequestRevision2
    request.usesCPUOnly = true
    request.recognitionLevel = .accurate
    request.recognitionLanguages = ["en-US"]
    request.usesLanguageCorrection = false
    let reader = VNImageRequestHandler(url: source, options: [:])
    do { try reader.perform([request]) } catch { print(error); break }
    var lines = [[String:Any]]()
    for result in request.results ?? [] {
        guard let best = result.topCandidates(1).first else { continue }
        let box = result.boundingBox
        lines.append(["x": box.minX, "y": 1 - box.midY, "text":best.string])
    }
    let data = try JSONSerialization.data(withJSONObject: lines)
    try data.write(to: source.deletingPathExtension().appendingPathExtension("json"))
}
"""


def sheet(p):
    if p <= 0:
        return (p + 7) // 2 + 1
    return p // 2 + 5 + sum(p >= n for n in (73, 161, 219, 265))


def vision(doc):
    if sys.platform != 'darwin' or not shutil.which('swift'):
        return
    CACHE.mkdir(parents=True, exist_ok=True)
    paths = []
    for p in range(274, 288):
        path = CACHE / f'{p}.png'
        if path.with_suffix('.json').exists():
            continue
        left = 421 if p % 2 else 74
        image = doc[sheet(p)-1].get_pixmap(matrix=fitz.Matrix(4, 4),
                                          clip=fitz.Rect(left, 10, left+340, 572))
        image.save(path)
        paths.append(path)
    if paths:
        subprocess.run(['swift', '-', *paths], input=VISION, text=True, check=False)


def answer(p):
    path = CACHE / f'{p}.json'
    if not path.exists():
        return SCAN
    lines = json.loads(path.read_text())
    out = [SCAN]
    for item in lines:
        text = item['text'].strip()
        if not text or item['y'] < .065 or item['y'] > .94 or text == str(p):
            continue
        if (re.search(r'[^\x20-\x7e£°–—‘’“”•…→←↔×−α-ω]', text)
                or re.search(r'\$|\b108[ (,_-]|\b108n', text)
                or (not re.search(r'[a-zA-Z]{3}', text)
                    and not re.match(r'^\d+/\d+[.:]', text))):
            if out[-1] != SCAN:
                out.append(SCAN)
            continue
        if re.match(r'^(?:ANSWERS|\d+[/|]\d+[.:])', text):
            out.append(text)
        elif out[-1] == SCAN:
            out.append(text)
        else:
            out[-1] = join(out[-1], text)
    return '\n\n'.join(out)


def join(a, b):
    if re.search('[a-zA-Z]-$', a) and re.match('[a-z]', b):
        return a[:-1] + b
    return (a + ' ' + b).strip()


def read_sheet(pg):
    sides = {True: [], False: []}
    matrix = pg.rotation_matrix
    data = pg.get_text('dict', flags=fitz.TEXTFLAGS_DICT & ~fitz.TEXT_PRESERVE_IMAGES)
    for block in data['blocks']:
        for line in block['lines']:
            for s in line['spans']:
                text = unicodedata.normalize('NFKC', s['text'])
                if not text.strip():
                    continue
                x, y = fitz.Point(s['origin']) * matrix
                end = (fitz.Rect(s['bbox']) * matrix).x1
                sides[x < 421].append((x, y, end, s['size'], text))
    images = [fitz.Rect(im['bbox']) * matrix for im in pg.get_image_info()]
    images += [d['rect'] * matrix for d in pg.get_drawings()
               if d['rect'].height + d['rect'].width > 25 and d['type'] != 'f']
    return sides, images


def rows_for(spans, p):
    # Formula subscripts and superscripts sit just outside the baseline.
    rows = []
    for part in sorted(spans, key=lambda s: s[1]):
        if not rows or part[1] - rows[-1][0][1] > 4.65:
            rows.append([])
        rows[-1].append(part)
    for row in rows:
        row.sort()
        baseline = max(row, key=lambda s: s[3])[1]
        size = max(s[3] for s in row)
        x = row[0][0]
        prior = 0
        text = ''
        for start, y, end, fs, value in row:
            if p > 0 and p < 289 and fs < size*.82 and abs(y-baseline) >= 1.8 and re.fullmatch(r'[A-Za-z0-9+-]{1,5}', value.strip()):
                mark = '_' if y > baseline else '^'
                value = mark + '{' + value.strip() + '}' + (' ' if value.endswith(' ') else '')
                text = text.rstrip()
            elif start - prior > 1.05:
                text += ' '
            text += value
            prior = end
        text = re.sub(r'\s+', ' ', text).strip()
        if not text:
            continue
        if p > -5 and (baseline < 50 or (baseline > 510 and re.fullmatch(r'[0-9ivx]+', text))):
            continue
        yield (baseline, x, size, text)


LATEX = dict(zip('αβγδεηθρπξΣ→←↔×≥∞⋅', 'alpha beta gamma delta epsilon eta theta rho pi xi Sigma to leftarrow leftrightarrow times ge infty cdot'.split()))


def math_text(s):
    return ''.join(('\\'+LATEX[c]+' ') if c in LATEX else c for c in s).translate(str.maketrans('–−—⁄','---/'))


def markup(s):
    s = re.sub(r'^([0-9]{1,2}/[0-9]{1,2}\.)(?=\s|[A-Z])', r'**\1** ', s)
    s = re.sub(r'^\*?Ex\.\s*([0-9]+[.:])', lambda m: '**'+m.group(0)+'** ', s)
    s = re.sub(r"(?:\blog|[A-Za-z0-9α-π]'*|\([a-z]'?\))(?:[_^]\{[A-Za-z0-9+-]+\})+", lambda m: '$'+math_text(m.group()).replace('log',r'\log')+'$', s)
    return re.sub(' +', ' ', s).strip()


def build_page(p, data):
    left = p % 2 == (1 if p <= 0 else 0)
    sides, images = data
    spans = sides[left]
    rows = list(rows_for(spans, p))
    if p in (-7, -6, -5):
        # Keep every line of the electronic edition's rights panel in order.
        if p == -7:
            return '\n\n'.join(' '.join(r[3] for r in rows[i:j]) for i,j in
                [(0,2),(2,4),(4,7),(7,11),(11,13),(13,14),(14,17),(17,19),(19,21),(21,23),(23,None)])
        return '\n\n'.join(r[3] for r in rows)
    if p in (-1, 0):
        return '\n\n'.join(re.sub(r'(?:\.\s*){2,}', ' — ', r[3]) for r in rows)
    if p >= 289:
        # Read each index column from top to bottom.
        mid = 223 if left else 594
        groups = [[], [], []]
        for s in spans:
            groups[0 if s[1] < (150 if p==289 else 70) else 1 if s[0] < mid else 2].append(s)
        return '\n\n'.join(r[3] for g in groups for r in rows_for(g, p) if r[1] and r[0] > 65)
    if p in (7,119,193):
        return '\n\n'.join(['## '+rows[0][3], '## '+rows[1][3],
                            ' '.join(r[3] for r in rows[2:-1]), rows[-1][3]])

    content = []
    def emit(text):
        if text and (not content or text != SCAN or content[-1] != SCAN):
            content.append(text)

    for rect in images:
        if (rect.x0 < 421) == left and rect.y1 > 90 and rect.y0 < 520:
            rows.append(((rect.y0 + rect.y1)/2, rect.x0, 0, SCAN))
    margin = 470.75 if not left else (66.1 if any(t.startswith('Chapter ') and fs > 12 for _,_,fs,t in rows) else 86.38)
    prev_y = 0
    prev_size = 0
    paragraph = ''
    for y, x, size, text in sorted(rows):
        # The dated electronic edition has two mistyped section markers.
        # Normalize the navigational labels only, keeping the facsimile intact.
        if p == 75:
            text = re.sub(r'^S/4\. Cycle\.', '5/4. Cycle.', text)
        if p == 251:
            text = re.sub(r'^3\|11\. Design', '13/11. Design', text)
        if p == 142:
            text = text.replace('U-^{1}', 'U^{-1}')
        gap = y - prev_y
        indent = x - margin
        heading = (re.fullmatch(r'Chapter \d+', text) or
                   (re.search(r'\b[A-Z]{3,15}\b', text) and re.fullmatch('[A-Z, .–—-]+', text)))
        math = bool(re.search(r'[=+→×≥]|\blog(?:_| )', text) and not re.search(r'[a-z]{4}', text) and not re.search(r'[\\$#&%]|\bEx\.',text))
        complex_line = bool(text == SCAN or re.search(r'[\ue000-\uf8ff↓]|---|^[_^]\{|\(\s*,\s*,', text) or
                            (math and (text.count('→') >= 2 and not re.search(r'→\s*\w+\s*→', text))) or
                            (not heading and indent > 18 and not math and
                             (len(text) < 4 or not re.search(r'[A-Za-z]{3}', text))))
        separate = (heading or complex_line or math or gap > max(14.5, size*1.45) or
                    re.match(r'^(?:\d+/\d+[.]|\*?Ex\.\s*\d|Fig\.\s*\d)', text) or
                    (size > 9.7 and (7 <= indent <= 12 or prev_size < 9.5)) or
                    (size < 9.5 and prev_size > 9.7) or p==273 and indent < 4)
        if separate:
            emit(markup(paragraph))
            paragraph = ''
        if complex_line:
            emit(SCAN)
        elif heading:
            if size > 12 and len(content) == 2 and content[0].startswith('## Chapter '):
                content[-1] += ' '+text
            else:
                emit('## '+text)
        elif math:
            emit('$$\n'+math_text(text).replace('log',r'\log ')+'\n$$')
        else:
            paragraph = join(paragraph,text)
        prev_y,prev_size = y,size
    emit(markup(paragraph))
    return '\n\n'.join(content) or SCAN


def main():
    if hashlib.sha256(PDF.read_bytes()).hexdigest() != SHA:
        raise ValueError('Archive edition changed. Review permissions and pagination.')
    doc = fitz.open(PDF)
    vision(doc)
    pages = {}
    number = None
    for p in range(-7, 296):
        if p in (8, 118, 120, 192, 194, 288):
            continue
        if 274 <= p <= 287:
            pages[p] = answer(p)
            continue
        if number != sheet(p):
            number = sheet(p)
            data = read_sheet(doc[number-1])
        pages[p] = build_page(p, data)
    assert len(pages) == 297 and all(pages.values())
    assert 'Copyright © 1956, 1999 by The Estate of W. Ross Ashby' in pages[-7]
    assert 'providing this copyright statement is included' in pages[-7]
    assert sum('## Chapter ' in value for value in pages.values()) == 14
    assert all(value.count('$') % 2 == 0 for value in pages.values())
    OUT.write_text(json.dumps(pages, ensure_ascii=False, indent=2)+'\n', encoding='utf8')
    print(f'{len(pages)} pages. {sum(SCAN in v for v in pages.values())} with source checks.')
    print(f'{sum(pages[p] != SCAN for p in range(274,288))} scanned answer pages read by Vision.')


if __name__ == '__main__':
    main()
