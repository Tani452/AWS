import React, { useEffect, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { useNavigate, useLocation } from 'react-router-dom';
import { getStats, exportCatalogCsv } from '../api';
import { ArrowLeft, ShoppingBag, MessageSquare, Award, Volume2, Download, Check, Share2, Phone } from 'lucide-react';

export default function ImpactScreen() {
  const { t, speak } = useLanguage();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [stats, setStats] = useState({
    productsCount: 0,
    enquiriesCount: 0,
  });
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [exportSuccess, setExportSuccess] = useState(false);

  useEffect(() => {
    setStats({
      productsCount: 0,
      enquiriesCount: 0,
    });
    setLoading(true);

    async function loadStats() {
      try {
        const data = await getStats();
        setStats(data || { productsCount: 0, enquiriesCount: 0 });
      } catch (err) {
        console.warn('Failed to load stats:', err);
      } finally {
        setLoading(false);
      }
    }

    if (user?.sub || user?.userId) {
      loadStats();
    } else {
      setLoading(false);
    }
  }, [user?.sub, location.key]);

  const handleExport = async () => {
    setExporting(true);
    try {
      await exportCatalogCsv();
      setExportSuccess(true);
      setTimeout(() => setExportSuccess(false), 3000);
    } catch (err) {
      alert('Failed to export catalog: ' + err.message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="mobile-container p-5 space-y-6 pb-16">
      {/* Top bar */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => navigate('/home')}
          aria-label="Back to home"
          className="w-11 h-11 rounded-2xl bg-white border border-slate-200 text-slate-800 flex items-center justify-center active:scale-95 transition-transform"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-xl font-black text-indigo-950">
          {t('impactScreen')}
        </h1>
        <button
          onClick={() => speak('impactScreen')}
          aria-label={t('readAloud') || "Read impact stats aloud"}
          className="w-11 h-11 rounded-2xl bg-amber-100 text-amber-900 border border-amber-200 flex items-center justify-center"
          title={t('readAloud')}
        >
          <Volume2 className="w-5 h-5" />
        </button>
      </div>

      {/* Key Business Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div className="bg-white rounded-3xl p-6 border border-amber-200/90 shadow-sm text-center flex flex-col justify-center space-y-2">
          <ShoppingBag className="w-10 h-10 text-saffron-600 mx-auto" />
          <div className="text-4xl font-black text-slate-900">{stats.productsCount}</div>
          <div className="text-sm font-bold text-slate-500 uppercase tracking-wide">
            {t('productsCountLabel')}
          </div>
        </div>

        <div className="bg-white rounded-3xl p-6 border border-amber-200/90 shadow-sm text-center flex flex-col justify-center space-y-2">
          <MessageSquare className="w-10 h-10 text-indigo-600 mx-auto" />
          <div className="text-4xl font-black text-slate-900">{stats.enquiriesCount}</div>
          <div className="text-sm font-bold text-slate-500 uppercase tracking-wide">
            {t('enquiriesCountLabel')}
          </div>
        </div>
      </div>

      {/* Highlights Row */}
      <div className="grid grid-cols-1 gap-5">
        {/* Bharat Impact Highlights Card */}
        <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center space-x-2 text-indigo-900 font-extrabold text-lg">
            <Award className="w-6 h-6 text-saffron-600" />
            <span>{t('empoweringArtisans')}</span>
          </div>
          <ul className="text-xs text-slate-600 space-y-2 font-medium">
            <li className="flex items-center space-x-2">
              <span className="text-emerald-500 font-bold text-base">✓</span>
              <span>{t('highlightDirectSales')}</span>
            </li>
            <li className="flex items-center space-x-2">
              <span className="text-emerald-500 font-bold text-base">✓</span>
              <span>{t('highlightAudioAccess')}</span>
            </li>
            <li className="flex items-center space-x-2">
              <span className="text-emerald-500 font-bold text-base">✓</span>
              <span>{t('highlightWageProtection')}</span>
            </li>
          </ul>
        </div>
      </div>

    </div>
  );
}
