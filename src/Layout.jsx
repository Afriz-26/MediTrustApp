import React from 'react';
import PlanBanner from '@/components/common/PlanBanner';

export default function Layout({ children, currentPageName }) {
  // Pages that should not have any layout wrapper
  const noLayoutPages = ['Welcome', 'SignIn', 'PatientDashboard', 'DoctorDashboard', 'PharmacyDashboard'];
  // Doctors and pharmacies see their plan / free-trial status at the top of their dashboard.
  const providerDashboards = ['DoctorDashboard', 'PharmacyDashboard'];

  if (noLayoutPages.includes(currentPageName)) {
    return (
      <>
        {providerDashboards.includes(currentPageName) && <PlanBanner />}
        {children}
      </>
    );
  }

  return (
    <div className="min-h-screen bg-background dark:bg-zinc-950">
      {children}
    </div>
  );
}
