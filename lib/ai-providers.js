// คิดถึง (KidTeung) v7.0 — Multi-Provider Zero-API Cloud AI Waterfall
// Gives EVERY user (even elderly users who never heard of "API") equal access to a real, living AI!
// Priority:
//   1. Gemini Key Pool (personalKey / GEMINI_API_KEYS / GEMINI_API_KEY) — handled by lib/gemini.js
//   2. Groq Free Cloud Pool (GROQ_API_KEYS / GROQ_API_KEY)
//   3. Cerebras Free Cloud Pool (CEREBRAS_API_KEYS / CEREBRAS_API_KEY)
//   4. OpenRouter Free Cloud Pool (OPENROUTER_API_KEYS / OPENROUTER_API_KEY)
//   5. Pollinations Official Zero-Key Public Cloud AI (works with ZERO API keys!)
//   6. Living Soul Engine (lib/living-brain.js) — warm, contextual, never lifeless!

const keyCooldowns = new Map();
let lastPollinationsCallAt = 0;
const POLLINATIONS_COOLDOWN_MS = 46_000;

function parseKeyList(...envVals) {
  const keys = [];
  for (const raw of envVals) {
    if (!raw) continue;
    for (const part of String(raw).split(/[\s,;]+/)) {
      const k = part.trim();
      if (k && !keys.includes(k)) keys.push(k);
    }
  }
  return keys;
}

function getAvailableKey(poolName, keys) {
  const now = Date.now();
  for (const k of keys) {
    const until = keyCooldowns.get(`${poolName}:${k}`) || 0;
    if (until <= now) return k;
  }
  return null;
}

function markKeyCooldown(poolName, key, ms = 60_000) {
  keyCooldowns.set(`${poolName}:${key}`, Date.now() + ms);
}

function getGeminiKeyPool(personalKey = '') {
  return parseKeyList(personalKey, process.env.GEMINI_API_KEYS, process.env.GEMINI_API_KEY);
}

function hasAnyServerCloudKey() {
  return (
    parseKeyList(
      process.env.GEMINI_API_KEYS,
      process.env.GEMINI_API_KEY,
      process.env.GROQ_API_KEYS,
      process.env.GROQ_API_KEY,
      process.env.CEREBRAS_API_KEYS,
      process.env.CEREBRAS_API_KEY,
      process.env.OPENROUTER_API_KEYS,
      process.env.OPENROUTER_API_KEY
    ).length > 0
  );
}

function buildOpenAiMessages(systemInstruction, historyMessages = [], extraPrompt = '', maxTurns = 24) {
  const messages = [{ role: 'system', content: systemInstruction }];
  for (const m of (historyMessages || []).slice(-maxTurns)) {
    if (m.isUnsent || m.is_unsent) continue;
    const text = String(m.content || '').trim();
    if (!text) continue;
    messages.push({ role: m.role === 'user' ? 'user' : 'assistant', content: text });
  }
  if (extraPrompt) {
    messages.push({ role: 'user', content: extraPrompt });
  }
  return messages;
}

