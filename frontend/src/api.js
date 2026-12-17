/**
 * KalaMitra API Client with Cognito ID Token Injection, Error Handling, and Offline/Mock Mode.
 */
import { Amplify } from 'aws-amplify';
import {
  signIn as amplifySignIn,
  signUp as amplifySignUp,
  confirmSignUp as amplifyConfirmSignUp,
  resetPassword as amplifyResetPassword,
  confirmResetPassword as amplifyConfirmResetPassword,
  signOut as amplifySignOut,
  getCurrentUser as amplifyGetCurrentUser,
  fetchAuthSession,
} from 'aws-amplify/auth';

const isMock = import.meta.env.VITE_MOCK === 'true' || !import.meta.env.VITE_USER_POOL_ID;
export { isMock };
const API_URL = import.meta.env.VITE_API_URL || '';

// Configure AWS Amplify in real backend mode
if (!isMock && import.meta.env.VITE_USER_POOL_ID) {
  try {
    Amplify.configure({
      Auth: {
        Cognito: {
          userPoolId: import.meta.env.VITE_USER_POOL_ID,
          userPoolClientId: import.meta.env.VITE_USER_POOL_CLIENT_ID,
          loginWith: { email: true },
        },
      },
    });
  } catch (err) {
    console.warn('Amplify config notice:', err);
  }
}

// =============================================================================
// REALISTIC MOCK STORAGE FOR TESTING BEFORE BACKEND DEPLOYMENT
// =============================================================================
const MOCK_STORAGE_KEY_PRODUCTS = 'kalamitra_mock_products';
const MOCK_STORAGE_KEY_USER = 'kalamitra_mock_user';

const INITIAL_MOCK_PRODUCTS = [];

function getMockProducts() {
  const data = localStorage.getItem(MOCK_STORAGE_KEY_PRODUCTS);
  if (!data) {
    return [];
  }
  try {
    return JSON.parse(data);
  } catch {
    return [];
  }
}

function saveMockProducts(products) {
  localStorage.setItem(MOCK_STORAGE_KEY_PRODUCTS, JSON.stringify(products));
}

// Clear any legacy mock user and products on startup to prevent session confusion
if (typeof window !== 'undefined') {
  try {
    localStorage.removeItem(MOCK_STORAGE_KEY_USER);
    localStorage.removeItem(MOCK_STORAGE_KEY_PRODUCTS);
  } catch {}
}

// =============================================================================
// AUTHENTICATION METHODS
// =============================================================================
export async function apiSignOut() {
  try {
    await amplifySignOut({ global: false }).catch(() => {});
  } catch (err) {
    console.warn('Sign out warning:', err);
  }
  if (typeof window !== 'undefined') {
    try {
      const keysToRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('CognitoIdentityServiceProvider') || k.startsWith('kalamitra_') || k.startsWith('kaarigar_'))) {
          if (k !== 'kalamitra_lang') {
            keysToRemove.push(k);
          }
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
      sessionStorage.clear();
    } catch {}
  }
}

export async function apiLogin(email, password) {
  // Always clean out previous session and storage first so accounts never overlap
  await apiSignOut();

  let result;
  try {
    result = await amplifySignIn({ username: email, password });
  } catch (err) {
    if (err.message && /already.*signed.*in/i.test(err.message)) {
      await apiSignOut();
      result = await amplifySignIn({ username: email, password });
    } else {
      throw err;
    }
  }

  if (!result.isSignedIn) {
    if (result.nextStep?.signInStep === 'CONFIRM_SIGN_UP_STEP') {
      throw new Error('Account unconfirmed. Please enter your verification code.');
    }
    throw new Error(`Sign in not complete: ${result.nextStep?.signInStep || 'Action required'}.`);
  }

  const session = await fetchAuthSession({ forceRefresh: true });
  const user = await amplifyGetCurrentUser();
  const tokenName = session.tokens?.idToken?.payload?.name;
  if (tokenName) {
    try { localStorage.setItem('kaarigar_user_name', tokenName); } catch {}
  }
  return {
    ...user,
    email: user.signInDetails?.loginId || user.username || email,
    sub: session.tokens?.idToken?.payload?.sub,
    name: tokenName || localStorage.getItem('kaarigar_user_name') || '',
  };
}

