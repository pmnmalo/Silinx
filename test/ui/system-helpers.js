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

// a System project's System as its bench saves it (#6477: its System document migrated onto its bench when it opened):
// { nodes (the bench's parts' nodes, then the bench's own), links (its cables, each its interfaces' kind, then its brokers'
// MQTT links) }, from the bench's text
export async function benchSaved(text) {
  const { readSystem, linkEnd } = await import('../../core/system-doc.js');
  const m = JSON.parse(text), sys = readSystem(text).system;
  const kind = (e) => { const x = linkEnd(e); return sys.nodes.find((n) => n.id === x?.node)?.interfaces.find((i) => i.name === x?.iface)?.kind ?? null; };
  return { nodes: sys.nodes, links: [...(m.cables ?? []).map((c) => ({ id: c.id, kind: kind(c.a), a: c.a, b: c.b })), ...sys.links] };
}
