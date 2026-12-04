import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, AlertTriangle, ShieldCheck } from 'lucide-react';
import { createPageUrl } from '@/utils';

// Shown at the top of the doctor and pharmacy dashboards.
// Tells a provider where they stand: waiting for approval, in the free trial, plan about to end, or plan ended.
export default function PlanBanner() {
  const [status, setStatus] = useState(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { supabase } = await import('@/api/supabaseClient');
        const { data, error } = await supabase.rpc('my_plan_status');
        if (!error && alive) setStatus(data);
      } catch (_) { /* a banner must never break the dashboard */ }
    })();
    return () => { alive = false; };
  }, []);

  if (!status || (status.role !== 'doctor' && status.role !== 'pharmacy')) return null;

  const { verification, plan, days_left: daysLeft } = status;
  let tone = null;
  let message = '';
  let cta = null;
  let Icon = Clock;

  if (verification && verification !== 'approved') {
    tone = 'bg-blue-50 border-blue-200 text-blue-900';
    Icon = ShieldCheck;
    message = verification === 'rejected'
      ? 'Your profile was not approved. Please check your details or contact MediTrust.'
      : 'Your profile is waiting for MediTrust to approve it. You will get a notification, and then your 14-day free trial starts.';
  } else if (daysLeft == null) {
    tone = 'bg-amber-50 border-amber-200 text-amber-900';
    message = 'You do not have a plan yet. Choose a plan so patients can find and book you.';
    cta = 'Choose a plan';
  } else if (daysLeft <= 0) {
    tone = 'bg-red-50 border-red-200 text-red-900';
    Icon = AlertTriangle;
    message = 'Your plan has ended. Patients can no longer find or book you. Pay for a plan to start receiving patients again.';
    cta = 'Pay now';
  } else if (plan === 'trial') {
    tone = daysLeft <= 4 ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-emerald-50 border-emerald-200 text-emerald-900';
    message = `Free trial: ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left. After that, choose a plan to keep receiving patients.`;
    cta = 'See plans';
  } else if (daysLeft <= 5) {
    tone = 'bg-amber-50 border-amber-200 text-amber-900';
    message = `Your plan ends in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}. Renew to stay visible to patients.`;
    cta = 'Renew';
  } else {
    return null;
  }

  return (
    <div className={`border-b px-4 py-2.5 ${tone}`} style={{ paddingTop: 'calc(0.625rem + env(safe-area-inset-top, 0px))' }} role="status">
      <div className="mx-auto flex max-w-3xl items-center gap-3">
        <Icon className="h-4 w-4 flex-shrink-0" />
        <p className="flex-1 text-xs leading-snug">{message}</p>
        {cta && (
          <Link to={createPageUrl('SubscriptionPlans')} className="flex-shrink-0 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white">
            {cta}
          </Link>
        )}
      </div>
    </div>
  );
}
