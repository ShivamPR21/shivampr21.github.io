import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readBooks, saveBooks, savePostNote, getPostNotes } from '../src/lib/reading-notes.ts';
import { formatNotes, parseNotes, importNotes, shareableNotes } from '../src/lib/note-transfer.ts';

const site = 'immortalmachine.co';
const path = '/posts/example/';
const catalog = {[path]:{title:'A post',sections:{'':'Article opening',a:'A section'}}};
const article = {title:'A post',heading:'A section',anchor:'a',path,text:'1 → 2\n\n| feedback <b>α</b>',updated:2};
const page = {page:1,text:'A thought',pinned:true,mode:'text',updated:1};

function newBrowser() {
  const storage = new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true, value:{
    getItem: key => storage.get(key) ?? null,
    setItem: (key,value) => storage.set(key,value),
  }});
}
beforeEach(newBrowser);

test('share only selected text with public links and round trip a multiline post', () => {
  saveBooks({'brain/1':page,'wiener/1':{...page,text:''}});
  savePostNote(article);
  const notes = shareableNotes(site);
  assert.equal(notes.length,2);
  assert.equal(notes[1].href,'https://immortalmachine.co/ashby/#brain/1/guide');
  const message = formatNotes(site,[notes[0]]);
  assert.ok(!message.includes(page.text));
  newBrowser();
  const items = parseNotes(message.replaceAll('\n','\r\n'),site,catalog);
  assert.deepEqual(getPostNotes(),[]);
  assert.deepEqual(importNotes(items),{added:1,saved:true});
  assert.equal(getPostNotes()[0].text,article.text);
  assert.equal(getPostNotes()[0].anchor,article.anchor);
  assert.equal(importNotes(items).added,0);
});

test('import appends text and retains the recipient’s bookmark and reading mode', () => {
  saveBooks({'brain/1':page});
  const items = parseNotes(formatNotes(site,shareableNotes(site)),site,catalog);
  newBrowser();
  saveBooks({'brain/1':{...page,text:'My own note',mode:'book'}});
  assert.equal(importNotes(items).added,1);
  assert.equal(importNotes(items).added,0);
  const result = readBooks()['brain/1'];
  assert.equal(result.pinned,true);
  assert.equal(result.mode,'book');
  assert.equal(result.text,'My own note\n\n— Imported note —\nA thought');
});

test('reject malformed input, wrong site, external URLs, unknown sections and missing pages', () => {
  savePostNote(article);
  const valid = formatNotes(site,shareableNotes(site));
  for (const problem of [
    valid.slice(0,-3), valid.replace('https://','https://example.org/'),
    valid.replace('#a','#unknown'),valid.replace(path+'#a','/ashby/#brain/240/text'),
    valid.replace(path+'#a','/ashby/#wiener/999/guide'),valid.replace(path,'/posts/../'),
  ]) assert.throws(() => parseNotes(problem,site,catalog));
  assert.throws(() => parseNotes(valid,'shivampr21.com',catalog),/immortalmachine.co/);
  assert.deepEqual(getPostNotes(),[article]);
});

test('older notebook records survive and a storage failure is reported', () => {
  const {updated,...legacy} = page;
  localStorage.setItem('ashby:notes', JSON.stringify({'cybernetics/1':legacy}));
  assert.deepEqual(readBooks()['cybernetics/1'],legacy);
  localStorage.setItem = () => { throw Error('Quota exceeded'); };
  assert.equal(savePostNote(article),false);
  assert.equal(getPostNotes()[0].text,article.text);
});