async function callOpenAiCompatible({ url, apiKey, model, messages, extraHeaders = {}, timeoutMs = 14000 }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        ...extraHeaders,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.85,
        max_tokens: 320,
      }),
      signal: ctrl.signal,
    });
    if (res.status === 429 || res.status === 402) {
      const err = new Error(`RATE_LIMIT_${res.status}`);
      err.isRateLimit = true;
      throw err;
    }
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}: ${txt.slice(0, 120)}`);
    }
    const data = await res.json();
    const out = String(data?.choices?.[0]?.message?.content || '').trim();
    return out || null;
  } finally {
    clearTimeout(timer);
  }
}

async function callPollinationsZeroKey({ systemInstruction, historyMessages, extraPrompt }) {
  const now = Date.now();
  if (now - lastPollinationsCallAt < POLLINATIONS_COOLDOWN_MS) {
    return null;
  }
  lastPollinationsCallAt = now;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 14000);
  try {
    const messages = buildOpenAiMessages(systemInstruction, historyMessages, extraPrompt, 12);
    const res = await fetch('https://text.pollinations.ai/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'openai',
        messages,
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const text = (await res.text()).trim();
    if (!text || text.startsWith('{') || /FREE_LIMIT|rate limit|error/i.test(text.slice(0, 80))) {
      return null;
    }
    return text;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Try all free cloud fallback providers in order (Groq -> Cerebras -> OpenRouter -> Pollinations Zero-Key)
async function callFreeCloudFallback({
  systemInstruction,
  historyMessages = [],
  extraPrompt = '',
  allowPublicZeroKey = true,
  onAlert = () => {},
}) {
  const messages = buildOpenAiMessages(systemInstruction, historyMessages, extraPrompt, 24);

  // 1. Groq Free Tier Pool (blazing fast Llama 3.3 70B)
  const groqKeys = parseKeyList(process.env.GROQ_API_KEYS, process.env.GROQ_API_KEY);
  const groqKey = getAvailableKey('groq', groqKeys);
  if (groqKey) {
    for (const model of ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant']) {
      try {
        const out = await callOpenAiCompatible({
          url: 'https://api.groq.com/openai/v1/chat/completions',
          apiKey: groqKey,
          model,
          messages,
        });
        if (out) return { text: out, provider: `groq:${model}` };
      } catch (err) {
        if (err.isRateLimit) markKeyCooldown('groq', groqKey, 60_000);
        onAlert(`[groq:${model}] ${err.message}`);
      }
    }
  }

  // 2. Cerebras Free Tier Pool (1M free tokens/day!)
  const cerebrasKeys = parseKeyList(process.env.CEREBRAS_API_KEYS, process.env.CEREBRAS_API_KEY);
  const cerebrasKey = getAvailableKey('cerebras', cerebrasKeys);
  if (cerebrasKey) {
    for (const model of ['llama-3.3-70b', 'llama3.1-8b']) {
      try {
        const out = await callOpenAiCompatible({
          url: 'https://api.cerebras.ai/v1/chat/completions',
          apiKey: cerebrasKey,
          model,
          messages,
        });
        if (out) return { text: out, provider: `cerebras:${model}` };
      } catch (err) {
        if (err.isRateLimit) markKeyCooldown('cerebras', cerebrasKey, 60_000);
        onAlert(`[cerebras:${model}] ${err.message}`);
      }
    }
  }

  // 3. OpenRouter Free Models Pool (:free models)
  const orKeys = parseKeyList(process.env.OPENROUTER_API_KEYS, process.env.OPENROUTER_API_KEY);
  const orKey = getAvailableKey('openrouter', orKeys);
  if (orKey) {
    for (const model of ['google/gemma-3-27b-it:free', 'meta-llama/llama-3.3-70b-instruct:free']) {
      try {
        const out = await callOpenAiCompatible({
          url: 'https://openrouter.ai/api/v1/chat/completions',
          apiKey: orKey,
          model,
          messages,
          extraHeaders: {
            'HTTP-Referer': process.env.RENDER_EXTERNAL_URL || 'https://kidteung-chat.onrender.com',
            'X-Title': 'KidTeung',
          },
        });
        if (out) return { text: out, provider: `openrouter:${model}` };
      } catch (err) {
        if (err.isRateLimit) markKeyCooldown('openrouter', orKey, 60_000);
        onAlert(`[openrouter:${model}] ${err.message}`);
      }
    }
  }

  // 4. Pollinations Official Zero-Key Public Cloud AI (works even with ZERO keys configured!)
  if (allowPublicZeroKey && process.env.NODE_ENV !== 'test' && !process.env.KIDTEUNG_DISABLE_PUBLIC_AI) {
    const polyOut = await callPollinationsZeroKey({ systemInstruction, historyMessages, extraPrompt });
    if (polyOut) return { text: polyOut, provider: 'pollinations-free' };
  }

  return null;
}

module.exports = {
  getGeminiKeyPool,
  getAvailableKey,
  markKeyCooldown,
  hasAnyServerCloudKey,
  callFreeCloudFallback,
  parseKeyList,
};
