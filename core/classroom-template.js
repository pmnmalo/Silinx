// The text of a GitHub Classroom assignment's template repository (#3193, #3841: moved from server/classroom.js as it
// was): its workflow, which installs a release of Silinx and runs `silinx grade --visible` on each push, and the
// students' README. Isomorphic: server/classroom.js makeTemplate writes them.
import { localize, isBench, isModule, isProgram } from './grade-format.js';
import { benchDevices, deviceBoard, exerciseBench, gradesWiring } from './grade-bench-format.js';
import { boardKind, mcuBoard } from './bench-doc.js';
import { programLanguages, withArticle } from './grade-program-format.js';
import { VERSION } from './version.js';

const RELEASES = 'https://github.com/pmnmalo/Silinx/releases/download';
// (the actions the workflow uses, pinned by their commits as the repository's own workflows pin them)
export const CHECKOUT = 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1';
export const SETUP_NODE = 'actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0';
const CACHE = 'actions/cache@55cc8345863c7cc4c66a329aec7e433d2d1c52a9 # v6.1.0';
// (followed by pins.yml, scripts/check-pins.mjs: they go to every teacher's repository, where no Dependabot of ours sees them)
export const PINNED = [CHECKOUT, SETUP_NODE, CACHE].map((uses) => {
  const [, repo, commit, tag] = /^(\S+)@([0-9a-f]{40}) # (v\S+)$/.exec(uses);
  return { kind: 'tag', name: `${repo} (the GitHub Classroom template's workflow)`, repo, tag, commit, update: 'core/classroom-template.js: its commit and its tag' };
});
export const WORKFLOW = '.github/workflows/silinx-grade.yml';

// what a program's grading downloads once and keeps under ~/.silinx (server/grade-tools.js), by its board's kind: its
// C compiler, a Pico's firmware (an ESP32's and a micro:bit's MicroPython come with Silinx)
const COMPILER = { avr: 'avr-gcc', pic24: 'xc16', dspic33: 'xc16', stm32: 'clang-arm', ra4m1: 'clang-arm', msp430: 'msp430-gcc', pic32: 'mips-gcc', rp2040: 'clang-arm', esp32c3: 'clang-riscv' };
const FIRMWARE = ['rp2040', 'rp2350'];
/** The folders of ~/.silinx the grading of the exercise `ex` keeps ([]: none, nothing downloaded). */
export function keptFolders(ex) {
  return [...new Set(programsOf(ex).flatMap(p => boardFolders(p, ex.allow?.languages)))];
}
// the processor boards an exercise grades: its program's, its bench's
const programsOf = ex => (!ex || isModule(ex) ? [] : isBench(ex) ? benchDevices(exerciseBench(ex.bench).system).filter(n => mcuBoard(n.board)) : [ex.program]);
const boardsOf = ex => [...new Set(programsOf(ex).map(p => p.board))];
function boardFolders(program, allowed) {
  const board = mcuBoard(program.board), { arch } = board, compiler = COMPILER[boardKind(board)], langs = programLanguages(program).filter(l => !allowed || allowed.includes(l));
  return [...(compiler && langs.some(l => l === 'c' || l === 'cpp') ? [compiler] : []), ...(FIRMWARE.includes(arch) ? ['rp2040'] : [])];
}
// (the cache is the repository's own, by the release and the boards: a new release gets its own compilers)
function cacheStep(ex) {
  const kept = keptFolders(ex);
  if (!kept.length) return '';
  return `      - name: Keep the board's compiler between the pushes
        uses: ${CACHE}
        with:
          path: |
${kept.map(k => `            ~/.silinx/${k}`).join('\n')}
          key: silinx-\${{ env.SILINX_VERSION }}-${boardsOf(ex).join('-')}
`;
}

/** The template's workflow: on each push, each pull request from a fork (#9241: its last commit, a read-only token and no
 *  secret, never pull_request_target) and by hand, a release of Silinx installed (its zip checked against the
 *  release's SHA256SUMS) and the exercise's visible tests run on the repository; the report in the job's summary, each
 *  verdict an annotation of the job's check run (core/grade-annotations.js: Silinx's Git ▸ GitHub Checks reads them); the
 *  job fails when a visible test is not Accepted. No secret, no write permission. `ex`: the exercise, for what a
 *  program's grading gets and keeps between the pushes (keptFolders). */
