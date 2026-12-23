// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The gate the page's commands go through (#9934): closed from the moment a project is asked to open until its files, its
// sources and its Design pane are the page's. S.project is the new project before they are: a command run in between acted
// on it with the list of the project before, its file of the same name deleted, or replaced without asking.
//
//   gateHooks({ project, refused })   the page's: the open project's name; a command not run, said
//   closeGate()                       an opening asked for (web/js/project.js openProject): returns what opens the gate again
//   throughGate(name, fn)             run a command: at once when no project opens, else once the opening ends; one chosen in
//                                     a project no longer the open one is not run (its rows, its files were that project's)
//   loadedFor(name, module, fn)       run a command whose module is loaded first (`module`: its import()): `fn` of the module,
//                                     through the gate, unless another project was opened while it was loaded
//   commandsEnded(history)          the other way round (#9938): the project left waits for the command that still changes it,
//                                     whose writes name the open project, whichever it is by then
//   projectLeft(), projectsLeft()   a project is being left; how many were (a renamed one is not)
//
// What goes through it: the commands of the page's runner (web/js/app.js: the menus, the toolbar, the palette, the panes'
// menus and keys), the rows' tags ([Add], [I/O Pins]), the Design pane's drops and the processes' rows
// (a double-click, Enter, #10309). ANYTIME's do not wait: they choose, make or leave a project, or change the view alone.

const ANYTIME = /^(New Project|Open Project|Import Project|Keep a Copy|Close Project|Clear Recent Projects|Open from GitHub Repository|Open Workspace Folder|Reopen |Use Browser Storage|Print|Help|About|Keyboard Shortcuts|Check for Updates|Language|Theme|Interface|Zoom)/;

let hooks = { project: () => null, refused: () => {} };
let closed = 0, left = 0, opened = null, open = () => {};

export function gateHooks(h) { hooks = h; }
export const projectLeft = () => { left++; };
export const projectsLeft = () => left;

const anytime = name => ANYTIME.test(String(name || ''));
/** Whether a command, an Undo or a Redo still changes the open project, by its name (null: none): not one of ANYTIME's,
 *  which would wait for itself (Import Project opens one). */
export const changing = history => history.changing(anytime);
/** Once none does: null; the name of the one not ended after `limit` ms (a dialog of its own not answered, a server that
 *  does not): the project is not left then, and it is said. `waits(name)`: told once, what is waited for, when it is not
 *  over in `soon` ms (a command just chosen ends before). A process (Implement, a simulation) is no such command. */
export async function commandsEnded(history, { limit = 30000, soon = 300, waits = () => {} } = {}) {
  let timer;
  const slow = setTimeout(() => { const name = changing(history); if (name) waits(name); }, soon);
  const late = new Promise(r => { timer = setTimeout(r, limit, 'late'); });
  try {
    for (let name; (name = changing(history));) {
      if (await Promise.race([late, history.ended().then(() => new Promise(r => setTimeout(r)))]) === 'late') return name;
    }
    return null;
  } finally { clearTimeout(timer); clearTimeout(slow); }
}

export function closeGate() {
  if (!closed++) opened = new Promise(r => { open = r; });
  let mine = true;
  return () => { if (!mine) return; mine = false; if (!--closed) open(); };
}

export function throughGate(name, fn) {
  if (!closed || anytime(name)) return fn();
  const of = hooks.project();
  return (async () => {
    while (closed) await opened;   // (another opening asked for meanwhile: its end too)
    return of && hooks.project() !== of ? hooks.refused(name) : fn();
  })();
}

// (the gate was passed when the command was chosen, its module not loaded yet: the project opened in between, its files not
// read, was the one Check Bench checked, #10173)
export async function loadedFor(name, module, fn) {
  const of = hooks.project(), m = await module;
  return of && hooks.project() !== of ? hooks.refused(name) : throughGate(name, () => fn(m));
}
