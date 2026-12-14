import React, { useCallback, useEffect, useState } from 'react';
import { Bell, BellOff, Share, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { disablePush, enablePush, getPushState, sendTestAlert } from '@/lib/push';

const PROMPT_KEY = 'meditrust_push_prompt_until';

function usePushState() {
  const [info, setInfo] = useState(null);
  const refresh = useCallback(async () => {
    try { setInfo(await getPushState()); } catch (_) { setInfo({ state: 'unavailable' }); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  return [info, refresh];
}

// On / off switch for phone alerts on THIS phone (Account page).
export function PushToggle() {
  const [info, refresh] = usePushState();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  if (!info || info.state === 'unavailable') return null;

  const change = async (on) => {
    setBusy(true); setMessage('');
    try {
      if (on) await enablePush(); else await disablePush();
    } catch (e) {
      if (e?.code !== 'blocked') setMessage(e?.message || 'Could not change alerts. Please try again.');
    } finally {
      await refresh();
      setBusy(false);
    }
  };

  const test = async () => {
    setBusy(true); setMessage('');
    try { await sendTestAlert(); setMessage('Test alert sent. It should reach this phone in a few seconds.'); }
    catch (e) { setMessage(e?.message || 'Could not send the test.'); }
    finally { setBusy(false); }
  };

  const on = info.state === 'on';

  return (
    <section className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4" aria-label="Phone alerts">
      <div className="flex items-start gap-3">
        <div className={`mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl ${on ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>
          {on ? <Bell className="h-5 w-5" /> : <BellOff className="h-5 w-5" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-gray-800">Alerts on this phone</p>
          <p className="text-xs text-gray-500 mt-0.5">
            Get a short alert when something important happens, even when the app is closed. Alerts never show names, medicines or health details.
          </p>
        </div>
        {(info.state === 'on' || info.state === 'off') && (
          <Switch checked={on} disabled={busy} onCheckedChange={change} aria-label="Alerts on this phone" />
        )}
      </div>

      {info.state === 'needs-install' && (
        <p className="mt-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
          On iPhone, alerts work only after you add MediTrust to your Home Screen: open this page in <strong>Safari</strong>, tap <Share className="inline h-3.5 w-3.5 -mt-0.5" /> <strong>Share</strong>, then <strong>Add to Home Screen</strong>, and open MediTrust from that icon.
        </p>
      )}
      {info.state === 'unsupported' && (
        <p className="mt-3 rounded-lg bg-gray-50 p-2 text-xs text-gray-600">This browser cannot show phone alerts. On Android, use Chrome.</p>
      )}
      {info.state === 'blocked' && (
        <div className="mt-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
          <p className="font-semibold">Alerts are blocked for MediTrust.</p>
          <p className="mt-0.5">The phone asks only once. To switch them on: Chrome <strong>⋮</strong> → <strong>Settings</strong> → <strong>Site settings</strong> → <strong>Notifications</strong> → this site → <strong>Allow</strong>. Then come back and refresh.</p>
          <Button type="button" size="sm" variant="outline" className="mt-2 h-8 rounded-lg bg-white text-xs" onClick={refresh}>I allowed it, check again</Button>
        </div>
      )}
      {on && (
        <div className="mt-3 flex items-center gap-2">
          <Button type="button" size="sm" variant="outline" className="h-8 rounded-lg text-xs" disabled={busy} onClick={test}>Send a test alert</Button>
          <span className="text-[11px] text-gray-400">Signing out turns alerts off on this phone.</span>
        </div>
      )}
      {message && <p role="status" className="mt-2 text-xs text-gray-600">{message}</p>}
    </section>
  );
}

// A small card on the home screen that offers to switch alerts on. Hidden once on, blocked, or dismissed (comes back after 7 days).
export function PushPrompt() {
  const [info, refresh] = usePushState();
  const [hidden, setHidden] = useState(() => {
    try { return Number(localStorage.getItem(PROMPT_KEY) || 0) > Date.now(); } catch (_) { return false; }
  });
  const [busy, setBusy] = useState(false);

  const later = () => {
    try { localStorage.setItem(PROMPT_KEY, String(Date.now() + 7 * 24 * 60 * 60 * 1000)); } catch (_) { /* ignore */ }
    setHidden(true);
  };

  if (hidden || !info) return null;
  const canAsk = info.state === 'off' && typeof Notification !== 'undefined' && Notification.permission === 'default';
  const needsInstall = info.state === 'needs-install';
  if (!canAsk && !needsInstall) return null;

  const turnOn = async () => {
    setBusy(true);
    try { await enablePush(); } catch (_) { /* blocked or failed: the Account page explains */ }
    await refresh();
    setBusy(false);
  };

  return (
    <div className="mb-4 flex items-start gap-3 rounded-2xl border border-blue-100 bg-blue-50 p-3" role="region" aria-label="Phone alerts">
      <Bell className="mt-0.5 h-5 w-5 flex-shrink-0 text-blue-600" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-blue-900">Get alerts when the app is closed</p>
        <p className="text-xs text-blue-800 mt-0.5">
          {needsInstall
            ? 'On iPhone: open MediTrust in Safari, tap Share, then Add to Home Screen, and open it from that icon. Then switch alerts on in Account.'
            : 'We will tell you about new requests and updates. No names or health details are shown on your lock screen.'}
        </p>
        <div className="mt-2 flex gap-2">
          {canAsk && <Button type="button" size="sm" className="h-8 rounded-lg bg-blue-600 text-xs hover:bg-blue-700" disabled={busy} onClick={turnOn}>Turn on alerts</Button>}
          <Button type="button" size="sm" variant="outline" className="h-8 rounded-lg bg-white text-xs" onClick={later}>Not now</Button>
        </div>
      </div>
      <button type="button" onClick={later} aria-label="Dismiss" className="text-blue-400"><X className="h-4 w-4" /></button>
    </div>
  );
}

export default PushToggle;
