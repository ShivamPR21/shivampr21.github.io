import { marked } from 'marked';
import DOMPurify from 'dompurify';
import mathjaxURL from 'mathjax/es5/tex-svg.js?url';
import type { Book, OpenBook } from '../../lib/ashby';

interface MathEngine {
  startup: { promise: Promise<void> };
  tex2svgPromise(source: string, options: { display: boolean }): Promise<HTMLElement>;
}
let engine: Promise<MathEngine>;
function loadMath() {
  return engine ??= new Promise<MathEngine>((resolve,reject) => {
    Object.assign(window, {MathJax: {
      startup:{typeset:false}, options:{enableMenu:false},
      tex:{packages:{'[-]':['require','autoload','html']}}, svg:{fontCache:'local'},
    }});
    const script = document.createElement('script');
    script.src = mathjaxURL;
    script.onload = async () => {
      const math = (window as Window & {MathJax?: MathEngine}).MathJax;
      if (!math?.startup?.promise) return reject(new Error('MathJax unavailable'));
      try { await math.startup.promise; resolve(math); } catch (e) { reject(e); }
    };
    script.onerror = reject;
    document.head.append(script);
  });
}

async function equation(source:string, display:boolean) {
  const math = await loadMath();
  const result = await math.tex2svgPromise(source,{display});
  if (result.querySelector('[data-mml-node="merror"]')) throw new Error('Unrecognised expression');
  return result;
}

export type Pages = Record<string,string>;
const sources: Partial<Record<OpenBook,Promise<Pages>>> = {};
export function publicText(id: OpenBook) {
  return sources[id] ??= (async () => {
    const response = await fetch('/ashby/edition/'+id+'.md',{mode:'same-origin'});
    if (!response.ok) throw new Error('Transcription unavailable');
    const parts = (await response.text()).split(/<!-- printed-page: (-?\d+) -->/);
    const pages: Pages = {};
    for (let i=1; i<parts.length; i+=2) pages[parts[i]] = parts[i+1].trim();
    return pages;
  })();
}

// Markdown comes from the pinned editions. Treat text as untrusted and
// constrain the output to typesetting elements without links or active content.
export async function pageText(source: string, showScan: () => void) {
  const article = document.createElement('div');
  const formulas: string[] = [];
  const tokens = source.replace(/\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|\{\{scan\}\}/g, value => {
    formulas.push(value);
    return '<span data-token="' + (formulas.length-1) + '"></span>';
  });
  article.innerHTML = DOMPurify.sanitize(marked.parse(tokens,{async:false}),{
    ALLOWED_TAGS:['p','span','h1','h2','h3','h4','h5','hr','em','strong','sup','sub','ol','ul','li','blockquote','br','pre','code','table','thead','th','tbody','td','tr'],
    ALLOWED_ATTR:['data-token','start'],
  });
  for (const item of article.querySelectorAll<HTMLElement>('[data-token]')) {
    const value = formulas[Number(item.dataset.token)];
    if (!value) continue;
    if (value === '{{scan}}') {
      const btn = document.createElement('button');
      btn.className = 'compare';
      btn.textContent = 'See original figure or notation';
      btn.onclick = showScan;
      item.replaceWith(btn);
    } else {
      const display = value.startsWith('$$');
      const tex = display ? value.slice(2,-2) : value.slice(1,-1);
      try { item.replaceWith(await equation(tex,display)); }
      catch { item.textContent = tex; }
    }
  }
  return article;
}

let counter = 0;
const el = (id: string) => document.getElementById(id)!;
export async function draw(id: Book, chapter: number) {
  const number = ++counter;
  const {default:plates} = await import('../../../content/plates.json');
  const plate = plates[id][chapter];
  if (number !== counter || !plate) return;
  const { title, mermaid:code, tex, caption } = plate;
  el('plate-title').textContent = title;
  el('chart').textContent = 'Drawing…';
  el('caption').textContent = caption;
  el('notation').textContent = code + '\n\n$$' + tex + '$$';
  el('equation').textContent = tex;
  void equation(tex,true).then(node => {
    if (number === counter) el('equation').replaceChildren(node);
  }).catch(() => {});
  try {
    const {default:mermaid} = await import('mermaid');
    mermaid.initialize({
      startOnLoad:false,securityLevel:'strict',theme:'base',
      fontFamily:'Manrope Variable, sans-serif',
      flowchart:{htmlLabels:false,useMaxWidth:true,curve:'basis',nodeSpacing:22,rankSpacing:32},
      themeVariables:{primaryColor:'#f9efe3',primaryTextColor:'#22231f',primaryBorderColor:'#b54a29',
        lineColor:'#28625e',secondaryColor:'#cee6dc',edgeLabelBackground:'#faf8f1',fontSize:'16px'},
    });
    const {svg} = await mermaid.render('plate-'+number,code);
    if (number === counter) {
      el('chart').innerHTML = svg;
      el('chart').querySelector('svg')?.setAttribute('aria-label', title);
    }
  } catch { if (number === counter) el('chart').textContent = code; }
}
