// A regular expression tried in a Web Worker of its own (#9764): one that backtracks without end never gives control back,
// so the page's run of an exercise's tests (web/js/exercise-view.js; core/grade.js's `matches` and `first`) and its check of a
// guided lab's step (web/js/lab-view.js, #9874) try the teacher's patterns here and end the Worker when their time is over. The Worker's script is these few lines, started
// from a Blob in every edition. Where no Worker starts, the pattern is tried in the page.
// Isomorphic (a page's or a Worker's).
import { scriptBlobUrl, trustedScriptUrl } from './trusted-types.js';

const SCRIPT = 'onmessage = ({ data: { re, texts } }) => postMessage(texts.findIndex(t => re.test(t)));';
let url = null;

/** The index of the first of `texts` that `re` matches (-1: none), tried for at most `ms`; null when its time was over (it
 *  is stopped). */
export function firstInWorker(re, texts, ms) {
  const here = () => texts.findIndex(t => re.test(t));
  let worker;
  try { worker = new Worker(trustedScriptUrl(url ??= scriptBlobUrl(SCRIPT))); } catch { return Promise.resolve(here()); }
  return new Promise(resolve => {
    const end = r => { clearTimeout(timer); worker.terminate(); resolve(r); };
    const timer = setTimeout(end, ms, null);
    worker.onmessage = ({ data }) => end(data);
    worker.onerror = e => { e.preventDefault?.(); end(here()); };
    worker.postMessage({ re, texts });
  });
}

/** Whether `re` matches `text`, tried for at most `ms`: true, false, or null when its time was over. */
export async function matchInWorker(re, text, ms) {
  const i = await firstInWorker(re, [text], ms);
  return i === null ? null : i >= 0;
}
