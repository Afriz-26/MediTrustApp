import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Eye, EyeOff, AlertTriangle, CheckCircle2, CreditCard } from 'lucide-react';
import { supabase } from '@/api/supabaseClient';
import features from '@/config/features';
import { Button } from '@/components/ui/button';

const rupees = (paise) => `₹${(Number(paise) / 100).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

// Launch controls: one switch hides ALL test accounts from real users (and brings them back). Nothing is deleted.
export default function AdminLaunch() {
  const [summary, setSummary] = useState(null);
  const [trials, setTrials] = useState(null);
  const [payments, setPayments] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setError('');
    try {
      const [s, p, t] = await Promise.all([
        supabase.rpc('admin_test_summary'),
        supabase.from('payments').select('id, kind, amount_paise, status, livemode, created_at, paid_at, note, razorpay_payment_id, profiles(full_name, email)')
          .order('created_at', { ascending: false }).limit(25),
        supabase.rpc('admin_trial_summary'),
      ]);
      if (s.error) throw s.error;
      setSummary(s.data);
      setTrials(t.error ? null : t.data);
      setPayments(p.error ? [] : (p.data || []));
    } catch (e) {
      setError(e.message || 'Could not load this panel.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const toggle = async () => {
    const hide = !summary.hidden;
    const text = hide
      ? 'Hide all test accounts from real users? Test doctors and pharmacies will stop appearing in search and cannot be booked. You can show them again any time.'
      : 'Show the test accounts to everyone again? Real patients could then see and book them.';
    if (!window.confirm(text)) return;
    setBusy(true);
    setError('');
    try {
      const { error: err } = await supabase.rpc('admin_set_hide_test', { p_hide: hide });
      if (err) throw err;
      await load();
    } catch (e) {
      setError(e.message || 'Could not change this.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="flex justify-center py-16"><Loader2 className="w-7 h-7 text-blue-500 animate-spin" /></div>;

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {summary && (
        <div className={`rounded-2xl border p-5 shadow-sm ${summary.hidden ? 'border-emerald-200 bg-emerald-50' : 'border-amber-300 bg-amber-50'}`}>
          <div className="flex items-start gap-3">
            {summary.hidden ? <CheckCircle2 className="w-6 h-6 text-emerald-600 flex-shrink-0" /> : <AlertTriangle className="w-6 h-6 text-amber-600 flex-shrink-0" />}
            <div className="flex-1 min-w-0">
              <h2 className="font-bold text-gray-800">Test accounts are {summary.hidden ? 'HIDDEN' : 'VISIBLE'}</h2>
              <p className="mt-1 text-sm text-gray-600">
                {summary.test_doctors} test doctor{summary.test_doctors === 1 ? '' : 's'}, {summary.test_pharmacies} test pharmacy{summary.test_pharmacies === 1 ? '' : ' accounts'} and {summary.test_patients} test patient{summary.test_patients === 1 ? '' : 's'}.
              </p>
              {summary.hidden ? (
                <p className="mt-2 text-sm text-emerald-800">Real users cannot find or book the test doctors and pharmacies. You can still sign in with the test accounts. To test a booking with them, show them again, test, then hide them again.</p>
              ) : (
                <p className="mt-2 text-sm text-amber-900"><strong>Before your first real doctor or patient joins, hide them.</strong> While they are visible, a real patient can find "Afriz doctor" and book it.</p>
              )}
              <Button onClick={toggle} disabled={busy} className={`mt-3 rounded-xl ${summary.hidden ? '' : 'bg-amber-600 hover:bg-amber-700'}`} variant={summary.hidden ? 'outline' : 'default'}>
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : summary.hidden ? <><Eye className="w-4 h-4 mr-2" /> Show test accounts</> : <><EyeOff className="w-4 h-4 mr-2" /> Hide test accounts</>}
              </Button>
            </div>
          </div>
        </div>
      )}

      {trials && (
        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <h2 className="font-bold text-gray-800">Free trial spots</h2>
          <p className="mt-1 text-sm text-gray-600">
            Doctors {trials.doctor_used} of {trials.doctor_cap} used · Pharmacies {trials.pharmacy_used} of {trials.pharmacy_cap} used.
            Providers approved after the spots are full must pay a plan before they go live.
          </p>
          {[['On a free trial', trials.on_trial, (r) => `${r.days_left} ${r.days_left === 1 ? 'day' : 'days'} left`, 'Hi, this is MediTrust. Your free trial is ending soon. Please choose a plan in the app so patients can keep finding you.'],
            ['Need a plan to go live', trials.need_plan, (r) => (r.last_end ? 'plan ended' : 'no plan yet'), 'Hi, this is MediTrust. Your profile is verified. Please choose a plan in the app to go live and start receiving patients.']].map(([title, rows, note, msg]) => (
            <div key={title} className="mt-4">
              <p className="text-sm font-semibold text-gray-700">{title} ({rows.length})</p>
              {rows.length === 0 ? <p className="text-xs text-gray-500 mt-1">Nobody right now.</p> : (
                <ul className="mt-1 divide-y divide-gray-50 text-sm">
                  {rows.map((r, i) => {
                    const digits = String(r.phone || '').replace(/\D/g, '');
                    const wa = digits ? `https://wa.me/${digits.length === 10 ? '91' + digits : digits}?text=${encodeURIComponent(msg)}` : null;
                    return (
                      <li key={i} className="flex items-center gap-2 py-2">
                        <span className="flex-1 min-w-0 truncate">{r.name} <span className="text-xs text-gray-500">({r.role}) · {note(r)}</span></span>
                        {wa ? <a href={wa} target="_blank" rel="noreferrer" className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white">WhatsApp</a> : <span className="text-xs text-gray-400">no phone</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <CreditCard className="w-5 h-5 text-blue-600" />
          <h2 className="font-bold text-gray-800">Online payments</h2>
          <span className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-medium ${features.onlinePayments ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-600'}`}>
            {features.onlinePayments ? 'Switched on' : 'Switched off'}
          </span>
        </div>
        {payments.length === 0 ? (
          <p className="mt-3 text-sm text-gray-500">No payments yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-gray-100 text-left text-gray-500">
                <tr><th className="py-2 pr-3 font-medium">Date</th><th className="py-2 pr-3 font-medium">Who</th><th className="py-2 pr-3 font-medium">Amount</th><th className="py-2 font-medium">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2 pr-3 whitespace-nowrap">{String(p.created_at).slice(0, 10)}</td>
                    <td className="py-2 pr-3">{p.profiles?.full_name || p.profiles?.email || '—'}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">{rupees(p.amount_paise)}{!p.livemode && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">TEST</span>}</td>
                    <td className="py-2">
                      <span className={p.status === 'paid' ? 'text-emerald-700' : 'text-gray-500'}>{p.status}</span>
                      {p.note && <span className="block text-xs text-amber-700">{p.note}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-gray-500">"created" means someone opened the payment window but did not finish. Only "paid" counts.</p>
      </div>
    </div>
  );
}
