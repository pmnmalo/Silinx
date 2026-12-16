// The Schematic editor's messages in the UI tests (#8599): lines of the console, `[ERROR: |WARNING: ]<file>: <text>`,
// never a box over the canvas. said(text, tag) waits for a console line saying it after the line the last call found
// (the same note said twice is two lines; a language changed draws the earlier lines again, which do not count), and
// checks no message box is drawn over the editor's canvas.
import assert from 'node:assert/strict';

const LINES = '#console-log .ln';

/** await schSaid(page): said(text, tag = ''), waiting for a new console line `<tag>: <file>: <text>` (tag 'ERROR',
 *  'WARNING' or none: a line with neither). */
export async function schSaid(page, ed = '.doc:not([hidden]) .sch-editor') {
  let from = await page.eval((s) => document.querySelectorAll(s).length, LINES);
  return async (text, tag = '') => {
    const at = await page.waitFor((s, x, tg, k) => {
      const i = [...document.querySelectorAll(s)].slice(k).findIndex((l) => {
        const t = l.textContent;
        return t.endsWith(`: ${x}`) && (tg ? t.startsWith(`${tg}: `) : !/^(ERROR|WARNING): /.test(t));
      });
      return i < 0 ? false : k + i + 1;
    }, [LINES, text, tag, from], { what: `the console's line: ${tag ? `${tag}: ` : ''}${text}` });
    from = at;
    assert.equal(await page.eval((e) => document.querySelector(`${e} .se-hint`) !== null, ed), false, 'no message over the canvas');
  };
}
