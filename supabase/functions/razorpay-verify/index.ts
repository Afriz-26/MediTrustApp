// Confirms a payment after the customer pays. Success means ALL of these were checked on the server:
//  1. Razorpay's signature on (order id | payment id) is valid
//  2. Razorpay itself says the payment exists, belongs to our order, is in INR and has the exact amount we asked for
//  3. the payment is captured (we capture it if Razorpay left it authorised)
// Only then is the plan activated. The browser's word is never trusted.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { cors, json, hmacHex, safeEqual, razorpayAuth, secret } from './shared.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const auth = razorpayAuth();
    const keySecret = secret('RAZORPAY_KEY_SECRET');
    if (!auth || !keySecret) return json({ error: 'Online payments are not switched on yet.' }, 503);

    const url = Deno.env.get('SUPABASE_URL')!;
    const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const userClient = createClient(url, anon, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ error: 'Please sign in again.' }, 401);

    const body = await req.json().catch(() => ({}));
    const orderId = String(body.orderId || '');
    const paymentId = String(body.paymentId || '');
    const signature = String(body.signature || '');
    if (!orderId || !paymentId || !signature) return json({ verified: false, error: 'Missing payment details.' }, 400);

    const admin = createClient(url, service);
    const { data: row } = await admin.from('payments')
      .select('user_id, amount_paise, status').eq('razorpay_order_id', orderId).maybeSingle();
    if (!row || row.user_id !== user.id) return json({ verified: false, error: 'Payment not found.' }, 404);

    const expected = await hmacHex(keySecret, `${orderId}|${paymentId}`);
    if (!safeEqual(expected, signature)) return json({ verified: false, error: 'The payment signature is not valid.' }, 400);

    const res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, { headers: { Authorization: auth } });
    const pay = await res.json();
    if (!res.ok) { console.error('Razorpay fetch error', JSON.stringify(pay)); return json({ verified: false, error: 'Could not check the payment with Razorpay.' }, 502); }
    if (pay.order_id !== orderId || pay.currency !== 'INR' || pay.amount !== row.amount_paise) {
      console.error('Payment does not match the order', orderId, paymentId);
      return json({ verified: false, error: 'The payment does not match the order.' }, 400);
    }

    let status = pay.status as string;
    if (status === 'authorized') {
      const cap = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}/capture`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: auth },
        body: JSON.stringify({ amount: row.amount_paise, currency: 'INR' }),
      });
      const capBody = await cap.json();
      status = cap.ok ? (capBody.status as string) : status;
    }
    if (status !== 'captured') return json({ verified: false, pending: true, error: 'The payment is not complete yet.' }, 202);

    const { data: endsAt, error } = await admin.rpc('finalize_subscription_payment', {
      p_order: orderId, p_payment: paymentId, p_amount_paise: row.amount_paise,
    });
    if (error) { console.error('finalize failed', error.message); return json({ verified: false, error: 'Payment received but the plan could not be activated. Please contact support.' }, 500); }
    return json({ verified: true, endsAt });
  } catch (e) {
    console.error('verify failed', e);
    return json({ verified: false, error: 'Something went wrong. If money was deducted it will be reconciled.' }, 500);
  }
});
