// Decides which screen a tapped notification opens, for the signed-in person's role.
// The link saved with the notification is used when this role may open it. If it is missing or belongs to another
// role's screen (a pharmacy must never be sent to the patient's order page: the app would bounce it to Home),
// the screen is worked out from the notification type and wording.

const ALLOWED = {
  patient: ['PatientReservations', 'PatientAppointments', 'PatientPrescriptions', 'HealthTracker', 'FindDoctors', 'Pharmacies'],
  doctor: ['DoctorAppointments', 'DoctorDashboard', 'DoctorProfile', 'DoctorQueueSettings', 'SubscriptionPlans', 'WritePrescription'],
  pharmacy: ['PharmacyOrders', 'PharmacyDashboard', 'PharmacyInventory', 'SubscriptionPlans'],
  admin: ['AdminDashboard'],
};

export const ROLE_HOME = {
  patient: 'PatientDashboard',
  doctor: 'DoctorDashboard',
  pharmacy: 'PharmacyDashboard',
  admin: 'AdminDashboard',
};

const pageOf = (link) => String(link || '').replace(/^\//, '').split(/[?#]/)[0];

export function notificationTarget(n, role) {
  const allowed = ALLOWED[role] || [];
  const link = typeof n?.link === 'string' && n.link.startsWith('/') ? n.link : '';
  if (link && allowed.includes(pageOf(link))) return link;

  const text = `${n?.title || ''} ${n?.message || ''}`.toLowerCase();
  const type = n?.type || '';
  const about = {
    medicine: type === 'order' || type === 'order_ready' || /\b(medicine|medicines|pharmacy|prices|pickup|reservation|order)\b/.test(text),
    visit: type === 'appointment' || type === 'booking_confirmed' || /\b(appointment|booking|token|visit)\b/.test(text),
    rx: type === 'prescription_ready' || /\bprescription\b/.test(text),
    plan: /\b(plan|trial|subscription|payment)\b/.test(text),
  };

  if (role === 'patient') {
    if (about.medicine) return '/PatientReservations';
    if (about.visit) return '/PatientAppointments';
    if (about.rx) return '/PatientPrescriptions';
  } else if (role === 'doctor') {
    if (about.plan) return '/SubscriptionPlans';
    if (about.visit) return '/DoctorAppointments';
  } else if (role === 'pharmacy') {
    if (about.plan) return '/SubscriptionPlans';
    if (about.medicine) return '/PharmacyOrders';
  } else if (role === 'admin') {
    return '/AdminDashboard';
  }
  return null; // stay on the notifications list
}
