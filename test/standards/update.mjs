// Writes in test/standards/*.txt what Silinx says now of each design (the "-->" lines; the designs as they are). To run
// after a message changed on purpose, its difference read before it is committed. A design marked known is left as it is;
// a correction takes its mark away ("| known #N") first, then runs this.
import fs from 'node:fs';
import { LANGUAGES, designsOf, saidOf } from './lib.mjs';

for (const language of Object.keys(LANGUAGES)) {
  const parts = designsOf(language).map((d) => {
    const said = d.known ? d.said : saidOf(language, d.text, { synthesis: d.said.some((l) => l.startsWith('synth ')) });
    return `--# ${d.id} | ${d.clause} | ${d.kind} | ${d.rule}${d.known ? ` | known ${d.known}` : ''}\n${d.text}${said.map((l) => `--> ${l}\n`).join('')}`;
  });
  fs.writeFileSync(new URL(`${language}.txt`, import.meta.url), parts.join('\n'));
}
