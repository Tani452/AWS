import React, { useState, useEffect, useRef } from 'react';
import { Package, Sparkles } from 'lucide-react';

// Category-specific craft icons & colors for honest, authentic fallbacks
const CATEGORY_THEMES = {
  metalcraft: { icon: '🪔', label: 'Metalcraft', bg: 'from-amber-100 to-amber-200', text: 'text-amber-900' },
  pottery: { icon: '🏺', label: 'Pottery & Terracotta', bg: 'from-orange-100 to-stone-200', text: 'text-orange-950' },
  woodwork: { icon: '🪵', label: 'Woodwork & Carving', bg: 'from-amber-100 to-yellow-100', text: 'text-amber-950' },
  jewelry: { icon: '✨', label: 'Artisan Jewelry', bg: 'from-purple-100 to-pink-100', text: 'text-purple-950' },
  textiles: { icon: '🧵', label: 'Handloom Textiles', bg: 'from-rose-100 to-orange-100', text: 'text-rose-950' },
  paintings: { icon: '🎨', label: 'Traditional Art', bg: 'from-teal-100 to-emerald-100', text: 'text-teal-950' },
  leathercraft: { icon: '👞', label: 'Leathercraft', bg: 'from-stone-200 to-amber-100', text: 'text-stone-900' },
  bamboo_craft: { icon: '🎋', label: 'Bamboo Craft', bg: 'from-lime-100 to-emerald-100', text: 'text-emerald-950' },
  handicrafts: { icon: '🛍️', label: 'Artisan Craft', bg: 'from-amber-100 to-orange-100', text: 'text-saffron-950' },
};

/**
 * Resilient image component with automatic retry, loading shimmer,
 * online auto-recovery, and category-authentic fallback.
 */
export default function ArtisanImage({
  src,
  alt = 'Artisan product',
  category = 'handicrafts',
  className = 'w-full h-full object-cover',
  containerClassName = '',
  loading = 'eager',
  onClick,
}) {
  const [loadStatus, setLoadStatus] = useState('loading'); // 'loading' | 'loaded' | 'error'
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [effectiveSrc, setEffectiveSrc] = useState(src || '');
  const timerRef = useRef(null);

  // Sync with incoming src changes
  useEffect(() => {
    if (src) {
      setEffectiveSrc(src);
      setLoadStatus('loading');
      setRetryAttempt(0);
    } else {
      setLoadStatus('error');
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [src]);

  // Handle image load error: automatically retry before falling back
  const handleError = () => {
    if (retryAttempt < 2 && src) {
      const nextAttempt = retryAttempt + 1;
      setRetryAttempt(nextAttempt);
      // Wait briefly (600ms) then reload the source automatically
      timerRef.current = setTimeout(() => {
        // Force the browser to re-request the image
        const delimiter = src.includes('?') ? '&' : '?';
        setEffectiveSrc(`${src}${delimiter}_retry=${nextAttempt}`);
        setLoadStatus('loading');
      }, 600 * nextAttempt);
    } else {
      setLoadStatus('error');
    }
  };

  // Auto-reload image when internet connection returns
  useEffect(() => {
    const handleOnline = () => {
      if (loadStatus === 'error' && src) {
        setRetryAttempt(0);
        setEffectiveSrc(src);
        setLoadStatus('loading');
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [loadStatus, src]);

  const catTheme = CATEGORY_THEMES[category?.toLowerCase()] || CATEGORY_THEMES.handicrafts;

  return (
    <div
      className={`relative w-full h-full overflow-hidden bg-slate-100 ${containerClassName}`}
      onClick={onClick}
    >
      {/* Loading shimmer skeleton while downloading from S3 */}
      {loadStatus === 'loading' && (
        <div className="absolute inset-0 bg-gradient-to-r from-slate-200 via-slate-100 to-slate-200 animate-pulse flex items-center justify-center">
          <span className="text-3xl opacity-30 select-none">{catTheme.icon}</span>
        </div>
      )}

      {/* Actual image with smooth fade-in */}
      {effectiveSrc && loadStatus !== 'error' && (
        <img
          src={effectiveSrc}
          alt={alt}
          loading={loading}
          decoding="async"
          onLoad={() => setLoadStatus('loaded')}
          onError={handleError}
          className={`${className} transition-opacity duration-300 ${
            loadStatus === 'loaded' ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}

      {/* Category-authentic craft fallback if all retries genuinely fail */}
      {loadStatus === 'error' && (
        <div
          className={`absolute inset-0 bg-gradient-to-br ${catTheme.bg} flex flex-col items-center justify-center p-4 text-center select-none`}
        >
          <span className="text-4xl mb-1.5 drop-shadow-sm">{catTheme.icon}</span>
          <span className={`text-xs font-black tracking-wider uppercase ${catTheme.text}`}>
            {catTheme.label}
          </span>
          <span className="text-[10px] font-bold text-slate-500 mt-0.5">
            Kaarigar Authentic
          </span>
        </div>
      )}
    </div>
  );
}
