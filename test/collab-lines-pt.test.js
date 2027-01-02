// The Collaboration tab's lines of the console in Portuguese (#10710: they were always in English): every line the makers
// of git's messages make (core/git-messages.js: each of its exports, a new one refused until it is here), the clones' of an
// existing project, a pull request's, GitHub's checks', the sign-in's, Merge Contribution's and Undo Merge's, through the
// dictionary as the console draws them (web/js/console.js appText: the tag kept, line by line, collabLog's for every line).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

globalThis.addEventListener ??= () => {};
globalThis.localStorage = { getItem: () => 'pt', setItem() {}, removeItem() {} };
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const G = await import('../core/git-messages.js');
const { openedText, replacedText, keptBothText } = await import('../core/git-clone-exists.js');
const { submitText } = await import('../core/github-pulls.js');
const { checksLines } = await import('../core/github-checks.js');
const { mergeLines } = await import('../core/merge-apply.js');
const { undoMergeLines } = await import('../core/merge-undo.js');

const TAG = /^((?:ERROR|WARNING|INFO): )?([^]*)$/;
const pt = line => { const [, tag = '', rest] = TAG.exec(line); return tag + t(rest); };
// (collabLog's own rule, read from the page's module, whose imports are the server's paths)
const LIVE = new RegExp(/^const LIVE = \/(.+)\/;$/m.exec(fs.readFileSync(new URL('../web/js/collab-log.js', import.meta.url), 'utf8'))[1]);
const collabText = line => (LIVE.test(line) ? line : pt(line));
const linesOf = x => [x].flat(2).join('\n').split('\n');
const drawn = x => linesOf(x).map(pt);
const F = [{ path: 'src/a.vhd', state: 'modified' }, { path: 'src/Meu ficheiro.v', state: 'new' }, { path: 'Makefile', state: 'deleted' }, { path: 'b.fsm.json', state: 'conflict' }];

// each export of core/git-messages.js that makes a line of the console: what it says, and its Portuguese
const MADE = {
  notText: [[['a.bin', '0123456789'], ["'a.bin' no commit 0123456 não é um ficheiro de texto: não é mostrado nem comparado"]]],
  cloneText: [[{ project: 'lab', repository: 'ana/lab' }, ["Projeto 'lab' aberto do repositório do GitHub ana/lab."]]],
  initText: [
    [['lab', { created: true, remote: 'ana/lab', gitignore: true }], ["Repositório feito para 'lab', o seu remoto ana/lab; .gitignore escrito."]],
    [['lab', { created: true }], ["Repositório feito para 'lab'."]], [['lab', { created: true, remote: 'https://github.com/ana/lab.v2' }], ["Repositório feito para 'lab', o seu remoto https://github.com/ana/lab.v2."]],
    [['lab', { created: false, remote: 'ana/lab' }], ["'lab': o seu remoto é agora ana/lab."]]],
  commitText: [[{ commit: '0123456789', branch: 'main', files: F }, ['Registado (commit) 0123456 em main: 4 ficheiro(s).', '  src/a.vhd (alterado)', '  src/Meu ficheiro.v (novo)', '  Makefile (apagado)', '  b.fsm.json (em conflito)']],
    [{ commit: '0123456789', branch: null, files: [] }, ['Registado (commit) 0123456 em (sem ramo): 0 ficheiro(s).']]],
  fileLines: [[[F.slice(0, 1)], ['  src/a.vhd (alterado)']]],
  pushText: [[{ pushed: true, branch: 'main', remote: 'ana/lab' }, ['Enviado (push) main para ana/lab.']], [{ branch: 'main', remote: 'ana/lab' }, ['Nada a enviar (push): ana/lab tem todos os commits de main.']]],
  pullText: [[{ upToDate: true, branch: 'main' }, ['Já está atualizado: main tem todos os commits do GitHub.']], [{ branch: 'main', files: ['src/a.vhd'] }, ['Recebido (pull) em main: 1 ficheiro(s) alterado(s).', '  src/a.vhd']]],
  movedLines: [[[[{ path: 'm.regs.json', name: 'rui', from: '0x10', to: '0x14' }]], ['WARNING: m.regs.json: rui: 0x10 → 0x14: o seu endereço já estava ocupado aqui; um programa que o use pelo número tem de o acompanhar.']]],
  pullMergeLines: [[{ resolved: ['a.fsm.json'], merged: ['b.v'], renamed: [{ from: 'c.v', to: 'd.v', side: 'theirs' }, { from: 'e.v', to: 'f.v', side: 'mine' }] },
    ['a.fsm.json: juntado pelos seus objetos, o seu HDL gerado de novo.', 'b.v: juntado pelas suas linhas.', 'c.v: mudou de nome no GitHub para d.v, as alterações do outro lado juntadas nele.', 'e.v: mudou de nome aqui para f.v, as alterações do outro lado juntadas nele.']]],
  newBranchText: [[{ branch: 'rui', from: 'main', pushed: true }, ['Ramo rui feito a partir de main: o projeto está agora nele, no GitHub também.']],
    [{ branch: 'rui' }, ['Ramo rui feito a partir do último commit: o projeto está agora nele; Enviar para o GitHub (Push) envia-o.']]],
  switchText: [[{ switched: true, branch: 'rui', files: ['a.v'] }, ['Mudou para rui: 1 ficheiro(s) alterado(s).', '  a.v']], [{ branch: 'rui' }, ['Já está em rui.']]],
  mergeBranchText: [[{ upToDate: true, branch: 'ana', from: 'rui' }, ['Já está atualizado: ana tem todos os commits de rui.']], [{ branch: 'ana', from: 'rui', files: ['a.v'] }, ['Juntado rui em ana: 1 ficheiro(s) alterado(s).', '  a.v']]],
};
// the exports that make no line of the page's console → why
const NOT_LINES = { stateWord: 'a word', betweenWord: 'a word', changesFirst: 'a list', conflictCount: 'a count', shortCommit: 'a commit',
  someFiles: 'a list', overwrittenFiles: 'a git failure\'s, in English with its hint (logGitError)',
  betweenText: 'the MCP\'s alone', branchesText: 'the MCP\'s alone', hunkLines: 'the MCP\'s alone' };

