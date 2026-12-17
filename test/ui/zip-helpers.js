// Import Project… and Export Project (.zip)… (#3703): their window opened from the File menu, the software
// chosen in it (web/js/project-zip-dialogs.js); the chooser of Import Project…'s Project: row and Merge Contribution…'s
// Contribution: row (#8837, #8841, web/js/project-chooser.js): its menu, a folder or a file dropped on it.
import fs from 'node:fs/promises';
import path from 'node:path';
export const FILE = '.dlg-overlay input[data-field=file]', FOLDER = '.dlg-overlay input[data-field=folder]';

// a try at giving a folder (Firefox, WebKit): a small project's folder listed takes a moment (#4233)
export const SET_FOLDER_TIMEOUT = 15000;

/**
 * The project's folder `dir` given to Import Project…'s folder input (`sel`). In Firefox and WebKit (Playwright),
 * setInputFiles waits for the input's 'input' event, which WebKit's folder listing (done apart, then given to the
 * input) now and then never sends (#4233): each try bounded, and after one that timed out the input emptied and the
 * folder given again (three tries). Chrome (the DevTools protocol) as any input's files.
 */
export async function setFolder(page, dir, sel = FOLDER) {
  if (!page.page?.locator) return page.setFiles(sel, [dir]);
  const input = page.page.locator(sel).first();
  page.lastAction = `setFolder ${sel}`;
  for (let attempt = 1; ; attempt++) {
    try { return await input.setInputFiles([dir], { timeout: SET_FOLDER_TIMEOUT }); } catch (e) {
      if (!/Timeout \d+ms exceeded/.test(e.message) || attempt === 3) throw e;
      await input.evaluate((el) => { el.value = ''; });
    }
  }
}

const software = (page, id) => page.click(`.dlg-overlay input[data-field=software-${id}]`);

/** Export Project (.zip)… to `id` (silinx, xilinx): the window closed, the download started. */
export async function exportZip(page, id) {
  await page.menu('File', 'Export Project (.zip)…');
  await page.waitDialog('Export Project');
  await software(page, id);
  await page.dialogButton('Export');
  await page.waitNoDialog();
}

/** Import Project…'s window (no Software: row: the format found in what is chosen, #8837). */
export async function openImport(page) {
  await page.menu('File', 'Import Project…');
  await page.waitDialog('Import Project');
}

// Choose…'s menu: its items' labels, the one named clicked (the inputs' click() recorded, no picker opened)
export async function menuItems(page) {
  await page.click('.dlg-overlay [data-field=choose]');
  await page.waitFor(() => document.querySelector('.menu-popup .mi'), [], { what: 'Choose…\'s menu' });
  return page.eval(() => [...document.querySelectorAll('.menu-popup .mi .lbl')].map((l) => l.textContent));
}
export async function chooseItem(page, label) {
  await page.eval((l) => {
    window.__opened = [];
    window.__click ??= HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click = function () { window.__opened.push(this.dataset.field); };
    [...document.querySelectorAll('.menu-popup .mi')].find((r) => r.querySelector('.lbl').textContent === l).click();
  }, label);
  try { return await page.waitFor(() => window.__opened.length && window.__opened, [], { what: `${label}'s picker` }); }
  finally { await page.eval(() => { HTMLInputElement.prototype.click = window.__click; }); }
}

// a drop on the Project: row: a folder (its files, [path, base64], as entries) or a file (through a DataTransfer)
export const dropFolder = (page, name, files) => page.eval((name, files) => {
  const file = (n, b64) => ({ isFile: true, isDirectory: false, name: n, file: (ok) => ok(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], n)) });
  const dir = (n) => ({ isFile: false, isDirectory: true, name: n, kids: [], createReader() { let done = false; return { readEntries: (ok) => { const batch = done ? [] : this.kids; done = true; ok(batch); } }; } });
  const root = dir(name);
  for (const [p, b64] of files) {
    const parts = p.split('/');
    let d = root;
    for (const part of parts.slice(0, -1)) d = d.kids.find((k) => k.name === part) || (d.kids.push(dir(part)), d.kids.at(-1));
    d.kids.push(file(parts.at(-1), b64));
  }
  const ev = new Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'dataTransfer', { value: { types: ['Files'], files: [], items: [{ kind: 'file', webkitGetAsEntry: () => root }] } });
  document.querySelector('.dlg-overlay [data-field=project]').dispatchEvent(ev);
}, name, files);
export const dropFile = (page, name, b64) => page.eval((name, b64) => {
  const dt = new DataTransfer();
  dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], name));
  document.querySelector('.dlg-overlay [data-field=project]').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
}, name, b64);

export async function filesOf(dir, rel = '') {
  const out = [];
  for (const e of await fs.readdir(path.join(dir, rel), { withFileTypes: true })) {
    const p = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...await filesOf(dir, p));
    else out.push([p, (await fs.readFile(path.join(dir, p))).toString('base64')]);
  }
  return out;
}
