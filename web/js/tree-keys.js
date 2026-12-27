// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A tree from the keyboard (#4761, #9398): the Design pane's (web/js/design.js) and the process trees'
// (web/js/processes.js), the same keys in each. The tree takes the focus (one tab stop), its selected row said by
// aria-activedescendant: ↑ / ↓ select, → / ← expand / collapse (← on a collapsed or leaf row: its parent), Enter runs
// `enter(row)`, the context-menu key or Shift+F10 shows the row's menu.

/** The key `e` in the tree `tree` (rows .row, each before its group ul, hidden when collapsed); false: not one of its. */
export function treeMove(e, tree, enter) {
  const rows = [...tree.querySelectorAll('.row')].filter(r => r.getClientRects().length);
  const cur = tree.querySelector('.row.sel');
  const i = rows.indexOf(cur);
  const go = r => { if (!r) return; if (r.pick) r.pick(); else r.click(); r.scrollIntoView({ block: 'nearest' }); };
  const tw = cur?.querySelector('.twisty');
  const sub = cur?.nextElementSibling;
  if (e.key === 'ArrowDown') go(rows[Math.min(i + 1, rows.length - 1)] || rows[0]);
  else if (e.key === 'ArrowUp') go(rows[Math.max(i - 1, 0)]);
  else if (e.key === 'ArrowRight' && cur) { if (sub?.childElementCount && sub.hidden) tw.click(); else if (sub?.childElementCount) go(sub.querySelector('.row')); }
  else if (e.key === 'ArrowLeft' && cur) { if (sub?.childElementCount && !sub.hidden) tw.click(); else go(cur.parentElement.parentElement.closest('li')?.querySelector(':scope > .row')); }
  else if (e.key === 'Enter' && cur) enter(cur);
  else if ((e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) && cur) {
    const b = cur.getBoundingClientRect();
    cur.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.left + 24, clientY: b.bottom }));
  } else return false;
  e.preventDefault();
  return true;
}
