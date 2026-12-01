import { checkPassword, sessionCookie, clearCookie, noStore } from './_lib.js';
const wait = ms => new Promise(r => setTimeout(r, ms));
export default async function handler(req, res) {
  noStore(res);
  try {
    if (req.method === 'DELETE') { res.setHeader('Set-Cookie', clearCookie()); return res.status(200).json({ ok: true }); }
    if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
    const pw = req.body && req.body.password;
    if (typeof pw === 'string' && pw.length <= 200 && checkPassword(pw)) {
      res.setHeader('Set-Cookie', sessionCookie());
      return res.status(200).json({ ok: true });
    }
    await wait(1500); // slows down guessing
    return res.status(401).json({ error: 'Wrong password' });
  } catch (e) {
    return res.status(500).json({ error: String(e.message || e) });
  }
}
