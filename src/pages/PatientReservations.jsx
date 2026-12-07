import { db } from '@/api/client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Calendar, MapPin, Package, Pill, RefreshCw, CheckCircle2, XCircle } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { createPageUrl } from '@/utils';
import { getDirectionsUrl } from '@/lib/maps';
import { Button } from '@/components/ui/button';
import ReservationReceipt from '@/components/common/ReservationReceipt';

const ACTIVE_STATUSES = ['pending', 'quoted', 'accepted', 'preparing', 'ready'];

const statusLabels = {
  pending: 'Waiting for prices',
  quoted: 'Prices ready',
  accepted: 'Accepted, being prepared',
  processing: 'Accepted',
  preparing: 'Being prepared',
  ready: 'Ready for pickup',
  delivered: 'Picked up',
  completed: 'Picked up',
  cancelled: 'Cancelled',
  rejected: 'Not available',
};

const statusStyle = {
  pending: 'bg-amber-50 text-amber-700',
  quoted: 'bg-violet-50 text-violet-700',
  ready: 'bg-emerald-50 text-emerald-700',
  completed: 'bg-gray-100 text-gray-600',
  cancelled: 'bg-gray-100 text-gray-600',
  rejected: 'bg-red-50 text-red-700',
};

const formatCreatedDate = (value) => {
  if (!value || Number.isNaN(new Date(value).getTime())) return 'Date unavailable';
  return format(new Date(value), 'MMM d, yyyy h:mm a');
};