export function workflowYaml(exerciseFile, { version = VERSION, ex = null } = {}) {
  if (!/^[A-Za-z0-9._-]+\.exercise\.json$/.test(exerciseFile)) throw new Error(`the exercise's file: a name of letters, digits, . _ - (${exerciseFile})`);
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`a release of Silinx: a version x.y.z (${version})`);
  return `# Silinx: the exercise's visible tests on each push and each pull request from a fork (#3193, #9241). The verdicts are in the job's summary; the hidden tests
# are the teacher's, run at the deadline. Made by \`silinx classroom template\`: SILINX_VERSION is the release of Silinx
# that grades.
name: Silinx grade
on:
  push:
  pull_request:
  workflow_dispatch:
permissions:
  contents: read
jobs:
  grade:
    # (a pull request from a fork; one of this repository's own branches ran on its push)
    if: github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name != github.repository
    runs-on: ubuntu-latest
    timeout-minutes: 20
    env:
      SILINX_VERSION: ${version}
    steps:
      - uses: ${CHECKOUT}
        with:
          persist-credentials: false
          ref: \${{ github.event.pull_request.head.sha || github.sha }}
      - uses: ${SETUP_NODE}
        with:
          node-version: 24
      - name: Install Silinx
        run: |
          cd "$RUNNER_TEMP"
          curl -fsSL -o "silinx-$SILINX_VERSION.zip" "${RELEASES}/v$SILINX_VERSION/silinx-$SILINX_VERSION.zip"
          curl -fsSL -o SHA256SUMS "${RELEASES}/v$SILINX_VERSION/SHA256SUMS"
          grep " silinx-$SILINX_VERSION.zip\$" SHA256SUMS | sha256sum -c -
          unzip -q "silinx-$SILINX_VERSION.zip"
${cacheStep(ex)}      - name: Run the visible tests
        run: |
          set +e
          node "$RUNNER_TEMP/silinx/bin/silinx.js" grade ${exerciseFile} . --visible --json "$RUNNER_TEMP/grade.json" --annotations "$RUNNER_TEMP/annotations.txt" > "$RUNNER_TEMP/report.txt"
          status=$?
          cat "$RUNNER_TEMP/report.txt"
          [ -f "$RUNNER_TEMP/annotations.txt" ] && cat "$RUNNER_TEMP/annotations.txt"
          { echo '## Silinx: the visible tests'; echo; echo '\`\`\`'; cat "$RUNNER_TEMP/report.txt"; echo '\`\`\`'; } >> "$GITHUB_STEP_SUMMARY"
          exit $status
`;
}

/** The students' README of the template (English and Portuguese): the statement, what runs on each push. */
export function readmeText(ex, exerciseFile) {
  // (what is made: the top module and its ports, or a board's program, #7894)
  const ports = !isModule(ex) ? '' : ex.ports.map(p => `\`${p.name}\``).join(', ');
  const board = isProgram(ex) ? mcuBoard(ex.program.board).name : '';
  const inCp = isProgram(ex) && ex.program.runtime === 'circuitpython' ? { pt: ', em CircuitPython', en: ', in CircuitPython' } : { pt: '', en: '' };
  const made = { pt: board ? `O programa é o de um ${board}${inCp.pt}, no projeto` : `O módulo de topo é \`${ex.top}\`, com os portos ${ports}`,
    en: board ? `The program is ${withArticle(board)}'s${inCp.en}, in the project` : `The top module is \`${ex.top}\`, with the ports ${ports}` };
  if (isBench(ex)) {
    const devices = benchDevices(exerciseBench(ex.bench).system).map(n => `\`${n.id}\` (${deviceBoard(n)})`).join(', '), wired = gradesWiring(ex);
    made.pt = `A bancada tem os dispositivos ${devices}, cada um com a sua pasta no projeto${wired ? '. As ligações entre eles são suas e são avaliadas' : ', já ligados'}`;
    made.en = `The bench has the devices ${devices}, each with its folder in the project${wired ? '. Their wiring is yours to make, and is graded' : ', already wired'}`;
  }
  const part = lang => [
    `## ${localize(ex.title, lang)}`, '', localize(ex.statement, lang), '',
    ...(lang === 'pt'
      ? [`${made.pt}. Abra este projeto no Silinx: Project ▸ Exercise… executa os testes visíveis de \`${exerciseFile}\` (ou \`silinx grade ${exerciseFile} . --visible\`).`,
        '', 'Em cada push, o GitHub executa os testes visíveis: os vereditos estão no resumo da execução (Actions) e, no Silinx, em Git ▸ Verificações do GitHub (Checks). Os testes escondidos são executados pelo professor no fim do prazo.']
      : [`${made.en}. Open this project in Silinx: Project ▸ Exercise… runs the visible tests of \`${exerciseFile}\` (or \`silinx grade ${exerciseFile} . --visible\`).`,
        '', 'On each push, GitHub runs the visible tests: their verdicts are in the run\'s summary (Actions) and, in Silinx, in Git ▸ GitHub Checks. The hidden tests are run by the teacher at the deadline.']),
  ].join('\n');
  return `# ${localize(ex.title, 'en')}\n\n${part('en')}\n\n${part('pt')}\n`;
}
