import React from 'react';
import { useLanguage } from '../context/LanguageContext';
import { LANGUAGES, DICTIONARY, speakText, playAudioClip } from '../i18n';
import { Volume2, ArrowRight, Sparkles, Store, ShoppingBag } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export default function WelcomeScreen() {
  const { lang, setLang, t, speak } = useLanguage();
  const navigate = useNavigate();

  const handleLanguageSelect = (code) => {
    setLang(code);
    // Play authentic studio neural audio clip in the selected regional language immediately
    const played = playAudioClip('welcomeListenInstruction', code);
    if (!played) {
      const item = DICTIONARY['welcomeListenInstruction'];
      const textToSpeak = item ? (item[code] || item['hi'] || item['en']) : '';
      const langObj = LANGUAGES.find((l) => l.code === code) || LANGUAGES[0];
      const phoneticFallback = item?.phonetic ? (item.phonetic[code] || item.phonetic['hi'] || '') : '';
      speakText(textToSpeak, langObj.bcp47, phoneticFallback);
    }
  };

  return (
    <div className="mobile-container flex flex-col justify-between p-6 max-w-3xl mx-auto py-8">
      {/* Header section with artwork emblem */}
      <div className="text-center pt-4">
        <div className="inline-flex items-center justify-center w-20 h-20 rounded-3xl bg-saffron-600 text-white shadow-md mb-4">
          <svg className="w-10 h-10 stroke-current fill-none stroke-[2.2]" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v18m-6-14h12M6 13h12M4 7h16M4 17h16" />
          </svg>
        </div>
        <h1 className="text-3xl md:text-4xl font-black text-indigo-900 tracking-wider mb-1 uppercase">
          {t('appName')}
        </h1>
        <p className="text-sm md:text-base font-semibold text-saffron-700 mb-1">
          कारीगर • Bharat Artisan Platform
        </p>
        <p className="text-xs md:text-sm font-medium text-slate-600 max-w-md mx-auto">
          {t('tagline')}
        </p>

        {/* Read aloud intro button */}
        <button
          onClick={() => speak('welcomeListenInstruction')}
          aria-label={t('readAloud') || 'Read welcome instructions aloud'}
          className="mt-3 inline-flex items-center space-x-2 px-4 py-2 rounded-full bg-amber-100 text-amber-900 font-semibold text-xs md:text-sm hover:bg-amber-200 transition-colors"
        >
          <Volume2 className="w-4 h-4 text-saffron-600" />
          <span>{t('readAloud')}</span>
        </button>
      </div>

      {/* Language Selection Grid */}
      <div className="my-6">
        <h2 className="text-xs md:text-sm font-bold text-slate-500 uppercase tracking-wider text-center mb-3">
          {t('selectLanguage')}
        </h2>
        <div className="grid grid-cols-3 gap-2.5 max-w-xl mx-auto" data-no-translate="true">
          {LANGUAGES.map((l) => {
            const isSelected = l.code === lang;
            return (
              <button
                key={l.code}
                onClick={() => handleLanguageSelect(l.code)}
                className={`min-h-[56px] p-2 rounded-2xl flex flex-col items-center justify-center text-center transition-all border-2 active:scale-95 ${
                  isSelected
                    ? 'border-saffron-600 bg-saffron-50 shadow-md font-bold text-saffron-700'
                    : 'border-slate-200 bg-white hover:border-slate-300 text-slate-700'
                }`}
              >
                <span className="text-base md:text-lg font-extrabold">{l.label}</span>
                <span className="text-[10px] text-slate-400 mt-0.5">{l.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Role Selection Choices (Buyer vs Artisan) */}
      <div className="pt-2 pb-6 space-y-4 max-w-xl mx-auto w-full">
        <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest text-center">
          {t('roleSelectionHeading')}
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Card 1: Artisan / Seller */}
          <div
            onClick={() => navigate('/auth')}
            className="bg-white rounded-3xl border-2 border-amber-300 hover:border-saffron-600 p-5 shadow-sm hover:shadow-lg transition-all duration-300 cursor-pointer flex flex-col justify-between group active:scale-[0.98] text-left"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-2xl bg-saffron-600 text-white flex items-center justify-center shadow-md">
                  <Store className="w-6 h-6 stroke-[2.2]" />
                </div>
                <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-saffron-100 text-saffron-800 uppercase tracking-wider">
                  {t('artisanStudioBadge')}
                </span>
              </div>
              <div>
                <h4 className="text-lg font-black text-slate-900 group-hover:text-saffron-700 transition-colors">
                  {t('iAmArtisan')}
                </h4>
                <p className="text-xs text-slate-500 font-medium mt-1 leading-relaxed">
                  {t('artisanRoleDesc')}
                </p>
              </div>
            </div>

            <div className="pt-4 mt-2 border-t border-amber-100 flex items-center justify-between font-extrabold text-sm text-saffron-700">
              <span>{t('getStarted')}</span>
              <div className="w-7 h-7 rounded-full bg-saffron-100 group-hover:bg-saffron-600 group-hover:text-white flex items-center justify-center transition-colors">
                <ArrowRight className="w-4 h-4" />
              </div>
            </div>
          </div>

          {/* Card 2: Buyer / Customer */}
          <div
            onClick={() => navigate('/explore')}
            className="bg-white rounded-3xl border-2 border-slate-200 hover:border-indigo-600 p-5 shadow-sm hover:shadow-lg transition-all duration-300 cursor-pointer flex flex-col justify-between group active:scale-[0.98] text-left"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-2xl bg-indigo-900 text-white flex items-center justify-center shadow-md">
                  <ShoppingBag className="w-6 h-6 stroke-[2.2]" />
                </div>
                <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 uppercase tracking-wider">
                  {t('noLoginRequired')}
                </span>
              </div>
              <div>
                <h4 className="text-lg font-black text-slate-900 group-hover:text-indigo-900 transition-colors">
                  {t('iAmBuyer')}
                </h4>
                <p className="text-xs text-slate-500 font-medium mt-1 leading-relaxed">
                  {t('buyerRoleDesc')}
                </p>
              </div>
            </div>

            <div className="pt-4 mt-2 border-t border-slate-100 flex items-center justify-between font-extrabold text-sm text-indigo-900">
              <span>{t('exploreShops')}</span>
              <div className="w-7 h-7 rounded-full bg-indigo-50 group-hover:bg-indigo-900 group-hover:text-white flex items-center justify-center transition-colors">
                <ArrowRight className="w-4 h-4" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
