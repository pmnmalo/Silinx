// The research review "Optimality gaps in automatic synthesis and optimisation for FPGAs" (#6091) assembled from its
// sources: docs/research/optimality-gaps/sections (the fronts, their method logs, front.md and back.md) and bib/ (each
// front's BibTeX) into one Markdown document, one BibTeX file and its LaTeX version. The fronts are numbered §2-§8,
// their headings and their own § references renumbered; the bibliographies merged, a key's first entry kept.
//
//   node scripts/optimality-gaps.mjs           writes optimality-gaps.{md,bib,tex} next to the sources
//   node scripts/optimality-gaps.mjs --check   fails if they differ from what the sources give
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'research', 'optimality-gaps');
export const FRONTS = ['hls', 'logic', 'placement', 'routing', 'predictability', 'ml', 'equivalence'];
const CITE = /\[@[^\]]*\]/g;

/** `fn` applied to the text between citations, the citations kept as they are. */
function outsideCites(text, fn) {
  let out = '', last = 0;
  for (const m of text.matchAll(CITE)) { out += fn(text.slice(last, m.index)) + m[0]; last = m.index + m[0].length; }
  return out + fn(text.slice(last));
}

function fixRefs(text, n) {
  return outsideCites(text, s => s
    .replace(/§(\d+(?:\.\d+)*)/g, (_, r) => `§${n}.${r}`)
    .replace(/`?(?:fetched-[a-z]+\/|[a-z]+-method\.md)`?/g, 'Appendix A')
    .replace(/`[a-z]+\.bib`/g, 'the bibliography'));
}

