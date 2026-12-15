import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useNavigate } from 'react-router-dom';
import { KeyRound, Mail, ArrowRight, ArrowLeft, ShieldCheck, Volume2, User, Phone } from 'lucide-react';

export default function AuthScreen() {
  const { user, login, signup, verify, forgotPassword, confirmForgotPassword, logout } = useAuth();
  const { t, speak } = useLanguage();
  const navigate = useNavigate();

  const [mode, setMode] = useState('login'); // 'login' | 'signup' | 'verify' | 'forgot' | 'forgot_confirm'
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // Whenever visiting the auth screen, clear any stale session so the user must log in or sign up fresh
    if (user) {
      logout().catch(console.warn);
    }
  }, []);

  const handleSubmit = async (e) => {
    e?.preventDefault?.();
    setError('');
    setInfoMessage('');
    setLoading(true);

    const cleanEmail = email.trim();
    const cleanPassword = password;
    const cleanName = name.trim();
    const cleanPhone = phone.trim();

    try {
      if (mode === 'login' || mode === 'gov_login') {
        if (mode === 'login' && cleanPhone) {
          try { localStorage.setItem('kaarigar_user_phone', cleanPhone); } catch { }
        }
        const loggedUser = await login(cleanEmail, cleanPassword);
        if (loggedUser) {
          const isGov = cleanEmail.toLowerCase() === 'government_incharge1@example.com';
          navigate(isGov ? '/feedbacks' : '/home', { replace: true });
        }
      } else if (mode === 'signup') {
        const res = await signup(cleanEmail, cleanPassword, cleanName, cleanPhone);
        // If auto-confirmed (via PreSignUp Lambda trigger) or already complete:
        if (res?.isSignUpComplete || res?.nextStep?.signUpStep === 'DONE') {
          await login(cleanEmail, cleanPassword);
          navigate('/home', { replace: true });
        } else if (res?.nextStep?.signUpStep === 'CONFIRM_SIGN_UP_STEP') {
          setMode('verify');
        } else {
          await login(cleanEmail, cleanPassword);
          navigate('/home', { replace: true });
        }
      } else if (mode === 'verify') {
        await verify(cleanEmail, code.trim());
        // Immediately sign the user in with their credentials:
        if (cleanPassword) {
          await login(cleanEmail, cleanPassword);
          navigate('/home', { replace: true });
        } else {
          setMode('login');
          setError('');
        }
      } else if (mode === 'forgot') {
        await forgotPassword(cleanEmail);
        setCode('');
        setPassword('');
        setInfoMessage('OTP sent to your registered email. Please enter it below.');
        setMode('forgot_confirm');
      } else if (mode === 'forgot_confirm') {
        await confirmForgotPassword(cleanEmail, code.trim(), cleanPassword);
        setCode('');
        setPassword('');
        setInfoMessage('Password updated successfully! Please log in with your new password.');
        setMode('login');
      }
    } catch (err) {
      console.error('Auth error:', err);
      if (err.message && /already.*signed.*in/i.test(err.message)) {
        try {
          await logout();
          await login(cleanEmail, cleanPassword);
          navigate('/home', { replace: true });
          return;
        } catch { }
      }
      setError(err.message || 'Authentication failed. Please check your credentials and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mobile-container p-6 flex flex-col justify-between max-w-md md:max-w-xl mx-auto my-6 bg-white/80 backdrop-blur rounded-3xl border border-amber-200/80 shadow-xl">
      <div>
        {/* Header tabs */}
        <div className="flex bg-slate-200/80 p-1.5 rounded-2xl mb-6 gap-1">
          <button
            type="button"
            onClick={() => { setMode('login'); setError(''); setInfoMessage(''); }}
            className={`flex-1 py-2.5 text-center rounded-xl font-bold text-xs sm:text-sm transition-all ${mode === 'login' ? 'bg-white text-indigo-900 shadow-sm' : 'text-slate-600'
              }`}
          >
            {t('login')}
          </button>
          <button
            type="button"
            onClick={() => { setMode('signup'); setError(''); setInfoMessage(''); }}
            className={`flex-1 py-2.5 text-center rounded-xl font-bold text-xs sm:text-sm transition-all ${mode === 'signup' ? 'bg-white text-indigo-900 shadow-sm' : 'text-slate-600'
              }`}
          >
            {t('signup')}
          </button>
          <button
            type="button"
            onClick={() => { setMode('gov_login'); setError(''); setInfoMessage(''); }}
            className={`flex-1 py-2.5 text-center rounded-xl font-bold text-xs sm:text-sm transition-all ${mode === 'gov_login' ? 'bg-indigo-900 text-white shadow-sm' : 'text-slate-600'
              }`}
          >
            {t('governmentTab')}
          </button>
        </div>

        {/* Read aloud help */}
        <div className="flex justify-end mb-4">
          <button
            type="button"
            onClick={() => speak(mode === 'signup' ? 'auth_signup' : 'auth_login')}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-amber-100 text-amber-900 rounded-full text-xs font-bold"
          >
            <Volume2 className="w-4 h-4 text-saffron-600" />
            <span>{t('readAloud')}</span>
          </button>
        </div>

        {/* Error / Info message card */}
        {error && (
          <div className="mb-4 p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm font-semibold">
            {error}
          </div>
        )}
        {infoMessage && (
          <div className="mb-4 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold">
            {infoMessage}
          </div>
        )}

        {/* Form fields */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'forgot' || mode === 'forgot_confirm' ? (
            <>
              <div className="flex items-center justify-between mb-1">
                <h2 className="text-lg font-extrabold text-indigo-900">
                  {mode === 'forgot' ? 'Reset Password' : 'Enter OTP & New Password'}
                </h2>
                <button
                  type="button"
                  onClick={() => { setMode('login'); setError(''); setInfoMessage(''); }}
                  className="inline-flex items-center space-x-1 text-xs font-bold text-saffron-700 hover:text-saffron-800"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Login</span>
                </button>
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1.5">
                  {t('emailLabel')}
                </label>
                <div className="relative">
                  <Mail className="w-5 h-5 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={mode === 'gov_login' ? 'government@email.com' : 'artisan@email.com'}
                    className="w-full pl-11 pr-4 py-3.5 rounded-xl border border-slate-300 focus:border-saffron-600 focus:ring-2 focus:ring-saffron-500/20 bg-white text-slate-900 text-base font-medium outline-none"
                  />
                </div>
              </div>

              {mode === 'forgot_confirm' && (
                <>
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-1.5">
                      OTP Code
                    </label>
                    <div className="relative">
                      <ShieldCheck className="w-5 h-5 absolute left-3.5 top-1/2 -translate-y-1/2 text-saffron-600" />
                      <input
                        type="text"
                        required
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                        placeholder="123456"
                        className="w-full pl-11 pr-4 py-3.5 rounded-xl border-2 border-saffron-500 bg-white text-slate-900 text-lg font-bold tracking-widest outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-1.5">
                      New Password (min 8 characters)
                    </label>
                    <div className="relative">
                      <KeyRound className="w-5 h-5 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full pl-11 pr-4 py-3.5 rounded-xl border border-slate-300 focus:border-saffron-600 focus:ring-2 focus:ring-saffron-500/20 bg-white text-slate-900 text-base font-medium outline-none"
                      />
                    </div>
                  </div>
                </>
              )}
            </>
          ) : mode !== 'verify' ? (
            <>
              {mode === 'signup' && (
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1.5">
                    {t('artisanNameLabel')}
                  </label>
                  <div className="relative">
                    <User className="w-5 h-5 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder={t('artisanNamePlaceholder') || "e.g. Rukmini Devi"}
                      className="w-full pl-11 pr-4 py-3.5 rounded-xl border border-slate-300 focus:border-saffron-600 focus:ring-2 focus:ring-saffron-500/20 bg-white text-slate-900 text-base font-medium outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1.5">
                  {t('emailLabel')}
                </label>
                <div className="relative">
                  <Mail className="w-5 h-5 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={mode === 'gov_login' ? 'government@email.com' : 'artisan@email.com'}
                    className="w-full pl-11 pr-4 py-3.5 rounded-xl border border-slate-300 focus:border-saffron-600 focus:ring-2 focus:ring-saffron-500/20 bg-white text-slate-900 text-base font-medium outline-none"
                  />
                </div>
              </div>

              {mode === 'signup' && (
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1.5">
                    Phone Number
                  </label>
                  <div className="relative">
                    <Phone className="w-5 h-5 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="w-full pl-11 pr-4 py-3.5 rounded-xl border border-slate-300 focus:border-saffron-600 focus:ring-2 focus:ring-saffron-500/20 bg-white text-slate-900 text-base font-medium outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-sm font-bold text-slate-700">
                    {t('passwordLabel')}
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => { setMode('forgot'); setError(''); setInfoMessage(''); }}
                      className="text-xs font-bold text-saffron-700 hover:text-saffron-800 hover:underline"
                    >
                      Forgot Password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <KeyRound className="w-5 h-5 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-11 pr-4 py-3.5 rounded-xl border border-slate-300 focus:border-saffron-600 focus:ring-2 focus:ring-saffron-500/20 bg-white text-slate-900 text-base font-medium outline-none"
                  />
                </div>
              </div>
            </>
          ) : (
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1.5">
                {t('verificationCodeLabel')}
              </label>
              <div className="relative">
                <ShieldCheck className="w-5 h-5 absolute left-3.5 top-1/2 -translate-y-1/2 text-saffron-600" />
                <input
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="123456"
                  className="w-full pl-11 pr-4 py-3.5 rounded-xl border-2 border-saffron-500 bg-white text-slate-900 text-lg font-bold tracking-widest outline-none"
                />
              </div>
            </div>
          )}

          {/* Primary Action Button */}
          <div className="pt-4">
            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[58px] bg-saffron-600 hover:bg-saffron-700 active:bg-saffron-800 disabled:opacity-60 text-white font-extrabold text-lg rounded-2xl shadow-sm flex items-center justify-center space-x-2 transition-transform active:scale-[0.98]"
            >
              <span>
                {loading
                  ? '...'
                  : mode === 'forgot'
                    ? 'Send OTP'
                    : mode === 'forgot_confirm'
                      ? 'Reset Password'
                      : mode === 'verify'
                        ? t('verifyCodeBtn')
                        : mode === 'gov_login'
                          ? t('governmentSignIn')
                          : mode === 'login'
                            ? t('submitLogin')
                          : t('submitSignup')}
              </span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        </form>
      </div>

      <div className="text-center py-4 text-xs text-slate-400 font-medium">
        Kaarigar • Powered by AWS & Gemini
      </div>
    </div>
  );
}
