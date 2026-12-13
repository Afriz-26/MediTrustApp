import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';

// When Android closes the app in the background (it does this to save memory) and the person opens it again from
// "recent apps", a web app starts from the beginning. This remembers the last screen and takes a signed-in person
// back to it if they return within a few hours.
const KEY = 'meditrust_last_page';
const MAX_AGE_MS = 3 * 60 * 60 * 1000; // 3 hours
const SKIP = ['/', '/Welcome', '/SignIn', '/ResetPassword', '/Onboarding', '/oauth/consent'];

// The address the app was opened with, read once before any redirect happens.
const LAUNCH_PATH = typeof window !== 'undefined' ? window.location.pathname : '/';

export default function ResumeLastPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isAuthenticated, isLoadingAuth } = useAuth();
  const tried = useRef(false);

  // Remember where the person is now.
  useEffect(() => {
    if (!isAuthenticated || !user?.role) return;
    const path = location.pathname;
    if (SKIP.includes(path)) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ path: path + location.search, role: user.role, at: Date.now() }));
    } catch (_) { /* storage full or blocked: ignore */ }
  }, [location.pathname, location.search, isAuthenticated, user?.role]);

  // Forget the last screen when the person signs out.
  useEffect(() => {
    const forget = () => { try { localStorage.removeItem(KEY); } catch (_) { /* ignore */ } };
    window.addEventListener('meditrust-signed-out', forget);
    return () => window.removeEventListener('meditrust-signed-out', forget);
  }, []);

  // On a fresh start at the front door, go back to the last screen.
  useEffect(() => {
    if (tried.current || isLoadingAuth || !isAuthenticated || !user?.role) return;
    tried.current = true;
    if (LAUNCH_PATH !== '/') return; // opened on a specific page already (a link, or the browser restored it)
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!saved || saved.role !== user.role) return;
      if (Date.now() - saved.at > MAX_AGE_MS) return;
      if (typeof saved.path !== 'string' || !saved.path.startsWith('/') || SKIP.includes(saved.path)) return;
      navigate(saved.path, { replace: true });
    } catch (_) { /* ignore */ }
  }, [isLoadingAuth, isAuthenticated, user?.role, navigate]);

  return null;
}