const money = (n) => `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function PatientReservationsContent() {
  const navigate = useNavigate();
  const [reservations, setReservations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [actionError, setActionError] = useState('');

  const loadReservations = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const me = await db.auth.me();
      if (!me?.email) throw new Error('Could not verify the signed-in patient account.');
      const rows = await db.entities.MedicinePreOrder.filter(
        { patient_email: me.email },
        { sort: '-created_date', limit: 500 }
      );
      const sorted = [...rows].sort((a, b) =>
        new Date(b.created_date || 0).getTime() - new Date(a.created_date || 0).getTime()
      );
      const pharmacies = new Map();
      await Promise.all([...new Set(sorted.map((order) => order.pharmacy_id).filter(Boolean))]
        .map(async (id) => {
          const pharmacy = await db.entities.PharmacyProfile.get(id);
          if (pharmacy) pharmacies.set(id, pharmacy);
        }));
      setReservations(sorted.map((order) => ({ ...order, pharmacy: pharmacies.get(order.pharmacy_id) })));
    } catch (loadError) {
      console.error('Failed to load patient reservations.', loadError);
      setError(loadError.message || 'Failed to load medicine requests.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReservations();
  }, [loadReservations]);

  // An accepted order should always have a pickup code. If one is missing (slow network), look again once.
  const retriedCodes = useRef(false);
  useEffect(() => {
    const missing = reservations.some((r) => ['accepted', 'preparing', 'ready'].includes(String(r.status).toLowerCase()) && !r.pickup_code);
    if (missing && !retriedCodes.current) {
      retriedCodes.current = true;
      const t = setTimeout(loadReservations, 1500);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [reservations, loadReservations]);

  const cancelReservation = async (reservation) => {
    if (!window.confirm('Cancel this medicine request?')) return;
    setBusyId(reservation.id);
    setActionError('');
    try {
      await db.entities.MedicinePreOrder.update(reservation.id, { status: 'cancelled' });
      setReservations((current) => current.map((item) => (item.id === reservation.id ? { ...item, status: 'cancelled' } : item)));
    } catch (e) {
      console.error('Failed to cancel patient reservation.', e);
      setActionError(e.message || 'Failed to cancel the request.');
    } finally {
      setBusyId('');
    }
  };

  const answerQuote = async (reservation, accept) => {
    if (!accept && !window.confirm('Decline these prices? The pharmacy will be told.')) return;
    setBusyId(reservation.id);
    setActionError('');
    try {
      const result = await db.entities.MedicinePreOrder.respond(reservation.id, accept);
      setReservations((current) => current.map((item) =>
        item.id === reservation.id
          ? { ...item, status: accept ? 'accepted' : 'cancelled', ...(accept ? { pickup_code: result?.pickup_code || item.pickup_code, accepted_at: result?.accepted_at || new Date().toISOString() } : {}) }
          : item));
    } catch (e) {
      console.error('Failed to answer the price quote.', e);
      setActionError(e.message || 'Could not send your answer. Please try again.');
      loadReservations();
    } finally {
      setBusyId('');
    }
  };

  // Open orders first (so the receipt with the pickup code is at the top), older ones after.
  const ordered = [...reservations].sort((a, b) => {
    const aa = ACTIVE_STATUSES.includes(String(a.status).toLowerCase()) ? 0 : 1;
    const bb = ACTIVE_STATUSES.includes(String(b.status).toLowerCase()) ? 0 : 1;
    return aa - bb;
  });

  return (
    <div className="min-h-screen bg-gradient-to-b from-pink-50 via-white to-rose-50 pb-10">
      <header className="bg-white border-b border-gray-100 px-4 py-4 sticky top-0 z-10">
        <div className="max-w-2xl mx-auto flex items-center gap-4">
          <Link to={createPageUrl('PatientDashboard')} aria-label="Back to dashboard" className="p-2 -ml-2">
            <ArrowLeft className="w-6 h-6 text-gray-600" />
          </Link>
          <div className="flex-1 min-w-0">
            <h1 className="font-semibold text-gray-800 truncate">My medicine requests</h1>
          </div>
          <Button type="button" variant="outline" size="icon" onClick={loadReservations} aria-label="Refresh requests">
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
      </header>

      <main className="px-4 py-6 max-w-2xl mx-auto space-y-4">
        {actionError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{actionError}</p>}
        {loading ? (
          <div role="status" aria-label="Loading requests" className="flex justify-center py-12">
            <div className="w-8 h-8 border-4 border-pink-200 border-t-pink-600 rounded-full animate-spin" />
          </div>
        ) : error ? (
          <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-center">
            <p className="text-sm text-red-700">{error}</p>
            <Button type="button" variant="outline" className="mt-3 rounded-xl" onClick={loadReservations}>Try again</Button>
          </div>
        ) : reservations.length === 0 ? (
          <div className="rounded-2xl border border-gray-100 bg-white p-8 text-center shadow-sm">
            <Package className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="font-medium text-gray-700">No medicine requests yet</p>
            <Button type="button" className="mt-4 rounded-xl" onClick={() => navigate(createPageUrl('Pharmacies'))}>
              Find pharmacies
            </Button>
          </div>
        ) : ordered.map((reservation, idx) => {
          const status = String(reservation.status || 'pending').toLowerCase();
          const isActive = ACTIVE_STATUSES.includes(status);
          const prevActive = idx > 0 && ACTIVE_STATUSES.includes(String(ordered[idx - 1].status).toLowerCase());
          const heading = idx === 0 && isActive ? 'Active orders' : (!isActive && (idx === 0 || prevActive) ? 'Earlier requests' : null);
          const showReceipt = !!reservation.pickup_code && ['accepted', 'preparing', 'ready'].includes(status);
          const pharmacy = reservation.pharmacy;
          const directionsUrl = getDirectionsUrl(reservation.osm_lat ?? pharmacy?.lat, reservation.osm_lng ?? pharmacy?.lng);
          const meds = Array.isArray(reservation.medicines) ? reservation.medicines : [];
          const hasQuote = ['quoted', 'accepted', 'preparing', 'ready', 'completed'].includes(status);
          const canCancel = ['pending', 'quoted', 'accepted'].includes(status);
          return (
            <React.Fragment key={reservation.id}>
            {heading && <h2 className="pt-2 text-sm font-semibold uppercase tracking-wide text-gray-500">{heading}</h2>}
            <article className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-semibold text-gray-800">{reservation.pharmacy_name || 'Pharmacy'}</h2>
                  <p className="mt-1 text-xs text-gray-400 flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 flex-shrink-0" /> {formatCreatedDate(reservation.created_date)}
                  </p>
                </div>
                <span className={`flex-shrink-0 rounded-full px-3 py-1 text-xs font-medium ${statusStyle[status] || 'bg-blue-50 text-blue-700'}`}>
                  {statusLabels[status] || status}
                </span>
              </div>

              {/* The receipt comes first: the patient opens this screen to find the pickup code. */}
              <ReservationReceipt order={reservation} pharmacy={pharmacy} />
              {['accepted', 'preparing', 'ready'].includes(status) && !reservation.pickup_code && (
                <p role="status" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
                  Getting your pickup code… If it does not appear, tap the refresh button at the top.
                </p>
              )}

              <div className={`mt-4 space-y-2 ${showReceipt ? 'hidden' : ''}`}>
                {meds.map((medicine, index) => {
                  const notAvailable = hasQuote && medicine.available === false;
                  return (
                    <div key={`${medicine.medicine_id || medicine.medicine_name || 'item'}-${index}`} className="flex items-start justify-between gap-3 text-sm">
                      <span className={`flex items-start gap-2 ${notAvailable ? 'text-gray-400 line-through' : 'text-gray-700'}`}>
                        <Pill className="h-4 w-4 mt-0.5 flex-shrink-0 text-pink-500" />
                        <span>{medicine.medicine_name || 'Medicine'} × {medicine.quantity}</span>
                      </span>
                      <span className="shrink-0 text-right text-gray-600">
                        {!hasQuote ? 'Price pending'
                          : notAvailable ? <span className="text-red-600 no-underline">Not available</span>
                          : medicine.price != null ? `${money(Number(medicine.price) * medicine.quantity)}` : '—'}
                      </span>
                    </div>
                  );
                })}
              </div>

              {reservation.rx_photo_path && (
                <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
                  Prescription photo sent. {meds.length === 0 ? 'The pharmacist will read it and list your medicines with prices. ' : ''}
                  <strong>Bring your original paper prescription</strong> when you collect.
                </p>
              )}

              {hasQuote && reservation.total_amount != null && !showReceipt && (
                <div className="mt-3 flex items-center justify-between border-t border-gray-100 pt-3">
                  <span className="font-semibold text-gray-800">Total to pay at the pharmacy</span>
                  <span className="font-bold text-pink-600">{money(reservation.total_amount)}</span>
                </div>
              )}

              {reservation.pharmacy_notes && hasQuote && (
                <p className="mt-2 rounded-lg bg-gray-50 p-2 text-xs text-gray-600">Pharmacy note: {reservation.pharmacy_notes}</p>
              )}

              {status === 'quoted' && (
                <div className="mt-4 rounded-xl border border-violet-100 bg-violet-50 p-3">
                  <p className="text-sm text-violet-800">The pharmacy has sent its prices. Accept to have the medicines prepared for you. You pay at the pharmacy when you collect.</p>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Button type="button" disabled={busyId === reservation.id} onClick={() => answerQuote(reservation, true)} className="rounded-xl bg-emerald-600 hover:bg-emerald-700">
                      <CheckCircle2 className="h-4 w-4 mr-1" /> Accept
                    </Button>
                    <Button type="button" variant="outline" disabled={busyId === reservation.id} onClick={() => answerQuote(reservation, false)} className="rounded-xl text-red-600">
                      <XCircle className="h-4 w-4 mr-1" /> Decline
                    </Button>
                  </div>
                </div>
              )}

              {status === 'pending' && (
                <p className="mt-3 text-xs text-gray-500">The pharmacy is checking its stock. We will notify you when prices are ready.</p>
              )}

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-3">
                <span className="text-sm text-gray-600">Pay at the pharmacy</span>
                <div className="flex gap-2">
                  {directionsUrl ? (
                    <a href={directionsUrl} target="_blank" rel="noreferrer">
                      <Button type="button" variant="outline" size="sm" className="rounded-xl">
                        <MapPin className="h-4 w-4 mr-1" /> Directions
                      </Button>
                    </a>
                  ) : (
                    <Button type="button" variant="outline" size="sm" className="rounded-xl" disabled title="Pharmacy coordinates are unavailable">
                      <MapPin className="h-4 w-4 mr-1" /> Directions
                    </Button>
                  )}
                  {canCancel && (
                    <Button type="button" variant="outline" size="sm" className="rounded-xl text-red-600"
                      disabled={busyId === reservation.id} onClick={() => cancelReservation(reservation)}>
                      {busyId === reservation.id ? 'Please wait…' : 'Cancel'}
                    </Button>
                  )}
                </div>
              </div>
            </article>
            </React.Fragment>
          );
        })}
      </main>
    </div>
  );
}

export default function PatientReservations() {
  return <PatientReservationsContent />;
}
