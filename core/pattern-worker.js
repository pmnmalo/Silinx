// A regular expression tried in a Web Worker of its own (#9764): one that backtracks without end never gives control back,
// so the page's run of an exercise's tests (web/js/exercise-view.js; core/grade-program.js's `matches`) tries a text's
// pattern here and ends the Worker when the test's time is over. The Worker's script is these few lines, started from a
// Blob in every edition. Where no Worker starts, the pattern is tried in the page.
// Isomorphic (a page's or a Worker's).
import { scriptBlobUrl, trustedScriptUrl } from './trusted-types.js';

const SCRIPT = 'onmessage = ({ data: { re, text } }) => postMessage(re.test(text));';
let url = null;

/** Whether `re` matches `text`, tried for at most `ms`: true, false, or null when its time was over (it is stopped). */
export function matchInWorker(re, text, ms) {
  let worker;
  try { worker = new Worker(trustedScriptUrl(url ??= scriptBlobUrl(SCRIPT))); } catch { return Promise.resolve(re.test(text)); }
  return new Promise(resolve => {
    const end = r => { clearTimeout(timer); worker.terminate(); resolve(r); };
    const timer = setTimeout(end, ms, null);
    worker.onmessage = ({ data }) => end(data);
    worker.onerror = e => { e.preventDefault?.(); end(re.test(text)); };
    worker.postMessage({ re, text });
  });
}
