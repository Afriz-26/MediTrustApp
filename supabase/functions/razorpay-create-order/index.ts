// Creates a Razorpay order for a provider's subscription. The AMOUNT IS DECIDED HERE on the server,
// never by the browser, so nobody can pay less by editing the request.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { cors, json, razorpayAuth, describeKeys, secret } from './shared.ts';

// Plan prices in rupees. Keep in step with src/config/pricing.js. Only the Basic plan can be bought today.
const BASIC_MONTHLY = 999;
const YEARLY_DISCOUNT = 0.2;
function priceFor(tier: string, cycle: string): number | null {
  if (tier !== 'basic') return null;
  return cycle === 'yearly' ? Math.round(BASIC_MONTHLY * 12 * (1 - YEARLY_DISCOUNT)) : BASIC_MONTHLY;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const auth = razorpayAuth();
    if (!auth) return json({ error: 'Online payments are not switched on yet.' }, 503);

    const url = Deno.env.get('SUPABASE_URL')!;
    const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const userClient = createClient(url, anon, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ error: 'Please sign in again.' }, 401);

    const body = await req.json().catch(() => ({}));
    const requestId = String(body.requestId || '');
    const admin = createClient(url, service);
    const { data: sr } = await admin.from('subscription_requests')
      .select('id, provider_user_id, tier, billing_cycle, status').eq('id', requestId).maybeSingle();
    if (!sr || sr.provider_user_id !== user.id) return json({ error: 'Plan request not found.' }, 404);
    if (sr.status !== 'pending') return json({ error: 'This plan request has already been handled.' }, 409);

    let rupees = priceFor(sr.tier, sr.billing_cycle);
    if (!rupees) return json({ error: 'This plan cannot be bought yet.' }, 400);

    // TEMPORARY LIVE CHECK (inert unless both secrets are set). Lets ONE named TEST account pay Rs 1 to 10 with the live keys,
    // so the owner can prove real money works. It never applies to real providers: the account must be flagged is_test.
    // To switch it off, delete the two secrets LIVE_CHECK_USER_ID and LIVE_CHECK_RUPEES. The public price (999) is never changed.
    const checkUser = (secret('LIVE_CHECK_USER_ID') || '').trim();
    const checkRupees = Number((secret('LIVE_CHECK_RUPEES') || '').trim());
    if (checkUser && checkUser === user.id && Number.isInteger(checkRupees) && checkRupees >= 1 && checkRupees <= 10) {
      const { data: prof } = await admin.from('profiles').select('is_test').eq('id', user.id).maybeSingle();
      if (prof?.is_test === true) {
        rupees = checkRupees;
        console.warn(`LIVE CHECK price in use: Rs ${rupees} for the test account`);
      }
    }

    // Stop accidental double payment: a provider who already has a paid plan with more than 5 days left cannot pay again.
    const renewAfter = new Date(Date.now() + 5 * 86400000).toISOString();
    const { data: alreadyPaid } = await admin.from('subscriptions').select('id')
      .eq('provider_user_id', user.id).in('plan', ['basic', 'pro', 'elite']).gt('ends_at', renewAfter).limit(1);
    if (alreadyPaid && alreadyPaid.length > 0) return json({ error: 'You already have a paid plan. You can renew when it has 5 days or less left.' }, 409);
    const amountPaise = rupees * 100;

    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: auth },
      body: JSON.stringify({
        amount: amountPaise, currency: 'INR', receipt: `sub_${String(sr.id).slice(0, 30)}`,
        notes: { kind: 'subscription', request_id: sr.id, user_id: user.id },
      }),
    });
    const order = await res.json();
    if (!res.ok) {
      // The log shows WHICH kind of key is set and how long it is (never the secret) so a bad key is easy to spot.
      console.error('Razorpay order error', JSON.stringify(order), describeKeys());
      const authProblem = /authentication/i.test(String(order?.error?.description || ''));
      return json({ error: authProblem ? 'Payment setup problem. Please contact MediTrust support.' : 'Could not start the payment. Please try again.' }, 502);
    }

    const { error: insertError } = await admin.from('payments').insert({
      user_id: user.id, kind: 'subscription', reference_id: sr.id, amount_paise: amountPaise, razorpay_order_id: order.id,
      livemode: (secret('RAZORPAY_KEY_ID') || '').startsWith('rzp_live_'), // false = Test Mode (not real money)
    });
    if (insertError) {
      console.error('Could not record payment', insertError.message);
      return json({ error: 'Could not record the payment. Please try again.' }, 500);
    }

    return json({ orderId: order.id, amountPaise, currency: 'INR', keyId: secret('RAZORPAY_KEY_ID') });
  } catch (e) {
    console.error('create-order failed', e);
    return json({ error: 'Something went wrong. Please try again.' }, 500);
  }
});
