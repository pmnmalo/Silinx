// Add Source in the UI tests (New Source and Import Source in one, #6417): a source type picked, then its wizard opened
// by the Wizard button of the File Name and Location page (#958); files imported by its Import Files tab.

// click the source type `type` (its label) in New Source's list
export const pickSourceType = (page, type) => page.eval((t) => {
  const r = [...document.querySelectorAll('.dlg-overlay .src-types .st')].find((e) => e.lastChild.textContent.trim() === t);
  r.scrollIntoView(); r.click();
}, type);

// the page of New Source shown is `title`
export const waitNewSourcePage = (page, title) => page.waitFor((t) => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === t, [title], { what: `New Source page ${title}` });

// New Source's Location (#7592, a list of the project's places): `location` chosen when the list has it, else made by its New
// folder… in the folder chosen (its name `location`: basys2/src's rtl, basys2/src/rtl); `newFolder` the item's and its
// dialog's labels in another language. The folder chosen, returned.
export async function chooseLocation(page, location, { newFolder = 'New Folder', ok = 'OK' } = {}) {
  const SEL = '.dlg-overlay .wiz-main select';
  if (await page.eval((s, l) => [...document.querySelector(s).options].some((o) => o.value === l), SEL, location)) { await page.fill(SEL, location); return location; }
  const base = await page.eval((s) => document.querySelector(s).value, SEL);
  await page.fill(SEL, '\u0000new');
  await page.waitDialog(newFolder);
  await page.fill('.dlg-overlay:last-of-type input[type=text]', location);
  await page.dialogButton(ok);
  const made = `${base}/${location}`;
  await page.waitFor((s, v) => document.querySelector(s)?.value === v, [SEL, made], { what: `${made} chosen` });
  return made;
}

// New Source's More options opened (#7592), its Language `lang` chosen (vhdl: VHDL-93, as the four choices' 'vhdl')
export async function moreLanguage(page, lang) {
  if (await page.eval(() => document.querySelector('.dlg-overlay .more-options-body')?.hidden)) await page.click('.dlg-overlay .more-options');
  await page.fill('.dlg-overlay .more-options-body select', lang === 'vhdl' ? 'vhdl-93' : lang);
}

// Project ▸ New Source…, the type `type`, Next >, the file name `name`, then Wizard >: the wizard `title` opens at its
// own pages (no page of the name, #2082)
// (labels: { menu, item, dialog, next, wizard, file } in another language; location: chooseLocation's; lang: a language
// chosen in More options, #7592, as a person would (none: the place's, the project's Preferred Language))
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
  if (location !== null) await chooseLocation(page, location);
  if (lang !== null) await moreLanguage(page, lang);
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
