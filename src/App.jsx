import { lazy, Suspense } from 'react'
import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import NavigationTracker from '@/lib/NavigationTracker'
import NotificationListener from '@/components/common/NotificationListener'
import ResumeLastPage from '@/components/common/ResumeLastPage'
import UpdateChecker from '@/components/common/UpdateChecker'
import InstallPrompt from '@/components/common/InstallPrompt'
import { ThemeProvider } from 'next-themes'
import { useAndroidBack } from '@/hooks/useAndroidBack'
import { motion, AnimatePresence } from 'framer-motion'
import { pagesConfig } from './pages.config'
import { BrowserRouter as Router, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import features from '@/config/features';

// Everything except the first screens is downloaded only when opened, so the app starts faster.
const OAuthConsent = lazy(() => import('@/pages/OAuthConsent'));
const Checkout = lazy(() => import('./pages/Checkout'));
const HealthTrackerPremium = lazy(() => import('./pages/HealthTrackerPremium'));
const BuilderPanel = lazy(() => import('./pages/BuilderPanel'));
const Notifications = lazy(() => import('./pages/Notifications'));
const About = lazy(() => import('./pages/About'));
const Contact = lazy(() => import('./pages/Contact'));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const PrivacyPolicy = lazy(() => import('./pages/PrivacyPolicy'));
const TermsConditions = lazy(() => import('./pages/TermsConditions'));
const MedicalDisclaimer = lazy(() => import('./pages/MedicalDisclaimer'));
const RefundPolicy = lazy(() => import('./pages/RefundPolicy'));
const ProviderTerms = lazy(() => import('./pages/ProviderTerms'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const AccountSettings = lazy(() => import('./pages/AccountSettings'));

const PageSpinner = () => (
  <div className="fixed inset-0 flex items-center justify-center bg-white" role="status" aria-label="Loading">
    <div className="w-8 h-8 border-4 border-slate-200 border-t-blue-600 rounded-full animate-spin"></div>
  </div>
);

const { Pages, Layout, mainPage } = pagesConfig;
const mainPageKey = mainPage ?? Object.keys(Pages)[0];
const MainPage = mainPageKey ? Pages[mainPageKey] : <></>;

const LayoutWrapper = ({ children, currentPageName }) => Layout ?
  <Layout currentPageName={currentPageName}>{children}</Layout>
  : <>{children}</>;

const routeFeatureFlags = {
  UnifiedPricing: ['providerPlans', 'adBoosters'],
  SubscriptionPlans: ['providerPlans'],
  AdBoosters: ['adBoosters'],
  Checkout: ['onlinePayments'],
  HealthTrackerPremium: ['premiumHealth'],
  // v1 scope: these patient-side pages are switched off (see src/config/features.js)
  ChatAssistant: ['aiAssistant'],
  SymptomChecker: ['symptomChecker'],
  VerifyMedicine: ['medicineChecker'],
  HealthTracker: ['healthTracker'],
  OrderMedicines: ['pharmacy'],
  Pharmacies: ['pharmacy'],
  PatientReservations: ['pharmacy'],
};

const roleHomePages = {
  patient: 'PatientDashboard',
  doctor: 'DoctorDashboard',
  pharmacy: 'PharmacyDashboard',
  admin: 'AdminDashboard',
};

const pageRoles = {
  BookAppointment: ['patient'],
  ChatAssistant: ['patient'],
  DoctorAnalytics: ['doctor'],
  DoctorAppointments: ['doctor'],
  DoctorDashboard: ['doctor'],
  DoctorProfile: ['doctor'],
  DoctorQueueSettings: ['doctor'],
  FindDoctors: ['patient'],
  OrderMedicines: ['patient'],
  PatientAppointments: ['patient'],
  PatientDashboard: ['patient'],
  PatientPrescriptions: ['patient'],
  PatientReservations: ['patient'],
  Pharmacies: ['patient'],
  PharmacyDashboard: ['pharmacy'],
  PharmacyInventory: ['pharmacy'],
  PharmacyOrders: ['pharmacy'],
  SymptomChecker: ['patient'],
  VerifyMedicine: ['patient'],
  WritePrescription: ['doctor'],
  AdminDashboard: ['admin'],
  BuilderPanel: ['admin'],
  AdBoosters: ['doctor', 'pharmacy'],
  Checkout: ['patient'],
  HealthTracker: ['patient'],
  HealthTrackerPremium: ['patient'],
  SubscriptionPlans: ['doctor', 'pharmacy'],
  UnifiedPricing: ['doctor', 'pharmacy'],
};

const authenticatedPages = ['Notifications', 'Onboarding'];

const GuardedPage = ({ pageName, Page }) => {
  const { user, isAuthenticated } = useAuth();
  const homePage = roleHomePages[user?.role];
  const allowedRoles = pageRoles[pageName];

  if ((pageName === 'Welcome' || pageName === 'SignIn') && homePage) {
    return <Navigate to={`/${homePage}`} replace />;
  }

  if ((allowedRoles || authenticatedPages.includes(pageName)) && !isAuthenticated) {
    return <Navigate to="/Welcome" replace />;
  }

  if (allowedRoles && (!homePage || !allowedRoles.includes(user?.role))) {
    return <Navigate to={homePage ? `/${homePage}` : '/Welcome'} replace />;
  }

  const disabledFlags = routeFeatureFlags[pageName]?.filter((flag) => !features[flag]) || [];
  if (disabledFlags.length > 0) {
    return <Navigate to={homePage ? `/${homePage}` : '/Welcome'} replace />;
  }

  return <Page />;
};

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError } = useAuth();
  useAndroidBack();

  // MCP OAuth consent page handles its own auth (redirects to login when signed
  // out, preserving the ctx handle). It MUST bypass the app's auth guard below,
  // which would otherwise strip the ctx context before the page can preserve it.
  const location = useLocation();
  if (location.pathname === '/oauth/consent') {
    return <Suspense fallback={<PageSpinner />}><OAuthConsent /></Suspense>;
  }

  // Show loading spinner while checking app public settings or auth
  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  // Handle authentication errors
  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    }
  }

  // Render the main app
  return (
    <AnimatePresence mode="wait">
    <motion.div
      key={location.pathname}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2 }}
    >
    <Suspense fallback={<PageSpinner />}>
    <Routes location={location}>
      <Route path="/" element={
        <LayoutWrapper currentPageName={mainPageKey}>
          <GuardedPage pageName={mainPageKey} Page={MainPage} />
        </LayoutWrapper>
      } />
      {Object.entries(Pages).map(([path, Page]) => (
        <Route
          key={path}
          path={`/${path}`}
          element={
            <LayoutWrapper currentPageName={path}>
              <GuardedPage pageName={path} Page={Page} />
            </LayoutWrapper>
          }
        />
      ))}
      <Route path="Checkout" element={<LayoutWrapper currentPageName="Checkout"><GuardedPage pageName="Checkout" Page={Checkout} /></LayoutWrapper>} />
      <Route path="HealthTrackerPremium" element={<LayoutWrapper currentPageName="HealthTrackerPremium"><GuardedPage pageName="HealthTrackerPremium" Page={HealthTrackerPremium} /></LayoutWrapper>} />
      <Route path="BuilderPanel" element={<LayoutWrapper currentPageName="BuilderPanel"><GuardedPage pageName="BuilderPanel" Page={BuilderPanel} /></LayoutWrapper>} />
      <Route path="Notifications" element={<LayoutWrapper currentPageName="Notifications"><GuardedPage pageName="Notifications" Page={Notifications} /></LayoutWrapper>} />
      <Route path="About" element={<LayoutWrapper currentPageName="About"><About /></LayoutWrapper>} />
      <Route path="Contact" element={<LayoutWrapper currentPageName="Contact"><Contact /></LayoutWrapper>} />
      <Route path="AdminDashboard" element={<LayoutWrapper currentPageName="AdminDashboard"><GuardedPage pageName="AdminDashboard" Page={AdminDashboard} /></LayoutWrapper>} />
      <Route path="PrivacyPolicy" element={<LayoutWrapper currentPageName="PrivacyPolicy"><PrivacyPolicy /></LayoutWrapper>} />
      <Route path="TermsConditions" element={<LayoutWrapper currentPageName="TermsConditions"><TermsConditions /></LayoutWrapper>} />
      <Route path="MedicalDisclaimer" element={<LayoutWrapper currentPageName="MedicalDisclaimer"><MedicalDisclaimer /></LayoutWrapper>} />
      <Route path="RefundPolicy" element={<LayoutWrapper currentPageName="RefundPolicy"><RefundPolicy /></LayoutWrapper>} />
      <Route path="ProviderTerms" element={<LayoutWrapper currentPageName="ProviderTerms"><ProviderTerms /></LayoutWrapper>} />
      <Route path="ResetPassword" element={<LayoutWrapper currentPageName="ResetPassword"><ResetPassword /></LayoutWrapper>} />
      <Route path="AccountSettings" element={<LayoutWrapper currentPageName="AccountSettings"><AccountSettings /></LayoutWrapper>} />
      <Route path="*" element={<PageNotFound />} />
    </Routes>
    </Suspense>
    </motion.div>
    </AnimatePresence>
  );
};

function App() {

  return (
    <AuthProvider>
      {/* Light colours only, on purpose. next-themes used to follow the phone's dark mode: it switched on the app's unfinished dark
          colours (black page, dark nav, dark text boxes). forcedTheme="light" keeps the app light on every phone. */}
      <ThemeProvider attribute="class" defaultTheme="light" forcedTheme="light" enableSystem={false} enableColorScheme={false}>
        <QueryClientProvider client={queryClientInstance}>
          <Router>
            <NavigationTracker />
            <ResumeLastPage />
            <UpdateChecker />
            <NotificationListener />
            <InstallPrompt />
            <AuthenticatedApp />
          </Router>
          <Toaster />
        </QueryClientProvider>
      </ThemeProvider>
    </AuthProvider>
  )
}

export default App