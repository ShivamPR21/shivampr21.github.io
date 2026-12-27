import { books, readingPages, type Book } from '../../lib/ashby';
import sections from '../../../content/sections-cybernetics.json';
import wiener from '../../../content/maps/wiener.json';
import { row } from './notebook';

type Mode = 'guide'|'book'|'text';
const toc = document.getElementById('toc')!;
const input = document.getElementById('toc-filter') as HTMLInputElement;
const error = document.getElementById('toc-empty')!;
const numeral = ['I','II','III','IV','V','VI','VII','VIII'];
const parts = new Map<number, readonly [number,string]>([[1,[7,'Part I · Mechanism']],[6,[119,'Part II · Variety']],[9,[193,'Part III · Regulation and control']]] as const);
export const partStarts = new Map<number,string>([...parts.values()]);
const appendices = {
  cybernetics: [[273,'References'],[274,'Answers'],[289,'Index']],
  wiener: [[97,'Index']],
  brain: [],
} as const;

export function heading(id:Book, index:number, guide:boolean) {
  if (!guide && id==='cybernetics') return sections[index].title;
  if (!guide && id==='wiener') return wiener[index].title;
  return books[id].chapters[index].title;
}

export function bookContents(id:Book, mode:Mode, current?:number) {
  const book=books[id];
  const guide=mode==='guide';
  const detailed=id==='cybernetics' && !guide;
  const link=(page:number)=>'#'+id+'/'+page+'/'+mode;
  const chapters=book.chapters;
  const extra=guide ? [] : appendices[id];
  const matches=(title:string,term:string)=>title.toLowerCase().includes(term);
  document.getElementById('toc-title')!.textContent=book.title+' · '+chapters.length+' chapters';
  input.value='';
  input.placeholder=detailed ? 'Find a chapter, section or page' : 'Find a chapter or page';

  function draw() {
    const term=input.value.toLowerCase().trim();
    const number=Number(term);
    const numeric=/^\d+$/.test(term);
    const page=numeric && number>0 && number<=book.last ? number : undefined;
    toc.replaceChildren();
    if (!guide && page && readingPages[id].some(l=>l.page===page)) {
      const exact=row(link(page),'↗','Go to page '+page);
      exact.classList.add('toc-direct');
      toc.append(exact);
    }
    const visible=(title:string,n:number)=>!term || (numeric ? n===page : matches(title,term));
    const at=(start:number,end:number)=>current!==undefined && current>=start && current<end;
    const jump=(n:number,title:string,tag:string,active=false)=>{
      const a=row(link(n),tag,title,'','p. '+n);
      if(active) a.setAttribute('aria-current','page');
      return a;
    };
    chapters.forEach((chapter,i)=>{
      const part=detailed ? parts.get(i) : undefined;
      if (part && visible(part[1],part[0])) {
        const start=jump(part[0],part[1],'',current===part[0]);
        start.classList.add('toc-part');
        toc.append(start);
      }
      const end=(detailed ? parts.get(i+1)?.[0] : undefined) ??
        chapters[i+1]?.page ?? extra[0]?.[0] ?? book.last+1;
      const index=id==='wiener' && !guide ? numeral[i] : String(i+1).padStart(2,'0');
      const title=heading(id,i,guide);
      const listed=detailed ? sections[i].sections : [];
      const include=visible(title,chapter.page) || (numeric && number===i+1) ||
        (page!==undefined && page>=chapter.page && page<end) || (!numeric && matches(chapter.title,term));
      const subset=listed.filter(s=>include || visible(s.title,s.page));
      if (!include && !subset.length) return;
      const active=at(chapter.page,end);
      const group=document.createElement('div');
      group.className='toc-group';
      const titleRow=jump(chapter.page,title,index,active);
      group.append(titleRow);
      if (subset.length) {
        const toggle=document.createElement('button');
        const list=document.createElement('div');
        list.className='toc-sections';
        list.id='sections-'+i;
        toggle.className='toc-expand';
        toggle.setAttribute('aria-controls',list.id);
        toggle.setAttribute('aria-label','Sections in '+title);
        function expand(open:boolean) {
          list.hidden=!open;
          toggle.setAttribute('aria-expanded',String(open));
        }
        expand(active || !!term);
        toggle.onclick=()=>expand(list.hidden);
        for (const section of subset) list.append(jump(section.page,section.title,''));
        group.append(toggle,list);
      } else titleRow.classList.add('toc-wide');
      toc.append(group);
    });
    extra.forEach(([n,title],i)=>{
      if (visible(title,n) || (page!==undefined && page>=n && page<(extra[i+1]?.[0]??book.last+1))) {
        toc.append(jump(n,title,'—',at(n,extra[i+1]?.[0]??book.last+1)));
      }
    });
    error.hidden=!!toc.childElementCount;
    toc.scrollTop=0;
  }
  input.oninput=draw;
  input.onkeydown=e=>{
    if (e.key==='Enter') {
      e.preventDefault();
      toc.querySelector<HTMLAnchorElement>('a')?.click();
    }
  };
  draw();
}

export function revealPosition() {
  const here=toc.querySelector<HTMLElement>('[aria-current]');
  if (here) {
    const distance=here.getBoundingClientRect().top-toc.getBoundingClientRect().top;
    toc.scrollTop=Math.max(0,distance-toc.clientHeight*.34);
  }
}
