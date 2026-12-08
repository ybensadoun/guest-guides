// POST /api/mail-in: mail written to any address @hellohouse.guide (info@ first: hosts answering our emails) reaches Yohann's
// own inbox. Resend receives the domain's mail (the MX record of hellohouse.guide, Netlify DNS, 8 Dec 2026) and calls this
// with its webhook email.received; we read the email from Resend and send it on to MAIL_FORWARD_TO, from
// "<who wrote> via Hello House Guide" <info@hellohouse.guide>, with Reply-To the person who wrote, so Reply in Gmail answers them.
// Free (Resend's free plan; a forwarded email counts twice in its 100 a day, received and sent), chosen on 4 Dec 2026 over
// ImprovMX's paid plan (Yohann: "let's reduce spending").
// The webhook carries only an email's id: nothing in it is trusted, the email is read back from Resend with our key, so a
// forged call can at most forward again an email we really received. Keys (Netlify variables, never in git):
// RESEND_FORWARD_KEY (full access: reading received mail needs it), MAIL_FORWARD_TO (where it goes), MAIL_DOMAIN.
const API = 'https://api.resend.com';

export default async (req) => {
  const key = process.env.RESEND_FORWARD_KEY, to = process.env.MAIL_FORWARD_TO, domain = process.env.MAIL_DOMAIN || 'hellohouse.guide';
  if (req.method !== 'POST' || !key || !to) return new Response('Not found', { status: 404 });
  let ev; try { ev = await req.json(); } catch { return new Response('Bad request', { status: 400 }); }
  const id = ev && ev.type === 'email.received' && ev.data && ev.data.email_id;
  if (!id || !/^[\w-]{8,64}$/.test(id)) return new Response('Ignored', { status: 200 });
  const auth = { authorization: `Bearer ${key}` };
  const r = await fetch(`${API}/emails/receiving/${id}`, { headers: auth, signal: AbortSignal.timeout(8000) });
  if (!r.ok) return new Response('Not found', { status: r.status === 404 ? 200 : 502 });
  const m = await r.json();
  const rcpt = [].concat(m.to || [], m.cc || [], m.received_for || []).join(' ').toLowerCase();
  const fromAddr = String(m.from || '').replace(/^.*</, '').replace(/>.*$/, '').trim();
  // Only our domain's mail, and never our own (no loop).
  if (!rcpt.includes('@' + domain) || fromAddr.toLowerCase().endsWith('@' + domain)) return new Response('Ignored', { status: 200 });
  const headerFrom = String((m.headers && m.headers.from) || m.from || '');
  const name = (headerFrom.match(/^\s*"?([^"<]+?)"?\s*</) || [])[1] || fromAddr;
  const clean = (s) => s.replace(/[\r\n"<>]/g, ' ').trim().slice(0, 60);
  let attachments = [];
  if ((m.attachments || []).length) {
    const a = await fetch(`${API}/emails/receiving/${id}/attachments?limit=20`, { headers: auth, signal: AbortSignal.timeout(8000) }).then((x) => x.ok ? x.json() : { data: [] }).catch(() => ({ data: [] }));
    attachments = (a.data || []).filter((x) => x.download_url).map((x) => ({ filename: x.filename || 'attachment', path: x.download_url }));
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const head = `From ${esc(headerFrom)} to ${esc([].concat(m.to || []).join(', '))}`;
  const body = {
    from: `${clean(name)} via Hello House Guide <info@${domain}>`,
    to: [to],
    reply_to: fromAddr ? [fromAddr] : undefined,
    subject: m.subject || '(no subject)',
    html: `<p style="font:13px sans-serif;color:#666;margin:0 0 12px">${head}</p>` + (m.html || `<pre style="white-space:pre-wrap;font:14px sans-serif">${esc(m.text || '')}</pre>`),
    text: head + '\n\n' + (m.text || ''),
    attachments: attachments.length ? attachments : undefined,
    headers: { 'X-Received-Id': String(id) },
  };
  const s = await fetch(`${API}/emails`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json', 'idempotency-key': 'fwd-' + id }, body: JSON.stringify(body), signal: AbortSignal.timeout(10000) });
  if (!s.ok) { console.error('mail-in: forward failed', s.status, (await s.text()).slice(0, 300)); return new Response('Failed', { status: 502 }); }
  return new Response('OK', { status: 200 });
};
export const config = { path: '/api/mail-in' };
