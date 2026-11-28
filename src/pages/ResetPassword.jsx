import React, { useEffect, useState } from 'react';
import { Loader2, Eye, EyeOff, KeyRound, CheckCircle2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { LegalLinks } from '@/components/common/LegalLayout';

// Page opened from the "reset your password" email. The email link signs the person in for a few
// minutes just for this; they choose a new password here, then must sign in again with it.

export default function ResetPassword() {
  const [client, setClient] = useState(null);
  const [state, setState] = useState('checking'); // checking | ready | expired | done
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    let sub;
    let timer;
    (async () => {
      const { supabase } = await import('@/api/supabaseClient');
      if (!alive) return;
      setClient(supabase);
      const { data } = supabase.auth.onAuthStateChange((event, session) => {
        if (session && (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN')) setState('ready');
      });
      sub = data?.subscription;
      const { data: s } = await supabase.auth.getSession();
      if (alive && s?.session) setState('ready');
      // If no recovery session shows up shortly, the link was already used or has expired.
      timer = setTimeout(() => { if (alive) setState((cur) => (cur === 'checking' ? 'expired' : cur)); }, 4000);
    })().catch(() => { if (alive) setState('expired'); });
    return () => { alive = false; sub?.unsubscribe(); clearTimeout(timer); };
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) return setError('Use at least 8 characters.');
    if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return setError('Use letters and numbers.');
    if (password !== confirm) return setError('The two passwords do not match.');
    setBusy(true);
    try {
      const { error: err } = await client.auth.updateUser({ password });
      if (err) throw err;
      await client.auth.signOut();
      setState('done');
    } catch (err) {
      setError(err?.message || 'Could not change the password. Please request a new link.');
    } finally {
      setBusy(false);
    }
  };

  // Full page load so the app forgets the temporary reset session completely.
  const goToSignIn = () => window.location.assign('/SignIn');

  return (
    <div className="min-h-screen bg-gradient-to-b from-sky-50 via-white to-emerald-50 flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white rounded-2xl shadow-lg border border-slate-100 p-6">
        <div className="w-12 h-12 rounded-xl bg-blue-50 flex items-center justify-center mb-4">
          {state === 'done' ? <CheckCircle2 className="w-6 h-6 text-emerald-600" /> : <KeyRound className="w-6 h-6 text-blue-600" />}
        </div>

        {state === 'checking' && (
          <div role="status" className="flex items-center gap-2 text-slate-500 text-sm">
            <Loader2 className="w-4 h-4 animate-spin" /> Checking your reset link…
          </div>
        )}

        {state === 'expired' && (
          <>
            <h1 className="text-lg font-bold text-slate-800">This link is not working</h1>
            <p className="text-sm text-slate-500 mt-2">It may have expired or already been used. Go to Sign in, tap "Forgot password" and ask for a new link. Use the newest email only.</p>
            <Button onClick={goToSignIn} className="w-full mt-5 h-11 rounded-xl">Go to Sign in</Button>
          </>
        )}

        {state === 'ready' && (
          <form onSubmit={submit} className="space-y-3">
            <h1 className="text-lg font-bold text-slate-800">Set a new password</h1>
            <p className="text-sm text-slate-500">Choose a password you have not used before. At least 8 characters, with letters and numbers.</p>
            <div className="relative">
              <Input type={showPw ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="new-password"
                placeholder="New password" value={password} onChange={(e) => setPassword(e.target.value)} className="h-12 rounded-xl pr-12" />
              <button type="button" onClick={() => setShowPw((v) => !v)} aria-label={showPw ? 'Hide password' : 'Show password'} className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-gray-400">
                {showPw ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>
            <Input type={showPw ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="new-password"
              placeholder="Type it again" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="h-12 rounded-xl" />
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            <Button type="submit" disabled={busy} className="w-full h-12 rounded-xl">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Save new password'}
            </Button>
          </form>
        )}

        {state === 'done' && (
          <>
            <h1 className="text-lg font-bold text-slate-800">Password changed</h1>
            <p className="text-sm text-slate-500 mt-2">Now sign in with your new password.</p>
            <Button onClick={goToSignIn} className="w-full mt-5 h-11 rounded-xl">Go to Sign in</Button>
          </>
        )}

        <LegalLinks className="mt-6" />
      </div>
    </div>
  );
}
