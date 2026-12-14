// send-push: delivers ONE in-app notification as a phone alert (Web Push).
// Called by the database trigger `notifications_push` (through pg_net) with {"id": "<notification id>"}.
// Deploy WITHOUT JWT check: the database calls it, not a signed-in person.
//   supabase functions deploy send-push --no-verify-jwt
// Secrets (Supabase > Edge Functions > Secrets, never in code):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (for example mailto:medynexsolutions26@gmail.com)
// Safe to be public: the notification id is a random uuid, an alert is sent only once per notification (claim_push),
// and only for allow-listed titles (push_worthy). Alert text is generic: no names, medicines or health details.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// What the lock screen shows. Titles come from the notification; the text is fixed and has no personal details.
const BODY: Record<string, string> = {
  'New appointment request': 'A patient has asked for an appointment. Tap to review.',
  'Appointment confirmed': 'Your appointment is confirmed. Tap to see the details.',
  'Appointment declined': 'Your appointment request was not accepted. Tap for details.',
  'Appointment cancelled': 'An appointment was cancelled. Tap for details.',
  'New medicine request': 'A patient has asked for medicines. Tap to send your prices.',
  'Prices are ready': 'Your pharmacy has sent the prices. Tap to accept or decline.',
  'Prices accepted': 'A patient accepted your prices. Tap to start packing.',
  'Ready for pickup': 'Your medicines are ready. Show your pickup code at the pharmacy.',
  'Medicines not available': 'The pharmacy could not supply your request. Tap for details.',
  'Prescription ready': 'Your doctor has written a prescription. Tap to view it.',
  'Free trial ends soon': 'Your free trial ends in a few days. Choose a plan to stay visible to patients.',
  'Plan ends soon': 'Your plan ends in a few days. Renew to stay visible to patients.',
  'Plan ending soon': 'Your plan ends in a few days. Renew to stay visible to patients.',
  'Plan ended': 'Your plan has ended. Choose a plan to start receiving patients again.',
  'Profile verified': 'Your profile is verified by MediTrust.',
  'Profile verified: choose a plan': 'You are verified. Choose a plan to go live and receive patients.',
  'Test alert': 'Phone alerts are working.',
};

Deno.serve(async (req) => {
  // GET = self-test of the push library with throw-away keys. Sends nothing, reveals nothing; handy to prove the function runs.
  if (req.method === 'GET') {
    try {
      const keys = webpush.generateVAPIDKeys();
      const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
      const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
      const b64u = (u8: Uint8Array) => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const details = webpush.generateRequestDetails(
        { endpoint: 'https://example.invalid/push/test', keys: { p256dh: b64u(raw), auth: b64u(crypto.getRandomValues(new Uint8Array(16))) } },
        JSON.stringify({ title: 'self-test' }),
        { vapidDetails: { subject: 'mailto:test@example.com', publicKey: keys.publicKey, privateKey: keys.privateKey }, TTL: 60 },
      );
      return json({
        ok: true, selftest: 'push library works',
        vapidAuthHeader: /^vapid /i.test(String(details.headers?.Authorization || '')),
        contentEncoding: details.headers?.['Content-Encoding'], bodyBytes: details.body?.length,
      });
    } catch (e) {
      return json({ ok: false, selftest: String((e as Error)?.message || e) }, 500);
    }
  }
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  let id = '';
  try { id = String((await req.json())?.id || ''); } catch (_) { return json({ error: 'Bad request' }, 400); }
  if (!UUID_RE.test(id)) return json({ error: 'Bad id' }, 400);

  const publicKey = (Deno.env.get('VAPID_PUBLIC_KEY') || '').trim();
  const privateKey = (Deno.env.get('VAPID_PRIVATE_KEY') || '').trim();
  const subject = (Deno.env.get('VAPID_SUBJECT') || 'mailto:medynexsolutions26@gmail.com').trim();
  if (!publicKey || !privateKey) {
    // Not set up yet. Answer normally so the database does not keep retrying.
    console.warn('send-push: VAPID keys are not set yet; nothing sent');
    return json({ ok: true, skipped: 'not configured' });
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  // Claim the notification (only the first caller wins, only allow-listed titles).
  const { data: claimed, error: claimError } = await admin.rpc('claim_push', { p_id: id });
  if (claimError) { console.error('send-push claim failed', claimError.message); return json({ error: 'claim failed' }, 500); }
  const note = Array.isArray(claimed) ? claimed[0] : claimed;
  if (!note) return json({ ok: true, skipped: 'already sent, unknown, or not alert-worthy' });

  const { data: subs, error: subsError } = await admin
    .from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', note.user_id);
  if (subsError) { console.error('send-push subscriptions failed', subsError.message); return json({ error: 'subscriptions failed' }, 500); }
  if (!subs || subs.length === 0) return json({ ok: true, sent: 0, note: 'no phone has alerts on' });

  webpush.setVapidDetails(subject, publicKey, privateKey);
  const link = typeof note.link === 'string' && note.link.startsWith('/') ? note.link : '/Notifications';
  const payload = JSON.stringify({
    title: note.title,
    body: BODY[note.title] || 'Tap to open MediTrust.',
    url: link,
    tag: id,
  });

  let sent = 0;
  let removed = 0;
  let failed = 0;
  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        payload,
        { TTL: 60 * 60 * 24, urgency: 'high' },
      );
      sent += 1;
    } catch (e) {
      const status = (e as { statusCode?: number })?.statusCode;
      if (status === 404 || status === 410) {
        // The phone removed this subscription (app uninstalled, alerts switched off). Forget it.
        await admin.from('push_subscriptions').delete().eq('id', sub.id);
        removed += 1;
      } else {
        failed += 1;
        console.error('send-push delivery failed', status, (e as Error)?.message);
      }
    }
  }
  return json({ ok: true, sent, removed, failed });
});
