// Shared helpers for the Razorpay functions. Secrets are read from Supabase function secrets only.
export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// Secrets pasted into a dashboard or terminal often pick up a trailing space, a new line or quote marks.
// Razorpay then answers "Authentication failed". Clean them before every use.
export function secret(name: string): string {
  return (Deno.env.get(name) ?? '').trim().replace(/^['"]+|['"]+$/g, '').trim();
}

export async function hmacHex(key: string, message: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Compare two strings without leaking how many characters matched.
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function razorpayAuth(): string | null {
  const id = secret('RAZORPAY_KEY_ID');
  const key = secret('RAZORPAY_KEY_SECRET');
  if (!id || !key) return null;
  return 'Basic ' + btoa(`${id}:${key}`);
}

// Safe for logs: says which kind of key is set and how long each value is. It NEVER prints the secret.
// A Razorpay Key ID normally starts with rzp_test_ or rzp_live_ and is about 23 characters; the Key Secret is about 24.
export function describeKeys(): string {
  const id = secret('RAZORPAY_KEY_ID');
  const key = secret('RAZORPAY_KEY_SECRET');
  const mode = id.startsWith('rzp_test_') ? 'test' : id.startsWith('rzp_live_') ? 'LIVE' : 'UNRECOGNISED';
  return `key_id mode=${mode} id_length=${id.length} secret_length=${key.length}`;
}
