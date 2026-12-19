// The parity tests' walks (#8616, #8949): what an open document's toolbars and menus offer, read from the page as the user
// sees it, each item as core/mcp-parity-surfaces.js names it.

// the open document's toolbars (its ⋮ menu's items too, each under its section's title) and its Try it bar,
// '<editor> > <item>', '<editor> > ⋮ > [<section> >] <item>'; a button's label its text, else its name or tip, without
// its shortcut's '(…)'; the Parts panel's buttons and each part package's ⋮ menu, 'Parts > <item>'
export const toolbarItems = (page, editor) => page.eval(async (ed) => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clean = (s) => s.replace(/\s+/g, ' ').trim().replace(/\s*\([^()]*\)$/, '');
  const label = (b) => {
    const t = clean(b.querySelector(':scope > span:not(.tb-menu-tick):not([aria-hidden])')?.textContent || b.textContent || ''), tip = clean(b.getAttribute('aria-label') || b.title || '');
    return /[A-Za-z]{4}|[A-Z][a-z]|[A-Z]{2}/.test(t) || !tip ? t : tip;   // (an icon's glyph, abc, ⇆, 0x, A: its tip)
  };
  const doc = document.querySelector('.doc:not([hidden])'), out = new Set();
  for (const b of doc.querySelectorAll('[class*=toolbar] button, .try-bar button')) {
    if (!b.closest('.tb-more-menu') && !b.matches('.tb-more-btn, [aria-haspopup]')) out.add(`${ed} > ${label(b)}`);
  }
  for (const m of doc.querySelectorAll('.tb-more-menu')) {
    let sec = null;
    for (const c of m.children) {
      if (c.matches('.tb-menu-title')) sec = clean(c.textContent);
      else for (const b of c.matches('button') ? [c] : c.querySelectorAll('button')) out.add(`${ed} > ⋮ > ${sec ? `${sec} > ` : ''}${label(b)}`);
    }
  }
  for (const b of doc.querySelectorAll('.circ-pkg-tools button')) out.add(`Parts > ${label(b)}`);
  for (const b of doc.querySelectorAll('.circ-pkg-more')) {
    b.click();
    await sleep(50);
    const m = document.querySelector('body > .menu-popup');
    for (const x of m?.querySelectorAll('.mi .lbl') ?? []) out.add(`Parts > ${x.textContent.trim()}`);
    m?.remove();
  }
  return [...out];
}, editor);


// the menus a right-click (`click`: a press) opens on the open document's elements `targets` (CSS selectors, the first of each, a point inside
// it), '<editor> > Menu > <item>', a submenu's '<editor> > Menu > <submenu> > <item>'; the interface's popup menus and SSim's
// own; an item whose label is a name (data-no-i18n, a raw one) as `*`; `root` the element the targets are in (SSim's: #task-sim-host)
export const menuItems = (page, editor, targets, { click = false, root = '.doc:not([hidden])' } = {}) => page.eval(async (ed, sels, click, root) => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const read = (menu, trail) => {
    const out = [];
    for (const row of menu.querySelectorAll(':scope > .mi, :scope > .isim-menu-item')) {
      const lbl = row.querySelector('.lbl');
      const t = lbl.hasAttribute('data-no-i18n') || row.hasAttribute('data-no-i18n') ? '*' : lbl.textContent.trim();
      const sub = row.getAttribute('aria-haspopup') || row.querySelector('.arr')?.textContent;
      if (sub) {
        row.dispatchEvent(new Event('mouseenter'));
        const m = menu.querySelector(':scope > .menu-popup, :scope > .isim-menu');
        out.push(...(m ? read(m, [...trail, t]) : []));
      } else out.push([...trail, t].join(' > '));
    }
    return out;
  };
  const doc = document.querySelector(root), out = new Set();
  for (const sel of sels) {
    for (const el of [...doc.querySelectorAll(sel)].slice(0, 1)) {
      const r = el.getBoundingClientRect(), x = r.left + Math.min(12, r.width / 2), y = r.top + Math.min(30, r.height / 2);
      // (a tool's menu a click opens, the bench's Cable's on a board: a press there)
      if (click) el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0, isPrimary: true }));
      else el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2 }));
      await sleep(80);
      const m = document.querySelector('body > .menu-popup, body > .isim-menu-root');
      if (!m) continue;
      for (const a of read(m, [ed, 'Menu'])) out.add(a);
      m.remove();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    }
  }
  return [...out];
}, editor, targets, click, root);
