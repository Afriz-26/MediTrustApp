
import { db } from '@/api/client';

import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, FileText, Pill, ChevronDown, ChevronUp, Package, Truck, CheckCircle, Clock, BadgeCheck, Calendar, MapPin, AlertCircle, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useLanguage, LanguageProvider } from '@/components/ui/LanguageContext';
import { format } from 'date-fns';
import features from '@/config/features';

import { useQuery } from '@tanstack/react-query';
import { DataEmpty, DataError } from '@/components/common/DataState';

const statusColors = {
  pending: 'bg-yellow-100 text-yellow-700 border-yellow-200',
  processing: 'bg-blue-100 text-blue-700 border-blue-200',
  ready: 'bg-green-100 text-green-700 border-green-200',
  delivered: 'bg-emerald-100 text-emerald-700 border-emerald-200'
};

const statusLabels = {
  pending: 'New request',
  processing: 'Accepted',
  ready: 'Ready for pickup',
  delivered: 'Picked up'
};

const statusFlow = ['pending', 'processing', 'ready', 'delivered'];

const stockStatusConfig = {
  in_stock: { label: 'In Stock', color: 'bg-green-100 text-green-700' },
  will_arrive_soon: { label: 'Will Arrive Soon', color: 'bg-yellow-100 text-yellow-700' },
  out_of_stock: { label: 'Out of Stock', color: 'bg-red-100 text-red-700' }
};

