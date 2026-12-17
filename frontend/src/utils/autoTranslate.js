import { translateTextsBatch } from '../api';

// Stores the original source text and last value applied by autoTranslate
const originalNodeText = new WeakMap();
const lastAppliedNodeValue = new WeakMap();
const originalPlaceholder = new WeakMap();
const lastAppliedPlaceholder = new WeakMap();
const cacheByLang = {};
const inflightByLang = {};

function getLangCache(lang) {
  if (!cacheByLang[lang]) {
    try {
      const raw = localStorage.getItem(`kaarigar_ui_tr_${lang}`);
      cacheByLang[lang] = raw ? JSON.parse(raw) : {};
    } catch {
      cacheByLang[lang] = {};
    }
  }
  return cacheByLang[lang];
}

function saveLangCache(lang) {
  try {
    const entries = Object.entries(cacheByLang[lang] || {});
    // Keep cache bounded to most recent 400 phrases per language
    const trimmed = entries.length > 400 ? Object.fromEntries(entries.slice(-400)) : cacheByLang[lang];
    localStorage.setItem(`kaarigar_ui_tr_${lang}`, JSON.stringify(trimmed));
  } catch {
    // ignore quota errors
  }
}

function shouldSkipElement(el) {
  if (!el) return true;
  if (el.closest?.('[data-no-translate="true"]')) return true;
  const tag = el.tagName;
  return tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'SVG' || tag === 'CODE' || tag === 'PRE';
}

function isTranslatableString(raw, targetLang) {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (trimmed.length < 2 || trimmed.length > 450) return false;
  // Skip pure numbers, prices, emails, URLs, or brand names
  if (/^[₹$€£0-9.,:%/+\-–—•*✓ℹ️✨↔🛒📞() ]+$/.test(trimmed)) return false;
  if (/^https?:\/\//i.test(trimmed)) return false;
  if (trimmed.includes('@') && !trimmed.includes(' ')) return false;
  if (/^KAARIGAR$/i.test(trimmed)) return false;

  if (targetLang === 'en') {
    // Only translate non-Latin script strings back to English when user switches to English
    return /[^\u0000-\u024F\u2000-\u206F₹•✓]/u.test(trimmed);
  }
  // Translate any string containing English/Latin letters
  return /[A-Za-z]{2,}/.test(trimmed);
}

function preserveEdgeSpaces(original, translated) {
  const lead = original.match(/^\s*/)?.[0] || '';
  const trail = original.match(/\s*$/)?.[0] || '';
  return `${lead}${translated}${trail}`;
}

export function runAutoTranslatePass(lang, disabled = false) {
  if (typeof document === 'undefined' || !document.body) return;

  const root = document.body;
  const cache = getLangCache(lang);
  const missingSet = new Set();
  const pendingNodes = [];
  const pendingInputs = [];

  // 1. Walk all text nodes
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.parentElement || shouldSkipElement(node.parentElement)) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  let node;
  while ((node = walker.nextNode())) {
    const current = node.nodeValue || '';
    if (!originalNodeText.has(node)) {
      if (!current.trim()) continue;
      originalNodeText.set(node, current);
    } else if (lastAppliedNodeValue.get(node) !== current) {
      // React rendered a new value on this text node; record it as the new source
      originalNodeText.set(node, current);
    }

    const source = originalNodeText.get(node);
    if (disabled) {
      if (node.nodeValue !== source) {
        node.nodeValue = source;
        lastAppliedNodeValue.set(node, source);
      }
      continue;
    }

    const key = source.trim();
    if (!isTranslatableString(source, lang)) {
      if (node.nodeValue !== source) {
        node.nodeValue = source;
        lastAppliedNodeValue.set(node, source);
      }
      continue;
    }

    if (cache[key]) {
      const nextVal = preserveEdgeSpaces(source, cache[key]);
      if (node.nodeValue !== nextVal) {
        node.nodeValue = nextVal;
      }
      lastAppliedNodeValue.set(node, nextVal);
    } else {
      if (node.nodeValue !== source) {
        node.nodeValue = source;
      }
      lastAppliedNodeValue.set(node, source);
      missingSet.add(key);
      pendingNodes.push({ node, source, key });
    }
  }

  // 2. Walk input/textarea placeholders
  const inputs = root.querySelectorAll('input[placeholder], textarea[placeholder]');
  inputs.forEach((el) => {
    if (shouldSkipElement(el)) return;
    const currentPh = el.getAttribute('placeholder') || '';
    if (!originalPlaceholder.has(el)) {
      if (!currentPh.trim()) return;
      originalPlaceholder.set(el, currentPh);
    } else if (lastAppliedPlaceholder.get(el) !== currentPh) {
      originalPlaceholder.set(el, currentPh);
    }

    const sourcePh = originalPlaceholder.get(el);
    if (disabled) {
      if (el.getAttribute('placeholder') !== sourcePh) el.setAttribute('placeholder', sourcePh);
      lastAppliedPlaceholder.set(el, sourcePh);
      return;
    }

    const key = sourcePh.trim();
    if (!isTranslatableString(sourcePh, lang)) {
      if (el.getAttribute('placeholder') !== sourcePh) el.setAttribute('placeholder', sourcePh);
      lastAppliedPlaceholder.set(el, sourcePh);
      return;
    }

    if (cache[key]) {
      if (el.getAttribute('placeholder') !== cache[key]) el.setAttribute('placeholder', cache[key]);
      lastAppliedPlaceholder.set(el, cache[key]);
    } else {
      if (el.getAttribute('placeholder') !== sourcePh) el.setAttribute('placeholder', sourcePh);
      lastAppliedPlaceholder.set(el, sourcePh);
      missingSet.add(key);
      pendingInputs.push({ el, key });
    }
  });

  if (disabled || missingSet.size === 0) return;

  // Filter out phrases already in-flight for this language
  if (!inflightByLang[lang]) inflightByLang[lang] = new Set();
  const toFetch = Array.from(missingSet).filter((k) => !inflightByLang[lang].has(k));
  if (toFetch.length === 0) return;

  // Chunk into batches of 35
  const chunk = toFetch.slice(0, 35);
  chunk.forEach((k) => inflightByLang[lang].add(k));

  translateTextsBatch(chunk, lang)
    .then((textMap) => {
      let updated = false;
      for (const [orig, tr] of Object.entries(textMap || {})) {
        if (tr) {
          cache[orig] = tr;
          updated = true;
        }
      }
      if (updated) {
        saveLangCache(lang);
        pendingNodes.forEach(({ node: n, source, key }) => {
          if (cache[key] && n.isConnected) {
            const val = preserveEdgeSpaces(source, cache[key]);
            n.nodeValue = val;
            lastAppliedNodeValue.set(n, val);
          }
        });
        pendingInputs.forEach(({ el, key }) => {
          if (cache[key] && el.isConnected) {
            el.setAttribute('placeholder', cache[key]);
            lastAppliedPlaceholder.set(el, cache[key]);
          }
        });
      }
    })
    .finally(() => {
      chunk.forEach((k) => inflightByLang[lang].delete(k));
      // If more strings remain uncached, continue next batch
      if (toFetch.length > 35) {
        setTimeout(() => runAutoTranslatePass(lang, disabled), 50);
      }
    });
}