export async function apiSignUp(email, password, name = '', phone = '') {
  // Clear any existing session & stored cache before new sign-up
  await apiSignOut();

  const cleanName = (name || '').trim();
  if (cleanName) {
    try { localStorage.setItem('kaarigar_user_name', cleanName); } catch {}
  }

  const cleanPhone = (phone || '').replace(/[\s-]/g, '');
  let normalizedPhone = '';
  if (cleanPhone) {
    normalizedPhone = cleanPhone.startsWith('+') ? cleanPhone : `+91${cleanPhone.replace(/^0+/, '')}`;
    try { localStorage.setItem('kaarigar_user_phone', normalizedPhone); } catch {}
  }

  const userAttributes = { email };
  if (cleanName) {
    userAttributes.name = cleanName;
  }
  if (normalizedPhone) {
    userAttributes.phone_number = normalizedPhone;
  }

  return await amplifySignUp({
    username: email,
    password,
    options: { userAttributes },
  });
}

export async function apiConfirmSignUp(email, code) {
  return await amplifyConfirmSignUp({ username: email, confirmationCode: code });
}

export async function apiResetPassword(email) {
  return await amplifyResetPassword({ username: email });
}

export async function apiConfirmResetPassword(email, code, newPassword) {
  return await amplifyConfirmResetPassword({
    username: email,
    confirmationCode: code,
    newPassword,
  });
}

export async function apiGetCurrentUser() {
  try {
    const session = await fetchAuthSession();
    if (!session.tokens?.idToken) return null;
    const user = await amplifyGetCurrentUser();
    const tokenName = session.tokens.idToken.payload.name;
    if (tokenName) {
      try { localStorage.setItem('kaarigar_user_name', tokenName); } catch {}
    }
    return {
      ...user,
      email: user.signInDetails?.loginId || user.username,
      sub: session.tokens.idToken.payload.sub,
      name: tokenName || localStorage.getItem('kaarigar_user_name') || '',
    };
  } catch {
    return null;
  }
}

// Helper to get authorization headers
async function getAuthHeaders() {
  if (isMock) return { 'Content-Type': 'application/json' };
  try {
    const session = await fetchAuthSession();
    const token = session.tokens?.idToken?.toString();
    return {
      'Content-Type': 'application/json',
      Authorization: token ? `Bearer ${token}` : '',
    };
  } catch {
    return { 'Content-Type': 'application/json' };
  }
}