function PharmacyOrdersContent() {
  const { t } = useLanguage();
  const [expandedId, setExpandedId] = useState(null);
  const [filter, setFilter] = useState('all');
  const [viewType, setViewType] = useState('preorders');

  // Fetch prescriptions and pre-orders from database — filtered to this pharmacy
  const {
    data: prescriptions = [],
    isLoading: loadingPrescriptions,
    isError: prescriptionsError,
    error: prescriptionsLoadError,
    refetch: refetchPrescriptions,
  } = useQuery({
    queryKey: ['pharmacy_prescriptions'],
    queryFn: async () => {
      try {
        const me = await db.auth.me();
        if (!me?.email) throw new Error('Could not verify the signed-in pharmacy account.');
        const profiles = await db.entities.PharmacyProfile.filter({ email: me.email }, { limit: 1 });
        const pharmacyName = profiles.length > 0 ? profiles[0].name : (me.full_name || '');
        return await db.entities.Prescription.filter(
          { $or: [{ pharmacy_name: pharmacyName }, { osm_name: pharmacyName }] },
          { sort: '-created_date', limit: 200 }
        );
      } catch (error) {
        console.error('Failed to load pharmacy prescriptions.', error);
        throw error;
      }
    },
  });
  const {
    data: preOrders = [],
    isLoading: loadingPreOrders,
    isError: preOrdersError,
    error: preOrdersLoadError,
    refetch: refetchPreOrders,
  } = useQuery({
    queryKey: ['pharmacy_preorders'],
    queryFn: async () => {
      try {
        const me = await db.auth.me();
        if (!me?.email) throw new Error('Could not verify the signed-in pharmacy account.');
        const profiles = await db.entities.PharmacyProfile.filter({ email: me.email }, { limit: 1 });
        if (!profiles[0]?.id) throw new Error('Complete your pharmacy profile before viewing reservations.');
        return await db.entities.MedicinePreOrder.filter(
          { pharmacy_id: profiles[0].id },
          { sort: '-created_date', limit: 200 }
        );
      } catch (error) {
        console.error('Failed to load pharmacy pre-orders.', error);
        throw error;
      }
    },
  });

  const filteredOrders = prescriptions.filter(order => {
    if (filter === 'all') return true;
    return order.pharmacy_status === filter;
  });

  const updateStatus = async (id, newStatus) => {
    try {
      await db.entities.Prescription.update(id, { pharmacy_status: newStatus });
    } catch (e) {
      console.error('Failed to update prescription status.', e);
      alert('Failed to update status');
    }
  };

  const getNextStatus = (currentStatus) => {
    const currentIndex = statusFlow.indexOf(currentStatus);
    return statusFlow[currentIndex + 1] || null;
  };

  const getStatusIcon = (status) => {
    switch (status) {
      case 'pending': return Clock;
      case 'processing': return Package;
      case 'ready': return CheckCircle;
      case 'delivered': return CheckCircle;
      default: return Clock;
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-pink-50 via-white to-rose-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-100 px-4 py-4 sticky top-0 z-10">
        <div className="max-w-md mx-auto">
          <div className="flex items-center gap-4 mb-4">
            <Link to={createPageUrl('PharmacyDashboard')} className="p-2 -ml-2">
              <ArrowLeft className="w-6 h-6 text-gray-600" />
            </Link>
            <h1 className="font-semibold text-gray-800">Medicine Orders</h1>
          </div>
          
          {/* Simple view for shop staff: only the three big tabs below (inside the orders list). */}
        </div>
      </div>

      <div className="px-4 py-4 max-w-md mx-auto">
        {(viewType === 'prescriptions' && loadingPrescriptions) || (viewType === 'preorders' && loadingPreOrders) ? (
          <div role="status" aria-label="Loading medicine orders" className="flex justify-center py-12">
            <div className="w-8 h-8 border-4 border-gray-200 border-t-pink-500 rounded-full animate-spin" />
          </div>
        ) : (viewType === 'prescriptions' && prescriptionsError) ? (
          <DataError message={prescriptionsLoadError?.message || 'Could not load prescriptions.'} onRetry={refetchPrescriptions} />
        ) : (viewType === 'preorders' && preOrdersError) ? (
          <DataError message={preOrdersLoadError?.message || 'Could not load pre-orders.'} onRetry={refetchPreOrders} />
        ) : viewType === 'prescriptions' ? (
          <>
            {/* Filter Tabs */}
            <div className="flex gap-2 overflow-x-auto pb-4 -mx-4 px-4">
              {['all', 'pending', 'processing', 'ready', 'delivered'].map((filterType) => (
                <button
                  key={filterType}
                  onClick={() => setFilter(filterType)}
                  className={`px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-all ${
                    filter === filterType
                      ? 'bg-pink-500 text-white shadow-md'
                      : 'bg-white text-gray-600 border border-gray-200'
                  }`}
                >
                  {statusLabels[filterType] || 'All'}
                </button>
              ))}
            </div>

            {/* Orders List */}
        <div className="space-y-4">
          {filteredOrders.map((order, idx) => {
            const StatusIcon = getStatusIcon(order.pharmacy_status);
            const nextStatus = getNextStatus(order.pharmacy_status);
            
            return (
              <motion.div
                key={order.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.1 }}
                className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden"
              >
                <Collapsible open={expandedId === order.id} onOpenChange={() => setExpandedId(expandedId === order.id ? null : order.id)}>
                  <div className="p-4">
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex gap-3">
                        <div className="w-12 h-12 bg-pink-100 rounded-xl flex items-center justify-center">
                          <FileText className="w-6 h-6 text-pink-600" />
                        </div>
                        <div>
                          <div className="flex items-center gap-1">
                            <h3 className="font-semibold text-gray-800">{order.patient_name}</h3>
                          </div>
                          <p className="text-sm text-gray-500">{order.patient_phone}</p>
                          <p className="text-xs text-gray-400 mt-1">
                            {format(new Date(order.created_date), 'MMM d, yyyy h:mm a')}
                          </p>
                        </div>
                      </div>
                      <Badge className={`${statusColors[order.pharmacy_status]} border flex items-center gap-1`}>
                        <StatusIcon className="w-3 h-3" />
                        {statusLabels[order.pharmacy_status] || order.pharmacy_status}
                      </Badge>
                    </div>

                    <div className="p-3 bg-gray-50 rounded-xl mb-3">
                      <div className="flex items-center gap-2 mb-1">
                        <BadgeCheck className="w-4 h-4 text-blue-500" />
                        <span className="text-sm font-medium text-gray-700">{order.doctor_name}</span>
                      </div>
                      <p className="text-sm text-gray-500">{order.doctor_specialization}</p>
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Pill className="w-4 h-4 text-emerald-500" />
                        <span className="text-sm text-gray-600">{order.medicines.length} medicines</span>
                      </div>
                      <CollapsibleTrigger className="flex items-center gap-1 text-pink-600 text-sm font-medium">
                        {expandedId === order.id ? (
                          <>Hide Details <ChevronUp className="w-4 h-4" /></>
                        ) : (
                          <>View Details <ChevronDown className="w-4 h-4" /></>
                        )}
                      </CollapsibleTrigger>
                    </div>
                  </div>

                  <CollapsibleContent>
                    <div className="px-4 pb-4 space-y-3">
                      {/* Diagnosis */}
                      <div className="p-3 bg-blue-50 rounded-xl border border-blue-100">
                        <p className="text-xs text-gray-500 mb-1">Diagnosis</p>
                        <p className="text-sm font-medium text-gray-800">{order.diagnosis}</p>
                      </div>

                      {/* Medicines */}
                      <h4 className="font-semibold text-gray-800 flex items-center gap-2">
                        <Pill className="w-4 h-4 text-emerald-500" />
                        Medicines to Prepare
                      </h4>
                      
                      {order.medicines.map((med, medIdx) => (
                        <div key={medIdx} className="p-3 bg-emerald-50 rounded-xl border border-emerald-100">
                          <p className="font-medium text-gray-800">{med.name}</p>
                          <div className="grid grid-cols-2 gap-2 mt-2 text-sm">
                            <div>
                              <span className="text-gray-500">Dosage: </span>
                              <span className="text-gray-700">{med.dosage}</span>
                            </div>
                            <div>
                              <span className="text-gray-500">Frequency: </span>
                              <span className="text-gray-700">{med.frequency}</span>
                            </div>
                            <div>
                              <span className="text-gray-500">Duration: </span>
                              <span className="text-gray-700">{med.duration}</span>
                            </div>
                            <div>
                              <span className="text-gray-500">Instructions: </span>
                              <span className="text-gray-700">{med.instructions}</span>
                            </div>
                          </div>
                        </div>
                      ))}

                      {features.delivery && (
                        <div className="p-3 bg-violet-50 rounded-xl border border-violet-100">
                          <p className="text-xs text-gray-500 mb-1">Delivery Address</p>
                          <p className="text-sm font-medium text-gray-800">{order.delivery_address}</p>
                        </div>
                      )}

                      {/* Action Button */}
                      {nextStatus && (
                        <Button
                          onClick={() => updateStatus(order.id, nextStatus)}
                          className="w-full bg-gradient-to-r from-pink-500 to-rose-500 rounded-xl"
                        >
                          {nextStatus === 'processing' && <>Start Processing</>}
                          {nextStatus === 'ready' && <>Mark as Ready</>}
                          {nextStatus === 'delivered' && <>Mark as picked up</>}
                        </Button>
                      )}
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              </motion.div>
            );
          })}
        </div>

            {filteredOrders.length === 0 && (
              <DataEmpty
                message={prescriptions.length ? 'No prescriptions match this filter.' : 'No prescription orders yet.'}
                actionLabel="View pre-orders"
                onAction={() => setViewType('preorders')}
              />
            )}
          </>
        ) : (
          <PreOrdersList preOrders={preOrders} onShowPrescriptions={() => setViewType('prescriptions')} />
        )}
      </div>
    </div>
  );
}