test('every line core/git-messages.js makes for the console has its Portuguese; a new export is refused until it is here', () => {
  assert.deepEqual(Object.keys(G).sort(), [...Object.keys(MADE), ...Object.keys(NOT_LINES)].sort());
  for (const [name, cases] of Object.entries(MADE)) for (const [args, want] of cases) assert.deepEqual(drawn(G[name](...[args].flat(Array.isArray(args) ? 1 : 0))), want, name);
});

test('the clone of an existing project, a pull request, GitHub\'s checks', () => {
  assert.deepEqual(drawn([openedText({ project: 'lab', repository: 'ana/lab', sameRepository: true }), openedText({ project: 'lab', repository: 'ana/lab' })]),
    ["O projeto 'lab' já existe: aberto como está; é um clone de ana/lab, que Receber (Pull) atualiza.", "O projeto 'lab' já existe: aberto como está; não é um clone de ana/lab."]);
  assert.deepEqual(drawn([replacedText({ replaced: { project: 'lab' } }), replacedText({ replaced: { project: 'lab', trashed: true, lost: ['2 uncommitted change(s)', 'its commits were never pushed to GitHub'] } })]),
    ["Projeto 'lab' substituído.", "Projeto 'lab' substituído (o antigo está na pasta .trash da pasta de trabalho): tinha 2 alteração(ões) sem commit; os seus commits nunca foram enviados para o GitHub."]);
  assert.deepEqual(drawn(keptBothText({ renamedFrom: 'lab', project: 'lab-2' })), ["Projeto 'lab' mantido como está: o repositório aberto como 'lab-2'."]);
  const pr = { head: 'ana/lab', branch: 'main', base: 'prof/lab', baseBranch: 'main', pull: { number: 3, url: 'https://github.com/prof/lab/pull/3' }, page: 'https://github.com/x' };
  const priv = 'prof/lab é privado: quem o pode ler pode ler os seus pull requests, os outros alunos também, se tiverem acesso.', pub = 'prof/lab é público: qualquer pessoa pode ler os seus pull requests, os outros alunos também.';
  assert.deepEqual(drawn(submitText({ ...pr, done: 'created', basePrivate: true })), [`Pull request #3 feito, de ana/lab (main) para prof/lab (main): ${pr.pull.url}`, priv]);
  assert.deepEqual(drawn(submitText({ ...pr, done: 'open' })), [`O pull request #3 já está aberto, e tem todos os commits enviados: ${pr.pull.url}`, pub]);
  assert.deepEqual(drawn(submitText({ ...pr, done: 'page' })), ['O Silinx não pode fazer o pull request com esta sessão: faça-o na página do GitHub, de ana/lab (main) para prof/lab (main): https://github.com/x', pub]);
  const c = o => drawn(checksLines({ commit: '0123456789', state: 'none', runs: [], ...o }).map(l => l.text));
  assert.deepEqual(c({}), ['Nenhuma verificação no GitHub para o commit 0123456: o repositório não tem nenhum workflow, ou ainda não começou.']);
  assert.deepEqual(c({ pull: { number: 3, base: 'prof/lab' } }), ['Pull request #3 para prof/lab', 'Nenhuma verificação no GitHub para o commit 0123456: o repositório não tem nenhum workflow, ou ainda não começou (o professor aprova a primeira execução de um novo contribuidor, no GitHub).']);
  assert.deepEqual(c({ state: 'pending', runs: [{ name: 'tests', status: 'in_progress', annotations: [] }] }), ['tests: a correr (commit 0123456); Verificações do GitHub (Checks), de novo, mostra o resultado.']);
  assert.match(c({ via: 'actions' })[0], /^Este token não pode ler as Checks do GitHub /);
});

