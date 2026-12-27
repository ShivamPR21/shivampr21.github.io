import { readFile,writeFile } from 'node:fs/promises';
import { leaves } from '../src/lib/ashby.ts';

const pages = JSON.parse(await readFile('tmp/cybernetics.json','utf8'));
if (!pages[-7].includes('The Estate of W. Ross Ashby') || !pages[-7].includes('providing this copyright statement is included')) {
  throw new Error('Preserve the complete permission statement from sheet one.');
}
const content = leaves.cybernetics.map(({page})=>{
  if (!pages[page]?.trim()) throw new Error('Missing page ' + page);
  return '<!-- printed-page: ' + page + ' -->\n\n' + pages[page].trim().replace(/[ \t]+$/gm, '') + '\n';
});
await writeFile('content/editions/cybernetics.md',[
  '# An Introduction to Cybernetics · W. Ross Ashby',
  'Nonprofit educational reading edition. [Original PDF and copyright statement](https://ashby.info/Ashby-Introduction-to-Cybernetics.pdf#page=1) from the [W. Ross Ashby Digital Archive](https://ashby.info/). The book is excluded from the software license.',
  'Transcription note from Immortal Machine. This Markdown was extracted from the 1999 electronic edition. It has not been fully proofread. Compare mathematics, figures, punctuation and exercise answers with the original. A {{scan}} marker points to a figure or difficult passage on the same printed page. Page markers below use nonpositive numbers for the front matter.',
  ...content,
].join('\n\n'));
