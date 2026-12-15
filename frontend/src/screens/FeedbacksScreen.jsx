import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getStats } from '../api';
import { useAuth } from '../context/AuthContext';
import { ArrowLeft, Star, Lock, Image as ImageIcon, Phone, Package, X, ZoomIn } from 'lucide-react';

export default function FeedbacksScreen() {
  const { isGovernment } = useAuth();
  const [feedbacks, setFeedbacks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedImage, setSelectedImage] = useState(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const st = await getStats();
        if (!active) return;
        setFeedbacks(st?.feedbacks || []);
      } catch (err) {
        console.warn('Failed to load buyer feedbacks:', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, []);

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          {!isGovernment && (
            <Link
              to="/home"
              className="inline-flex items-center space-x-1.5 text-xs font-bold text-saffron-700 hover:text-saffron-800 mb-1"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Dashboard</span>
            </Link>
          )}
          <h1 className="text-2xl font-black text-indigo-950 flex items-center space-x-2">
            <Star className="w-6 h-6 text-saffron-600 fill-saffron-500" />
            <span>{isGovernment ? 'Government Portal: Buyer Payments & Feedback' : 'Buyer Payments & Feedback'}</span>
          </h1>
          <p className="text-xs font-medium text-slate-500 flex items-center space-x-1.5 mt-0.5">
            <Lock className="w-3.5 h-3.5 text-slate-400" />
            <span>Verified buyer submissions (read-only) • {feedbacks.length} record(s)</span>
          </p>
        </div>
      </div>

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div key={i} className="h-40 bg-white rounded-3xl border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : feedbacks.length === 0 ? (
        <div className="text-center py-16 px-4 bg-white rounded-3xl border border-slate-200 shadow-sm">
          <Star className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h2 className="text-lg font-bold text-slate-800">No buyer feedback yet</h2>
          <p className="text-xs text-slate-500 mt-1">
            Copy your Buyer Feedback Form link from the dashboard and share it with buyers after they purchase.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {feedbacks.map((fb) => (
            <div
              key={fb.feedbackId || fb.createdAt}
              className="bg-white rounded-3xl border border-amber-200/80 shadow-sm p-5 grid grid-cols-1 md:grid-cols-12 gap-5"
            >
              {/* Left: Read-Only Buyer & Order Details */}
              <div className="md:col-span-8 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="font-black text-indigo-950 text-base block">
                      {fb.buyerName}
                    </span>
                    <span className="inline-flex items-center space-x-1 text-xs font-bold text-saffron-700 mt-0.5">
                      <Phone className="w-3.5 h-3.5" />
                      <span>{fb.buyerPhone}</span>
                    </span>
                  </div>
                  <div className="flex items-center space-x-2">
                    <span className="inline-flex items-center space-x-1 px-3 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-200 text-xs font-black">
                      <Star className="w-3.5 h-3.5 fill-saffron-500 text-saffron-500" />
                      <span>{fb.rating} / 10</span>
                    </span>
                    <span className="text-[11px] font-bold text-slate-500 bg-slate-50 px-2.5 py-1 rounded-full border border-slate-200">
                      {fb.createdAt ? new Date(fb.createdAt).toLocaleDateString() : 'Recent'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-slate-700 bg-amber-50/60 px-3.5 py-2.5 rounded-2xl border border-amber-200/70">
                  <span className="inline-flex items-center space-x-1.5">
                    <Package className="w-4 h-4 text-saffron-600" />
                    <span>Product: <strong className="text-indigo-950">{fb.productName}</strong></span>
                  </span>
                  <span className="text-slate-300">|</span>
                  <span>Quantity: <strong className="text-indigo-950">{fb.quantity}</strong></span>
                  {Number(fb.totalAmount) > 0 && (
                    <>
                      <span className="text-slate-300">|</span>
                      <span className="text-emerald-700 font-extrabold">
                        Total Amount: ₹{Number(fb.totalAmount).toLocaleString('en-IN')}
                      </span>
                    </>
                  )}
                </div>

                {fb.feedback ? (
                  <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-100">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block mb-1">
                      Buyer Feedback
                    </span>
                    <p className="text-sm text-slate-700 leading-relaxed">"{fb.feedback}"</p>
                  </div>
                ) : (
                  <p className="text-xs italic text-slate-400">No optional feedback message provided.</p>
                )}
              </div>

              {/* Right: Payment Proof Image (Read-Only) */}
              <div className="md:col-span-4 flex flex-col justify-center items-center bg-slate-50 rounded-2xl p-3 border border-slate-200">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-2 flex items-center space-x-1">
                  <ImageIcon className="w-3.5 h-3.5 text-saffron-600" />
                  <span>Payment Screenshot</span>
                </span>
                {fb.paymentImageDataUrl ? (
                  <button
                    type="button"
                    onClick={() => setSelectedImage({ src: fb.paymentImageDataUrl, buyerName: fb.buyerName })}
                    title="Click to enlarge payment screenshot"
                    className="group relative cursor-zoom-in focus:outline-none"
                  >
                    <img
                      src={fb.paymentImageDataUrl}
                      alt={`Payment from ${fb.buyerName}`}
                      className="max-h-44 rounded-xl object-contain border border-slate-200 shadow-sm group-hover:opacity-90 transition-opacity"
                    />
                    <span className="mt-1.5 inline-flex items-center space-x-1 text-[11px] font-bold text-saffron-700">
                      <ZoomIn className="w-3.5 h-3.5" />
                      <span>Tap to enlarge</span>
                    </span>
                  </button>
                ) : (
                  <span className="text-xs text-slate-400 py-8">No image uploaded</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Large Image Lightbox Modal */}
      {selectedImage && (
        <div
          onClick={() => setSelectedImage(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-3xl w-full bg-white rounded-3xl p-4 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between border-b pb-2">
              <span className="text-sm font-black text-indigo-950">
                Payment Screenshot — {selectedImage.buyerName}
              </span>
              <button
                type="button"
                onClick={() => setSelectedImage(null)}
                aria-label="Close image preview"
                className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex justify-center bg-slate-50 rounded-2xl p-2 max-h-[75vh] overflow-auto">
              <img
                src={selectedImage.src}
                alt={`Payment from ${selectedImage.buyerName}`}
                className="max-h-[70vh] w-auto object-contain rounded-xl"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
