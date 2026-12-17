import React, { useEffect } from 'react';
import { HashRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { runAutoTranslatePass } from './utils/autoTranslate';
import Navbar from './components/Navbar';
import OfflineBanner from './components/OfflineBanner';

import WelcomeScreen from './screens/WelcomeScreen';
import AuthScreen from './screens/AuthScreen';
import HomeScreen from './screens/HomeScreen';
import AddProductWizard from './screens/AddProductWizard';
import MyShopScreen from './screens/MyShopScreen';
import PublicShopScreen from './screens/PublicShopScreen';
import ImpactScreen from './screens/ImpactScreen';
import ExploreShopsScreen from './screens/ExploreShopsScreen';
import InquiriesScreen from './screens/InquiriesScreen';
import FeedbackFormScreen from './screens/FeedbackFormScreen';
import FeedbacksScreen from './screens/FeedbacksScreen';

function ProtectedRoute({ children, allowGovernment = false }) {
  const { user, isGovernment, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-amber-50">
        <div className="w-12 h-12 rounded-full border-4 border-saffron-500 border-t-transparent animate-spin" />
      </div>
    );
  }
  if (!user) return <Navigate to="/auth" replace />;
  if (isGovernment && !allowGovernment) return <Navigate to="/feedbacks" replace />;
  return children;
}

function AppContent() {
  const location = useLocation();
  const { stopAllAudio, lang } = useLanguage();
  const { isGovernment } = useAuth();
  const isBuyerStorefront = location.pathname.startsWith('/shop') || location.pathname.startsWith('/feedback/');

  useEffect(() => {
    stopAllAudio();
    window.scrollTo(0, 0);
  }, [location.pathname, stopAllAudio]);

  useEffect(() => {
    const disabled = Boolean(isGovernment);
    let timer = null;
    const triggerPass = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => runAutoTranslatePass(lang, disabled), 60);
    };
    runAutoTranslatePass(lang, disabled);
    if (disabled) return () => { if (timer) clearTimeout(timer); };

    const observer = new MutationObserver(triggerPass);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => {
      if (timer) clearTimeout(timer);
      observer.disconnect();
    };
  }, [lang, location.pathname, isGovernment]);

  return (
    <div className="min-h-screen bg-amber-50 flex flex-col font-sans">
      {!isBuyerStorefront && <Navbar />}
      <OfflineBanner />
      <main className="flex-1 overflow-x-hidden">
        <div
          key={location.pathname}
          className="bg-amber-50 min-h-full animate-page-slide-rtl"
        >
          <Routes>
            <Route path="/" element={<WelcomeScreen />} />
            <Route path="/auth" element={<AuthScreen />} />
            <Route
              path="/home"
              element={
                <ProtectedRoute>
                  <HomeScreen />
                </ProtectedRoute>
              }
            />
            <Route
              path="/add-product"
              element={
                <ProtectedRoute>
                  <AddProductWizard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/my-shop"
              element={
                <ProtectedRoute>
                  <MyShopScreen />
                </ProtectedRoute>
              }
            />
            {/* Public Shop route: accessible without login */}
            <Route path="/shop/:shopId" element={<PublicShopScreen />} />
            {/* Public Marketplace / Explore All Shops: accessible without login */}
            <Route path="/explore" element={<ExploreShopsScreen />} />
            <Route
              path="/impact"
              element={
                <ProtectedRoute>
                  <ImpactScreen />
                </ProtectedRoute>
              }
            />
            {/* Public Buyer Feedback Form: accessible without login */}
            <Route path="/feedback/:shopId" element={<FeedbackFormScreen />} />
            <Route
              path="/feedbacks"
              element={
                <ProtectedRoute allowGovernment>
                  <FeedbacksScreen />
                </ProtectedRoute>
              }
            />
            <Route
              path="/inquiries"
              element={
                <ProtectedRoute>
                  <InquiriesScreen />
                </ProtectedRoute>
              }
            />
            {/* Fallback route */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </main>
    </div>
  );
}

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error('Kaarigar App Error:', error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-amber-50 flex flex-col items-center justify-center p-6 text-center">
          <div className="w-16 h-16 rounded-2xl bg-saffron-600 text-white flex items-center justify-center text-3xl mb-4 shadow-sm">
            🪔
          </div>
          <h2 className="text-xl font-black text-indigo-950 mb-2">
            Kaarigar - कारीगर
          </h2>
          <p className="text-sm text-slate-600 mb-6 max-w-sm">
            {this.state.error?.message || 'Display updated. Tap below to reload your shop.'}
          </p>
          <button
            onClick={() => {
              if ('serviceWorker' in navigator) {
                navigator.serviceWorker.getRegistrations().then((regs) => {
                  for (let reg of regs) reg.unregister();
                });
              }
              window.location.reload();
            }}
            className="px-6 py-3 bg-saffron-600 hover:bg-saffron-700 text-white font-bold rounded-2xl shadow-lg active:scale-95 transition-all"
          >
            Refresh Shop
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <LanguageProvider>
        <AuthProvider>
          <HashRouter>
            <AppContent />
          </HashRouter>
        </AuthProvider>
      </LanguageProvider>
    </ErrorBoundary>
  );
}
