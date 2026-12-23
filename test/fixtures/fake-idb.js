// An in-memory IndexedDB for the unit tests, the part web/js/versions-local.js uses: one store, its keys texts, a
// transaction complete once its requests are done. use(t): it is the page's for the test `t`.
class Range {
  static bound(from, to) { return Object.assign(new Range(), { from, to }); }
}

export function fakeIndexedDB() {
  const dbs = new Map();
  const open = (name) => {
    const records = dbs.get(name) ?? new Map(), request = {}, made = !dbs.has(name);
    dbs.set(name, records);
    const inside = (k, q) => (q instanceof Range ? k >= q.from && k <= q.to : k === q);
    const keys = (q) => [...records.keys()].filter((k) => inside(k, q)).sort();
    const done = (result) => ({ result });
    const store = {
      get: (k) => done(structuredClone(records.get(k))),
      put: (v, k) => { records.set(k, structuredClone(v)); return done(k); },
      delete: (q) => { for (const k of keys(q)) records.delete(k); return done(undefined); },
      getAll: (q) => done(keys(q).map((k) => structuredClone(records.get(k)))),
      getAllKeys: (q) => done(keys(q)),
    };
    request.result = {
      createObjectStore: () => store, close() {},
      transaction: () => { const tx = { objectStore: () => store }; setImmediate(() => tx.oncomplete()); return tx; },
    };
    setImmediate(() => { if (made) request.onupgradeneeded(); request.onsuccess(); });
    return request;
  };
  return {
    use(t) {
      for (const [name, value] of [['indexedDB', { open }], ['IDBKeyRange', Range]]) {
        const was = Object.getOwnPropertyDescriptor(globalThis, name);
        Object.defineProperty(globalThis, name, { value, configurable: true });
        t.after(() => (was ? Object.defineProperty(globalThis, name, was) : delete globalThis[name]));
      }
    },
  };
}
