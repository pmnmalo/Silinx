// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The gate the page's commands go through (#9934): closed from the moment a project is asked to open until its files, its
// sources and its Design pane are the page's. S.project is the new project before they are: a command run in between acted
// on it with the list of the project before, its file of the same name deleted, or replaced without asking.
//
//   gateHooks({ project, refused })   the page's: the open project's name; a command not run, said
//   closeGate()                       an opening asked for (web/js/project.js openProject): returns what opens the gate again
//   throughGate(name, fn)             run a command: at once when no project opens, else once the opening ends; one chosen in
//                                     a project no longer the open one is not run (its rows, its files were that project's)
//
// What goes through it: the commands of the page's runner (web/js/app.js: the menus, the toolbar, the palette, the panes'
// menus and keys), the rows' tags ([Add], [I/O Pins]) and the Design pane's drops. ANYTIME's do not wait: they choose, make
// or leave a project, or change the view alone.

const ANYTIME = /^(New Project|Open Project|Import Project|Close Project|Clear Recent Projects|Open from GitHub Repository|Open Workspace Folder|Reopen |Use Browser Storage|Print|Help|About|Keyboard Shortcuts|Check for Updates|Language|Theme|Interface|Zoom)/;

let hooks = { project: () => null, refused: () => {} };
let closed = 0, opened = null, open = () => {};

export function gateHooks(h) { hooks = h; }

export function closeGate() {
  if (!closed++) opened = new Promise(r => { open = r; });
  let mine = true;
  return () => { if (!mine) return; mine = false; if (!--closed) open(); };
}

export function throughGate(name, fn) {
  if (!closed || ANYTIME.test(String(name || ''))) return fn();
  const of = hooks.project();
  return (async () => {
    while (closed) await opened;   // (another opening asked for meanwhile: its end too)
    return of && hooks.project() !== of ? hooks.refused(name) : fn();
  })();
}
