// A System document of before (.sys.json) still in its project (#6678: the System editor removed): a project its
// migration onto a bench refused (not trusted, a board with no bench part, a bench elsewhere…: core/bench-migrate.js,
// server/bench-migrate.js) opens it as a text file, the console saying in one line why it is not a bench.
import { S } from './app.js';
import { api } from './api.js';
import { uiLog } from './console.js';
import { filesState } from './state-files.js';
import { readAsSystem } from '/core/project-kind.js';
import { systemsOn, SYSTEMS_OFF } from '/core/build-channel.js';

// the files the migration reads (server/bench-migrate.js's)
const READ = /\.(sys\.json|circ\.json|ucf|xdc|pcf|lpf|cst|qsf|ccf)$/i;

/** Why the System document `path` of the open project is not a bench: its migration's reason, as it says it. */
async function notBenchReason(path) {
  const pj = S.project;
  if (!systemsOn()) return SYSTEMS_OFF;
  const files = filesState.fileTree || [];
  if (!readAsSystem(pj, files)) return 'not a multi-device project';
  if (pj.trusted === false) return 'the project is not trusted';
  const texts = Object.fromEntries(await Promise.all(files.filter(f => READ.test(f)).map(async f => [f, await api.readFile(pj.name, f).catch(() => '')])));
  const r = (await import('/core/bench-migrate.js')).migrateToBench(files, texts);
  if (!r?.error) return 'not migrated when the project opened';
  return r.error.replace(`${path}: `, '').replace(/: kept as it is$/, '');
}

/** The System document `path` opened as a text file: its console line (a warning) said. */
export async function noteSystemDoc(path) {
  const why = await notBenchReason(path).catch(e => e.message);
  uiLog(`WARNING: ${path}: opened as a text file, not migrated onto a bench: ${why}`, 'warn');
}
