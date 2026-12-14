import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, LogOut, Trash2, ShieldCheck, Mail, AlertTriangle, LayoutDashboard, Loader2 } from 'lucide-react';
import { db } from '@/api/client';
import { useAuth } from '@/lib/AuthContext';
import { createPageUrl } from '@/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LegalLinks } from '@/components/common/LegalLayout';
import { PushToggle } from '@/components/common/PushAlerts';
import { COMPANY } from '@/config/legal';

const ROLE_LABEL = { patient: 'Patient', doctor: 'Doctor', pharmacy: 'Pharmacy', admin: 'Administrator' };

export default function AccountSettings() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showDelete, setShowDelete] = useState(false);

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
        <p className="text-gray-600 mb-4">Please sign in to see your account.</p>
        <Button onClick={() => navigate(createPageUrl('SignIn'))} className="rounded-xl">Sign in</Button>
      </div>
    );
  }

  const isPatient = user.role === 'patient';
  const isAdmin = user.role === 'admin';
  const homePage = { patient: 'PatientDashboard', doctor: 'DoctorDashboard', pharmacy: 'PharmacyDashboard', admin: 'AdminDashboard' }[user.role] || 'Welcome';
  const mailSubject = encodeURIComponent('Delete my MediTrust account');
  const mailBody = encodeURIComponent(`Please delete my ${ROLE_LABEL[user.role] || ''} account.\nAccount email: ${user.email}\n\n(I understand that open bookings will be closed first.)`);
  const dataSubject = encodeURIComponent('Privacy request: copy of my data');
  const dataBody = encodeURIComponent(`Please send me a copy of the personal data you hold about me.\nAccount email: ${user.email}`);

  const deleteAccount = async () => {
    setBusy(true);
    setError('');
    try {
      await db.auth.deleteMyAccount();
      // Full page load so nothing from the old session stays in memory.
      window.location.assign('/');
    } catch (e) {
      console.error('Account deletion failed.', e);
      setError(e.message || 'Could not delete the account. Please try again, or email us.');
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-blue-50 pb-28">
      <div className="bg-gradient-to-r from-slate-800 to-blue-900 pt-12 pb-6 px-4">
        <div className="max-w-md mx-auto flex items-center gap-4">
          <Link to={createPageUrl(homePage)} className="p-2 -ml-2" aria-label="Back"><ArrowLeft className="w-6 h-6 text-white" /></Link>
          <h1 className="text-xl font-bold text-white">Account</h1>
        </div>
      </div>

      <div className="max-w-md mx-auto px-4 py-6 space-y-4">
        <div className="rounded-2xl bg-white border border-gray-100 shadow-sm p-4">
          <p className="font-semibold text-gray-800 break-words">{user.full_name || 'Your account'}</p>
          <p className="text-sm text-gray-500 break-all">{user.email}</p>
          <p className="mt-1 text-xs inline-block rounded-full bg-blue-50 text-blue-700 px-2 py-0.5">{ROLE_LABEL[user.role] || user.role}</p>
        </div>

        <Button onClick={() => { if (window.confirm('Sign out of MediTrust?')) logout(true); }} variant="outline"
          className="w-full h-12 rounded-xl text-base font-semibold border-2">
          <LogOut className="w-5 h-5 mr-2" /> Sign out
        </Button>

        {isAdmin && (
          <div className="rounded-2xl bg-white border border-violet-200 shadow-sm p-4 space-y-3">
            <p className="font-semibold text-violet-900 flex items-center gap-2"><ShieldCheck className="w-4 h-4" /> Administrator</p>
            <Button onClick={() => navigate(createPageUrl('AdminDashboard'))} className="w-full rounded-xl bg-violet-600 hover:bg-violet-700">
              <LayoutDashboard className="w-4 h-4 mr-2" /> Open the Admin dashboard
            </Button>
            <p className="text-xs text-gray-500">
              To test as a patient, doctor or pharmacy, tap Sign out, then sign in with that test account. There is no "view as" mode on purpose: it would expose real patients' private data to the administrator.
            </p>
          </div>
        )}

        <div className="rounded-2xl bg-white border border-gray-100 shadow-sm p-4 space-y-3">
          <p className="font-semibold text-gray-800">Your privacy</p>
          <a href={`mailto:${COMPANY.email}?subject=${dataSubject}&body=${dataBody}`} className="flex items-center gap-2 text-sm text-blue-600">
            <Mail className="w-4 h-4" /> Ask for a copy of my data
          </a>
          <p className="text-xs text-gray-500">We reply within 2 business days and complete requests within 15 days.</p>
        </div>

        <div className="rounded-2xl bg-white border border-red-200 shadow-sm p-4 space-y-3">
          <p className="font-semibold text-red-700 flex items-center gap-2"><Trash2 className="w-4 h-4" /> Delete my account</p>

          {isPatient ? (
            !showDelete ? (
              <>
                <p className="text-sm text-gray-600">This permanently deletes your account and your personal records. It cannot be undone.</p>
                <Button variant="outline" onClick={() => setShowDelete(true)} className="w-full rounded-xl border-red-300 text-red-600">Delete my account</Button>
              </>
            ) : (
              <>
                <div className="rounded-xl bg-red-50 border border-red-100 p-3 text-xs text-red-800 space-y-1.5">
                  <p className="font-semibold flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> What happens</p>
                  <p><strong>Deleted now:</strong> your profile, sign-in, health records and uploaded files, prescription photos, AI chat history, notifications and medical details.</p>
                  <p><strong>Kept without your name:</strong> doctor visit records and prescriptions that your doctor may need to keep, and medicine requests. Your name, phone, notes and photos are removed from them.</p>
                  <p><strong>Cancelled:</strong> any open visit or medicine request.</p>
                </div>
                <label className="text-xs text-gray-600">Type <strong>DELETE</strong> to confirm</label>
                <Input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoCapitalize="characters" autoCorrect="off" spellCheck={false} className="h-11 rounded-xl" placeholder="DELETE" />
                {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="outline" onClick={() => { setShowDelete(false); setConfirmText(''); setError(''); }} disabled={busy} className="rounded-xl">Keep my account</Button>
                  <Button onClick={deleteAccount} disabled={busy || confirmText.trim().toUpperCase() !== 'DELETE'} className="rounded-xl bg-red-600 hover:bg-red-700">
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Delete forever'}
                  </Button>
                </div>
              </>
            )
          ) : (
            <>
              <p className="text-sm text-gray-600">
                {isAdmin
                  ? 'Administrator accounts are removed by the company.'
                  : 'Doctor and pharmacy accounts are deleted on request, so that any open bookings can be closed safely first.'}
              </p>
              {!isAdmin && (
                <a href={`mailto:${COMPANY.email}?subject=${mailSubject}&body=${mailBody}`}>
                  <Button variant="outline" className="w-full rounded-xl border-red-300 text-red-600">Email a deletion request</Button>
                </a>
              )}
              <p className="text-xs text-gray-500">We confirm it is you, then complete the deletion within 30 days.</p>
            </>
          )}
        </div>

        <PushToggle />

        <LegalLinks />
        <p className="text-center text-[11px] text-gray-400">App version: {typeof __BUILD_ID__ !== 'undefined' ? __BUILD_ID__ : 'development'}</p>
      </div>
    </div>
  );
}
