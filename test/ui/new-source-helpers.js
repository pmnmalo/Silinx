// Add Source in the UI tests (New Source and Import Source in one, #6417): a source type picked, then its wizard opened
// by the Wizard button of the File Name and Location page (#958); files imported by its Import Files tab.

// click the source type `type` (its label) in New Source's list
export const pickSourceType = (page, type) => page.eval((t) => {
  const r = [...document.querySelectorAll('.dlg-overlay .src-types .st')].find((e) => e.lastChild.textContent.trim() === t);
  r.scrollIntoView(); r.click();
}, type);

// the page of New Source shown is `title`
export const waitNewSourcePage = (page, title) => page.waitFor((t) => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === t, [title], { what: `New Source page ${title}` });

// Project ▸ New Source…, the type `type`, Next >, the file name `name`, then Wizard >: the wizard `title` opens at its
// own pages (no page of the name, #2082)
// (labels: { menu, item, dialog, next, wizard, file } in another language; location, lang: those typed on the page)
export async function newSourceWizardOf(page, type, name, title, {
  menu = 'Project', item = 'Add Source…', dialog = 'Add Source', next = 'Next >', wizard = 'Wizard >', file = 'File Name and Location',
  location = null, lang = null,
} = {}) {
  await page.menu(menu, item);
  await page.waitDialog(dialog);
  await pickSourceType(page, type);
  await page.dialogButton(next);
  await waitNewSourcePage(page, file);
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  if (location !== null) await page.fill('.dlg-overlay .wiz-main input[type=text]', location, { index: 1 });
  if (lang !== null) await page.fill('.dlg-overlay .wiz-main select', lang);
  await page.dialogButton(wizard);
  await page.waitDialog(title);
}

// Add Source's Import Files tab chosen in the dialog open (`dialog` its title)
export async function importTab(page, dialog = 'Add Source') {
  await page.waitDialog(dialog);
  await page.click('.dlg-overlay .add-source-tabs [data-tab=import]');
  await page.waitFor(() => !document.querySelector('.dlg-overlay .add-source-import')?.hidden, [], { what: 'the Import Files tab' });
}

// Project ▸ Add Source… ▸ Import Files: the files `files` (paths) picked, Finish; `open`: another way to open it (a
// row's [Add Source]); labels { menu, item, dialog, finish } in another language
export async function importFiles(page, files, { open = null, menu = 'Project', item = 'Add Source…', dialog = 'Add Source', finish = 'Finish' } = {}) {
  if (open) await open(); else await page.menu(menu, item);
  await importTab(page, dialog);
  await page.setFiles('.dlg-overlay input[type=file]', files);
  await page.dialogButton(finish);
}

// a port added to a wizard's port table: Add Port, then its name, direction and width (no quick-add buttons, #2145)
export async function addPort(page, name, dir = 'in', width = 1) {
  const k = await page.eval(() => document.querySelectorAll('.dlg-overlay .mw-pname').length);
  await page.click('.dlg-overlay .mw-add');
  await page.fill('.dlg-overlay .mw-pname', name, { index: k });
  await page.fill('.dlg-overlay .mw-pdir', dir, { index: k });
  await page.fill('.dlg-overlay .mw-pwidth', String(width), { index: k });
}

// the Constraints Wizard (the UCF, PCF, LPF, CST, CCF, XDC or QSF Wizard: the device's format), opened directly for
// constraints/<name> since New Source makes no constraints file (#5873; its entry to decide, #5877): the wizard `title`
export async function constraintsWizardOf(page, name, title) {
  page.eval(async (n) => {
    const { constraintsExtOf } = await import('/packages/silinx-fpga/src/parts.js');
    (await import('/js/ucf-wizard.js')).ucfWizard({ path: `constraints/${n}${constraintsExtOf(window.SilinxApp.S.project.device)}` });
  }, name).catch(() => {});
  await page.waitDialog(title);
}
