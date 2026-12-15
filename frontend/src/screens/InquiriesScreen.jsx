import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getStats, getProducts, saveEnquiryNote } from '../api';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { MessageCircle, ArrowLeft, Save, Check, ShoppingBag } from 'lucide-react';

export default function InquiriesScreen() {
  const { user } = useAuth();
  const { lang, t } = useLanguage();
  const [enquiries, setEnquiries] = useState([]);
  const [products, setProducts] = useState([]);
  const [notes, setNotes] = useState({});
  const [savingId, setSavingId] = useState(null);
  const [savedId, setSavedId] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [st, prods] = await Promise.all([getStats(), getProducts()]);
        if (!active) return;
        const list = st?.enquiries || [];
        setEnquiries(list);
        setProducts(Array.isArray(prods) ? prods : prods?.products || []);
        const initialNotes = {};
        list.forEach((e) => {
          initialNotes[e.enquiryId] = e.artisanNote || '';
        });
        setNotes(initialNotes);
      } catch (err) {
        console.warn('Failed to load inquiries:', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, []);

  const handleSaveNote = async (enq) => {
    const shopId = enq.shopId || user?.userId || user?.username;
    if (!shopId || !enq.enquiryId) return;
    setSavingId(enq.enquiryId);
    try {
      await saveEnquiryNote(shopId, enq.enquiryId, notes[enq.enquiryId] || '');
      setSavedId(enq.enquiryId);
      setTimeout(() => setSavedId((prev) => (prev === enq.enquiryId ? null : prev)), 2500);
    } catch (err) {
      console.warn('Failed to save note:', err);
    } finally {
      setSavingId(null);
    }
  };

  const handleReplyWhatsApp = (enquiry, titleSummary) => {
    let cleanPhone = (enquiry.buyerContact || '').replace(/[^0-9]/g, '');
    if (cleanPhone.length === 10) {
      cleanPhone = `91${cleanPhone}`;
    }
    const msg = `Namaste ${enquiry.buyerName || 'ji'}! Thank you for inquiring about "${titleSummary}" on Kaarigar.\nRegarding your message: "${enquiry.message}". How can I assist you with your order?`;
    const url = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <Link
            to="/home"
            className="inline-flex items-center space-x-1.5 text-xs font-bold text-saffron-700 hover:text-saffron-800 mb-1"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Dashboard</span>
          </Link>
          <h1 className="text-2xl font-black text-indigo-950 flex items-center space-x-2">
            <MessageCircle className="w-6 h-6 text-saffron-600" />
            <span>{t('viewEnquiries') || 'Customer Inquiries'}</span>
          </h1>
          <p className="text-xs font-medium text-slate-500">
            {enquiries.length} {t('buyerInquiriesSubtitle') || 'direct buyer inquiries'}
          </p>
        </div>
      </div>

      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-36 bg-white rounded-2xl border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : enquiries.length === 0 ? (
        <div className="text-center py-16 px-4 bg-white rounded-3xl border border-slate-200 shadow-sm">
          <MessageCircle className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h2 className="text-lg font-bold text-slate-800">{t('noEnquiriesYet') || 'No inquiries yet'}</h2>
          <p className="text-xs text-slate-500 mt-1">
            Share your shop link on WhatsApp to start receiving direct buyer orders.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {enquiries.map((enq) => {
            const matchedProduct = products.find((p) => p.productId === enq.productId);
            const singleTitle = matchedProduct
              ? (lang === 'en' ? (matchedProduct.title_en || matchedProduct.title_hi) : (matchedProduct['title_' + lang] || matchedProduct.title_hi || matchedProduct.title_en))
              : 'Handcrafted Item';
            const hasCartItems = Array.isArray(enq.items) && enq.items.length > 0;
            const titleSummary = hasCartItems
              ? enq.items.map((it) => `${it.title || 'Item'} (x${it.quantity || 1})`).join(', ')
              : singleTitle;

            const isSaving = savingId === enq.enquiryId;
            const isSaved = savedId === enq.enquiryId;

            return (
              <div
                key={enq.enquiryId || enq.createdAt}
                className="bg-white rounded-3xl border border-amber-200/80 shadow-sm p-5 grid grid-cols-1 md:grid-cols-12 gap-5"
              >
                {/* Left: Buyer & Inquiry Details */}
                <div className="md:col-span-7 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <span className="font-black text-indigo-950 text-base block">
                        {enq.buyerName || 'Customer'}
                      </span>
                      <span className="text-xs font-bold text-saffron-700 block">
                        {enq.buyerContact}
                      </span>
                    </div>
                    <span className="text-[11px] font-bold text-slate-500 bg-amber-50 px-2.5 py-1 rounded-full border border-amber-200">
                      {enq.createdAt ? new Date(enq.createdAt).toLocaleDateString() : 'Recent'}
                    </span>
                  </div>

                  {/* Items Summary */}
                  {hasCartItems ? (
                    <div className="bg-amber-50/70 rounded-2xl p-3 border border-amber-200/70 space-y-1.5">
                      <div className="flex items-center space-x-1.5 text-xs font-extrabold text-amber-900">
                        <ShoppingBag className="w-3.5 h-3.5 text-saffron-600" />
                        <span>Cart Inquiry ({enq.items.length} items):</span>
                      </div>
                      <ul className="space-y-1 text-xs font-semibold text-slate-700">
                        {enq.items.map((it, idx) => (
                          <li key={idx} className="flex justify-between">
                            <span>• {it.title || 'Craft Item'} × {it.quantity || 1}</span>
                            {it.price ? <span className="text-emerald-700 font-bold">₹{it.price}</span> : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <div className="text-xs font-semibold text-slate-700">
                      Product: <span className="font-bold text-indigo-900">{singleTitle}</span>
                      {enq.quantity ? ` (Qty: ${enq.quantity})` : ''}
                    </div>
                  )}

                  <p className="text-sm text-slate-700 bg-slate-50 p-3 rounded-2xl border border-slate-100 leading-relaxed">
                    "{enq.message}"
                  </p>

                  <button
                    onClick={() => handleReplyWhatsApp(enq, titleSummary)}
                    className="inline-flex items-center space-x-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm transition-transform active:scale-95"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>{t('replyWhatsApp') || 'Reply via WhatsApp'}</span>
                  </button>
                </div>

                {/* Right: Artisan Notes / Description */}
                <div className="md:col-span-5 flex flex-col justify-between bg-amber-50/40 rounded-2xl p-4 border border-amber-200/60 space-y-2.5">
                  <label className="text-xs font-extrabold text-indigo-950 uppercase tracking-wider">
                    Artisan Notes / Description
                  </label>
                  <textarea
                    rows={4}
                    value={notes[enq.enquiryId] ?? ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [enq.enquiryId]: e.target.value }))}
                    placeholder="Write any note about this inquiry (e.g., called buyer, agreed on ₹1,200, shipping Friday)..."
                    className="w-full p-3 rounded-xl border border-amber-200 bg-white text-slate-800 text-xs font-medium focus:border-saffron-600 focus:ring-2 focus:ring-saffron-500/20 outline-none resize-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleSaveNote(enq)}
                    disabled={isSaving}
                    className="w-full py-2.5 px-3 rounded-xl bg-saffron-600 hover:bg-saffron-700 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center space-x-1.5 shadow-sm transition-all active:scale-95"
                  >
                    {isSaved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
                    <span>{isSaving ? 'Saving...' : isSaved ? 'Note Saved!' : 'Save Note'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