/** A front's section: its headings numbered under §n, its References heading and list dropped. */
function frontSection(text, n) {
  const res = [];
  let skip = false;
  for (const ln of text.trimEnd().split('\n')) {
    const m = /^(#+)\s+(.*)$/.exec(ln);
    if (m) {
      const lvl = m[1].length;
      let title = m[2];
      if (lvl === 2 && title.trim().toLowerCase() === 'references') { skip = true; continue; }
      skip = false;
      if (lvl === 1) { res.push(`# ${title}`); continue; }
      const mm = /^(\d+(?:\.\d+)*)\.?\s+(.*)$/.exec(title);
      if (mm) title = `${n}.${mm[1]} ${mm[2]}`;
      res.push('#'.repeat(lvl) + ' ' + title);
      continue;
    }
    if (!skip) res.push(ln);
  }
  return fixRefs(res.join('\n'), n);
}

/** The back matter's second-level headings numbered under their sections, from §start on. */
function numberPlain(text, start) {
  let n = start - 1, k = 0;
  return text.split('\n').map(ln => {
    const m = /^(#+)\s+(.*)$/.exec(ln);
    if (!m || m[2] === 'Abstract' || m[2].startsWith('Appendix')) return ln;
    if (m[1].length === 1) { n++; k = 0; return `# ${m[2]}`; }
    if (m[1].length === 2) { k++; return `## ${n}.${k} ${m[2]}`; }
    return ln;
  }).join('\n');
}

const keysOf = c => [...c.matchAll(/@([A-Za-z0-9_:+.-]+)/g)].map(m => m[1]);

/** The bibliographies merged: a key's first entry kept (or the later one that has a DOI), title conflicts reported. */
function mergeBib(texts) {
  const entries = new Map(), conflicts = [];
  const titleOf = b => (/title\s*=\s*\{(.*?)\}\s*,/s.exec(b)?.[1] ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const [front, t] of texts) {
    for (const c of t.split(/^(?=@)/m)) {
      const m = /^@(\w+)\s*\{\s*([^,\s]+)\s*,/.exec(c);
      if (!m) continue;
      const key = m[2], body = c.trim().replace(/^%.*\n?/gm, '').trim();
      const had = entries.get(key);
      if (had) {
        if (titleOf(had.body) !== titleOf(body)) conflicts.push([key, had.front, front]);
        if (!had.body.includes('doi') && body.includes('doi')) entries.set(key, { front, body });
        continue;
      }
      entries.set(key, { front, body });
    }
  }
  // "A. Name, B. Name and C. Name": BibTeX needs "and" between the names; a text field's bare URLs in \url{}, its
  // LaTeX specials escaped (url, doi and eprint are verbatim already)
  for (const [key, e] of entries) {
    e.body = e.body.replace(/(\b(?!url\b|doi\b|eprint\b)[a-z]+\s*=\s*\{)((?:[^{}]|\{[^{}]*\})*)\}/g, (all, head, v) =>
      head + outsideUrls(v, t => t.replace(/(?<!\\)([&%#_])/g, '\\$1')) + '}');
    e.body = e.body.replace(/(author\s*=\s*\{)((?:[^{}]|\{[^{}]*\})*)\}/g, (all, head, a) => {
      const names = a.split(/,\s*|\s+and\s+/).map(x => x.trim());
      return names.length > 1 && names.every(x => x === 'others' || /^(?:[A-Z][a-z]?\.[\s-]*)+\S/.test(x))
        ? head + names.join(' and ') + '}' : all;
    });
    entries.set(key, e);
  }
  return { entries, conflicts };
}

/** `fn` applied to the text around the bare URLs of a BibTeX field, the URLs put in \url{}. */
function outsideUrls(v, fn) {
  let out = '', last = 0;
  for (const m of v.matchAll(/(?<!\\url\{)https?:\/\/[^\s{}]+/g)) {
    out += fn(v.slice(last, m.index)) + `\\url{${m[0]}}`; last = m.index + m[0].length;
  }
  return out + fn(v.slice(last));
}

// --- LaTeX
const ESC = { '\\': '\\textbackslash{}', '&': '\\&', '%': '\\%', $: '\\$', '#': '\\#', _: '\\_', '{': '\\{', '}': '\\}',
  '~': '\\textasciitilde{}', '^': '\\textasciicircum{}' };
const esc = s => [...s].map(ch => ESC[ch] ?? ch).join('');
const locEsc = l => esc(l).replace(/§/g, '\\S{}');
// a URL in \href and \url, in one pass (#7140-#7142): a backslash percent-encoded (#6831, #6832: TeX would read it as
// a command's start), its % then escaped as any; % and # escaped; a brace percent-encoded (an unbalanced one would close
// the argument)
const URL_ESC = { '\\': '\\%5C', '%': '\\%', '#': '\\#', '{': '\\%7B', '}': '\\%7D' };
const urlEsc = u => u.replace(/[\\%#{}]/g, ch => URL_ESC[ch]);

function citeTex(c) {
  const items = c.slice(1, -1).split(/;\s*(?=-?@)/).map(x => x.trim()).filter(Boolean);
  const parts = [];
  for (const it of items) {
    const m = /^-?@([A-Za-z0-9_:+.-]+)\s*,?\s*(.*)$/s.exec(it);
    if (!m) return esc(c);
    parts.push([m[1], m[2]]);
  }
  if (parts.length === 1) {
    const [k, loc] = parts[0];
    return loc ? `\\autocite[${locEsc(loc)}]{${k}}` : `\\autocite{${k}}`;
  }
  return '\\autocites' + parts.map(([k, l]) => l ? `[${locEsc(l)}]{${k}}` : `{${k}}`).join('');
}

function inline(s) {
  const tokens = [];
  const keep = x => { tokens.push(x); return `\x00${tokens.length - 1}\x00`; };
  s = s.replace(CITE, m => keep(citeTex(m)));
  s = s.replace(/`([^`]+)`/g, (_, x) => keep('\\texttt{' + esc(x) + '}'));
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, t, u) => keep(`\\href{${urlEsc(u)}}{${esc(t)}}`));
  s = s.replace(/(?<![{(])(https?:\/\/[^\s)>\]]+)/g, (_, u) => keep(`\\url{${urlEsc(u)}}`));
  s = esc(s);
  s = s.replace(/\*\*(.+?)\*\*/g, '\\textbf{$1}');
  s = s.replace(/(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])/g, '\\emph{$1}');
  s = s.replace(/§/g, '\\S{}');
  return s.replace(/\x00(\d+)\x00/g, (_, i) => tokens[+i]);
}

function tableTex(rows) {
  const cells = rows.filter(r => !/^\s*\|?\s*:?-+/.test(r)).map(r => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim()));
  const ncol = Math.max(...cells.map(r => r.length));
  // each column as wide as its average cell (its longest word at least, up to 11 characters), the table at the line's width
  const longest = j => Math.max(...cells.map(r => Math.max(...(r[j] ?? '').split(/\s+/).map(w => w.length))));
  const weight = [...Array(ncol).keys()].map(j => Math.max(
    Math.min(longest(j), 11) + 1,
    Math.sqrt(cells.slice(1).reduce((a, r) => a + (r[j] ?? '').length, 0) / Math.max(1, cells.length - 1)) * 3));
  const total = weight.reduce((a, b) => a + b, 0);
  const spec = weight.map(w => `>{\\raggedright\\arraybackslash}p{${(0.98 * w / total - 0.008).toFixed(3)}\\linewidth}`).join('|');
  const out = ['{\\footnotesize\\setlength{\\tabcolsep}{2pt}', `\\begin{longtable}{${spec}}`, '\\hline',
    cells[0].map(c => '\\textbf{' + inline(c) + '}').join(' & ') + ' \\\\ \\hline', '\\endhead'];
  for (let r of cells.slice(1)) {
    r = [...r, ...Array(ncol - r.length).fill('')];
    out.push(r.map(inline).join(' & ') + ' \\\\ \\hline');
  }
  return [...out, '\\end{longtable}}', ''];
}

const LIST = /^(\s*)([-*]|\d+\.)\s+(.*)$/;
const LIST_START = /^\s*([-*]|\d+\.)\s+/;

function mdToTex(text) {
  const lines = text.split('\n'), out = [], stack = [], para = [];
  let i = 0;
  const closeLists = (to = -1) => { while (stack.length && stack.at(-1)[0] > to) out.push('\\end{' + stack.pop()[1] + '}'); };
  const flush = () => { if (para.length) { out.push(inline(para.join(' ')), ''); para.length = 0; } };
  while (i < lines.length) {
    const ln = lines[i];
    if (ln.trim().startsWith('|')) {
      flush(); closeLists();
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(lines[i++]);
      out.push(...tableTex(rows)); continue;
    }
    let m = /^(#+)\s+(.*)$/.exec(ln);
    if (m) {
      flush(); closeLists();
      const lvl = m[1].length;
      let t = m[2].replace(/^(?:A\.)?\d+(?:\.\d+)*\.?\s+/, '');
      if (t.startsWith('Appendix A')) { out.push('\\appendix'); t = t.replace(/^Appendix A\.\s*/, ''); }
      const cmd = ['section', 'subsection', 'subsubsection', 'paragraph', 'subparagraph'][Math.min(lvl - 1, 4)];
      out.push(`\\${cmd}{${inline(t)}}`, ''); i++; continue;
    }
    m = LIST.exec(ln);
    if (m) {
      flush();
      const ind = m[1].length, env = /\d/.test(m[2][0]) ? 'enumerate' : 'itemize';
      if (!stack.length || ind > stack.at(-1)[0]) { stack.push([ind, env]); out.push('\\begin{' + env + '}'); }
      else {
        closeLists(ind);
        if (!stack.length || stack.at(-1)[1] !== env) {
          if (stack.length && stack.at(-1)[0] === ind) out.push('\\end{' + stack.pop()[1] + '}');
          stack.push([ind, env]); out.push('\\begin{' + env + '}');
        }
      }
      const item = [m[3]]; i++;
      while (i < lines.length && lines[i].trim() && !LIST_START.test(lines[i]) && !lines[i].trim().startsWith('|') &&
             !lines[i].startsWith('#') && (lines[i].startsWith(' ') || lines[i].startsWith('\t'))) item.push(lines[i++].trim());
      out.push('\\item ' + inline(item.join(' '))); continue;
    }
    if (ln.startsWith('>')) {
      flush(); closeLists();
      const q = [];
      while (i < lines.length && lines[i].startsWith('>')) q.push(lines[i++].slice(1).trim());
      out.push('\\begin{quote}\\small', mdToTex(q.join('\n')), '\\end{quote}'); continue;
    }
    if (!ln.trim()) {
      flush();
      if (stack.length && !(i + 1 < lines.length && LIST_START.test(lines[i + 1]))) closeLists();
      i++; continue;
    }
    if (stack.length && !ln.startsWith(' ')) closeLists();
    para.push(ln.trim()); i++;
  }
  flush(); closeLists();
  return out.join('\n');
}

/** The review from its sources in `dir`: { md, bib, tex, report }. */
export function assemble(dir = DIR) {
  const read = (...p) => fs.readFileSync(path.join(dir, ...p), 'utf8');
  const [, meta, body] = /^---\n(.*?)\n---\n(.*)$/s.exec(read('sections', 'front.md'));
  const methods = FRONTS.map((f, j) => {
    let t = read('sections', `${f}-method.md`).trimEnd().replace(/^#\s+.*\n/, '');
    t = t.replace(/^(#+)/gm, '#$1').replace(/^(###+)/gm, '#$1');
    const title = read('sections', `${f}.md`).split('\n')[0].replace(/^[#\s]+/, '').trim();
    return `## A.${j + 1} ${title} (§${j + 2})\n\n` + t.replace(/^##(?!#)/gm, '###');
  });
  const sections = FRONTS.map((f, j) => frontSection(read('sections', `${f}.md`), j + 2));
  let md = [body.trim(), ...sections, numberPlain(read('sections', 'back.md'), 9).trim(), ...methods].join('\n\n') + '\n';
  let n = 0;
  md = md.split('\n').map(ln => {
    const m = /^# (.*)$/.exec(ln);
    return m && m[1] !== 'Abstract' && !m[1].startsWith('Appendix') ? `# ${++n}. ${m[1]}` : ln;
  }).join('\n').replace('\n## Method\n', '\n## 1.1 Method\n');
  const field = k => new RegExp(`${k}:\\s*"(.*)"`).exec(meta)[1];
  const [title, author, date] = ['title', 'author', 'date'].map(field);
  const mdOut = `# ${title}\n\n${author}, ${date}. Bibliography: \`optimality-gaps.bib\`. LaTeX: \`optimality-gaps.tex\`.\n\n` +
    md.replace(/^(#+) /gm, '#$1 ');

  const { entries, conflicts } = mergeBib(FRONTS.map(f => [f, read('bib', `${f}.bib`)]));
  const cited = new Set([...mdOut.matchAll(CITE)].flatMap(m => keysOf(m[0])));
  const missing = [...cited].filter(k => !entries.has(k)).sort();
  const uncited = [...entries.keys()].filter(k => !cited.has(k)).sort();
  const bib = '% Optimality gaps in automatic synthesis and optimisation for FPGAs: bibliography.\n' +
    '% Metadata checked against Crossref, dblp, arXiv or the first page unless an entry says otherwise.\n\n' +
    [...entries.values()].map(e => e.body).join('\n\n') + '\n';

  const abstract = /# Abstract\n\n(.*?)\n\n# /s.exec(md)[1];
  const rest = md.split('\n# 1. Introduction')[1];
  let tex = `% Optimality gaps in automatic synthesis and optimisation for FPGAs: a state-of-the-art review.
% The LaTeX version of optimality-gaps.md. Compile with: tectonic optimality-gaps.tex (or latexmk -xelatex)
\\documentclass[11pt,a4paper]{article}
\\usepackage{fontspec}
\\usepackage[a4paper,margin=2.2cm]{geometry}
\\usepackage{longtable,array}
\\usepackage[hidelinks]{hyperref}
\\usepackage{url}
\\usepackage{xurl}
\\usepackage{microtype}
\\setlength{\\emergencystretch}{3em}
\\usepackage{newunicodechar}
% symbols Latin Modern's text fonts lack
\\newunicodechar{≤}{\\ensuremath{\\leq}}
\\newunicodechar{≥}{\\ensuremath{\\geq}}
\\newunicodechar{≈}{\\ensuremath{\\approx}}
\\newunicodechar{∼}{\\ensuremath{\\sim}}
\\newunicodechar{λ}{\\ensuremath{\\lambda}}
\\newunicodechar{τ}{\\ensuremath{\\tau}}
\\newunicodechar{⅓}{\\ensuremath{\\frac{1}{3}}}
\\newunicodechar{₂}{\\textsubscript{2}}
\\newunicodechar{ᵖ}{\\textsuperscript{p}}
\\newunicodechar{ȳ}{\\=y}
\\usepackage[style=numeric-comp,sorting=none,backend=bibtex,maxbibnames=6]{biblatex}
\\addbibresource{optimality-gaps.bib}
\\setcounter{secnumdepth}{3}
\\title{${esc(title)}}
\\author{${esc(author)}}
\\date{${esc(date)}}
\\begin{document}
\\maketitle
\\begin{abstract}
${inline(abstract.split(/\s+/).join(' '))}
\\end{abstract}
\\tableofcontents
\\section{Introduction}
${mdToTex(rest)}
\\end{document}
`;
  tex = tex.replace('\\appendix', '\\printbibliography\n\\appendix');
  return { md: mdOut, bib, tex, report: { words: mdOut.split(/\s+/).filter(Boolean).length, entries: entries.size, cited: cited.size, missing, uncited, conflicts } };
}

const OUT = { md: 'optimality-gaps.md', bib: 'optimality-gaps.bib', tex: 'optimality-gaps.tex' };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = assemble();
  const stale = Object.entries(OUT).filter(([k, f]) => !fs.existsSync(path.join(DIR, f)) || fs.readFileSync(path.join(DIR, f), 'utf8') !== r[k]);
  if (process.argv.includes('--check')) {
    if (stale.length) { console.error(`${stale.map(([, f]) => f).join(', ')}: not what the sources give; run node scripts/optimality-gaps.mjs`); process.exit(1); }
  } else for (const [k, f] of stale) fs.writeFileSync(path.join(DIR, f), r[k]);
  const { words, entries, cited, missing, uncited, conflicts } = r.report;
  console.log(`${words} words, ${entries} entries, ${cited} cited, ${missing.length} missing, ${uncited.length} uncited, ${conflicts.length} title conflicts`);
  if (missing.length) { console.error('cited but not in the bibliography: ' + missing.join(', ')); process.exit(1); }
}
