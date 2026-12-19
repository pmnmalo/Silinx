// UI: Trusted Types enforced (#7168, phase 5): the local server's page under the policy silinx alone (server/csp.js),
// so a string a script hands a sink is refused there; the application's own values (core/trusted-types.js) pass. The
// Workers it starts from its files run under their scripts' policy, Trusted Types too (test/server-api.test.js), the
// code they run of a string through scriptFunction (test/ui/compiled-speed.test.js, nextpnr-ice40-browser.test.js).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

uiTest('#7168 an injected string into an HTML sink, a script\'s address, eval or a new policy throws; the policy\'s values pass', E, async (page) => {
  // (the browser's own console lines for the sinks refused here)
  page.allowErrors.push(/TrustedHTML|TrustedScriptURL|TrustedScript|trusted-types|Trusted Type|unsafe-eval|EvalError|Content Security Policy|Content-Security-Policy/i);
  const got = await page.eval(async () => {
    const { trustedHtml, trustedScriptUrl } = await import('/core/trusted-types.js');
    const tries = (f) => { try { f(); return 'allowed'; } catch (e) { return e.name; } };
    const div = document.createElement('div');
    const out = {
      tt: typeof trustedTypes,
      innerHTML: tries(() => { div.innerHTML = '<img src=x onerror="alert(1)">'; }),
      outerHTML: tries(() => { document.createElement('p').appendChild(div); div.outerHTML = '<b>x</b>'; }),
      insertAdjacentHTML: tries(() => div.insertAdjacentHTML('beforeend', '<b>x</b>')),
      parseFromString: tries(() => new DOMParser().parseFromString('<b>x</b>', 'text/html')),
      scriptSrc: tries(() => { document.createElement('script').src = '/js/app.js'; }),
      worker: tries(() => new Worker('/js/bench-worker.js', { type: 'module' })),
      eval: tries(() => (0, eval)('1')),
      newFunction: tries(() => new Function('return 1')),
      timer: tries(() => setTimeout('window.__ttTimer = 1', 0)),
      policy: tries(() => trustedTypes.createPolicy('other', { createHTML: (s) => s })),
      again: tries(() => trustedTypes.createPolicy('silinx', { createHTML: (s) => s })),
      foreign: tries(() => trustedScriptUrl('https://evil.example/x.js')),
    };
    div.innerHTML = trustedHtml('<b>ours</b>');
    out.ours = div.innerHTML;
    const w = new Worker(trustedScriptUrl('/js/bench-worker.js'), { type: 'module' });
    out.ourWorker = w instanceof Worker;
    w.terminate();
    await new Promise((r) => setTimeout(r, 50));
    out.timerRan = window.__ttTimer ?? null;
    return out;
  });
  assert.deepEqual(got, {
    tt: 'object',
    innerHTML: 'TypeError', outerHTML: 'TypeError', insertAdjacentHTML: 'TypeError', parseFromString: 'TypeError',
    scriptSrc: 'TypeError', worker: 'TypeError',
    // (no 'unsafe-eval' on the page: an EvalError before Trusted Types is asked)
    eval: 'EvalError', newFunction: 'EvalError', timer: 'TypeError',
    policy: 'TypeError', again: 'TypeError', foreign: 'TypeError',
    ours: '<b>ours</b>', ourWorker: true, timerRan: null,
  });
});

