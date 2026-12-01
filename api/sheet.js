import { useRequest, authed, readRange, writeRange, READS, writeAllowed, noStore } from './_lib.js';
export default async function handler(req, res) {
  noStore(res);
  useRequest(req);
  try {
    if (!authed(req)) return res.status(401).json({ error: 'locked' });
    if (req.method === 'GET') {
      const range = String(req.query.range || '');
      if (!READS.includes(range)) return res.status(403).json({ error: 'range not allowed' });
      return res.status(200).json(await readRange(range));
    }
    if (req.method === 'POST') {
      if (!(req.headers['content-type'] || '').startsWith('application/json')) return res.status(415).json({ error: 'json only' });
      const { range, values } = req.body || {};
      if (typeof range !== 'string' || !writeAllowed(range, values)) return res.status(403).json({ error: 'write not allowed' });
      return res.status(200).json(await writeRange(range, values));
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'method' });
  } catch (e) {
    return res.status(500).json({ error: String(e.message || e) });
  }
}
