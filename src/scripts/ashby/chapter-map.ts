import { books, bookIDs, type Book } from '../../lib/ashby';
import cybernetics from '../../../content/maps/cybernetics.json';
import brain from '../../../content/maps/brain.json';
import wiener from '../../../content/maps/wiener.json';
import wienerNotes from '../../../content/maps/wiener-pages.json';
import cyberNotes from '../../../content/maps/cybernetics-pages.json';
import { engraving, isOverview } from './engravings';

const maps = { cybernetics, brain, wiener };
const notes: Record<Book,Record<string,string>> = { wiener:wienerNotes, cybernetics:cyberNotes, brain:{} };
const el = (id:string) => document.getElementById(id)!;
const margin = el('map-margin');
const sheet = el('map-sheet');
const dialog = el('map-dialog') as HTMLDialogElement;
const peek = el('map-peek');
const ports = [...sheet.querySelectorAll<HTMLButtonElement>('.port')];
const ideas = [...sheet.querySelectorAll<HTMLButtonElement>('.idea')];
const focus = el('page-focus');
const pad = (n:number) => String(n).padStart(2,'0');
const words = (text:string) => text.toLowerCase().match(/[a-z]{3,}/g) || [];
const ignore = new Set(('about after again also always among another answer before being between both brain called chapter could different does each either enough example first following from given gives great have having however into itself longer made many might more most must name number only other over page part particular possible previously same scan second section shall should shown shows since some such suppose takes than that their them then there these they this those thus through under upon very what when where which while will with within without would').split(' '));

// Pick salient terms using document frequencies on the unlocked device.
// Only the current page's short list goes to the DOM. No private index is persisted.
function privateTerms(tokens:string[], pages:Record<string,string>, stems:string[]) {
  const count = new Map<string,number>();
  for (const w of tokens) if (w.length>4 && !ignore.has(w)) count.set(w,(count.get(w)||0)+1);
  const corpus=Object.values(pages).map(p=>p.toLowerCase());
  const ranked = [...count].filter(([word,n])=>n>1 || stems.some(s=>word.startsWith(s)))
    .map(([word,n])=>{
      const hits=corpus.filter(p=>p.includes(word)).length;
      const score=(1+Math.log(n))*Math.log(1+corpus.length/(hits+1))*(stems.some(s=>word.startsWith(s))?1.45:1);
      return {word,score};
    }).sort((a,b)=>b.score-a.score);
  return ranked.filter(({word},i)=>!ranked.slice(0,i).some(prev=>prev.word.slice(0,5)===word.slice(0,5)))
    .slice(0,4).map(t=>t.word).join('  ·  ');
}

function expand() {
  if (margin.hidden || dialog.open) return;
  dialog.append(sheet);
  dialog.showModal();
  el('map-close').focus({preventScroll:true});
}
function collapse() {
  if (!dialog.open) return;
  dialog.close();
  margin.append(sheet);
}
el('map-action').onclick = expand;
peek.onclick = expand;
el('map-enlarge').onclick = expand;
el('map-close').onclick = collapse;
dialog.oncancel = e => { e.preventDefault(); collapse(); };
dialog.onclick = e => { if (e.target === dialog) collapse(); };

export function resetMap() {
  collapse();
  margin.hidden = true;
  el('map-action').hidden = true;
  focus.querySelector('p')!.textContent = '';
}
export function paintMap(id:Book, chapter:number, page:number, label:string, guide:boolean, pages?:Record<string,string>) {
  const body = maps[id][chapter];
  const context = guide ? books[id].chapters[chapter].body.join(' ') : pages?.[page] || '';
  const terms = words(context);
  const overview = !guide && isOverview(id,page);
  const nodes = overview ? Array.from({length:4},(_,i) => {
    const n=Math.floor(i*(maps[id].length-1)/3);
    return ['Chapter '+(n+1),maps[id][n].title+'. '+books[id].chapters[n].intro, maps[id][n].nodes.map(a=>a[2]).join(' ')];
  }) : body.nodes;
  const art = overview ? 'network' : body.art;
  const title = overview ? books[id].title : body.title;
  const stems = nodes.map(node=>node[2].split(' '));
  const weight = stems.map(group=>group.reduce((score,root)=>{
    const count=terms.filter(term=>term.startsWith(root)).length;
    return score+Math.log(1+count);
  },0));
  const first = guide ? 0 : weight.indexOf(Math.max(...weight));
  const fig = engraving(art,chapter+1,guide ? 0 : page,bookIDs.indexOf(id));
  const kicker = (overview ? 'Book map' : 'Chapter '+pad(chapter+1)+' · Idea map')+
    (guide ? '' : ' · '+(page>0?'p. ':'')+label);
  el('map-title').textContent=title;
  sheet.querySelector('.map-kicker')!.textContent=kicker;
  peek.querySelector('.map-kicker')!.textContent=kicker;
  peek.querySelector('strong')!.textContent=title;
  // Only programmatic geometry goes here. Never interpolate book text into markup.
  el('map-art').innerHTML=fig.svg;
  el('map-thumbnail').innerHTML=fig.svg;
  function choose(index:number) {
    ideas.forEach((btn,i)=>{
      btn.setAttribute('aria-pressed', String(i===index));
      ports[i].classList.toggle('selected',i===index);
    });
    el('map-explanation').textContent=nodes[index][1];
  }
  ideas.forEach((idea,i)=>{
    const port=ports[i];
    const [x,y]=fig.points[i];
    port.style.left=(x/420*100)+'%';
    port.style.top=(y/240*100)+'%';
    idea.querySelector('b')!.textContent=port.title=nodes[i][0];
    port.onclick=idea.onclick=()=>choose(i);
  });
  choose(first);
  const subject = !guide && !overview && id==='brain' && pages ? privateTerms(terms,pages,stems.flat()) : '';
  const takeaway = notes[id][page] || subject;
  focus.hidden=guide || !takeaway;
  focus.querySelector('span')!.textContent=subject ? 'Key terms · p. '+page : 'On this page';
  focus.querySelector('p')!.textContent=takeaway;
  margin.hidden=false;
  el('map-action').hidden=false;
}
