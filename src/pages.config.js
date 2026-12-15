/**
 * pages.config.js - Page routing configuration
 *
 * Every page except the two first-screen pages (Welcome, SignIn) is loaded only when someone opens it
 * (React.lazy). This keeps the first download small, so the app opens much faster on a phone.
 * To add a page: create it in ./pages/ and add one line in each of the two lists below.
 * mainPage must match a key in PAGES exactly.
 */
import { lazy } from 'react';
import Welcome from './pages/Welcome';
import SignIn from './pages/SignIn';
import __Layout from './Layout.jsx';

const BookAppointment = lazy(() => import('./pages/BookAppointment'));
const ChatAssistant = lazy(() => import('./pages/ChatAssistant'));
const DoctorAnalytics = lazy(() => import('./pages/DoctorAnalytics'));
const DoctorAppointments = lazy(() => import('./pages/DoctorAppointments'));
const DoctorDashboard = lazy(() => import('./pages/DoctorDashboard'));
const DoctorProfile = lazy(() => import('./pages/DoctorProfile'));
const FindDoctors = lazy(() => import('./pages/FindDoctors'));
const OrderMedicines = lazy(() => import('./pages/OrderMedicines'));
const PatientAppointments = lazy(() => import('./pages/PatientAppointments'));
const PatientDashboard = lazy(() => import('./pages/PatientDashboard'));
const PatientPrescriptions = lazy(() => import('./pages/PatientPrescriptions'));
const PatientReservations = lazy(() => import('./pages/PatientReservations'));
const Pharmacies = lazy(() => import('./pages/Pharmacies'));
const PharmacyDashboard = lazy(() => import('./pages/PharmacyDashboard'));
const PharmacyInventory = lazy(() => import('./pages/PharmacyInventory'));
const PharmacyOrders = lazy(() => import('./pages/PharmacyOrders'));
const SetLocation = lazy(() => import('./pages/SetLocation'));
const SubscriptionPlans = lazy(() => import('./pages/SubscriptionPlans'));
const SymptomChecker = lazy(() => import('./pages/SymptomChecker'));
const VerifyMedicine = lazy(() => import('./pages/VerifyMedicine'));
const WritePrescription = lazy(() => import('./pages/WritePrescription'));
const HealthTracker = lazy(() => import('./pages/HealthTracker'));
const DoctorQueueSettings = lazy(() => import('./pages/DoctorQueueSettings'));
const AdBoosters = lazy(() => import('./pages/AdBoosters'));
const UnifiedPricing = lazy(() => import('./pages/UnifiedPricing'));
const Onboarding = lazy(() => import('./pages/Onboarding'));

export const PAGES = {
    "BookAppointment": BookAppointment,
    "ChatAssistant": ChatAssistant,
    "DoctorAnalytics": DoctorAnalytics,
    "DoctorAppointments": DoctorAppointments,
    "DoctorDashboard": DoctorDashboard,
    "DoctorProfile": DoctorProfile,
    "FindDoctors": FindDoctors,
    "OrderMedicines": OrderMedicines,
    "PatientAppointments": PatientAppointments,
    "PatientDashboard": PatientDashboard,
    "PatientPrescriptions": PatientPrescriptions,
    "PatientReservations": PatientReservations,
    "Pharmacies": Pharmacies,
    "PharmacyDashboard": PharmacyDashboard,
    "PharmacyInventory": PharmacyInventory,
    "PharmacyOrders": PharmacyOrders,
    "SetLocation": SetLocation,
    "SignIn": SignIn,
    "SubscriptionPlans": SubscriptionPlans,
    "SymptomChecker": SymptomChecker,
    "VerifyMedicine": VerifyMedicine,
    "Welcome": Welcome,
    "WritePrescription": WritePrescription,
    "HealthTracker": HealthTracker,
    "DoctorQueueSettings": DoctorQueueSettings,
    "AdBoosters": AdBoosters,
    "UnifiedPricing": UnifiedPricing,
    "Onboarding": Onboarding,
}

export const pagesConfig = {
    mainPage: "Welcome",
    Pages: PAGES,
    Layout: __Layout,
};
