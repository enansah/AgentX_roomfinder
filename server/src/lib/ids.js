// Number IDs in addresses (/rooms/12, /chats/5/messages/9): anything else is "not found",
// answered here before it reaches the database (which would fail and say "something went wrong").
const ID_PARAMS = ['id', 'sid', 'uid', 'vid', 'iid', 'cid', 'rid', 'mid', 'nid', 'roomId'];

// a whole number from 1 up to the database's integer limit
export const isId = (v) => /^[1-9]\d{0,9}$/.test(String(v)) && Number(v) <= 2147483647;

// adds the check to a router for every id-style part of its addresses
export function checkIds(router) {
  for (const name of ID_PARAMS) router.param(name, (req, res, next, v) => (isId(v) ? next() : res.status(404).json({ error: 'Not found.' })));
  return router;
}