test('Merge Contribution\'s and Undo Merge\'s lines', () => {
  const twoWay = 'uma junção a dois, cada ficheiro que difere é uma escolha', w = x => pt(`WARNING: Merge Contribution: ${x}.`);
  assert.equal(w('x.bin: not merged (not a project file)'), 'WARNING: Juntar Contribuição: x.bin: não juntado (não é um ficheiro do projeto).');
  // (its errors and Undo Merge's, core/merge-apply.js)
  assert.equal(pt("ERROR: Undo Merge: project 'Lab': no merge to undo"), "ERROR: Desfazer Junção: projeto 'Lab': nenhuma junção a desfazer");
  assert.equal(pt("ERROR: Undo Merge: project 'Lab' changed since the merge: Undo Merge would lose those changes (it is not undone)"), "ERROR: Desfazer Junção: o projeto 'Lab' mudou depois da junção: Desfazer Junção perderia essas alterações (não é desfeita)");
  assert.match(pt("ERROR: Merge Contribution: project 'Lab': the last merge did not finish (some of its files may be written): Undo Merge puts the project back as it was before it, then merge again"), /^ERROR: Juntar Contribuição: projeto 'Lab': a última junção não terminou /);
  assert.match(pt("ERROR: Merge Contribution: project 'Lab': the last Undo Merge did not finish: Undo Merge again, then merge"), /^ERROR: Juntar Contribuição: projeto 'Lab': o último Desfazer Junção não terminou: /);
  // (the ancestor's, as core/merge-apply.js writes them)
  const src = fs.readFileSync(new URL('../core/merge-apply.js', import.meta.url), 'utf8');
  const ancestor = [...src.matchAll(/(?:warnings: \[|warnings\.push\()'((?:\\.|[^'\\])*)'/g)].map(m => m[1].replace(/\\'/g, "'"));
  assert.match(src, /`the contribution's ancestor \(the copy given out \$\{.*?'before'\}\) is not kept: a two-way merge, each file that differs is a choice`/);
  for (const at of ['on 2026-12-01', 'before']) ancestor.push(`the contribution's ancestor (the copy given out ${at}) is not kept: a two-way merge, each file that differs is a choice`);
  assert.equal(ancestor.length, 5, ancestor.join('\n'));
  for (const x of ancestor) assert.match(w(x), /^WARNING: Juntar Contribuição: (a contribuição |o antepassado )/, x);
  assert.equal(ancestor.filter(x => w(x).endsWith(`${twoWay}.`)).length, 4);
  const r = { warnings: [], moved: [], unchanged: false, written: ['a'], removed: [], renamed: [], regenerated: [], untrusted: false, source: 'carried' };
  assert.deepEqual(drawn(mergeLines('Lab', 'ana.zip', { ...r, written: ['a', 'b'], removed: ['c'], renamed: ['d'], regenerated: ['e'] })),
    ["Juntado ana.zip em 'Lab' (a três, através do antepassado que a contribuição traz): 2 ficheiro(s) escrito(s), 1 removido(s), 1 renomeado(s), 1 ficheiro(s) HDL gerado(s) de novo a partir dos seus desenhos."]);
  assert.deepEqual(drawn(mergeLines('Lab', 'ana.zip', { ...r, written: [], source: 'kept' })), ["Juntado ana.zip em 'Lab' (a três, através da cópia que o projeto guardou da origem da contribuição): a sua descrição juntada."]);
  assert.deepEqual(drawn(mergeLines('Lab', 'ana.zip', { ...r, unchanged: true, source: null })), ["Juntado ana.zip em 'Lab' (a dois (sem antepassado comum)): nada a aceitar, o projeto está como estava."]);
  assert.deepEqual(drawn(undoMergeLines('Lab', { restored: ['a'], removed: [], kept: ['b.v'] })),
    ["Desfeita a última junção de 'Lab': 1 ficheiro(s) reposto(s), 0 removido(s).", 'WARNING: Desfazer Junção: alterado depois de a junção ter parado, mantido como está: b.v.']);
});

