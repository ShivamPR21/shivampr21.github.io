import { test } from 'node:test';
import assert from 'node:assert/strict';
import { books, leaves, bookIDs } from '../src/lib/ashby.ts';

for (const id of bookIDs) {
  const pages = leaves[id];
  test(id + ' chapter metadata and guide coverage', () => {
    assert.equal(books[id].chapters.length, id === 'brain' ? 22 : 14);
    let previous = 0;
    for (const chapter of books[id].chapters) {
      assert.ok(chapter.page > previous);
      const leaf = pages.find(l => l.page === chapter.page);
      assert.equal(leaf.sheet, chapter.sheet);
      assert.equal(leaf.side, chapter.side);
      assert.equal(chapter.body.length, 2);
      assert.ok(chapter.title && chapter.intro && chapter.question);
      previous = chapter.page;
    }
  });
  test(id + ' front matter, section breaks and final folios', () => {
    assert.equal(pages.at(-1).page, books[id].last);
    assert.equal(pages.at(-1).sheet, books[id].sheets);
    assert.equal(pages[0].sheet, 1);
    assert.equal(new Set(pages.map(l => l.sheet + l.side)).size, pages.length);
    const absent = [];
    for (let page=1; page<=books[id].last; page++) {
      if (!pages.some(p => p.page === page)) absent.push(page);
    }
    assert.deepEqual(absent, id === 'brain' ? [240] : [8,118,120,192,194,288]);
    const references = id === 'brain' ? [[238,246],[239,247],[241,248],[286,293]]
      : [[1,5],[72,41],[73,42],[160,86],[161,87],[218,116],[219,117],[264,140],[265,141],[274,146],[295,156]];
    for (const [page, sheet] of references) assert.equal(pages.find(l=>l.page===page).sheet,sheet);
  });
}

import { readFileSync } from 'node:fs';
import plates from '../content/plates.json' with {type:'json'};

test('published transcription carries the Estate notice and all nonblank folios', () => {
  const source = readFileSync(new URL('../content/editions/cybernetics.md',import.meta.url),'utf8');
  assert.ok(source.includes('Copyright © 1956, 1999 by The Estate of W. Ross Ashby'));
  assert.ok(source.includes('providing this copyright statement is included'));
  const pages = [...source.matchAll(/<!-- printed-page: (-?\d+) -->/g)].map(m=>Number(m[1]));
  assert.deepEqual(pages, leaves.cybernetics.map(l=>l.page));
});
test('each chapter has a separate study diagram and equation', () => {
  for (const id of bookIDs) {
    assert.equal(plates[id].length, books[id].chapters.length);
    assert.ok(plates[id].every(p => p.tex && p.caption && p.mermaid.startsWith('flowchart ')));
  }
});