// Core fetch wrapper
async function request(endpoint, options = {}) {
  if (!navigator.onLine) {
    throw new Error('OFFLINE: Please check your internet connection.');
  }

  const isPublicEndpoint = endpoint.startsWith('/shop') || endpoint.startsWith('/enquiry') || endpoint.startsWith('/tts');
  const headers = isPublicEndpoint ? { 'Content-Type': 'application/json' } : await getAuthHeaders();

  if (!isMock && !headers.Authorization && !isPublicEndpoint) {
    throw new Error('Your session has expired. Please log in again to continue.');
  }

  const url = `${API_URL}${endpoint}`;

  const res = await fetch(url, {
    ...options,
    cache: 'no-store',
    headers: {
      ...headers,
      ...(options.headers || {}),
    },
  });

  if (res.status === 401 && !isPublicEndpoint) {
    throw new Error('Your session has expired or you are not signed in. Please log in again.');
  }

  if (res.status === 429) {
    throw new Error('DAILY_LIMIT_EXCEEDED: Daily AI limit reached (20 actions per day). Please try again tomorrow.');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Server request failed with status ${res.status}`);
  }

  return data;
}

// =============================================================================
// PRODUCT & BUSINESS APIS
// =============================================================================

/**
 * Requests a presigned S3 upload URL for an image asset.
 */
export async function getUploadUrl(contentType = 'image/jpeg') {
  if (isMock) {
    const fileUuid = 'mock-' + Date.now();
    const ext = contentType === 'image/png' ? '.png' : '.jpg';
    return {
      uploadUrl: 'mock-s3-presigned-url',
      key: `tmp/mock-artisan-101/${fileUuid}${ext}`,
      expiresIn: 300,
    };
  }
  return request('/upload-url', {
    method: 'POST',
    body: JSON.stringify({ contentType }),
  });
}

/**
 * Uploads a file blob directly to S3 via presigned PUT URL.
 */
export async function uploadToS3(uploadUrl, fileBlob, contentType = 'image/jpeg') {
  if (isMock) {
    await new Promise((resolve) => setTimeout(resolve, 300));
    return { ok: true };
  }
  const res = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': contentType },
    body: fileBlob,
  });
  if (!res.ok) {
    throw new Error(`Failed to upload photo to S3 (status ${res.status})`);
  }
  return { ok: true };
}

/**
 * Calls Rekognition /enhance endpoint to analyze image quality and detect category.
 */
export async function enhanceImage(key) {
  if (isMock) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    return {
      quality: { brightness: 75, sharpness: 80, contrast: 70 },
      tips: [
        'Photo quality looks great! Lighting and craft details are clear.',
        'High contrast against the surface highlights artisan craft details.'
      ],
      rawLabels: ['Handcrafted', 'Artisan'],
    };
  }
  return request('/enhance', {
    method: 'POST',
    body: JSON.stringify({ key }),
  });
}

/**
 * Calls Gemini /catalog endpoint to generate bilingual e-commerce title, story, and tags.
 */
export async function generateCatalog({ transcript, language = 'hi-IN', category, imageKey }) {
  if (isMock) {
    await new Promise((resolve) => setTimeout(resolve, 600));
    return {
      title_en: 'Heritage Handcrafted Artisan Craft',
      title_hi: 'पारंपरिक हस्तनिर्मित कारीगरी शिल्प',
      description_en: 'Authentic handmade creation crafted with dedication and heritage techniques passed down through generations. Beautifully textured and rich in Indian cultural tradition.',
      description_hi: 'पीढ़ियों से चली आ रही पारंपरिक कारीगरी से तैयार किया गया शुद्ध हस्तशिल्प। भारतीय संस्कृति और कला का अनुपम संगम।',
      detected_language: language,
    };
  }
  return request('/catalog', {
    method: 'POST',
    body: JSON.stringify({ transcript, language, category, imageKey }),
  });
}

/**
 * Calls /price endpoint to compute fair-trade price range, cost breakdown, and reasoning.
 */
export async function getPriceRecommendation({ category = 'handicrafts', materialCostInr, hoursOfWork, quantity = 1, imageKey, description = '' }) {
  if (isMock) {
    await new Promise((resolve) => setTimeout(resolve, 400));
    const mat = Number(materialCostInr) || 200;
    const hrs = Number(hoursOfWork) || 2;
    const qty = Number(quantity) || 1;
    const unitMat = mat / qty;
    const unitLabour = (hrs * 100) / qty;
    const floor = unitMat + unitLabour;
    const suggested = Math.round((floor * 1.35) / 10) * 10;
    const min = Math.round((floor * 1.1) / 10) * 10;
    const max = Math.round((floor * 1.75) / 10) * 10;
    return {
      min_price: min,
      suggested_price: suggested,
      max_price: max,
      reasoning_en: `Fair trade price covers ₹${Math.round(unitMat)} in materials, ₹${Math.round(unitLabour)} in artisan wages (₹100/hr benchmark), plus a 35% sustainable artisan profit margin.`,
      reasoning_hi: `यह न्यायसंगत मूल्य ₹${Math.round(unitMat)} सामग्री लागत, ₹${Math.round(unitLabour)} कारीगर मजदूरी (₹100 प्रति घंटा) और 35% लाभ जोड़कर तय किया गया है।`,
      breakdown: {
        material: Math.round(unitMat),
        labour: Math.round(unitLabour),
        margin: Math.round(suggested - floor),
      },
      tips: [
        'Mention the hours of handmade effort in your product story to justify premium pricing.',
        'Bundle with complementary items or small craft gifts for higher order value.',
        'Offer festive or gift packaging for special occasions.'
      ],
    };
  }
  return request('/price', {
    method: 'POST',
    body: JSON.stringify({ category: category || 'handicrafts', materialCostInr, hoursOfWork, quantity, imageKey, description }),
  });
}
export async function getProducts() {
  if (isMock) {
    return { products: getMockProducts(), count: getMockProducts().length };
  }
  return request(`/products?_t=${Date.now()}`, { method: 'GET' });
}

export async function saveProduct(productData) {
  const currentArtisanName = productData.artisanName || (typeof localStorage !== 'undefined' ? localStorage.getItem('kaarigar_user_name') : '') || '';
  const payload = { ...productData, artisanName: currentArtisanName };

  if (isMock) {
    const list = getMockProducts();
    const newProd = {
      ...payload,
      productId: 'prod-' + Date.now(),
      ownerId: 'mock-artisan-101',
      shopId: 'mock-artisan-101',
      imageUrl: productData.imageUrl || productData.finalDataUrl || productData.previewUrl || 'https://images.unsplash.com/photo-1610030469983-98e550d6193c?auto=format&fit=crop&w=600&q=80',
      createdAt: new Date().toISOString(),
    };
    list.unshift(newProd);
    saveMockProducts(list);
    return { product: newProd };
  }
  return request('/products', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function deleteProduct(productId) {
  if (isMock) {
    const list = getMockProducts().filter((p) => p.productId !== productId);
    saveMockProducts(list);
    return { ok: true, deletedProductId: productId };
  }
  return request(`/products?productId=${productId}`, { method: 'DELETE' });
}

export async function getShop(shopId) {
  if (isMock) {
    const list = getMockProducts();
    return { shopId, products: list, count: list.length, artisanName: 'Bharat Artisan' };
  }
  return request(`/shop/${shopId}`, { method: 'GET' });
}

export async function getMarketplaceShops() {
  if (isMock) {
    const list = getMockProducts();
    return {
      shopId: 'all',
      shops: [],
      products: list,
      count: list.length,
    };
  }
  return request('/shop/all', { method: 'GET' });
}

export async function submitEnquiry(enquiryData) {
  if (isMock) {
    return { ok: true, enquiryId: 'enq-' + Date.now(), message: 'Enquiry submitted successfully' };
  }
  return request('/enquiry', {
    method: 'POST',
    body: JSON.stringify(enquiryData),
  });
}

export async function saveEnquiryNote(shopId, enquiryId, artisanNote) {
  if (isMock) {
    return { ok: true, artisanNote };
  }
  return request('/enquiry', {
    method: 'POST',
    body: JSON.stringify({ action: 'saveNote', shopId, enquiryId, artisanNote }),
  });
}

export async function submitBuyerFeedback(feedbackData) {
  if (isMock) {
    return { ok: true, feedbackId: 'fb-' + Date.now() };
  }
  return request('/enquiry', {
    method: 'POST',
    body: JSON.stringify({ action: 'submitFeedback', ...feedbackData }),
  });
}

export async function getStats() {
  if (isMock) {
    return {
      productsCount: 0,
      enquiriesCount: 0,
      enquiries: [],
      estimatedMinutesSaved: 0,
      isEstimate: true,
      note: 'Based on 15 mins saved per product cataloged',
    };
  }
  return request(`/stats?_t=${Date.now()}`, { method: 'GET' });
}

export async function translateProductTitles(products, targetLang) {
  if (!products?.length || !targetLang || targetLang === 'en' || isMock) return {};
  const result = {};
  const toTranslate = [];
  for (const p of products) {
    if (p[`title_${targetLang}`]) {
      result[p.productId] = p[`title_${targetLang}`];
      continue;
    }
    const cacheKey = `kaarigar_tr_${targetLang}_${p.productId}`;
    try {
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        result[p.productId] = cached;
        continue;
      }
    } catch {}
    const sourceTitle = p.title_en || p.title_hi || '';
    if (sourceTitle) {
      toTranslate.push({ id: p.productId, title: sourceTitle });
    }
  }
  if (toTranslate.length === 0) return result;
  try {
    const res = await request('/tts', {
      method: 'POST',
      body: JSON.stringify({ action: 'translate', targetLang, items: toTranslate }),
    });
    const tr = res?.translations || {};
    for (const [id, val] of Object.entries(tr)) {
      if (val) {
        result[id] = val;
        try { localStorage.setItem(`kaarigar_tr_${targetLang}_${id}`, val); } catch {}
      }
    }
  } catch (err) {
    console.warn('Title translation notice:', err);
  }
  return result;
}

export async function translateTextsBatch(texts, targetLang) {
  if (!texts?.length || !targetLang || isMock) return {};
  try {
    const res = await request('/tts', {
      method: 'POST',
      body: JSON.stringify({ action: 'translate', targetLang, texts }),
    });
    return res?.textMap || {};
  } catch (err) {
    console.warn('Batch translation notice:', err);
    return {};
  }
}

export async function exportCatalogCsv() {
  if (isMock) {
    const products = getMockProducts();
    const rows = [
      ['sku', 'title_en', 'title_hi', 'description_en', 'description_hi', 'price_inr', 'image_url'],
      ...products.map((p) => [
        p.productId,
        p.title_en,
        p.title_hi || '',
        p.description_en || '',
        p.description_hi || '',
        p.price,
        p.imageUrl || '',
      ]),
    ];
    const csvRows = rows.map((e) => e.map(val => `"${String(val || '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    // Prefix with UTF-8 BOM so Excel on Windows properly displays Hindi and regional characters
    const blob = new Blob(['\ufeff' + csvRows], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `kaarigar_catalog_export.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
    return { ok: true };
  }

  // Real backend export
  const headers = await getAuthHeaders();
  const res = await fetch(`${API_URL}/export.csv`, { method: 'GET', headers });
  if (!res.ok) throw new Error('Failed to export catalog CSV');
  const text = await res.text();
  // Ensure UTF-8 BOM is present so Microsoft Excel on Windows parses Hindi / regional scripts crisply
  const csvContent = text.startsWith('\ufeff') ? text : '\ufeff' + text;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'kaarigar_catalog_export.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
  return { ok: true };
}

/**
 * Synthesizes dynamic text into natural regional audio using server-side neural TTS.
 */
export async function getSynthesizedAudio(text, language = 'hi') {
  if (isMock) {
    return { audioDataUrl: null };
  }
  return request('/tts', {
    method: 'POST',
    body: JSON.stringify({ text, language }),
  });
}
