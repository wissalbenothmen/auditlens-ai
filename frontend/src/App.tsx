import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './hooks/useAuth';
import { Layout } from './components/Layout';
import { Spinner } from './components/ui/Spinner';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { LoginPage } from './pages/LoginPage';

// Lazy-load every protected page so the login bundle stays slim.
const DashboardPage       = lazy(() => import('./pages/DashboardPage').then(m => ({ default: m.DashboardPage })));
const JournalEntriesPage  = lazy(() => import('./pages/JournalEntriesPage').then(m => ({ default: m.JournalEntriesPage })));
const SamplingPage        = lazy(() => import('./pages/SamplingPage').then(m => ({ default: m.SamplingPage })));
const WorkpapersPage      = lazy(() => import('./pages/WorkpapersPage').then(m => ({ default: m.WorkpapersPage })));
const FraudPage           = lazy(() => import('./pages/FraudPage').then(m => ({ default: m.FraudPage })));
const InterviewsPage      = lazy(() => import('./pages/InterviewsPage').then(m => ({ default: m.InterviewsPage })));
const ReconciliationPage  = lazy(() => import('./pages/ReconciliationPage').then(m => ({ default: m.ReconciliationPage })));
const AuditTrailPage      = lazy(() => import('./pages/AuditTrailPage').then(m => ({ default: m.AuditTrailPage })));

function PageFallback() {
  return (
    <div className="flex items-center justify-center h-[60vh]">
      <Spinner size="lg" />
    </div>
  );
}

function NotFoundPage() {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center p-8 text-center">
      <p className="text-6xl font-extrabold text-slate-200 mb-2">404</p>
      <h1 className="text-2xl font-bold text-slate-900 mb-2">Page not found</h1>
      <p className="text-sm text-slate-500 mb-6 max-w-sm">
        The route you requested doesn't exist. Use the sidebar to navigate or return to the dashboard.
      </p>
      <a href="/" className="px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold text-sm hover:bg-blue-700 transition-colors">
        Back to dashboard
      </a>
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading, token } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }
  if (!user && !token) {
    return <Navigate to="/login" replace />;
  }
  return (
    <Layout>
      <ErrorBoundary>
        <Suspense fallback={<PageFallback />}>{children}</Suspense>
      </ErrorBoundary>
    </Layout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/"                 element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
          <Route path="/journal-entries"  element={<ProtectedRoute><JournalEntriesPage /></ProtectedRoute>} />
          <Route path="/sampling"         element={<ProtectedRoute><SamplingPage /></ProtectedRoute>} />
          <Route path="/workpapers"       element={<ProtectedRoute><WorkpapersPage /></ProtectedRoute>} />
          <Route path="/fraud"            element={<ProtectedRoute><FraudPage /></ProtectedRoute>} />
          <Route path="/interviews"       element={<ProtectedRoute><InterviewsPage /></ProtectedRoute>} />
          <Route path="/reconciliation"   element={<ProtectedRoute><ReconciliationPage /></ProtectedRoute>} />
          <Route path="/audit-trail"      element={<ProtectedRoute><AuditTrailPage /></ProtectedRoute>} />
          <Route path="/404"              element={<ProtectedRoute><NotFoundPage /></ProtectedRoute>} />
          <Route path="*"                 element={<Navigate to="/404" replace />} />
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
