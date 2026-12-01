import { authed, noStore } from './_lib.js';
import HTML from './_page.js';
export default function handler(req, res) {
  noStore(res);
  let ok = false;
  try { ok = authed(req); } catch (e) { return res.status(500).send('Setup incomplete: ' + e.message); }
  if (!ok) { res.setHeader('Location', '/login'); return res.status(302).end(); }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.status(200).send(HTML);
}
