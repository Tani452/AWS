import React, { useState, useEffect } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { useNavigate } from 'react-router-dom';
import {
  Store,
  Search,
  ArrowRight,
  Package,
  Sparkles,
  Volume2,
  Tag,
  ArrowLeft,
  ChevronRight,
  Filter,
  Star,
} from 'lucide-react';
import { getMarketplaceShops, translateProductTitles } from '../api';
import ArtisanImage from '../components/ArtisanImage';

export default function ExploreShopsScreen() {
  const { t, lang, speak } = useLanguage();
  const navigate = useNavigate();

  const [shops, setShops] = useState([]);
  const [products, setProducts] = useState([]);
  const [translatedTitles, setTranslatedTitles] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (lang === 'en' || products.length === 0) {
      setTranslatedTitles({});
      return;
    }
    let active = true;
    translateProductTitles(products, lang).then((tr) => {
      if (active) setTranslatedTitles(tr);
    });
    return () => { active = false; };
  }, [lang, products]);
  const [searchTerm, setSearchTerm] = useState('');
  const [viewMode, setViewMode] = useState('shops'); // 'shops' | 'products'

  useEffect(() => {
    let mounted = true;
    async function loadDirectory() {
      try {
        setLoading(true);
        const res = await getMarketplaceShops();
        if (mounted && res) {
          setShops(res.shops || []);
          setProducts(res.products || []);
        }
      } catch (err) {
        console.warn('Marketplace fetch note:', err);
      } finally {
        if (mounted) setLoading(false);
      }
    }
    loadDirectory();
    return () => {
      mounted = false;
    };
  }, []);

  // Filtered shops
  const filteredShops = shops.filter((s) => {
    const q = searchTerm.toLowerCase().trim();
    const matchesName = (s.artisanName || '').toLowerCase().includes(q) || (s.shopId || '').toLowerCase().includes(q);
    const matchesSample = (s.sampleTitle || '').toLowerCase().includes(q);
    return matchesName || matchesSample || !q;
  });

  // Filtered products
  const filteredProducts = products.filter((p) => {
    const q = searchTerm.toLowerCase().trim();
    const title = (p.title_en || '') + ' ' + (p.title_hi || '') + ' ' + (p['title_' + lang] || '');
    const matchesSearch = title.toLowerCase().includes(q) || (p.artisanName || '').toLowerCase().includes(q);
    return matchesSearch || !q;
  });

  return (
    <div className="min-h-screen bg-[#FAF7F2] pb-16">
      {/* Top Header Banner */}
      <div className="bg-white border-b border-amber-200/80 px-4 py-6 md:py-8 shadow-sm">
        <div className="max-w-6xl mx-auto space-y-4">
          <div className="flex items-center justify-between">
            <button
              onClick={() => navigate('/')}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-full bg-amber-100/80 hover:bg-amber-200 text-amber-900 font-bold text-xs transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t('backToWelcome')}</span>
            </button>

            <button
              onClick={() => speak('exploreSubtitle')}
              aria-label={t('readAloud') || 'Read aloud'}
              className="w-9 h-9 rounded-full bg-amber-100 hover:bg-amber-200 text-amber-900 flex items-center justify-center transition-colors"
              title={t('readAloud')}
            >
              <Volume2 className="w-4 h-4 text-saffron-600" />
            </button>
          </div>

          <div>
            <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-saffron-50 border border-saffron-200 text-saffron-700 text-xs font-black uppercase tracking-wider mb-2">
              <Sparkles className="w-3.5 h-3.5 text-saffron-600" />
              <span>{t('artisanDirectoryBadge')}</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-black text-slate-900 tracking-tight">
              {t('exploreShops')}
            </h1>
            <p className="text-sm md:text-base text-slate-600 font-medium max-w-2xl mt-1">
              {t('exploreSubtitle')}
            </p>
          </div>

          {/* Search bar & Tab toggle */}
          <div className="pt-2 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
            {/* Search Input */}
            <div className="relative flex-1 max-w-xl">
              <Search className="w-5 h-5 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={t('searchShopsPlaceholder')}
                className="w-full pl-11 pr-4 py-3 bg-white rounded-2xl border border-amber-200 focus:border-saffron-600 focus:ring-2 focus:ring-saffron-500/20 text-slate-900 font-medium text-sm outline-none shadow-sm"
              />
              {searchTerm && (
                <button
                  onClick={() => setSearchTerm('')}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 hover:text-slate-600"
                >
                  ✕
                </button>
              )}
            </div>

            {/* View Mode Toggle: Shops vs Products */}
            <div className="flex bg-slate-200/80 p-1 rounded-2xl self-start md:self-auto">
              <button
                onClick={() => setViewMode('shops')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                  viewMode === 'shops'
                    ? 'bg-white text-indigo-950 shadow-sm font-extrabold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t('browseByArtisan')} ({filteredShops.length})
              </button>
              <button
                onClick={() => setViewMode('products')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                  viewMode === 'products'
                    ? 'bg-white text-indigo-950 shadow-sm font-extrabold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t('allProductsTab')} ({filteredProducts.length})
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Body */}
      <div className="max-w-6xl mx-auto px-4 pt-8">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 space-y-4">
            <div className="w-12 h-12 rounded-full border-4 border-saffron-600 border-t-transparent animate-spin" />
            <p className="text-sm font-bold text-slate-500">{t('loadingShops')}</p>
          </div>
        ) : viewMode === 'shops' ? (
          // ================= SHOPS GRID =================
          filteredShops.length === 0 ? (
            <div className="bg-white rounded-3xl border border-amber-200 p-12 text-center max-w-lg mx-auto space-y-4">
              <Store className="w-12 h-12 text-slate-300 mx-auto" />
              <h3 className="text-base font-bold text-slate-800">{t('noShopsFound')}</h3>
              <p className="text-xs text-slate-500">
                {t('tryDifferentSearch')}
              </p>
              <button
                onClick={() => {
                  setSearchTerm('');
                }}
                className="px-4 py-2 bg-saffron-600 text-white text-xs font-bold rounded-xl shadow-sm"
              >
                {t('resetSearch')}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredShops.map((shop) => (
                <div
                  key={shop.shopId}
                  onClick={() => navigate(`/shop/${shop.shopId}`)}
                  className="bg-white rounded-3xl border border-amber-200/80 overflow-hidden shadow-sm hover:shadow-lg transition-all duration-300 cursor-pointer flex flex-col justify-between group active:scale-[0.99]"
                >
                  <div>
                    {/* Showcase Photo */}
                    <div className="relative aspect-video w-full bg-slate-100 overflow-hidden">
                      <ArtisanImage
                        src={shop.sampleImage}
                        alt={shop.artisanName}
                        category="handicrafts"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent pointer-events-none" />
                      <div className="absolute bottom-3 left-3 right-3 text-white pointer-events-none z-10">
                        <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-black bg-white/90 text-slate-900 shadow-sm backdrop-blur">
                          {shop.productCount} {t('itemsCount')}
                        </span>
                      </div>
                    </div>

                    {/* Shop Info */}
                    <div className="p-5 space-y-3">
                      <div>
                        <h3 className="text-lg font-black text-slate-900 group-hover:text-saffron-700 transition-colors">
                          {shop.artisanName}
                        </h3>
                        {shop.sampleTitle && (
                          <p className="text-xs text-slate-500 font-medium truncate mt-0.5">
                            {t('specializingIn')} {shop.sampleTitle}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Visit Shop Action Button */}
                  <div className="px-5 pb-5 pt-2 border-t border-amber-100 flex items-center justify-between text-saffron-700 font-extrabold text-sm">
                    <span>{t('visitShop')}</span>
                    <div className="w-8 h-8 rounded-full bg-saffron-50 group-hover:bg-saffron-600 group-hover:text-white flex items-center justify-center transition-colors">
                      <ChevronRight className="w-4 h-4" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : (
          // ================= ALL CRAFTS / PRODUCTS GRID =================
          filteredProducts.length === 0 ? (
            <div className="bg-white rounded-3xl border border-amber-200 p-12 text-center max-w-lg mx-auto space-y-4">
              <Package className="w-12 h-12 text-slate-300 mx-auto" />
              <h3 className="text-base font-bold text-slate-800">{t('noShopsFound')}</h3>
              <p className="text-xs text-slate-500">
                {t('noCraftsMatch')}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-6">
              {filteredProducts.map((p) => {
                const displayTitle =
                  lang === 'en'
                    ? (p.title_en || p.title_hi)
                    : (translatedTitles[p.productId] || p['title_' + lang] || p.title_regional || p.title_hi || p.title_en);

                return (
                  <div
                    key={p.productId}
                    onClick={() => navigate(`/shop/${p.shopId}`)}
                    className="bg-white rounded-3xl border border-amber-200/80 p-3 shadow-sm hover:shadow-lg transition-all duration-300 cursor-pointer space-y-2 group flex flex-col justify-between"
                  >
                    <div>
                      <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-slate-100">
                        <ArtisanImage
                          src={p.imageUrl}
                          alt={displayTitle}
                          category={p.category}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[9px] font-bold bg-white/95 text-emerald-800 backdrop-blur shadow-sm z-10">
                          • {t('statusPublished')}
                        </span>
                      </div>
                      <div className="pt-2">
                        <h4 className="text-xs md:text-sm font-bold text-slate-900 line-clamp-2">
                          {displayTitle}
                        </h4>
                        {p.category && (
                          <span className="inline-block mt-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-200">
                            {t(`category_${p.category}`) || p.category}
                          </span>
                        )}
                        {p.ratingCount > 0 && p.avgRating != null && (
                          <span className="inline-flex items-center space-x-1 mt-1 ml-1.5 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-200">
                            <Star className="w-3 h-3 fill-saffron-500 text-saffron-500" />
                            <span>{p.avgRating}/10 ({p.ratingCount})</span>
                          </span>
                        )}
                        <p className="text-[11px] text-slate-500 font-medium truncate mt-0.5">
                          {p.artisanName || 'Bharat Artisan'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1 border-t border-amber-50">
                      <span className="text-sm md:text-base font-black text-saffron-600">
                        ₹{p.price}
                      </span>
                      <span className="text-[11px] font-bold text-slate-500 group-hover:text-saffron-700 flex items-center">
                        {t('visitShop')} →
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}
      </div>
    </div>
  );
}
