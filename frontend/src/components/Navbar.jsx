import React, { useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { LANGUAGES } from '../i18n';
import { Volume2, Globe, LogOut, Store } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

export default function Navbar() {
  const { lang, setLang, t, speak } = useLanguage();
  const { user, isGovernment, logout } = useAuth();
  const [showLangMenu, setShowLangMenu] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  // Completely isolate public storefronts: do not render artisan admin navbar on public shop URLs
  if (location.pathname.startsWith('/shop') || location.pathname.startsWith('/feedback/')) {
    return null;
  }

  const currentLangObj = LANGUAGES.find((l) => l.code === lang) || LANGUAGES[0];

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-amber-200 shadow-sm px-2.5 sm:px-4 py-2.5 sm:py-3">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-1.5 sm:gap-3">
        {/* Brand logo & name */}
        <Link to="/" className="flex items-center space-x-1.5 sm:space-x-2.5 text-saffron-600 font-extrabold tracking-tight min-w-0">
          <span className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-saffron-600 flex items-center justify-center text-white shadow-sm flex-shrink-0">
            <svg className="w-4 h-4 sm:w-5 sm:h-5 stroke-current fill-none stroke-[2.2]" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v18m-6-14h12M6 13h12M4 7h16M4 17h16" />
            </svg>
          </span>
          <div className="leading-tight min-w-0">
            <span className="text-base sm:text-xl font-black text-indigo-900 tracking-wider block truncate">KAARIGAR</span>
            <span className="text-[10px] sm:text-[11px] font-bold text-saffron-600 tracking-wide block truncate">{t('appName')}</span>
          </div>
        </Link>

        {/* Navigation Links */}
        <div className="flex items-center space-x-1.5 sm:space-x-2 flex-shrink-0">
          {!user && (
            <Link
              to="/explore"
              className="px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl text-xs sm:text-sm font-bold text-saffron-700 bg-amber-100/70 hover:bg-amber-200/80 border border-amber-200 transition-colors flex items-center space-x-1 sm:space-x-1.5 shadow-sm active:scale-95 whitespace-nowrap"
            >
              <Store className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-saffron-600 flex-shrink-0" />
              <span className="sm:hidden">Shops</span>
              <span className="hidden sm:inline">{t('exploreShops')}</span>
            </Link>
          )}

          {user && !isGovernment && (
            <nav className="hidden md:flex items-center space-x-1 lg:space-x-2">
              <Link
                to="/home"
                className="px-3.5 py-2 rounded-xl text-sm font-bold text-slate-700 hover:text-indigo-950 hover:bg-amber-100 transition-colors"
              >
                {t('navHome')}
              </Link>
              <Link
                to="/add-product"
                className="px-3.5 py-2 rounded-xl text-sm font-bold text-saffron-600 hover:text-saffron-700 hover:bg-saffron-50 transition-colors flex items-center space-x-1"
              >
                <span>+</span>
                <span>{t('btnBigAddProduct')}</span>
              </Link>
              <Link
                to="/my-shop"
                className="px-3.5 py-2 rounded-xl text-sm font-bold text-slate-700 hover:text-indigo-950 hover:bg-amber-100 transition-colors"
              >
                {t('btnBigMyShop')}
              </Link>
              <Link
                to="/impact"
                className="px-3.5 py-2 rounded-xl text-sm font-bold text-slate-700 hover:text-indigo-950 hover:bg-amber-100 transition-colors"
              >
                {t('impactScreen')}
              </Link>
              <Link
                to="/inquiries"
                className="px-3.5 py-2 rounded-xl text-sm font-bold text-slate-700 hover:text-indigo-950 hover:bg-amber-100 transition-colors"
              >
                {t('metricEnquiries') || 'Inquiries'}
              </Link>
              <Link
                to="/feedbacks"
                className="px-3.5 py-2 rounded-xl text-sm font-bold text-slate-700 hover:text-indigo-950 hover:bg-amber-100 transition-colors"
              >
                Feedback
              </Link>
            </nav>
          )}
          {user && isGovernment && (
            <nav className="flex items-center space-x-2">
              <Link
                to="/feedbacks"
                className="px-3.5 py-2 rounded-xl text-sm font-bold text-indigo-950 bg-amber-100 transition-colors"
              >
                Government Feedback Portal
              </Link>
            </nav>
          )}
        </div>

        {/* Right action controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
          {!(user && isGovernment) && (
            <>
              {/* Read aloud button */}
              <button
                onClick={() => speak('tagline')}
                aria-label={t('readAloud') || "Read aloud"}
                className="w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-amber-100 text-amber-800 hover:bg-amber-200 flex items-center justify-center active:scale-95 transition-transform flex-shrink-0"
                title={t('readAloud')}
              >
                <Volume2 className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>

              {/* Persistent Language Selector */}
              <div className="relative" data-no-translate="true">
                <button
                  onClick={() => setShowLangMenu(!showLangMenu)}
                  aria-label="Select language"
                  className="flex items-center space-x-1 sm:space-x-1.5 px-2 sm:px-3 min-h-[36px] sm:min-h-[44px] rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 font-bold text-xs sm:text-sm shadow-sm active:scale-95 transition-transform"
                >
                  <Globe className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-saffron-600 flex-shrink-0" />
                  <span>{currentLangObj.label}</span>
                </button>

                {/* Language Selection Modal Dropdown */}
                {showLangMenu && (
                  <>
                    <div
                      className="fixed inset-0 z-40 bg-black/20"
                      onClick={() => setShowLangMenu(false)}
                    />
                    <div className="absolute right-0 mt-2 w-48 bg-white border border-slate-200 rounded-2xl shadow-xl z-50 py-2 max-h-80 overflow-y-auto">
                      <div className="px-3 py-1.5 text-xs font-bold text-slate-400 uppercase tracking-wider">
                        {t('selectLanguage')}
                      </div>
                      {LANGUAGES.map((l) => (
                        <button
                          key={l.code}
                          onClick={() => {
                            setLang(l.code);
                            setShowLangMenu(false);
                          }}
                          className={`w-full text-left px-4 py-3 min-h-[44px] flex items-center justify-between text-base font-semibold hover:bg-amber-50 ${
                            l.code === lang ? 'text-saffron-600 bg-amber-50/80 font-bold' : 'text-slate-800'
                          }`}
                        >
                          <span>{l.label}</span>
                          <span className="text-xs text-slate-400">{l.name}</span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </>
          )}

          {/* Logout button if authenticated */}
          {user && (
            <button
              onClick={async () => {
                await logout();
                navigate('/auth', { replace: true });
              }}
              title={t('logout')}
              aria-label={t('logout') || "Sign out"}
              className="w-11 h-11 rounded-full bg-slate-100 text-slate-600 hover:bg-red-50 hover:text-red-600 flex items-center justify-center active:scale-95 transition-transform"
            >
              <LogOut className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