function PreOrdersList({ preOrders, onShowPrescriptions }) {
  const [expandedId, setExpandedId] = useState(null);
  const [orders, setOrders] = useState(preOrders);

  useEffect(() => {
    setOrders(preOrders);
  }, [preOrders]);

  const updateOrderStatus = async (orderId, newStatus) => {
    try {
      await db.entities.MedicinePreOrder.update(orderId, { status: newStatus });
      setOrders(orders.map(o => o.id === orderId ? { ...o, status: newStatus } : o));
    } catch (error) {
      console.error('Failed to update pre-order status.', error);
      alert(error.message || 'Failed to update reservation status.');
    }
  };

  const statusConfig = {
    pending: { color: 'bg-yellow-100 text-yellow-700 border-yellow-200', icon: Clock },
    quoted: { color: 'bg-violet-100 text-violet-700 border-violet-200', icon: Clock },
    rejected: { color: 'bg-red-100 text-red-700 border-red-200', icon: X },
    accepted: { color: 'bg-blue-100 text-blue-700 border-blue-200', icon: CheckCircle },
    preparing: { color: 'bg-purple-100 text-purple-700 border-purple-200', icon: Package },
    ready: { color: 'bg-green-100 text-green-700 border-green-200', icon: CheckCircle },
    out_for_delivery: { color: 'bg-indigo-100 text-indigo-700 border-indigo-200', icon: Truck },
    completed: { color: 'bg-emerald-100 text-emerald-700 border-emerald-200', icon: CheckCircle },
    cancelled: { color: 'bg-red-100 text-red-700 border-red-200', icon: X }
  };

  // Three simple tabs for busy shop staff.
  const TABS = [
    { id: 'new', label: 'New requests', statuses: ['pending', 'quoted'], empty: 'No new requests right now.' },
    { id: 'pack', label: 'Pack & pickup', statuses: ['accepted', 'preparing', 'ready'], empty: 'Nothing to pack or hand over. Orders appear here after the patient accepts your prices.' },
    { id: 'done', label: 'Completed', statuses: ['out_for_delivery', 'completed', 'cancelled', 'rejected'], empty: 'Nothing completed yet.' },
  ];
  const [tab, setTab] = useState('new');
  const [codeQuery, setCodeQuery] = useState('');
  const currentTab = TABS.find((x) => x.id === tab) || TABS[0];
  const codeDigits = codeQuery.replace(/\D/g, '');
  const visible = orders
    .filter((o) => currentTab.statuses.includes(o.status))
    .filter((o) => !(tab === 'pack' && codeDigits.length >= 2) || String(o.pickup_code || '').replace(/\D/g, '').includes(codeDigits));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        {TABS.map((x) => {
          const count = orders.filter((o) => x.statuses.includes(o.status)).length;
          const active = tab === x.id;
          return (
            <button key={x.id} type="button" onClick={() => setTab(x.id)}
              className={`rounded-2xl px-2 py-4 text-center border-2 transition-all ${active ? 'bg-pink-500 border-pink-500 text-white shadow-md' : 'bg-white border-gray-200 text-gray-700'}`}>
              <span className="block text-2xl font-bold leading-none">{count}</span>
              <span className="block mt-1 text-xs font-semibold leading-tight">{x.label}</span>
            </button>
          );
        })}
      </div>
      {tab === 'pack' && orders.some((o) => o.pickup_code && ['accepted', 'preparing', 'ready'].includes(o.status)) && (
        <div className="rounded-2xl border border-gray-200 bg-white p-3">
          <label htmlFor="code-check" className="text-xs font-semibold text-gray-600">Patient at the counter? Type the code on their receipt</label>
          <Input id="code-check" value={codeQuery} onChange={(e) => setCodeQuery(e.target.value)} inputMode="numeric" placeholder="e.g. 4829" className="mt-1 h-11 rounded-xl font-mono text-lg tracking-widest" />
          {codeDigits.length >= 2 && <p className="mt-1 text-xs text-gray-500">{visible.length ? `Showing orders that match ${codeQuery}` : 'No open order has this code. Do not hand over medicines.'}</p>}
        </div>
      )}
      {visible.map((order, idx) => {
        const isDeliveryOrder = features.delivery && order.order_type === 'delivery';
        const displayStatus = !features.delivery && order.status === 'preparing'
          ? 'accepted'
          : !features.delivery && order.status === 'out_for_delivery'
            ? 'ready'
            : order.status;
        const StatusIcon = statusConfig[displayStatus]?.icon || Clock;
        const statusLabel = {
          pending: 'New request',
          quoted: 'Prices sent, waiting for patient',
          rejected: 'Cannot supply',
          accepted: 'Patient accepted',
          preparing: 'Preparing',
          ready: isDeliveryOrder ? 'Ready for delivery' : 'Ready for pickup',
          out_for_delivery: 'Out for delivery',
          completed: isDeliveryOrder ? 'Completed' : 'Picked up',
          cancelled: 'Cancelled',
        }[displayStatus] || displayStatus;
        
        return (
          <motion.div
            key={order.id}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.1 }}
            className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden"
          >
            <Collapsible open={expandedId === order.id} onOpenChange={() => setExpandedId(expandedId === order.id ? null : order.id)}>
              <div className="p-4">
                <div className="flex items-start justify-between mb-3">
                  <div className="flex gap-3">
                    <div className="w-12 h-12 bg-pink-100 rounded-xl flex items-center justify-center">
                      <Calendar className="w-6 h-6 text-pink-600" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-gray-800">{order.patient_name}</h3>
                      <p className="text-sm text-gray-500">{order.patient_phone}</p>
                      <p className="text-xs text-gray-400 mt-1">
                        {format(new Date(order.created_date), 'MMM d, yyyy h:mm a')}
                      </p>
                    </div>
                  </div>
                  <Badge className={`${statusConfig[displayStatus]?.color || statusConfig.pending.color} border flex items-center gap-1`}>
                    <StatusIcon className="w-3 h-3" />
                    {statusLabel}
                  </Badge>
                </div>

                {order.pickup_code && ['accepted', 'preparing', 'ready'].includes(order.status) && (
                  <div className="mb-3 rounded-xl border-2 border-emerald-300 bg-emerald-50 p-3 text-center">
                    <p className="text-xs text-emerald-800">Pickup code</p>
                    <p className="font-mono text-3xl font-extrabold tracking-widest text-emerald-900">{order.pickup_code}</p>
                    <p className="mt-1 text-xs text-emerald-800">
                      When the patient arrives, check this matches the code on their receipt. Then collect <strong>₹{money2(order.total_amount)}</strong> at the counter (UPI or cash) and ask to see the original paper prescription.
                    </p>
                  </div>
                )}

                {/* Slot Info */}
                <div className="p-3 bg-blue-50 rounded-xl mb-3 border border-blue-100">
                  <div className="flex items-center gap-2 mb-2">
                    <Calendar className="w-4 h-4 text-blue-600" />
                    <span className="text-sm font-semibold text-blue-800">Requested Slot</span>
                  </div>
                  <p className="text-sm text-blue-900 font-medium">{order.preferred_date}</p>
                  <p className="text-sm text-blue-700">{order.preferred_time_slot}</p>
                  <div className="mt-2 flex items-center gap-2">
                    {isDeliveryOrder ? (
                      <Badge className="bg-green-100 text-green-700 text-xs"><Truck className="w-3 h-3 mr-1" /> Delivery</Badge>
                    ) : (
                      <Badge className="bg-blue-100 text-blue-700 text-xs"><Package className="w-3 h-3 mr-1" /> Pickup</Badge>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Pill className="w-4 h-4 text-emerald-500" />
                    <span className="text-sm text-gray-600">
                      {order.medicines?.length || 0} medicines • {order.total_amount == null ? 'Prices not sent yet' : `₹${money2(order.total_amount)}`}
                    </span>
                  </div>
                  <CollapsibleTrigger className="flex items-center gap-1 text-pink-600 text-sm font-medium">
                    {expandedId === order.id ? (
                      <>Hide Details <ChevronUp className="w-4 h-4" /></>
                    ) : (
                      <>View Details <ChevronDown className="w-4 h-4" /></>
                    )}
                  </CollapsibleTrigger>
                </div>
              </div>

              <CollapsibleContent>
                <div className="px-4 pb-4 space-y-3">
                  {/* Medicines */}
                  <h4 className="font-semibold text-gray-800 flex items-center gap-2">
                    <Pill className="w-4 h-4 text-emerald-500" />
                    Requested Medicines
                  </h4>
                  
                  {order.rx_photo_path && <RxPhotoViewer path={order.rx_photo_path} />}

                  {order.patient_note && (
                    <p className="rounded-lg bg-gray-50 p-2 text-xs text-gray-600">Patient note: {order.patient_note}</p>
                  )}

                  {!['pending', 'quoted'].includes(order.status) && order.medicines?.map((med, medIdx) => (
                    <div key={medIdx} className="p-3 bg-emerald-50 rounded-xl border border-emerald-100">
                      <p className="font-medium text-gray-800">{med.medicine_name}</p>
                      <p className="text-sm text-gray-600 mt-1">
                        Quantity: {med.quantity} • {med.available === false ? 'Not available' : med.price == null ? 'Price not set' : `₹${med.price} each`}
                      </p>
                    </div>
                  ))}

                  {['pending', 'quoted'].includes(order.status) && (
                    <QuoteForm
                      order={order}
                      onSent={(rows, note) => setOrders(orders.map((o) => (o.id === order.id ? applyQuote(o, rows, note) : o)))}
                      onCannotSupply={() => updateOrderStatus(order.id, 'rejected')}
                    />
                  )}

                  {/* Delivery Address */}
                  {features.delivery && order.order_type === 'delivery' && order.delivery_address && (
                    <div className="p-3 bg-violet-50 rounded-xl border border-violet-100">
                      <div className="flex items-center gap-2 mb-1">
                        <MapPin className="w-4 h-4 text-violet-600" />
                        <span className="text-xs text-gray-500">Delivery Address</span>
                      </div>
                      <p className="text-sm font-medium text-gray-800">{order.delivery_address}</p>
                    </div>
                  )}

                  {/* Out of Stock Notice removed: availability is answered per medicine in the price form */}

                  {/* Action Buttons */}
                  <div className="grid grid-cols-2 gap-2">
                    {/* New requests are answered with the price form above (availability + prices). */}
                    {order.status === 'accepted' && features.delivery && (
                      <Button
                        onClick={() => updateOrderStatus(order.id, 'preparing')}
                        className="col-span-2 bg-gradient-to-r from-pink-500 to-rose-500 rounded-xl"
                      >
                        Start Preparing
                      </Button>
                    )}
                    {((order.status === 'accepted' && !features.delivery) || order.status === 'preparing') && (
                      <Button
                        onClick={() => updateOrderStatus(order.id, 'ready')}
                        className="col-span-2 bg-gradient-to-r from-blue-500 to-sky-500 rounded-xl"
                      >
                        {features.delivery ? 'Mark as Ready' : 'Mark ready for pickup'}
                      </Button>
                    )}
                    {order.status === 'ready' && isDeliveryOrder && (
                      <Button
                        onClick={() => updateOrderStatus(order.id, 'out_for_delivery')}
                        className="col-span-2 bg-gradient-to-r from-purple-500 to-violet-500 rounded-xl"
                      >
                        Start Delivery
                      </Button>
                    )}
                    {((order.status === 'ready' && !isDeliveryOrder) || order.status === 'out_for_delivery') && (
                      <Button
                        onClick={() => {
                          if (!isDeliveryOrder && order.pickup_code && !window.confirm(`Code ${order.pickup_code} matched and ₹${money2(order.total_amount)} collected?`)) return;
                          updateOrderStatus(order.id, 'completed');
                        }}
                        className="col-span-2 bg-gradient-to-r from-green-500 to-emerald-500 rounded-xl"
                      >
                        {isDeliveryOrder ? 'Mark as Completed' : 'Mark as picked up'}
                      </Button>
                    )}
                  </div>
                </div>
              </CollapsibleContent>
            </Collapsible>
          </motion.div>
        );
      })}

      {visible.length === 0 && (
        <DataEmpty message={currentTab.empty} />
      )}
    </div>
  );
}

