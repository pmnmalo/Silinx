// UI tests' helpers for a multi-device project (#6194): its bench as saved.

// a multi-device project's System as its bench saves it (#6477: its System document migrated onto its bench when it opened):
// { nodes (the bench's parts' nodes, then the bench's own), links (its cables, each its interfaces' kind, then its brokers'
// MQTT links) }, from the bench's text
export async function benchSaved(text) {
  const { readBenchModel, linkEnd } = await import('../../core/bench-doc.js');
  const m = JSON.parse(text), sys = readBenchModel(text).system;
  const kind = (e) => { const x = linkEnd(e); return sys.nodes.find((n) => n.id === x?.node)?.interfaces.find((i) => i.name === x?.iface)?.kind ?? null; };
  return { nodes: sys.nodes, links: [...(m.cables ?? []).map((c) => ({ id: c.id, kind: kind(c.a), a: c.a, b: c.b })), ...sys.links] };
}
