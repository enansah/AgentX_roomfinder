// A small stand-in for server/src/db.js: each test says how to answer the SQL it expects.
// Nothing here connects to a database, so the real one is never touched.
export function fakeDb() {
  const rules = [];
  const seen = [];
  const db = {
    seen,
    // when the SQL matches `re`, answer with fn(params, sql) -> rows (or { rows, rowCount })
    on(re, fn) {
      rules.unshift({ re, fn });
      return db;
    },
    reset() {
      rules.length = 0;
      seen.length = 0;
    },
    async query(sql, params = []) {
      const text = String(sql).replace(/\s+/g, ' ');
      seen.push({ sql: text, params });
      const rule = rules.find((r) => r.re.test(text));
      const out = rule ? await rule.fn(params, text) : [];
      const rows = Array.isArray(out) ? out : out?.rows || [];
      return { rows, rowCount: out?.rowCount ?? rows.length };
    },
  };
  db.pool = { connect: async () => ({ query: db.query, release() {} }), query: db.query };
  return db;
}

// a signed-in user for requests: the cookie and the session lookup that goes with it
export function signIn(db, users) {
  db.on(/from sessions s join users u/, ([tokenHash]) => {
    const u = users.find((x) => x.tokenHash === tokenHash);
    return u ? [{ id: u.id, phone: u.phone, name: u.name, role: u.role, photo_url: null, verified: true, sides: ['homes'], stale: false }] : [];
  });
}