// Shows the prescription photo a patient sent to THIS pharmacy. It is opened with a short-lived private link and read by the pharmacist, not by any computer program.
function RxPhotoViewer({ path }) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isPdf = /\.pdf$/i.test(path || '');
  const open = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await db.integrations.Core.CreateRxPhotoUrl({ path, expires_in: 300 });
      if (!res?.signed_url) throw new Error('The photo could not be opened.');
      setUrl(res.signed_url);
    } catch (e) {
      setError(e.message || 'The photo could not be opened.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-xl border border-pink-200 bg-pink-50 p-3 space-y-2">
      <p className="text-sm font-semibold text-pink-900 flex items-center gap-2"><FileText className="w-4 h-4" /> Prescription photo from the patient</p>
      {!url ? (
        <Button type="button" variant="outline" onClick={open} disabled={busy} className="rounded-xl bg-white">{busy ? 'Opening…' : 'View prescription'}</Button>
      ) : isPdf ? (
        <a href={url} target="_blank" rel="noreferrer" className="text-sm text-blue-600 underline">Open the PDF</a>
      ) : (
        <a href={url} target="_blank" rel="noreferrer"><img src={url} alt="Prescription from the patient" className="w-full rounded-lg border border-pink-100 bg-white" /></a>
      )}
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
      <p className="text-xs text-pink-800">Read it yourself and type in the medicines you can supply. Ask the patient to bring the original paper prescription when they collect.</p>
    </div>
  );
}

