// The console as the UI tests read it (#10944), one copy for all (test/helper-copies.test.js refuses a new one): the lines
// drawn in the page, in the interface's language.

/** The console's lines, in order; those that match `re` when it is given. */
export const consoleLines = async (page, re = null) => {
  const all = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
  return re ? all.filter((l) => re.test(l)) : all;
};
/** Its warnings and errors, in English or in Portuguese: [] is "no warnings". */
export const problems = (page) => consoleLines(page, /^(WARNING|ERROR|AVISO|ERRO)/);
