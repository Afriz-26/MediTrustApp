import { db } from '@/api/client';

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { motion } from "framer-motion";
import {
  ArrowLeft, Pill, Plus, Minus, CheckCircle, Package, Calendar, Clock, Loader2, ShoppingCart, Store, ShieldCheck, Navigation, Search, Camera, X, FileText, ChevronRight
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useLanguage, LanguageProvider } from "@/components/ui/LanguageContext";

import { getDirectionsUrl } from "@/lib/maps";
import RequestModal from "@/components/provider/RequestModal";
import { getRequestedProviderIds, hasRequestedProvider, isBookable } from "@/lib/providers";
import { DataError } from '@/components/common/DataState';
import { groupByCategory } from "@/lib/medicineCategories";

const timeSlots = [
  "09:00 AM - 10:00 AM", "10:00 AM - 11:00 AM", "11:00 AM - 12:00 PM",
  "12:00 PM - 01:00 PM", "02:00 PM - 03:00 PM", "03:00 PM - 04:00 PM",
  "04:00 PM - 05:00 PM", "05:00 PM - 06:00 PM", "06:00 PM - 07:00 PM",
];

const MAX_QTY = 20;
const MAX_ITEMS = 30;
const MAX_RESULTS = 30;
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

// Patient asks a pharmacy for medicines, by name, by category, or by sending a photo of a prescription.
// No prices here: the pharmacy checks stock, sends its own prices, and the patient then accepts or declines.
// The prescription photo is NEVER read by AI or OCR. The pharmacist reads it.
function OrderMedicinesContent() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [pharmacy, setPharmacy] = useState(null);
  const [catalog, setCatalog] = useState([]);
  const [loadingInv, setLoadingInv] = useState(true);
  const [inventoryError, setInventoryError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [openCategory, setOpenCategory] = useState(null);
  const [cart, setCart] = useState({});
  const [showCheckout, setShowCheckout] = useState(false);
  const [done, setDone] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedTimeSlot, setSelectedTimeSlot] = useState("");
  const [extraNote, setExtraNote] = useState("");
  const [userLoc, setUserLoc] = useState(null);
  const [requestedProviderIds, setRequestedProviderIds] = useState(new Set());
  const [requestStatusError, setRequestStatusError] = useState("");
  const [requestModalOpen, setRequestModalOpen] = useState(false);
  const [rxFilter, setRxFilter] = useState("all");
  const [recentRx, setRecentRx] = useState(null); // null = unknown, true/false = has a prescription from the last 30 days
  const [rxFile, setRxFile] = useState(null);
  const [rxPreview, setRxPreview] = useState("");
  const [rxError, setRxError] = useState("");

  const loadRequestStatus = useCallback(async () => {
    try {
      const me = await db.auth.me();
      setRequestedProviderIds(await getRequestedProviderIds("pharmacy", me?.email));
      setRequestStatusError('');
    } catch (error) {
      console.error('Failed to load pharmacy request status.', error);
      setRequestStatusError(error.message || "Failed to load your provider requests.");
    }
  }, []);

  const loadPharmacy = useCallback(async () => {
    const saved = localStorage.getItem("meditrust_location");
    if (saved) setUserLoc(JSON.parse(saved));
    const params = new URLSearchParams(window.location.search);
    const pharmacyId = params.get("pharmacyId");
    if (!pharmacyId) {
      setInventoryError('');
      setLoadingInv(false);
      return;
    }
    setLoadingInv(true);
    setInventoryError('');
    try {
      const selectedPharmacy = await db.entities.PharmacyProfile.get(pharmacyId);
      if (!selectedPharmacy) throw new Error("This pharmacy could not be found.");
      setPharmacy(selectedPharmacy);
      setCatalog(await db.entities.Medicine.list({ sort: 'name', limit: 3000 }));
    } catch (error) {
      console.error('Failed to load pharmacy or medicine list.', error);
      setInventoryError(error.message || "Failed to load the medicine list.");
    } finally {
      setLoadingInv(false);
    }
  }, []);

  useEffect(() => {
    loadPharmacy();
    loadRequestStatus();
  }, [loadPharmacy, loadRequestStatus]);

  useEffect(() => {
    db.entities.Prescription.list()
      .then((rows) => {
        const cutoff = Date.now() - 30 * 86400000;
        setRecentRx(rows.some((r) => new Date(r.created_date).getTime() > cutoff));
      })
      .catch(() => setRecentRx(null));
  }, []);

  // Free the temporary preview picture when it is replaced or the page closes.
  useEffect(() => () => { if (rxPreview) URL.revokeObjectURL(rxPreview); }, [rxPreview]);

  const byId = useMemo(() => new Map(catalog.map((m) => [m.id, m])), [catalog]);
  const categories = useMemo(() => groupByCategory(catalog), [catalog]);

  const results = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    return catalog
      .filter((m) => {
        if (rxFilter === "otc" && m.rx_only) return false;
        if (rxFilter === "rx" && !m.rx_only) return false;
        return [m.name, m.generic_name, m.strength].some((v) => (v || '').toLowerCase().includes(q));
      })
      .slice(0, MAX_RESULTS);
  }, [catalog, searchQuery, rxFilter]);

  const addToCart = (id) => {
    if ((cart[id] || 0) >= MAX_QTY) return;
    if (!cart[id] && Object.keys(cart).length >= MAX_ITEMS) return;
    setCart({ ...cart, [id]: (cart[id] || 0) + 1 });
  };
  const removeFromCart = (id) => {
    if (cart[id] > 1) setCart({ ...cart, [id]: cart[id] - 1 });
    else { const c = { ...cart }; delete c[id]; setCart(c); }
  };
  const cartCount = Object.values(cart).reduce((s, q) => s + q, 0);
  const cartHasRx = Object.keys(cart).some((id) => byId.get(id)?.rx_only);
  // A prescription photo counts as the prescription: the pharmacist checks it, and you bring the paper original.
  const rxBlocked = cartHasRx && recentRx === false && !rxFile;
  const hasAnything = cartCount > 0 || !!rxFile;

  const pickPhoto = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const okType = /^(application\/pdf|image\/(jpeg|png|webp|heic|heif))$/i.test(file.type || '') || (!file.type && /\.(pdf|jpe?g|png|webp|heic|heif)$/i.test(file.name || ''));
    if (!okType) { setRxError('Please choose a photo (JPG, PNG, WEBP, HEIC) or a PDF.'); return; }
    if (file.size > MAX_PHOTO_BYTES) { setRxError('This file is larger than 10 MB. Please take the photo again at a lower quality.'); return; }
    setRxError('');
    setRxFile(file);
    setRxPreview(file.type.startsWith('image/') && !/heic|heif/i.test(file.type) ? URL.createObjectURL(file) : '');
  };
  const clearPhoto = () => { setRxFile(null); setRxPreview(''); setRxError(''); };

  if (loadingInv) {
    return <div role="status" aria-label="Loading pharmacy" className="min-h-screen flex justify-center items-center"><Loader2 className="w-8 h-8 text-pink-500 animate-spin" /></div>;
  }

  if (!pharmacy && !loadingInv) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-pink-50 via-white to-rose-50 flex flex-col items-center justify-center p-6">
        <Store className="w-16 h-16 text-pink-300 mb-4" />
        <h2 className="text-xl font-bold text-gray-800 mb-2">{inventoryError ? 'Could not load pharmacy' : 'Select a Pharmacy First'}</h2>
        <p className="text-sm text-gray-500 text-center mb-5 max-w-sm">
          {inventoryError || 'Browse verified pharmacies near you and pick one to request medicines for pickup.'}
        </p>
        {inventoryError ? (
          <div className="flex gap-2">
            <Button variant="outline" onClick={loadPharmacy} className="rounded-xl">Retry</Button>
            <Button onClick={() => navigate(createPageUrl('Pharmacies'))} className="bg-gradient-to-r from-pink-500 to-rose-500 rounded-xl">Find Pharmacies</Button>
          </div>
        ) : <Button onClick={() => navigate(createPageUrl('Pharmacies'))} className="bg-gradient-to-r from-pink-500 to-rose-500 rounded-xl px-8">Find Pharmacies</Button>}
      </div>
    );
  }

  const pharmacyIsBookable = isBookable(pharmacy, "pharmacy");
  const requestTarget = pharmacy ? {
    osm_id: pharmacy.id,
    osm_name: pharmacy.name,
    osm_address: pharmacy.address,
    lat: pharmacy.lat,
    lng: pharmacy.lng,
    linkedEntityType: "PharmacyProfile",
    linkedEntityId: pharmacy.id,
  } : null;

  if (pharmacy && !pharmacyIsBookable) {
    const alreadyRequested = hasRequestedProvider(requestedProviderIds, requestTarget);
    return (
      <div className="min-h-screen bg-gradient-to-b from-pink-50 via-white to-rose-50 flex flex-col items-center justify-center p-6">
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100 max-w-md w-full text-center">
          <Store className="w-12 h-12 text-pink-400 mx-auto mb-3" />
          <h1 className="text-xl font-bold text-gray-800 mb-2">{pharmacy.name}</h1>
          <p className="text-sm text-gray-600">This provider has not joined MediTrust yet</p>
          {requestStatusError && (
            <div role="alert" className="mt-3">
              <p className="text-sm text-red-600">{requestStatusError}</p>
              <Button size="sm" variant="outline" className="mt-2" onClick={loadRequestStatus}>Retry</Button>
            </div>
          )}
          <Button onClick={() => setRequestModalOpen(true)} disabled={alreadyRequested} className="w-full mt-5 rounded-xl">
            {alreadyRequested ? "Requested" : "Request"}
          </Button>
          <Button variant="outline" onClick={() => navigate(createPageUrl("Pharmacies"))} className="w-full mt-2 rounded-xl">
            Find pharmacies
          </Button>
        </div>
        <RequestModal
          open={requestModalOpen}
          provider={requestTarget}
          type="pharmacy"
          linkedEntityType="PharmacyProfile"
          linkedEntityId={pharmacy.id}
          onSubmitted={() => setRequestedProviderIds((current) => new Set([...current, pharmacy.id].map(String)))}
          onClose={() => setRequestModalOpen(false)}
        />
      </div>
    );
  }

  const handleSubmit = async () => {
    if (!selectedDate || !selectedTimeSlot) { setSubmitError("Please choose a pickup date and time."); return; }
    setSubmitting(true);
    setSubmitError("");
    try {
      const me = await db.auth.me();
      const items = Object.entries(cart).map(([id, qty]) => ({
        medicine_id: id,
        medicine_name: byId.get(id)?.name || "Medicine",
        quantity: qty,
      }));

      // The photo goes to private storage first. Only this patient and this one pharmacy can open it.
      let rxPath = null;
      if (rxFile) rxPath = (await db.integrations.Core.UploadRxPhoto({ file: rxFile })).path;

      const order = await db.entities.MedicinePreOrder.create({
        patient_email: me.email || "",
        patient_name: me.full_name || "",
        pharmacy_id: pharmacy.id,
        pharmacy_name: pharmacy.name,
        osm_name: pharmacy.name,
        osm_address: pharmacy.address || "",
        order_type: "pickup",
        preferred_date: selectedDate,
        preferred_time_slot: selectedTimeSlot,
        patient_note: extraNote.trim().slice(0, 200),
        medicines: items,
        rx_photo_path: rxPath,
      });

      setDone({ orderId: order.id });
    } catch (e) {
      console.error('Failed to send medicine request.', e);
      setSubmitError(e.message || "Could not send the request. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  // ── Confirmation ──
  if (done) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-pink-50 via-white to-rose-50 flex flex-col items-center justify-center p-6">
        <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }}
          className="w-24 h-24 bg-gradient-to-br from-emerald-400 to-teal-500 rounded-full flex items-center justify-center mb-5">
          <CheckCircle className="w-12 h-12 text-white" />
        </motion.div>
        <h2 className="text-2xl font-bold text-gray-800 mb-1">Request sent</h2>
        <p className="text-gray-500 text-center mb-4 text-sm max-w-sm">
          <strong>{pharmacy.name}</strong> will check what they have and send you the prices. We will notify you. You decide whether to accept. You pay at the pharmacy when you collect.
        </p>
        <div className="max-w-sm w-full mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 flex gap-2">
          <FileText className="w-4 h-4 text-amber-600 mt-0.5 flex-shrink-0" />
          <p className="text-xs text-amber-800"><strong>Bring your original paper prescription</strong> when you collect your medicines. The pharmacist may ask to see it.</p>
        </div>
        <div className="bg-white rounded-2xl p-5 w-full max-w-sm border border-gray-100 shadow-sm mb-5">
          <div className="space-y-2 text-sm">
            <div className="flex justify-between gap-3"><span className="text-gray-500">Pharmacy</span><span className="font-medium text-right">{pharmacy.name}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">Pickup</span><span className="font-medium">{selectedDate}</span></div>
            <div className="flex justify-between gap-3"><span className="text-gray-500">Time</span><span className="font-medium text-right">{selectedTimeSlot}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">Medicines</span><span className="font-medium">{Object.keys(cart).length || 'From your photo'}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">Status</span><Badge className="bg-amber-100 text-amber-700">Waiting for prices</Badge></div>
          </div>
        </div>
        <div className="flex flex-col gap-2 w-full max-w-sm">
          <Button onClick={() => navigate(createPageUrl('PatientReservations'))} className="bg-gradient-to-r from-pink-500 to-rose-500 rounded-xl">See my requests</Button>
          <Button variant="outline" onClick={() => navigate(createPageUrl('PatientDashboard'))} className="rounded-xl">Back to Dashboard</Button>
        </div>
      </div>
    );
  }

  // ── Checkout step ──
  if (showCheckout) {
    const minDate = new Date().toISOString().split("T")[0];
    const maxDate = new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0];
    return (
      <div className="min-h-screen bg-gradient-to-b from-pink-50 via-white to-rose-50 pb-10">
        <div className="bg-gradient-to-r from-pink-500 via-rose-500 to-red-500 pt-12 pb-6 px-4 rounded-b-3xl">
          <div className="max-w-md mx-auto flex items-center gap-4">
            <button onClick={() => setShowCheckout(false)} className="p-2 -ml-2" aria-label="Back"><ArrowLeft className="w-6 h-6 text-white" /></button>
            <h1 className="text-xl font-bold text-white">Send your request</h1>
          </div>
        </div>
        <div className="px-4 py-6 max-w-md mx-auto space-y-4">
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-start gap-2">
            <Package className="w-4 h-4 text-emerald-600 mt-0.5 flex-shrink-0" />
            <p className="text-xs text-emerald-700"><strong>How it works.</strong> The pharmacy checks stock and replies with its prices. You can accept or decline. You pay at the pharmacy when you collect. Nothing is charged by the app.</p>
          </div>

          <div className="bg-white rounded-2xl p-4 shadow-sm border border-gray-100 flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-pink-100 flex items-center justify-center flex-shrink-0"><Store className="w-5 h-5 text-pink-600" /></div>
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-gray-800 text-sm">{pharmacy.name}</p>
              {pharmacy.address && <p className="text-xs text-gray-500">{pharmacy.address}</p>}
              <Badge className="bg-emerald-100 text-emerald-700 mt-1 text-[10px]"><ShieldCheck className="w-3 h-3 mr-1" /> MediTrust Verified</Badge>
            </div>
            {pharmacy.lat && pharmacy.lng && userLoc && (
              <a href={getDirectionsUrl(pharmacy.lat, pharmacy.lng, userLoc.lat, userLoc.lng)} target="_blank" rel="noreferrer">
                <Button size="sm" variant="outline" className="rounded-xl" aria-label="Directions"><Navigation className="w-4 h-4" /></Button>
              </a>
            )}
          </div>

          <div className="bg-white rounded-2xl p-4 shadow-sm border border-gray-100">
            <label className="font-semibold text-gray-800 mb-2 flex items-center gap-2"><Calendar className="w-5 h-5 text-pink-500" /> When can you collect?</label>
            <Input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} min={minDate} max={maxDate} className="h-12 rounded-xl mt-1" />
          </div>

          <div className="bg-white rounded-2xl p-4 shadow-sm border border-gray-100">
            <label className="font-semibold text-gray-800 mb-2 flex items-center gap-2"><Clock className="w-5 h-5 text-pink-500" /> Preferred time</label>
            <div className="grid grid-cols-2 gap-2 mt-1">
              {timeSlots.map((s) => (
                <button key={s} onClick={() => setSelectedTimeSlot(s)} className={`p-3 rounded-xl text-sm font-medium ${selectedTimeSlot === s ? "bg-pink-500 text-white" : "bg-gray-50 text-gray-600 border border-gray-200"}`}>{s}</button>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl p-4 shadow-sm border border-gray-100">
            <h3 className="font-semibold text-gray-800 mb-3">Your request</h3>
            {rxFile && (
              <div className="mb-3 flex items-center gap-3 rounded-xl bg-pink-50 p-3">
                {rxPreview ? <img src={rxPreview} alt="Your prescription" className="w-14 h-14 rounded-lg object-cover" /> : <FileText className="w-8 h-8 text-pink-500" />}
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-800">Prescription photo attached</p>
                  <p className="text-xs text-gray-500">Only {pharmacy.name} can open it.</p>
                </div>
              </div>
            )}
            <div className="space-y-1 mb-3">
              {Object.entries(cart).map(([id, qty]) => (
                <div key={id} className="flex justify-between gap-3 text-sm">
                  <span className="text-gray-700">{byId.get(id)?.name || id}</span>
                  <span className="text-gray-600 font-medium whitespace-nowrap">× {qty}</span>
                </div>
              ))}
              {!Object.keys(cart).length && rxFile && <p className="text-sm text-gray-600">The pharmacist will read your prescription and list the medicines with prices.</p>}
            </div>
            <label className="text-xs text-gray-500">Anything else the pharmacy should know? (optional)</label>
            <Input value={extraNote} onChange={(e) => setExtraNote(e.target.value)} maxLength={200}
              placeholder="e.g. a medicine that is not in the list" className="h-11 rounded-xl mt-1" />
            <p className="text-xs text-gray-400 mt-2">Please do not write your full address or ID numbers here.</p>
            {cartHasRx && !rxFile && (recentRx === false ? (
              <p className="mt-2 text-xs text-red-600">
                Your request has prescription-only medicines and you have no MediTrust prescription from the last 30 days. Go back and add a photo of your prescription, or{' '}
                <Link to={createPageUrl('FindDoctors')} className="underline font-medium">book a doctor</Link> first.
              </p>
            ) : (
              <p className="mt-2 text-xs text-emerald-700">Your latest MediTrust prescription will be attached for the prescription medicines.</p>
            ))}
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 flex gap-2">
            <FileText className="w-4 h-4 text-amber-600 mt-0.5 flex-shrink-0" />
            <p className="text-xs text-amber-800"><strong>Remember:</strong> bring your original paper prescription when you collect. The pharmacist may ask to see it before giving prescription medicines.</p>
          </div>

          {submitError && <p role="alert" className="text-sm text-red-600 text-center">{submitError}</p>}
          <Button onClick={handleSubmit} disabled={!selectedDate || !selectedTimeSlot || submitting || rxBlocked}
            className="w-full h-12 bg-gradient-to-r from-pink-500 to-rose-500 rounded-xl font-semibold">
            {submitting ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Send request'}
          </Button>
        </div>
      </div>
    );
  }

  const renderMed = (item) => (
    <motion.div key={item.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
      className="bg-white rounded-2xl p-4 shadow-sm border border-gray-100">
      <div className="flex items-start gap-3">
        <div className="w-12 h-12 rounded-xl bg-pink-100 flex items-center justify-center flex-shrink-0">
          <Pill className="w-6 h-6 text-pink-600" />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-gray-800 text-sm">{item.name}</h3>
          <p className="text-xs text-gray-500">
            {[item.strength, item.form].filter(Boolean).join(' · ')}
            {item.generic_name && item.generic_name.toLowerCase() !== (item.name || '').toLowerCase()
              ? `${item.strength || item.form ? ' · ' : ''}${item.generic_name}` : ''}
          </p>
          {item.rx_only && <Badge className="bg-amber-100 text-amber-700 text-[10px] mt-1.5">Prescription needed</Badge>}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-end">
        {cart[item.id] ? (
          <div className="flex items-center gap-3">
            <button onClick={() => removeFromCart(item.id)} className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center" aria-label="Less"><Minus className="w-4 h-4 text-gray-600" /></button>
            <span className="font-semibold w-6 text-center">{cart[item.id]}</span>
            <button onClick={() => addToCart(item.id)} className="w-8 h-8 bg-pink-500 rounded-lg flex items-center justify-center" aria-label="More"><Plus className="w-4 h-4 text-white" /></button>
          </div>
        ) : (
          <Button onClick={() => addToCart(item.id)} size="sm" className="bg-gradient-to-r from-pink-500 to-rose-500 rounded-xl"><Plus className="w-4 h-4 mr-1" /> Add</Button>
        )}
      </div>
    </motion.div>
  );

  const searching = searchQuery.trim().length >= 2;
  const activeCategory = categories.find((c) => c.id === openCategory);

  // ── Main: photo + categories + search + cart ──
  return (
    <div className="min-h-screen bg-gradient-to-b from-pink-50 via-white to-rose-50 pb-28">
      <div className="bg-gradient-to-r from-pink-500 via-rose-500 to-red-500 pt-12 pb-6 px-4 rounded-b-3xl sticky top-0 z-10">
        <div className="max-w-md mx-auto">
          <div className="flex items-center gap-4 mb-4">
            <Link to={createPageUrl('Pharmacies')} className="p-2 -ml-2" aria-label="Back"><ArrowLeft className="w-6 h-6 text-white" /></Link>
            <h1 className="text-xl font-bold text-white flex-1">Request Medicines</h1>
          </div>
          <div className="bg-white rounded-xl p-3 mb-3 flex items-center gap-2">
            <Store className="w-5 h-5 text-pink-500 flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="font-medium text-gray-800 text-sm truncate">{pharmacy?.name}</p>
              <p className="text-xs text-gray-400 truncate">{pharmacy?.address}</p>
            </div>
            <Badge className="bg-emerald-100 text-emerald-700 text-[10px] flex-shrink-0"><ShieldCheck className="w-3 h-3 mr-1" /> Verified</Badge>
          </div>
          <div className="relative">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); if (e.target.value) setOpenCategory(null); }}
              placeholder="Search a medicine name (e.g. Paracetamol)"
              className="h-11 rounded-xl bg-white border-0 shadow pl-9"
            />
          </div>
          {(searching || openCategory) && (
            <div className="flex gap-2 mt-3 overflow-x-auto pb-1">
              {[["all", "All"], ["otc", "No prescription needed"], ["rx", "Prescription needed"]].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setRxFilter(id)}
                  className={`whitespace-nowrap px-3 py-1.5 rounded-full text-xs font-medium border ${rxFilter === id ? "bg-white text-pink-600 border-white" : "bg-white/20 text-white border-white/40"}`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="px-4 py-4 max-w-md mx-auto space-y-4">
        {/* Prescription photo: the easiest way for anyone who cannot spell medicine names */}
        <div className="rounded-2xl border-2 border-dashed border-pink-300 bg-white p-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-pink-100 flex items-center justify-center flex-shrink-0"><Camera className="w-6 h-6 text-pink-600" /></div>
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-gray-800 text-sm">Have a doctor's prescription?</p>
              <p className="text-sm text-gray-700">మీ దగ్గర డాక్టర్ ప్రిస్క్రిప్షన్ ఉందా? ఫోటో పంపండి.</p>
              <p className="text-xs text-gray-500 mt-1">Send a photo. The pharmacist reads it and replies with the prices. It is not read by a computer, and only {pharmacy?.name} can open it.</p>
            </div>
          </div>
          {rxFile ? (
            <div className="mt-3 flex items-center gap-3 rounded-xl bg-pink-50 p-3">
              {rxPreview ? <img src={rxPreview} alt="Your prescription" className="w-14 h-14 rounded-lg object-cover" /> : <FileText className="w-8 h-8 text-pink-500" />}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-800 truncate">{rxFile.name}</p>
                <p className="text-xs text-emerald-700">Ready to send</p>
              </div>
              <button type="button" onClick={clearPhoto} aria-label="Remove photo" className="p-2 text-gray-400"><X className="w-5 h-5" /></button>
            </div>
          ) : (
            <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 px-4 py-3 text-sm font-semibold text-white">
              <Camera className="w-4 h-4" /> Take or choose a photo
              <input type="file" accept="image/*,application/pdf" onChange={pickPhoto} className="sr-only" />
            </label>
          )}
          {rxError && <p role="alert" className="mt-2 text-xs text-red-600">{rxError}</p>}
          <p className="mt-3 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
            <strong>Bring the original paper prescription</strong> when you collect your medicines. The pharmacist may ask to see it.
          </p>
        </div>

        <div className="bg-pink-50 border border-pink-200 rounded-xl p-3 flex items-start gap-2">
          <Package className="w-4 h-4 text-pink-600 mt-0.5 flex-shrink-0" />
          <p className="text-xs text-pink-700"><strong>Pickup only.</strong> Add medicines or send a prescription photo. The pharmacy checks its stock and sends its prices. You accept or decline. Pay at the pharmacy when you collect.</p>
        </div>

        {inventoryError ? (
          <DataError message={inventoryError} onRetry={loadPharmacy} />
        ) : searching ? (
          results.length === 0 ? (
            <div className="text-center py-10">
              <Pill className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-500 text-sm">No medicine matches "{searchQuery}"</p>
              <p className="text-xs text-gray-400 mt-1">Check the spelling, send a prescription photo, or write it in the note on the next step.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {results.map((item) => renderMed(item))}
              {results.length === MAX_RESULTS && <p className="text-xs text-gray-400 text-center">Showing the first {MAX_RESULTS}. Type more letters to narrow it down.</p>}
            </div>
          )
        ) : activeCategory ? (
          <div className="space-y-3">
            <button type="button" onClick={() => setOpenCategory(null)} className="inline-flex items-center gap-1 text-sm text-pink-600 font-medium">
              <ArrowLeft className="w-4 h-4" /> All categories
            </button>
            <div>
              <h2 className="font-bold text-gray-800">{activeCategory.te}</h2>
              <p className="text-xs text-gray-500">{activeCategory.en}</p>
            </div>
            {activeCategory.items
              .filter((m) => (rxFilter === 'otc' ? !m.rx_only : rxFilter === 'rx' ? m.rx_only : true))
              .map((item) => renderMed(item))}
          </div>
        ) : (
          <div>
            <h2 className="font-bold text-gray-800">Browse by type <span className="font-normal text-gray-500">/ రకం ప్రకారం చూడండి</span></h2>
            <div className="mt-3 grid grid-cols-2 gap-3">
              {categories.map((c) => (
                <button key={c.id} type="button" onClick={() => setOpenCategory(c.id)}
                  className="rounded-2xl border border-gray-100 bg-white p-4 text-left shadow-sm active:bg-pink-50">
                  <p className="font-semibold text-gray-800 text-sm leading-snug">{c.te}</p>
                  <p className="mt-0.5 text-xs text-gray-500 leading-snug">{c.en}</p>
                  <p className="mt-2 flex items-center justify-between text-[11px] text-pink-600">{c.items.length} {c.items.length === 1 ? 'item' : 'items'} <ChevronRight className="w-3.5 h-3.5" /></p>
                </button>
              ))}
            </div>
            <p className="mt-4 text-xs text-gray-500 leading-relaxed">
              This list only helps you find a medicine by name. It is not advice on what to take. If you are not sure, ask your doctor or pharmacist.
              <br />ఏ మందు వాడాలో తెలియకపోతే మీ డాక్టర్ లేదా ఫార్మసిస్ట్‌ను అడగండి.
            </p>
          </div>
        )}
      </div>

      {hasAnything && (
        <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-100 p-4 shadow-lg" style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}>
          <div className="max-w-md mx-auto flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm text-gray-500 flex items-center gap-1">
                <ShoppingCart className="w-4 h-4" />
                {Object.keys(cart).length > 0 ? `${Object.keys(cart).length} ${Object.keys(cart).length === 1 ? 'medicine' : 'medicines'}` : 'Prescription photo'}
                {rxFile && Object.keys(cart).length > 0 ? ' + photo' : ''}
              </p>
              <p className="text-xs text-gray-400">The pharmacy will send prices</p>
            </div>
            <Button onClick={() => setShowCheckout(true)} className="h-12 px-6 bg-gradient-to-r from-pink-500 to-rose-500 rounded-xl font-semibold whitespace-nowrap">
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function OrderMedicines() {
  return (
    <LanguageProvider>
      <OrderMedicinesContent />
    </LanguageProvider>
  );
}
