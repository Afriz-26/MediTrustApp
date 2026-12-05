import React, { useState } from 'react';
import { Copy, Check, FileText, MapPin, Phone, ReceiptText } from 'lucide-react';
import { format } from 'date-fns';

const money = (n) => `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Reservation Receipt: shown to the patient after they accept a pharmacy's prices.
// It is NOT a payment receipt. The patient pays at the pharmacy counter (UPI or cash) and shows this code.
export default function ReservationReceipt({ order, pharmacy }) {
  const [copied, setCopied] = useState(false);
  const status = String(order.status || '').toLowerCase();
  const code = order.pickup_code;
  if (!code || !['accepted', 'preparing', 'ready', 'completed'].includes(status)) return null;

  const collected = status === 'completed';
  const ready = status === 'ready';
  const items = (order.medicines || []).filter((m) => m.available === true && m.price != null);
  const address = pharmacy?.address || order.osm_address || '';
  const phone = order.pharmacy_phone || pharmacy?.phone || '';
  const issued = order.accepted_at || order.quoted_at || order.created_date;

  const copy = async () => {
    try { await navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch (_) { /* ignore */ }
  };

  if (collected) {
    return (
      <p className="mt-3 rounded-lg bg-gray-50 p-2 text-xs text-gray-600">
        <ReceiptText className="inline h-3.5 w-3.5 -mt-0.5 mr-1" /> Collected. Reservation code {code}.
      </p>
    );
  }

  return (
    <section aria-label="Reservation receipt" className={`mt-4 rounded-2xl border-2 p-4 ${ready ? 'border-emerald-400 bg-emerald-50' : 'border-blue-200 bg-blue-50'}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-gray-600">
          <ReceiptText className="h-4 w-4" /> Reservation Receipt
        </p>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${ready ? 'bg-emerald-600 text-white' : 'bg-blue-100 text-blue-800'}`}>
          {ready ? 'Ready for pickup' : 'Being prepared'}
        </span>
      </div>

      <div className="mt-3 text-center">
        <p className="text-xs text-gray-600">Your pickup code</p>
        <p className="mt-1 font-mono text-4xl font-extrabold tracking-widest text-gray-900" aria-label={`Pickup code ${code}`}>{code}</p>
        <button type="button" onClick={copy} className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700">
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />} {copied ? 'Copied' : 'Copy code'}
        </button>
      </div>

      <dl className="mt-4 space-y-2 text-sm">
        <div>
          <dt className="text-xs text-gray-500">Pharmacy</dt>
          <dd className="font-semibold text-gray-800">{order.pharmacy_name || pharmacy?.name || 'Pharmacy'}</dd>
          {address && <dd className="flex items-start gap-1 text-xs text-gray-600"><MapPin className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" /> {address}</dd>}
          {phone && <dd className="flex items-center gap-1 text-xs text-gray-600"><Phone className="h-3.5 w-3.5" /> <a href={`tel:${phone}`} className="underline">{phone}</a></dd>}
        </div>
        {items.length > 0 && (
          <div>
            <dt className="text-xs text-gray-500">Medicines reserved</dt>
            {items.map((m, i) => (
              <dd key={i} className="flex justify-between gap-3 text-gray-700">
                <span>{m.medicine_name} × {m.quantity}</span>
                <span className="shrink-0">{money(Number(m.price) * m.quantity)}</span>
              </dd>
            ))}
          </div>
        )}
        <div className="flex items-center justify-between border-t border-gray-200 pt-2">
          <dt className="font-semibold text-gray-800">Total to pay at the pharmacy</dt>
          <dd className="text-lg font-bold text-gray-900">{order.total_amount != null ? money(order.total_amount) : '—'}</dd>
        </div>
        {issued && !Number.isNaN(new Date(issued).getTime()) && (
          <p className="text-xs text-gray-500">Confirmed on {format(new Date(issued), 'MMM d, yyyy h:mm a')}</p>
        )}
      </dl>

      <ul className="mt-3 space-y-1.5 text-xs text-gray-700">
        <li className="flex gap-1.5"><FileText className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-amber-600" /> <span><strong>Carry your original paper prescription.</strong> The pharmacy may ask to see it.</span></li>
        <li>You have <strong>not paid yet</strong>. Pay at the counter by UPI or cash when you collect. Show this code to the shop.</li>
        {!ready && <li>We will notify you when the medicines are ready.</li>}
      </ul>
    </section>
  );
}