test('every fixed line of the git and merge pages\' own has its Portuguese; collabLog draws each line in the interface\'s language', () => {
  const bad = [];
  let seen = 0;
  for (const f of fs.readdirSync(new URL('../web/js/', import.meta.url)).filter(x => /^(git(-.*)?|merge-dialog)\.js$/.test(x))) {
    const src = fs.readFileSync(new URL(`../web/js/${f}`, import.meta.url), 'utf8');
    for (const [, q, text] of src.matchAll(/collabLog\((['`])((?:\\.|(?!\1)[^\\])*)\1/g)) {
      const line = text.replace(/\\'/g, "'").replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, 'x').replace(/^(ERROR|WARNING): /, '');
      if (/^(Hint: |Merge Contribution: |Undo Merge: )?x\.?$/.test(line)) continue;   // (a message of another module's whole)
      seen++;
      if (t(line) === line) bad.push(`${f}: ${q}${line}`);
    }
  }
  assert.ok(seen >= 8, `${seen} lines`);
  assert.deepEqual(bad, []);
  assert.match(fs.readFileSync(new URL('../web/js/collab-log.js', import.meta.url), 'utf8'), /log\(text, cls, \{ draw: collabText, \.\.\.opts, src: COLLAB_SOURCE \}\)/);
});

test('a line whose reason has no Portuguese stays whole in English, never half of it', () => {
  for (const x of ['WARNING: Follow a shared project: a reason nobody translated.', 'Follow a shared project: the owner was found at the meeting point.']) assert.equal(collabText(x), x);
  assert.equal(collabText('WARNING: Merge Contribution: x.bin: not merged (not a project file).'), 'WARNING: Juntar Contribuição: x.bin: não juntado (não é um ficheiro do projeto).');
  for (const x of ['Merge Contribution: a reason nobody translated.', 'Undo Merge: a reason nobody translated']) assert.equal(t(x), x);
});

test('#12213 a page loaded again that the relay asks to wait: what it says, in Portuguese', () => {
  assert.deepEqual(['Many are joining at once and the relay asks to wait: this page tries again until it is in the shared project (what you changed is kept)…',
    'WARNING: The relay asks to wait still: load this page again in a while to try again (what you changed is kept for a few minutes).'].map(collabText),
  ['Estão a entrar muitos ao mesmo tempo e o retransmissor pede para esperar: esta página volta a tentar até entrar no projeto partilhado (o que alterou está guardado)…',
    'WARNING: O retransmissor continua a pedir para esperar: carregue esta página de novo daqui a pouco para voltar a tentar (o que alterou fica guardado durante alguns minutos).']);
});
