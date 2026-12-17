import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { getShop, submitBuyerFeedback } from '../api';
import { useLanguage } from '../context/LanguageContext';
import { LANGUAGES } from '../i18n';
import { Check, Upload, Star, ShieldCheck, Globe } from 'lucide-react';

function compressImageToDataUrl(file, maxDim = 720) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

export default function FeedbackFormScreen() {
  const { shopId } = useParams();
  const { lang, setLang } = useLanguage();
  const [showLangMenu, setShowLangMenu] = useState(false);
  const currentLangObj = LANGUAGES.find((l) => l.code === lang) || LANGUAGES[0];
  const [shopProducts, setShopProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [selectedProducts, setSelectedProducts] = useState([]);
  const [buyerName, setBuyerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [productName, setProductName] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [rating, setRating] = useState(10);
  const [paymentImageDataUrl, setPaymentImageDataUrl] = useState('');
  const [feedback, setFeedback] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function loadProducts() {
      try {
        const res = await getShop(shopId);
        if (!active) return;
        setShopProducts(res?.products || []);
      } catch (err) {
        console.warn('Could not load shop products:', err);
      } finally {
        if (active) setLoadingProducts(false);
      }
    }
    loadProducts();
    return () => { active = false; };
  }, [shopId]);

  const toggleProduct = (title) => {
    setSelectedProducts((prev) =>
      prev.includes(title) ? prev.filter((item) => item !== title) : [...prev, title]
    );
  };

  const handleImageChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setPaymentImageDataUrl(dataUrl);
    } catch (err) {
      setError('Could not process image. Please choose another file.');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const finalProductName =
      shopProducts.length > 0 ? selectedProducts.join(', ') : productName.trim();

    if (!buyerName.trim() || !buyerPhone.trim() || !finalProductName) {
      setError('Please fill in Name, Phone No, and select at least one Product.');
      return;
    }
    if (!paymentImageDataUrl) {
      setError('Please upload an image of the payment made.');
      return;
    }
    setSubmitting(true);
    try {
      const qtyNum = Math.max(1, Number(quantity) || 1);
      const unitSum = shopProducts
        .filter((p) => selectedProducts.includes(p.title_en || p.title_hi || 'Handcrafted Item'))
        .reduce((sum, p) => sum + (Number(p.price) || 0), 0);
      const calculatedTotal = Math.round(unitSum * qtyNum * 100) / 100;

      await submitBuyerFeedback({
        shopId,
        buyerName: buyerName.trim(),
        buyerPhone: buyerPhone.trim(),
        productName: finalProductName,
        quantity: qtyNum,
        rating: Number(rating) || 10,
        totalAmount: calculatedTotal,
        paymentImageDataUrl,
        feedback: feedback.trim(),
      });
      setSubmitted(true);
    } catch (err) {
      setError(err.message || 'Failed to submit form. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-amber-50 py-6 px-4">
      <div className="max-w-lg mx-auto bg-white rounded-3xl border border-amber-200 shadow-xl p-6 space-y-5">
        <div className="text-center space-y-1 border-b border-amber-100 pb-4 relative">
          <div className="flex justify-end mb-2" data-no-translate="true">
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowLangMenu(!showLangMenu)}
                className="inline-flex items-center space-x-1.5 px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-slate-800 font-bold text-xs"
              >
                <Globe className="w-3.5 h-3.5 text-saffron-600" />
                <span>{currentLangObj.label}</span>
              </button>
              {showLangMenu && (
                <div className="absolute right-0 mt-1 w-44 bg-white border border-slate-200 rounded-2xl shadow-xl z-50 py-1.5 max-h-64 overflow-y-auto text-left">
                  {LANGUAGES.map((l) => (
                    <button
                      key={l.code}
                      type="button"
                      onClick={() => { setLang(l.code); setShowLangMenu(false); }}
                      className={`w-full text-left px-3 py-2 flex items-center justify-between text-xs font-semibold hover:bg-amber-50 ${l.code === lang ? 'text-saffron-600 bg-amber-50 font-bold' : 'text-slate-800'}`}
                    >
                      <span>{l.label}</span>
                      <span className="text-[10px] text-slate-400">{l.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold mb-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>KAARIGAR • Verified Purchase Form</span>
          </div>
          <h1 className="text-xl font-black text-indigo-950">Order Payment & Feedback Form</h1>
          <p className="text-xs text-slate-500 font-medium">
            Please fill in your purchase details and upload your payment screenshot.
          </p>
        </div>

        {submitted ? (
          <div className="py-10 text-center space-y-3">
            <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <Check className="w-7 h-7" />
            </div>
            <h2 className="text-lg font-black text-slate-900">Thank You!</h2>
            <p className="text-sm text-slate-600">
              Your payment details and feedback have been sent to the artisan.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Name *</label>
              <input
                type="text"
                required
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                placeholder="Your full name"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:border-saffron-600"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Phone No *</label>
              <input
                type="tel"
                required
                value={buyerPhone}
                onChange={(e) => setBuyerPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:border-saffron-600"
              />
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Select Product(s) Bought *
                </label>
                {loadingProducts ? (
                  <div className="h-12 rounded-xl bg-slate-100 animate-pulse" />
                ) : shopProducts.length > 0 ? (
                  <div className="max-h-48 overflow-y-auto space-y-2 p-3 rounded-2xl border border-slate-200 bg-slate-50/70">
                    {shopProducts.map((p) => {
                      const title = p.title_en || p.title_hi || 'Handcrafted Item';
                      const checked = selectedProducts.includes(title);
                      return (
                        <label
                          key={p.productId}
                          className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer transition-all ${
                            checked
                              ? 'bg-amber-50 border-saffron-500 shadow-sm'
                              : 'bg-white border-slate-200 hover:border-amber-300'
                          }`}
                        >
                          <div className="flex items-center space-x-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleProduct(title)}
                              className="w-4 h-4 accent-saffron-600 rounded flex-shrink-0"
                            />
                            <span className="text-xs font-bold text-slate-800 truncate">{title}</span>
                          </div>
                          <span className="text-xs font-black text-saffron-700 ml-2 flex-shrink-0">₹{p.price}</span>
                        </label>
                      );
                    })}
                  </div>
                ) : (
                  <input
                    type="text"
                    required
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    placeholder="e.g. Clay Flower Pot"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:border-saffron-600"
                  />
                )}
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Quantity *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:border-saffron-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center justify-between">
                <span>Rating (Scale of 10) *</span>
                <span className="text-saffron-700 font-black flex items-center space-x-1">
                  <Star className="w-3.5 h-3.5 fill-saffron-500 text-saffron-500" />
                  <span>{rating} / 10</span>
                </span>
              </label>
              <div className="grid grid-cols-10 gap-1">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setRating(num)}
                    className={`py-2 rounded-lg text-xs font-extrabold border transition-all ${
                      rating === num
                        ? 'bg-saffron-600 text-white border-saffron-700 scale-105 shadow-sm'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-amber-50'
                    }`}
                  >
                    {num}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Image of the Payment Made *
              </label>
              <label className="flex flex-col items-center justify-center w-full p-4 border-2 border-dashed border-amber-300 rounded-2xl bg-amber-50/50 hover:bg-amber-50 cursor-pointer transition-colors">
                {paymentImageDataUrl ? (
                  <img
                    src={paymentImageDataUrl}
                    alt="Payment proof preview"
                    className="max-h-44 rounded-xl object-contain"
                  />
                ) : (
                  <div className="flex flex-col items-center space-y-1 text-slate-500">
                    <Upload className="w-6 h-6 text-saffron-600" />
                    <span className="text-xs font-bold">Tap to upload payment screenshot</span>
                  </div>
                )}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageChange}
                  className="hidden"
                />
              </label>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Feedback (Optional)
              </label>
              <textarea
                rows={3}
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="Share your experience with the craft or artisan..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:border-saffron-600 resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 bg-saffron-600 hover:bg-saffron-700 disabled:opacity-60 text-white font-extrabold text-base rounded-2xl shadow-sm transition-transform active:scale-[0.98]"
            >
              {submitting ? 'Submitting...' : 'Submit Payment & Feedback'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