// After the pharmacy sends prices, update the order on screen.
// Money is always shown with exactly 2 decimals: 151.97 x 3 must read 455.91, never 455.90999999999997.
const money2 = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

function applyQuote(order, rows, note) {
  const free = rows.some((r) => r.free);
  const medicines = free
    ? rows.map((r) => ({ medicine_id: null, medicine_name: r.name, quantity: r.quantity, available: r.available, price: r.available ? Number(r.price) : null }))
    : order.medicines.map((m) => {
      const r = rows.find((x) => x.medicine_id === m.medicine_id);
      return r ? { ...m, available: r.available, price: r.available ? Number(r.price) : null } : m;
    });
  return {
    ...order, status: 'quoted', pharmacy_notes: note, medicines,
    total_amount: round2(medicines.reduce((s, m) => s + (m.available && m.price != null ? m.price * m.quantity : 0), 0)),
  };
}

// Photo-only request: the pharmacist types each medicine, quantity and price.
function QuoteFormFree({ order, onSent, onCannotSupply }) {
  const blank = () => ({ id: Math.random().toString(36).slice(2), name: '', quantity: 1, available: true, price: '' });
  const [rows, setRows] = useState(() => (order.medicines?.length
    ? order.medicines.map((m) => ({ id: Math.random().toString(36).slice(2), name: m.medicine_name, quantity: m.quantity, available: m.available !== false, price: m.price != null ? String(m.price) : '' }))
    : [blank()]));
  const [note, setNote] = useState(order.pharmacy_notes || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sentMsg, setSentMsg] = useState('');
  const patch = (id, p) => setRows((cur) => cur.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const total = round2(rows.reduce((s, r) => s + (r.available && Number(r.price) > 0 ? Number(r.price) * (Number(r.quantity) || 1) : 0), 0));

  const send = async () => {
    setError('');
    if (rows.some((r) => r.name.trim().length < 2)) return setError('Type the medicine name on every line, or remove the empty line.');
    if (!rows.some((r) => r.available)) return setError('Mark at least one medicine as available, or choose "Cannot supply".');
    if (rows.some((r) => r.available && !(Number(r.price) > 0))) return setError('Enter a price for every medicine you have.');
    setBusy(true);
    try {
      const clean = rows.map((r) => ({ name: r.name.trim(), quantity: Math.min(50, Math.max(1, Number(r.quantity) || 1)), available: r.available, price: r.price, free: true }));
      await db.entities.MedicinePreOrder.quote(order.id, clean, note.trim());
      setSentMsg(order.status === 'quoted' ? 'Prices updated and sent to the patient!' : 'Prices sent to the patient!');
      onSent(clean, note.trim());
    } catch (e) {
      setError(e.message || 'Could not send the prices. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-violet-100 bg-violet-50 p-3 space-y-3">
      {sentMsg && <div role="status" className="rounded-lg border border-emerald-300 bg-emerald-100 p-2.5 text-sm font-semibold text-emerald-800">✓ {sentMsg}</div>}
      <p className="text-sm font-semibold text-violet-900">Read the prescription, then list your medicines and prices</p>
      {rows.map((r) => (
        <div key={r.id} className="rounded-lg bg-white p-3 border border-violet-100 space-y-2">
          <div className="flex gap-2">
            <Input value={r.name} onChange={(e) => patch(r.id, { name: e.target.value })} maxLength={100} placeholder="Medicine name and strength" className="h-10 rounded-lg" />
            <Input type="number" inputMode="numeric" min="1" max="50" value={r.quantity} onChange={(e) => patch(r.id, { quantity: e.target.value })} className="h-10 w-16 rounded-lg" aria-label="Quantity" />
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => patch(r.id, { available: true })} className={`flex-1 rounded-lg py-2 text-xs font-medium border ${r.available ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-gray-600 border-gray-200'}`}>I have it</button>
            <button type="button" onClick={() => patch(r.id, { available: false })} className={`flex-1 rounded-lg py-2 text-xs font-medium border ${!r.available ? 'bg-red-600 text-white border-red-600' : 'bg-white text-gray-600 border-gray-200'}`}>Don't have it</button>
          </div>
          {r.available && (
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-600">₹</span>
              <Input type="number" inputMode="decimal" min="0" step="0.01" value={r.price} onChange={(e) => patch(r.id, { price: e.target.value })} placeholder="Price for 1 pack" className="h-10 rounded-lg" />
              <span className="text-xs text-gray-500 whitespace-nowrap">each</span>
            </div>
          )}
          {rows.length > 1 && <button type="button" onClick={() => setRows((cur) => cur.filter((x) => x.id !== r.id))} className="text-xs text-red-600">Remove this line</button>}
        </div>
      ))}
      {rows.length < 30 && (
        <Button type="button" variant="outline" onClick={() => setRows((cur) => [...cur, blank()])} className="w-full rounded-xl bg-white">+ Add another medicine</Button>
      )}
      <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Note for the patient (optional)" className="h-10 rounded-lg bg-white" />
      <div className="flex items-center justify-between text-sm">
        <span className="text-gray-600">Total for the patient</span>
        <span className="font-bold text-violet-800">₹{money2(total)}</span>
      </div>
      <p className="text-xs text-gray-500">Charge no more than the MRP printed on the pack.</p>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" onClick={send} disabled={busy} className="rounded-xl bg-violet-600 hover:bg-violet-700">{busy ? 'Sending…' : order.status === 'quoted' ? 'Update prices' : 'Send prices'}</Button>
        <Button type="button" variant="outline" onClick={onCannotSupply} disabled={busy} className="rounded-xl text-red-600">Cannot supply</Button>
      </div>
    </div>
  );
}

// Chooses the right form: a photo-only request is typed in by the pharmacist, a normal request is answered line by line.
function QuoteForm(props) {
  const photoOnly = !!props.order.rx_photo_path && !(props.order.medicines || []).some((m) => m.medicine_id);
  return photoOnly ? <QuoteFormFree {...props} /> : <QuoteFormCatalog {...props} />;
}

// The pharmacy answers a request: for each medicine, do you have it, and at what price per pack?
function QuoteFormCatalog({ order, onSent, onCannotSupply }) {
  const [rows, setRows] = useState(() => (order.medicines || []).map((m) => ({
    medicine_id: m.medicine_id, name: m.medicine_name, quantity: m.quantity,
    available: m.available !== false,
    price: m.price != null ? String(m.price) : '',
  })));
  const [note, setNote] = useState(order.pharmacy_notes || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const patch = (i, p) => setRows((cur) => cur.map((r, idx) => (idx === i ? { ...r, ...p } : r)));
  const [sentMsg, setSentMsg] = useState('');
  const total = round2(rows.reduce((s, r) => s + (r.available && Number(r.price) > 0 ? Number(r.price) * r.quantity : 0), 0));

  const send = async () => {
    setError('');
    if (!rows.some((r) => r.available)) return setError('Mark at least one medicine as available, or choose "Cannot supply".');
    if (rows.some((r) => r.available && !(Number(r.price) > 0))) return setError('Enter a price for every medicine you have.');
    setBusy(true);
    try {
      await db.entities.MedicinePreOrder.quote(order.id, rows, note.trim());
      setSentMsg(order.status === 'quoted' ? 'Prices updated and sent to the patient!' : 'Prices sent to the patient!');
      onSent(rows, note.trim());
    } catch (e) {
      setError(e.message || 'Could not send the prices. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-violet-100 bg-violet-50 p-3 space-y-3">
      {sentMsg && <div role="status" className="rounded-lg border border-emerald-300 bg-emerald-100 p-2.5 text-sm font-semibold text-emerald-800">✓ {sentMsg}</div>}
      <p className="text-sm font-semibold text-violet-900">
        {order.status === 'quoted' ? 'Prices sent. You can change them until the patient answers.' : 'Check stock and send your prices'}
      </p>
      {rows.map((r, i) => (
        <div key={r.medicine_id} className="rounded-lg bg-white p-3 border border-violet-100">
          <p className="text-sm font-medium text-gray-800">{r.name} <span className="text-gray-500">× {r.quantity}</span></p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => patch(i, { available: true })}
              className={`flex-1 rounded-lg py-2 text-xs font-medium border ${r.available ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-gray-600 border-gray-200'}`}>
              I have it
            </button>
            <button type="button" onClick={() => patch(i, { available: false })}
              className={`flex-1 rounded-lg py-2 text-xs font-medium border ${!r.available ? 'bg-red-600 text-white border-red-600' : 'bg-white text-gray-600 border-gray-200'}`}>
              Don't have it
            </button>
          </div>
          {r.available && (
            <div className="mt-2 flex items-center gap-2">
              <span className="text-sm text-gray-600">₹</span>
              <Input type="number" inputMode="decimal" min="0" step="0.01" value={r.price}
                onChange={(e) => patch(i, { price: e.target.value })} placeholder="Price for 1 pack" className="h-10 rounded-lg" />
              <span className="text-xs text-gray-500 whitespace-nowrap">each</span>
            </div>
          )}
        </div>
      ))}
      <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Note for the patient (optional), e.g. a substitute brand" className="h-10 rounded-lg bg-white" />
      <div className="flex items-center justify-between text-sm">
        <span className="text-gray-600">Total for the patient</span>
        <span className="font-bold text-violet-800">₹{money2(total)}</span>
      </div>
      <p className="text-xs text-gray-500">Prices are yours to set. Charge no more than the MRP printed on the pack.</p>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" onClick={send} disabled={busy} className="rounded-xl bg-violet-600 hover:bg-violet-700">
          {busy ? 'Sending…' : order.status === 'quoted' ? 'Update prices' : 'Send prices'}
        </Button>
        <Button type="button" variant="outline" onClick={onCannotSupply} disabled={busy} className="rounded-xl text-red-600">Cannot supply</Button>
      </div>
    </div>
  );
}

export default function PharmacyOrders() {
  return (
    <LanguageProvider>
      <PharmacyOrdersContent />
    </LanguageProvider>
  );
}