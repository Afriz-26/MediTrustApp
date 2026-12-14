// Phone alerts (Web Push) for the signed-in person, on THIS phone.
// Switching alerts on: ask the phone for permission, subscribe to the push service with MediTrust's public key,
// and save the phone's alert address on the server. Switching off (or signing out) removes it again.
// Alerts never carry names, medicines or health details (see supabase/functions/send-push).

async function client() {
  const { supabase } = await import('@/api/supabaseClient');
  return supabase;
}

const toUint8 = (base64Url) => {
  const padded = base64Url + '='.repeat((4 - (base64Url.length % 4)) % 4);
  const raw = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

export const isIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export const isInstalledApp = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;

export const pushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function vapidKey() {
  try {
    const supabase = await client();
    const { data, error } = await supabase.rpc('get_vapid_public_key');
    return error ? null : (data || null);
  } catch (_) {
    return null;
  }
}

async function currentSubscription() {
  if (!pushSupported()) return null;
  // getRegistration() answers at once; navigator.serviceWorker.ready would wait forever if no worker is installed.
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return null;
  return reg.pushManager.getSubscription();
}

// state: 'unavailable' (not set up on the server yet, show nothing) | 'needs-install' (iPhone, not on the Home Screen)
//        | 'unsupported' | 'blocked' | 'off' | 'on'
export async function getPushState() {
  if (!pushSupported()) return { state: isIOS() && !isInstalledApp() ? 'needs-install' : 'unsupported' };
  const key = await vapidKey();
  if (!key) return { state: 'unavailable' };
  if (Notification.permission === 'denied') return { state: 'blocked' };
  try {
    const sub = await currentSubscription();
    if (sub && Notification.permission === 'granted') {
      // "On" only if the server also has this phone for THIS person (a phone used by someone else before is "off").
      const supabase = await client();
      const { data } = await supabase.from('push_subscriptions').select('id').eq('endpoint', sub.endpoint).limit(1);
      if (data && data.length > 0) return { state: 'on' };
    }
  } catch (_) { /* fall through to off */ }
  return { state: 'off' };
}

export async function enablePush() {
  const key = await vapidKey();
  if (!key) throw new Error('Phone alerts are not switched on for MediTrust yet.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    const err = new Error('blocked');
    err.code = 'blocked';
    throw err;
  }
  const reg = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, reject) => setTimeout(() => reject(new Error('The app is still starting. Please try again in a moment.')), 8000)),
  ]);
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    try {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toUint8(key) });
    } catch (e) {
      // An old subscription made with a different key blocks a new one: drop it and try once more.
      const old = await reg.pushManager.getSubscription();
      if (old) await old.unsubscribe();
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toUint8(key) });
    }
  }
  const json = sub.toJSON();
  const supabase = await client();
  const { error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: sub.endpoint,
    p_p256dh: json.keys?.p256dh || '',
    p_auth: json.keys?.auth || '',
    p_user_agent: navigator.userAgent,
  });
  if (error) throw new Error(error.message);
}

export async function disablePush() {
  const sub = await currentSubscription();
  if (!sub) return;
  try {
    const supabase = await client();
    await supabase.rpc('remove_push_subscription', { p_endpoint: sub.endpoint });
  } finally {
    await sub.unsubscribe().catch(() => {});
  }
}

// Called when someone signs out, so the next person on a shared phone does not get the previous person's alerts.
export async function removeThisDevice() {
  try {
    if (!pushSupported()) return;
    const sub = await currentSubscription();
    if (!sub) return;
    const supabase = await client();
    await supabase.rpc('remove_push_subscription', { p_endpoint: sub.endpoint });
  } catch (_) { /* never block sign-out */ }
}

export async function sendTestAlert() {
  const supabase = await client();
  const { error } = await supabase.rpc('send_test_alert');
  if (error) throw new Error(error.message);
}
