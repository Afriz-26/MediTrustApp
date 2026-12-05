// Online payment entry point (Razorpay). Inert until features.onlinePayments is true.
// Rules: the browser NEVER decides a payment succeeded and NEVER decides the amount.
// The server creates the order at the correct price, and success means the server verified Razorpay's signature.
import features from '@/config/features';

function loadCheckoutScript() {
  return new Promise((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Could not load the payment window. Check your internet and try again.'));
    document.body.appendChild(s);
  });
}

// Calls a Supabase Edge Function and turns its error into a readable message.
async function callServer(name, body) {
  const { supabase } = await import('@/api/supabaseClient');
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    let message = '';
    try { message = (await error.context?.json?.())?.error || ''; } catch (_) { /* ignore */ }
    throw new Error(message || 'The payment server could not be reached. Please try again.');
  }
  return data;
}

/**
 * Pay for a provider subscription. `linkedEntityId` is the id of the pending plan request.
 * Resolves only after the SERVER confirms the payment. Rejects on cancel, failure or no server.
 */
export async function startOnlinePayment({ purpose, description, linkedEntityId, prefillEmail }) {
  if (!features.onlinePayments) throw new Error('Online payments are not enabled yet.');
  if (purpose !== 'subscription') throw new Error('This kind of payment is not available yet.');
  if (!linkedEntityId) throw new Error('Choose a plan first.');

  const order = await callServer('razorpay-create-order', { requestId: linkedEntityId });
  await loadCheckoutScript();

  const paid = await new Promise((resolve, reject) => {
    const rz = new window.Razorpay({
      key: order.keyId, order_id: order.orderId, amount: order.amountPaise, currency: order.currency,
      name: 'MediTrust', description: description || 'MediTrust plan',
      prefill: prefillEmail ? { email: prefillEmail } : undefined,
      theme: { color: '#0f2a4a' },
      handler: (r) => resolve(r),
      modal: { ondismiss: () => reject(new Error('The payment window was closed. If money was deducted, your plan switches on by itself within a minute. If not, nothing was charged.')) },
    });
    // A failed attempt does NOT end the payment: Razorpay keeps its window open so the person can try again,
    // and a later retry can succeed. So we only wait here; success arrives in `handler`, giving up arrives in `ondismiss`.
    rz.on('payment.failed', () => { /* the window stays open for a retry */ });
    rz.open();
  });

  const result = await callServer('razorpay-verify', {
    orderId: paid.razorpay_order_id, paymentId: paid.razorpay_payment_id, signature: paid.razorpay_signature,
  });
  if (!result || result.verified !== true) {
    throw new Error('We could not confirm your payment yet. If money was deducted, it is safe and your plan will be activated shortly.');
  }
  return result;
}
