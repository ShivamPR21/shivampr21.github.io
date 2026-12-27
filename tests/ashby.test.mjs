import { test } from 'node:test';
import assert from 'node:assert/strict';
import { books, leaves, bookIDs, readingPages, resolvePage } from '../src/lib/ashby.ts';

import sections from '../content/sections-cybernetics.json' with {type:'json'};
import { brainEdition } from '../src/lib/qr-edition.ts';

test('Cybernetics contents point to real pages inside each chapter', () => {
  const chapters = books.cybernetics.chapters;
  assert.equal(sections.length, chapters.length);
  for (const [i, group] of sections.entries()) {
    assert.ok(group.title);
    for (const entry of group.sections) {
      assert.ok(entry.title && entry.page >= chapters[i].page && entry.page < (chapters[i+1]?.page ?? 273));
      assert.equal(resolvePage('cybernetics', entry.page)?.page,entry.page);
    }
  }
});

for (const id of bookIDs) {
  const pages = leaves[id];
  test(id + ' reading starts at page 1 while maintaining archive offsets', () => {
    assert.equal(readingPages[id][0].page, 1);
    assert.deepEqual(readingPages[id], pages.filter(p => p.page > 0));
    for (const page of pages) {
      assert.equal(resolvePage(id,page.page),page.page > 0 ? page : readingPages[id][0]);
    }
    assert.equal(resolvePage(id,0),readingPages[id][0]);
    assert.equal(resolvePage(id,-100),undefined);
  });
  test(id + ' chapter metadata and guide coverage', () => {
    assert.equal(books[id].chapters.length, {brain:22,cybernetics:14,wiener:8}[id]);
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
    assert.equal(pages.at(-1).sheet, books[id].sheets - (id === 'wiener' ? 1 : 0));
    assert.equal(pages[0].sheet, 1);
    assert.equal(new Set(pages.map(l => l.sheet + l.side)).size, pages.length);
    const absent = [];
    for (let page=1; page<=books[id].last; page++) {
      if (!pages.some(p => p.page === page)) absent.push(page);
    }
    assert.deepEqual(absent, id === 'wiener' ? [10,70,86,94,96] : id === 'brain' ? [240] : [8,118,120,192,194,288]);
    const references = id === 'wiener' ? [[-10,1],[-3,8],[1,12],[11,22],[95,106],[99,110]] : id === 'brain' ? [[238,246],[239,247],[241,248],[286,293]]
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

test('MIT Press transcription includes all 101 nonblank pages, attribution and licence', () => {
  const source = readFileSync(new URL('../content/editions/wiener.md',import.meta.url),'utf8');
  assert.ok(source.includes('© 1964 Massachusetts Institute of Technology'));
  assert.ok(source.includes('https://creativecommons.org/licenses/by-nc-nd/4.0/'));
  assert.ok(source.includes('10.7551/mitpress/3316.001.0001'));
  const pages = [...source.matchAll(/<!-- printed-page: (-?\d+) -->/g)].map(m=>Number(m[1]));
  assert.equal(pages.length,101);
  assert.deepEqual(pages, leaves.wiener.map(l=>l.page));
});

import { createHash } from 'node:crypto';
import { engraving, isOverview } from '../src/scripts/ashby/engravings.ts';

test('chapter companions cover all three books and every folio has a distinct vector plate', () => {
  const seen = new Set();
  for (const [bookNo,id] of bookIDs.entries()) {
    const maps = JSON.parse(readFileSync(new URL('../content/maps/'+id+'.json',import.meta.url),'utf8'));
    const chapters = books[id].chapters;
    assert.equal(maps.length,chapters.length);
    for (const map of maps) {
      assert.ok(map.title && map.art);
      assert.equal(map.nodes.length,4);
      assert.ok(map.nodes.every(n=>n.length===3 && n.every(value=>value.trim())));
    }
    for (const {page} of leaves[id]) {
      const ch=Math.max(1,chapters.filter(c=>c.page<=page).length);
      const {svg,points}=engraving(isOverview(id,page)?'network':maps[ch-1].art,ch,page,bookNo);
      assert.equal(points.length,4);
      assert.ok(points.every(([x,y])=>x>=10 && x<=410 && y>=10 && y<=230),id+' '+page);
      assert.doesNotMatch(svg,/NaN|Infinity/);
      seen.add(createHash('sha256').update(svg).digest('hex'));
    }
  }
  assert.equal(seen.size,690);
});

test('every numbered chapter page in both public texts has an independent note', () => {
  for (const [id,end] of [['cybernetics',272],['wiener',95]]) {
    const notes=JSON.parse(readFileSync(new URL('../content/maps/'+id+'-pages.json',import.meta.url),'utf8'));
    const pages=leaves[id].map(l=>l.page).filter(n=>n>0 && n<=end);
    assert.deepEqual(Object.keys(notes).map(Number),pages);
    assert.equal(new Set(Object.values(notes)).size,pages.length);
  }
});

test('only the verified encrypted Brain file is included in the editions directory', () => {
  const brain = readFileSync(new URL('../content/editions/brain.ashby',import.meta.url));
  assert.equal(brain.subarray(0,8).toString(),'IMREAD02');
  assert.equal(createHash('sha256').update(brain).digest('hex'),brainEdition.digest);
  assert.equal(createHash('sha256').update(brain).digest('hex'),'436ef1c5e9413249b3bfd4f9a2eedf024bbca9d0c1f275fb9b10456a0e78f31b');
  for (const ext of ['pdf','md','json']) {
    assert.throws(()=>readFileSync(new URL('../content/editions/brain.'+ext,import.meta.url)),{code:'ENOENT'});
  }
});
