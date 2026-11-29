// UI tests' helpers for the System editor (#6194): a click on its canvas once its nodes are where they stay.

// the System editor `ed` (a selector) with its nodes where they stay: it fits them to its canvas a frame after it mounts
// (or when its canvas first has a size), which moves them, so a node's point measured before then is the empty canvas
// once the click lands, under load (#6191); waited for until the nodes have not moved across two frames
export const systemFitted = (page, ed) => page.waitFor(async (e) => {
  if (!document.querySelector(e)) return false;
  const at = () => [...document.querySelectorAll(`${e} .sys-node`)].map((n) => { const r = n.getBoundingClientRect(); return `${r.x},${r.y},${r.width},${r.height}`; }).join(' ');
  const a = at();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return !!document.querySelector(e) && a === at();
}, [ed], { what: 'the System editor, its nodes fitted' });
