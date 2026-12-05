// Razorpay calls this address by itself when a payment is captured, even if the customer closed the app.
// It has no login (Razorpay is not a signed-in user), so it protects itself: the request is accepted ONLY
// if the signature matches the webhook secret. Anything else is rejected.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { hmacHex, safeEqual, secret } from './shared.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const webhookSecret = secret('RAZORPAY_WEBHOOK_SECRET');
  if (!webhookSecret) return new Response('Webhook is not configured', { status: 503 });

  const raw = await req.text();
  const signature = req.headers.get('x-razorpay-signature') ?? '';
  const expected = await hmacHex(webhookSecret, raw);
  if (!signature || !safeEqual(expected, signature)) return new Response('Invalid signature', { status: 400 });

  let event: any;
  try { event = JSON.parse(raw); } catch { return new Response('Bad request', { status: 400 }); }

  if (event?.event === 'payment.captured') {
    const pay = event?.payload?.payment?.entity;
    if (pay?.id && pay?.order_id && pay?.currency === 'INR') {
      const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
      const { error } = await admin.rpc('finalize_subscription_payment', {
        p_order: pay.order_id, p_payment: pay.id, p_amount_paise: pay.amount,
      });
      // An order we do not know (or an amount that differs) is logged and ignored. Razorpay still gets a 200 so it does not keep retrying.
      if (error) console.error('webhook finalize:', error.message, pay.order_id);
    }
  }
  return new Response('ok', { status: 200 });
});
