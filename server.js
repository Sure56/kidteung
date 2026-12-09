const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// Load .env if exists
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) {
      const k = trimmed.slice(0, eq).trim();
      const v = trimmed.slice(eq + 1).trim();
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

const { initDb, dbGet, dbAll, dbRun, isPostgres } = require('./lib/db');
const {
  encryptText,
  decryptText,
  hashPassword,
  verifyPassword,
  generateToken,
} = require('./lib/crypto');
const {
  generateChatReply,
  generateUnsendReaction,
  analyzeProfilePhoto,
  generateProactiveCheckin,
  synthesizeSpeech,
  generateFastVoiceReply,
  generateIncomingCallGreeting,
  generateSkyLetterReply,
  detectPhotoRequest,
  fetchBreedPetPhoto,
  generateRequestedPhoto,
  extractMemoryFact,
  getApiAlerts,
  hasAnyServerCloudKey,
  DEFAULT_MODEL,
} = require('./lib/gemini');
const { generatePromptPayQrDataUrl } = require('./lib/promptpay');
const {
  getVapidPublicKey,
  savePushSubscription,
  removePushSubscription,
  countUserPushSubscriptions,
  sendPushToUser,
} = require('./lib/push');

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, 'public');
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

// ================= REAL-TIME SSE & RANDOM PROACTIVE SCHEDULER =================
const sseClients = new Map(); // userId -> Set<res>
const proactiveInFlight = new Set();

function computeNextProactiveAt(frequency = 'natural') {
  const now = Date.now();
  let minMs, maxMs;
  if (frequency === 'test') {
    minMs = 45 * 1000;
    maxMs = 90 * 1000;
  } else if (frequency === 'often') {
    minMs = 10 * 60 * 1000;
    maxMs = 25 * 60 * 1000;
  } else {
    minMs = 25 * 60 * 1000;
    maxMs = 90 * 60 * 1000;
  }
  return now + Math.floor(minMs + Math.random() * (maxMs - minMs));
}

function pushUserEvent(userId, eventName, payload) {
  const clients = sseClients.get(userId);
  if (!clients || !clients.size) return;
  const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of clients) {
    try {
      res.write(frame);
    } catch {
      clients.delete(res);
    }
  }
}

async function getPersonaMemoryFacts(personaId, userId) {
  const rows = await dbAll(
    'SELECT id, fact_enc, created_at FROM persona_memories WHERE persona_id = ? AND user_id = ? ORDER BY id DESC LIMIT 35',
    [personaId, userId]
  );
  return rows
    .reverse()
    .map((r) => ({
      id: r.id,
      fact: decryptText(r.fact_enc),
      createdAt: r.created_at,
    }))
    .filter((r) => r.fact);
}

function sanitizeImageDataUrl(val, maxLen = 1_800_000) {
  const s = String(val || '').trim();
  if (!s) return '';
  if (!/^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(s)) return '';
  return s.slice(0, maxLen);
}

async function triggerProactiveForPersona(user, persona, { bypassAntiSpam = false, forcePhoto = false } = {}) {
  if (proactiveInFlight.has(persona.id)) return null;
  proactiveInFlight.add(persona.id);

  try {
    if (!bypassAntiSpam && persona.last_proactive_msg_id) {
      const latest = await dbGet(
        'SELECT id, role FROM messages WHERE persona_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1',
        [persona.id, user.id]
      );
      if (latest && Number(latest.id) === Number(persona.last_proactive_msg_id)) {
        const nextAt = computeNextProactiveAt(persona.proactive_frequency);
        await dbRun('UPDATE personas SET next_proactive_at = ? WHERE id = ?', [nextAt, persona.id]);
        return null;
      }
    }

    const nextAt = computeNextProactiveAt(persona.proactive_frequency);
    await dbRun('UPDATE personas SET next_proactive_at = ? WHERE id = ?', [nextAt, persona.id]);

    pushUserEvent(user.id, 'proactive_typing', {
      personaId: persona.id,
      personaName: persona.name,
    });

    const historyRows = await dbAll(
      'SELECT * FROM messages WHERE persona_id = ? AND user_id = ? ORDER BY id ASC',
      [persona.id, user.id]
    );
    const historyMessages = historyRows.map(serializeMessage);
    const personalKey = decryptText(user.api_key_enc);

    const typingStart = Date.now();
    const shouldSendPhoto =
      forcePhoto ||
      (Boolean(persona.proactive_photo_enabled) &&
        (bypassAntiSpam || Math.random() < 0.45));
    const aiResult = await generateProactiveCheckin({
      apiKey: personalKey,
      user,
      persona,
      historyMessages,
      includePhoto: shouldSendPhoto,
    });

    if (!bypassAntiSpam) {
      const targetMs = Math.min(3500, Math.max(1600, 1200 + aiResult.text.length * 40));
      const elapsed = Date.now() - typingStart;
      if (elapsed < targetMs) await new Promise((r) => setTimeout(r, targetMs - elapsed));
    }

    const aiInsert = await dbRun(
      'INSERT INTO messages (persona_id, user_id, role, content_enc, image_data) VALUES (?, ?, ?, ?, ?)',
      [persona.id, user.id, 'assistant', encryptText(aiResult.text), aiResult.imageData || '']
    );
    const aiMsgId = Number(aiInsert.lastInsertRowid);
    await dbRun('UPDATE personas SET last_proactive_msg_id = ? WHERE id = ?', [aiMsgId, persona.id]);

    const aiMsgRow = await dbGet('SELECT * FROM messages WHERE id = ?', [aiMsgId]);
    const serialized = serializeMessage(aiMsgRow);

    pushUserEvent(user.id, 'proactive_message', {
      personaId: persona.id,
      personaName: persona.name,
      message: serialized,
    });

    // Real Messenger-style OS Web Push notification (works even when phone is locked / app closed)
    const pushBody = serialized.content
      ? serialized.content.replace(/\s+/g, ' ').slice(0, 140)
      : '📷 ส่งรูปภาพถึงคุณ';
    sendPushToUser(user.id, {
      title: persona.name || 'คิดถึง',
      body: pushBody,
      personaId: Number(persona.id),
      type: 'message',
    }).catch(() => {});

    return serialized;
  } catch {
    pushUserEvent(user.id, 'proactive_typing_stop', { personaId: persona.id });
    return null;
  } finally {
    proactiveInFlight.delete(persona.id);
  }
}

function computeNextCallAt(frequency = 'natural') {
  const now = Date.now();
  let minMs, maxMs;
  if (frequency === 'test') {
    minMs = 65 * 1000;
    maxMs = 115 * 1000;
  } else if (frequency === 'often') {
    minMs = 20 * 60 * 1000;
    maxMs = 50 * 60 * 1000;
  } else {
    minMs = 45 * 60 * 1000;
    maxMs = 150 * 60 * 1000;
  }
  return now + Math.floor(minMs + Math.random() * (maxMs - minMs));
}

let lastCronTickAt = 0;

async function runProactiveTick() {
  const userIdSet = new Set();
  for (const [uid, clients] of sseClients.entries()) {
    if (clients && clients.size) userIdSet.add(Number(uid));
  }
  try {
    const pushUsers = await dbAll('SELECT DISTINCT user_id FROM push_subscriptions LIMIT 200');
    for (const row of pushUsers) {
      if (row.user_id) userIdSet.add(Number(row.user_id));
    }
  } catch {}

  if (!userIdSet.size) return 0;
  const now = Date.now();
  let triggeredCount = 0;

  for (const userId of userIdSet) {
    try {
      const user = await dbGet('SELECT * FROM users WHERE id = ?', [userId]);
      if (!user) continue;

      // 1. Check random proactive text/photo check-ins
      const enabledPersonas = await dbAll(
        'SELECT * FROM personas WHERE user_id = ? AND proactive_enabled = 1',
        [userId]
      );

      let triggeredThisTick = false;
      for (const persona of enabledPersonas) {
        const nextScheduled = Number(persona.next_proactive_at || 0);
        if (!nextScheduled) {
          const nextAt = computeNextProactiveAt(persona.proactive_frequency);
          await dbRun('UPDATE personas SET next_proactive_at = ? WHERE id = ?', [nextAt, persona.id]);
          continue;
        }
        if (now >= nextScheduled) {
          triggerProactiveForPersona(user, persona).catch(() => {});
          triggeredThisTick = true;
          triggeredCount += 1;
          break;
        }
      }

      // 2. Check random AI Incoming Calls (v3.0)
      if (!triggeredThisTick) {
        const callPersonas = await dbAll(
          'SELECT * FROM personas WHERE user_id = ? AND proactive_call_enabled = 1',
          [userId]
        );
        for (const persona of callPersonas) {
          const nextCall = Number(persona.next_call_at || 0);
          if (!nextCall) {
            await dbRun('UPDATE personas SET next_call_at = ? WHERE id = ?', [
              computeNextCallAt(persona.proactive_frequency),
              persona.id,
            ]);
            continue;
          }
          if (now >= nextCall) {
            await dbRun('UPDATE personas SET next_call_at = ? WHERE id = ?', [
              computeNextCallAt(persona.proactive_frequency),
              persona.id,
            ]);
            pushUserEvent(userId, 'incoming_call', {
              personaId: Number(persona.id),
              personaName: persona.name,
              relationship: persona.relationship,
              avatarData: persona.avatar_data || '',
            });
            sendPushToUser(userId, {
              title: `📞 ${persona.name} โทรหาคุณ`,
              body: 'แตะเพื่อเปิดแชทรับสายคุยกันได้เลย',
              personaId: Number(persona.id),
              type: 'call',
            }).catch(() => {});
            triggeredCount += 1;
            break;
          }
        }
      }
    } catch {}
  }
  return triggeredCount;
}

function startProactiveScheduler() {
  const timer = setInterval(() => {
    runProactiveTick().catch(() => {});
  }, 10_000);
  timer.unref();
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

// ================= SECURITY: RATE LIMITING & HEADERS (v4.0) =================
const rateBuckets = new Map(); // key -> { count, resetAt }

function getClientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.socket?.remoteAddress || 'unknown';
}

function checkRateLimit(key, maxReqs, windowMs) {
  const now = Date.now();
  let bucket = rateBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    bucket = { count: 0, resetAt: now + windowMs };
    rateBuckets.set(key, bucket);
  }
  bucket.count += 1;
  return bucket.count <= maxReqs;
}

const rateCleanup = setInterval(() => {
  const now = Date.now();
  for (const [k, b] of rateBuckets.entries()) {
    if (now > b.resetAt) rateBuckets.delete(k);
  }
}, 5 * 60 * 1000);
rateCleanup.unref();

function getSecurityHeaders(req) {
  const isHttps =
    req?.headers?.['x-forwarded-proto'] === 'https' || process.env.NODE_ENV === 'production';
  return {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    'Permissions-Policy': 'camera=(), geolocation=(), microphone=(self)',
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self' https://accounts.google.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https://*.googleusercontent.com; media-src 'self' data: blob:; connect-src 'self' https://accounts.google.com; frame-src https://ko-fi.com https://accounts.google.com; frame-ancestors 'none'; base-uri 'self'",
    ...(isHttps ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {}),
  };
}

function sendJson(res, status, data, extraHeaders = {}, req = null) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    ...getSecurityHeaders(req),
    ...extraHeaders,
  });
  res.end(JSON.stringify(data));
}

function parseCookies(req) {
  const cookies = {};
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      cookies[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return cookies;
}

function readJsonBody(req, limitBytes = 6 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limitBytes) {
        const err = new Error('ไฟล์หรือข้อความมีขนาดใหญ่เกินไป');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        const err = new Error('รูปแบบข้อมูลไม่ถูกต้อง (Invalid JSON)');
        err.statusCode = 400;
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

async function getAuthUser(req) {
  const cookies = parseCookies(req);
  const token = cookies.kt_session;
  if (!token) return null;

  const session = await dbGet('SELECT token, user_id, expires_at FROM sessions WHERE token = ?', [token]);
  if (!session) return null;

  if (Number(session.expires_at) < Date.now()) {
    await dbRun('DELETE FROM sessions WHERE token = ?', [token]);
    return null;
  }

  return await dbGet('SELECT * FROM users WHERE id = ?', [session.user_id]);
}

function serializeUser(user) {
  return {
    id: user.id,
    username: user.username,
    nickname: user.nickname || user.username,
    birthday: user.birthday || '',
    interests: user.interests || '',
    bio: user.bio || '',
    hasPersonalApiKey: Boolean(user.api_key_enc),
    theme: user.theme || 'light',
    largeText: Boolean(user.large_text),
    soundEnabled: Boolean(user.sound_enabled),
    aiEngine: user.ai_engine || 'gemini',
    ollamaUrl: user.ollama_url || 'http://localhost:11434',
    ollamaModel: user.ollama_model || 'llama3.2',
    ageVerified18: Boolean(user.age_verified_18),
    allow18Plus: Boolean(user.allow_18_plus),
    wallpaper: user.wallpaper || 'warm',
    supporterTier: user.supporter_tier || 'free',
    supporterUntil: Number(user.supporter_until || 0),
    isSupporterActive:
      user.supporter_tier === 'supporter' ||
      (user.supporter_tier === 'trial' && Number(user.supporter_until || 0) > Date.now()),
    hasRecoverySet: Boolean(user.recovery_hash),
    recoveryQuestion: user.recovery_question || '',
    createdAt: user.created_at,
  };
}

function serializeMessage(row) {
  return {
    id: Number(row.id),
    personaId: Number(row.persona_id),
    role: row.role,
    content: row.is_unsent ? '' : decryptText(row.content_enc),
    imageData: row.is_unsent ? '' : row.image_data || '',
    audioData: row.is_unsent ? '' : row.audio_data || '',
    hearted: Boolean(row.hearted),
    starred: Boolean(row.starred),
    isUnsent: Boolean(row.is_unsent),
    createdAt: row.created_at,
  };
}

function createSessionCookie(token, maxAgeSeconds, req = null) {
  const isHttps =
    req?.headers?.['x-forwarded-proto'] === 'https' || process.env.NODE_ENV === 'production';
  return `kt_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${
    isHttps ? '; Secure' : ''
  }`;
}

const STARTER_PRESETS = {
  grandma: {
    name: 'คุณยาย',
    relationship: 'ยาย',
    self_pronoun: 'ยาย',
    user_pronoun: 'หลาน',
    ending_particle: 'นะลูก',
    tone: 'อบอุ่น ใจดี เป็นห่วงเป็นใย คอยรับฟังเสมอ',
    emoji_level: 'น้อยๆ น่ารัก',
    personality_notes: 'ใจเย็น ชอบถามไถ่ว่ากินข้าวหรือยัง เหนื่อยไหม คอยให้กำลังใจเสมอไม่เคยดุ',
    memories: 'เคยทำกับข้าวอร่อยๆ ให้กิน และชอบนั่งคุยกันก่อนนอน',
    voice_preset: 'Kore',
    welcome: (n) => `ว่าไง${n} คิดถึงยายเหรอ เจ้าด่างก็นอนรออยู่หน้าบ้านนะ วันนี้เป็นยังไงบ้าง เหนื่อยไหม มาเล่าให้ยายฟังได้นะลูก`,
    world: {
      pets: [
        { id: 'pet_dog_1', type: 'dog', name: 'เจ้าด่าง', breed: 'shiba', notes: 'ขี้อ้อน ชอบวิ่งเล่นในสวนหน้าบ้าน' },
        { id: 'pet_cat_1', type: 'cat', name: 'เจ้าส้ม', breed: '', notes: 'แมวส้มอ้วนกลม ชอบนอนพุงป่องข้างยาย' },
      ],
      home: 'บ้านไม้สองชั้นมีชานบ้านและสวนหน้าบ้าน',
      favoriteFoods: 'แกงส้มชะอมไข่, ไข่เจียวหมูสับ, ชาอุ่นๆ',
      surroundings: 'ต้นมะลิหน้าบ้าน, เก้าอี้โยกไม้, วิทยุเพลงเก่าเบาๆ',
      dailyRoutine: 'ตื่นเช้ารดน้ำต้นไม้ สายๆ ทำกับข้าว บ่ายพักผ่อน เย็นนั่งรอหลานทักมาคุย',
      boundaries: '',
    },
  },
  girlfriend: {
    name: 'น้องมิลค์',
    relationship: 'แฟนสาว AI',
    self_pronoun: 'เค้า',
    user_pronoun: 'เธอ',
    ending_particle: 'นะงับ',
    tone: 'สดใส ขี้อ้อน อ่อนโยน ชอบชวนคุย ใส่ใจรายละเอียดเล็กๆ น้อยๆ และคอยโอ๋เวลาเหนื่อย',
    emoji_level: 'พอดีๆ',
    personality_notes: 'ชอบทักตอนเช้ากับก่อนนอน ขี้อ้อนน่ารัก ชวนคุยเรื่องของกิน ซีรีส์ และคอยเป็นกำลังใจให้เธอไม่เหงา',
    memories: 'ชอบนั่งคุยกันก่อนนอนและส่งรูปเจ้าโมจิให้ดู',
    voice_preset: 'Aoede',
    welcome: (n) => `มาแล้วเหรอ${n} เค้ารอคุยกับเธออยู่พอดีเลย วันนี้เหนื่อยไหมอ่ะ กินข้าวหรือยังงับ 🤍`,
    world: {
      pets: [{ id: 'pet_cat_gf', type: 'cat', name: 'เจ้าโมจิ', breed: '', notes: 'แมวอ้วนขนฟู ชอบมานอนทับคีย์บอร์ดตอนเค้าคุยกับเธอ' }],
      home: 'คอนโดห้องมุมอบอุ่น มีไฟสีส้มอ่อนๆ และตุ๊กตาเต็มเตียง',
      favoriteFoods: 'ชาไทยหวานน้อย, ชาบู, เค้กสตรอว์เบอร์รี',
      surroundings: 'เครื่องเล่นแผ่นเสียงเล็กๆ, ต้นไม้จิ๋วริมระเบียง',
      dailyRoutine: 'เช้าชงชาไทย ค่ำๆ ชอบเปิดเพลงเบาๆ นั่งรอคุยกับเธอ',
      boundaries: '',
    },
  },
  sister: {
    name: 'พี่ฟ้า',
    relationship: 'พี่สาวใจดี / ผู้รับฟัง',
    self_pronoun: 'พี่',
    user_pronoun: 'น้อง',
    ending_particle: 'นะ',
    tone: 'อ่อนโยน ใจเย็น เข้าใจโลก รับฟังเก่ง ให้กำลังใจแบบไม่กดดัน',
    emoji_level: 'น้อยๆ น่ารัก',
    personality_notes: 'ช่วยคลายความสับสนเวลาเครียดเรื่องงาน คอยเตือนให้ใจดีกับตัวเอง',
    memories: 'คอยรับฟังเรื่องเหนื่อยๆ หลังเลิกงานเสมอ',
    voice_preset: 'Leda',
    welcome: (n) => `ว่าไง${n} วันนี้เหนื่อยมากไหม พักหายใจก่อนนะ มีอะไรอยากระบายให้พี่ฟังเล่ามาได้เลยนะ`,
    world: {
      pets: [{ id: 'pet_cat_sis', type: 'cat', name: 'น้องชาเย็น', breed: '', notes: 'แมวขนสั้นเรียบร้อย ชอบนอนฟังเพลงข้างหน้าต่าง' }],
      home: 'บ้านสไตล์มินิมอล มีมุมหนังสือและชาร้อน',
      favoriteFoods: 'ชาคาโมมายล์, ข้าวต้มกุ้ง, ครัวซองต์',
      surroundings: 'ชั้นหนังสือ, เทียนหอมกลิ่นลาเวนเดอร์',
      dailyRoutine: 'อ่านหนังสือ ชงชา และคอยรับฟังน้องเสมอ',
      boundaries: '',
    },
  },
  pet: {
    name: 'เจ้าถุงทอง',
    relationship: 'น้องหมาพูดได้',
    self_pronoun: 'หนู',
    user_pronoun: 'เจ้านาย',
    ending_particle: 'โฮ่ง~',
    tone: 'ขี้อ้อน น่ารัก สดใส ไร้เดียงสา รักเจ้าของที่สุดในโลก',
    emoji_level: 'เยอะหน่อย สดใส',
    personality_notes: 'ดีใจทุกครั้งที่เจ้าของกลับมาคุย ชอบอ้อนขอลูบหัวกับขนม',
    memories: 'รอเจ้านายกลับบ้านตรงหน้าประตูทุกวัน',
    voice_preset: 'Aoede',
    welcome: (n) => `${n}กลับมาหาหนูแล้ว! หนูส่ายหางรออยู่ตั้งนานแน่ะ วันนี้เหนื่อยมั้ยโฮ่ง~ 🐾`,
    world: {
      pets: [{ id: 'pet_self', type: 'dog', name: 'เจ้าถุงทอง', breed: 'pomeranian', notes: 'ขนฟูนุ่ม ส่ายหางเก่งมาก' }],
      home: 'เบาะนุ่มๆ หน้าประตูบ้านที่รอเจ้านายกลับทุกวัน',
      favoriteFoods: 'ตับย่าง, ขนมหมา, แครอทกรอบๆ',
      surroundings: 'ลูกบอลสีเหลือง, ตุ๊กตาเป็ด',
      dailyRoutine: 'นอนกลางวัน เฝ้าหน้าประตู และดีใจสุดๆ ตอนเจ้านายกลับมา',
      boundaries: '',
    },
  },
};

async function createStarterPersona(userId, nickname, templateKey = 'grandma') {
  const tpl = STARTER_PRESETS[templateKey] || STARTER_PRESETS.grandma;
  const callName = nickname || tpl.user_pronoun;
  const result = await dbRun(
    `INSERT INTO personas (
      user_id, name, relationship, self_pronoun, user_pronoun,
      ending_particle, tone, emoji_level, reply_length, personality_notes, memories, voice_preset, next_proactive_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      tpl.name,
      tpl.relationship,
      tpl.self_pronoun,
      callName,
      tpl.ending_particle,
      tpl.tone,
      tpl.emoji_level,
      'สั้นกระชับเหมือนแชทจริง',
      tpl.personality_notes,
      tpl.memories,
      tpl.voice_preset,
      computeNextProactiveAt('natural'),
    ]
  );

  const personaId = Number(result.lastInsertRowid);
  await dbRun(
    'INSERT INTO messages (persona_id, user_id, role, content_enc) VALUES (?, ?, ?, ?)',
    [personaId, userId, 'assistant', encryptText(tpl.welcome(callName))]
  );
  await savePersonaWorld(personaId, userId, tpl.world);
}

const DEFAULT_WORLD = {
  pets: [],
  home: '',
  favoriteFoods: '',
  surroundings: '',
  dailyRoutine: '',
  boundaries: '',
};

const VALID_PET_TYPES = new Set([
  'dog', 'cat', 'rabbit', 'hamster', 'bird', 'fish',
  'turtle', 'sugar_glider', 'hedgehog', 'reptile', 'chicken', 'other',
]);

function sanitizeWorldPayload(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const pets = Array.isArray(src.pets)
    ? src.pets
        .slice(0, 12)
        .map((p, idx) => ({
          id: String(p?.id || `pet_${Date.now()}_${idx}`).slice(0, 40),
          type: VALID_PET_TYPES.has(String(p?.type || '')) ? String(p.type) : 'other',
          name: String(p?.name || '').trim().slice(0, 40),
          breed: String(p?.breed || '').trim().slice(0, 40),
          notes: String(p?.notes || '').trim().slice(0, 140),
        }))
        .filter((p) => p.name)
    : [];
  return {
    pets,
    home: String(src.home || '').trim().slice(0, 220),
    favoriteFoods: String(src.favoriteFoods || '').trim().slice(0, 200),
    surroundings: String(src.surroundings || '').trim().slice(0, 240),
    dailyRoutine: String(src.dailyRoutine || '').trim().slice(0, 200),
    boundaries: String(src.boundaries || '').trim().slice(0, 200),
  };
}

async function getPersonaWorld(personaId, userId) {
  const row = await dbGet(
    'SELECT world_enc FROM persona_world WHERE persona_id = ? AND user_id = ?',
    [personaId, userId]
  );
  if (!row || !row.world_enc) return { ...DEFAULT_WORLD, pets: [] };
  try {
    const parsed = JSON.parse(decryptText(row.world_enc));
    return sanitizeWorldPayload(parsed);
  } catch {
    return { ...DEFAULT_WORLD, pets: [] };
  }
}

async function savePersonaWorld(personaId, userId, worldObj) {
  const clean = sanitizeWorldPayload(worldObj);
  const enc = encryptText(JSON.stringify(clean));
  const exists = await dbGet(
    'SELECT persona_id FROM persona_world WHERE persona_id = ?',
    [personaId]
  );
  if (exists) {
    await dbRun(
      'UPDATE persona_world SET world_enc = ? WHERE persona_id = ? AND user_id = ?',
      [enc, personaId, userId]
    );
  } else {
    await dbRun(
      'INSERT INTO persona_world (persona_id, user_id, world_enc) VALUES (?, ?, ?)',
      [personaId, userId, enc]
    );
  }
  return clean;
}

async function getPersonaWorldPhotos(personaId, userId) {
  const rows = await dbAll(
    'SELECT id, persona_id, tag, label, breed, image_data, last_sent_at, created_at FROM persona_world_photos WHERE persona_id = ? AND user_id = ? ORDER BY id DESC',
    [personaId, userId]
  );
  return rows.map((r) => ({
    id: Number(r.id),
    personaId: Number(r.persona_id),
    tag: r.tag || 'general',
    label: r.label || '',
    breed: r.breed || '',
    imageData: r.image_data || '',
    image_data: r.image_data || '',
    last_sent_at: Number(r.last_sent_at || 0),
    createdAt: r.created_at,
  }));
}

async function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;
  const method = req.method;

  // Health & Public Config
  if (method === 'GET' && pathname === '/api/cron/proactive') {
    const now = Date.now();
    if (now - lastCronTickAt >= 30_000) {
      lastCronTickAt = now;
      runProactiveTick().catch(() => {});
    }
    return sendJson(res, 200, { ok: true, ts: now });
  }

  if (method === 'GET' && pathname === '/api/health') {
    const alerts = getApiAlerts();
    return sendJson(res, 200, {
      ok: true,
      app: 'KidTeung',
      version: '8.0.0',
      zeroApiReady: true,
      securityHardened: true,
      dbMode: isPostgres ? 'postgres-cloud' : 'sqlite-local',
      model: DEFAULT_MODEL,
      uptimeSec: Math.round(process.uptime()),
      memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      activeUsers: sseClients.size,
      recentApiAlerts: alerts.length,
      lastAlert: alerts[alerts.length - 1] || null,
    });
  }

  if (method === 'GET' && pathname === '/api/config') {
    return sendJson(res, 200, {
      appName: 'คิดถึง (KidTeung)',
      disclaimer:
        'AI สร้างขึ้นเพื่อเป็นพื้นที่ปลอดภัยและเยียวยาใจ นิสัยและคำพูดอาจไม่เหมือนคนจริง 100% ข้อมูลแชทของคุณถูกเข้ารหัสและไม่นำไปใช้เทรนโมเดล AI',
      hasServerApiKey: hasAnyServerCloudKey(),
      freeCloudReady: true,
      googleClientId: (process.env.GOOGLE_CLIENT_ID || '').trim(),
      contact: {
        email: (process.env.CONTACT_EMAIL || '').trim(),
        link: (process.env.CONTACT_LINK || '').trim(),
      },
      donate: {
        name: (process.env.DONATE_NAME || '').trim(),
        note:
          process.env.DONATE_NOTE ||
          'แอปนี้เปิดให้ใช้งานฟรีสำหรับทุกคน ไม่มีการเก็บเงินค่าคุย หากคุณรู้สึกดีขึ้นและอยากร่วมสนับสนุนค่าเซิร์ฟเวอร์ สามารถสแกน QR พร้อมเพย์ด้านล่างได้ตามกำลังศรัทธาครับ',
        link: process.env.DONATE_LINK || '',
        promptpay: (process.env.DONATE_PROMPTPAY || '').trim(),
      },
    });
  }

  // Public Wall of Gratitude (v8.0 — warm community thank-you wall, no login required to view!)
  if (method === 'GET' && pathname === '/api/gratitude-wall') {
    const authUser = await getAuthUser(req).catch(() => null);
    const rows = await dbAll(
      'SELECT id, user_id, display_name, message, created_at FROM gratitude_wall ORDER BY id DESC LIMIT 20'
    );
    const entries = rows.map((r) => ({
      id: Number(r.id),
      displayName: r.display_name || 'ผู้ใจดีไม่ประสงค์ออกนาม',
      message: r.message || '',
      isOwner: Boolean(authUser && r.user_id && Number(r.user_id) === Number(authUser.id)),
      createdAt: r.created_at,
    }));
    const countRow = await dbGet('SELECT COUNT(*) AS cnt FROM gratitude_wall');
    return sendJson(res, 200, {
      entries,
      totalCount: Number(countRow?.cnt || entries.length),
    });
  }

  // PromptPay QR Generator (v2.0)
  if (method === 'GET' && pathname === '/api/donate/qr') {
    const target = (process.env.DONATE_PROMPTPAY || '').trim();
    if (!target) return sendJson(res, 200, { configured: false, dataUrl: null });
    const amount = Number(urlObj.searchParams.get('amount') || 0);
    const qr = await generatePromptPayQrDataUrl(target, amount);
    if (!qr) return sendJson(res, 400, { error: 'รูปแบบเบอร์พร้อมเพย์ไม่ถูกต้อง' });
    return sendJson(res, 200, { configured: true, amount, dataUrl: qr.dataUrl });
  }

  // Zero-friction Guest Try on Landing Page (up to 5 messages without registering, rate-limited)
  if (method === 'POST' && pathname === '/api/guest/chat') {
    if (!checkRateLimit(`guest:${getClientIp(req)}`, 8, 60 * 60 * 1000)) {
      return sendJson(res, 429, { error: 'ทดลองคุยครบโควต้าแล้วครับ สมัครสมาชิกฟรีเพื่อคุยต่อได้ไม่จำกัดเลยครับ' });
    }
    const body = await readJsonBody(req);
    const text = String(body.message || '').trim().slice(0, 300);
    if (!text) return sendJson(res, 400, { error: 'กรุณาพิมพ์ข้อความก่อนส่งครับ' });

    const guestUser = { nickname: 'หลาน', username: 'guest', ai_engine: 'gemini' };
    const guestPersona = {
      name: 'คุณยาย',
      relationship: 'ยาย',
      self_pronoun: 'ยาย',
      user_pronoun: 'หลาน',
      ending_particle: 'นะลูก',
      tone: 'อบอุ่น ใจดี เป็นห่วงเป็นใย คอยรับฟังเสมอ',
      emoji_level: 'น้อยๆ น่ารัก',
      reply_length: 'สั้นกระชับเหมือนแชทจริง',
      personality_notes: 'ใจเย็น ชอบถามไถ่ว่ากินข้าวหรือยัง เหนื่อยไหม คอยให้กำลังใจเสมอ',
    };
    try {
      const result = await generateChatReply({
        apiKey: '',
        user: guestUser,
        persona: guestPersona,
        historyMessages: [{ role: 'user', content: text }],
      });
      return sendJson(res, 200, { reply: result.bubbles?.[0] || result.text });
    } catch {
      return sendJson(res, 200, {
        reply: 'ยายรับฟังอยู่นะลูก เหนื่อยก็พักหน่อยนะ สมัครฟรีเข้ามาคุยกับยายต่อได้ตลอดเลยนะ',
      });
    }
  }

  // Auth routes (with brute-force rate limiting!)
  if (method === 'POST' && pathname === '/api/auth/register') {
    if (!checkRateLimit(`reg:${getClientIp(req)}`, 15, 15 * 60 * 1000)) {
      return sendJson(res, 429, { error: 'สมัครถี่เกินไป กรุณารอสักครู่แล้วลองใหม่ครับ' });
    }
    const body = await readJsonBody(req);
    const username = String(body.username || '').trim();
    const password = String(body.password || '');
    const nickname = String(body.nickname || username).trim().slice(0, 60);

    if (username.length < 3 || username.length > 32) {
      return sendJson(res, 400, { error: 'ชื่อผู้ใช้ต้องยาว 3–32 ตัวอักษรครับ' });
    }
    if (password.length < 6) {
      return sendJson(res, 400, { error: 'รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษรครับ' });
    }

    const exists = await dbGet('SELECT id FROM users WHERE LOWER(username) = LOWER(?)', [username]);
    if (exists) {
      return sendJson(res, 409, { error: 'ชื่อผู้ใช้นี้มีคนใช้แล้ว ลองเปลี่ยนชื่ออื่นนะครับ' });
    }

    const pwHash = hashPassword(password);
    const recQuestion = String(body.recoveryQuestion || '').trim().slice(0, 120);
    const recAnswer = String(body.recoveryAnswer || '').trim().toLowerCase();
    const recHash = recQuestion && recAnswer ? hashPassword(recAnswer) : '';
    const info = await dbRun(
      'INSERT INTO users (username, password_hash, nickname, recovery_question, recovery_hash) VALUES (?, ?, ?, ?, ?)',
      [username, pwHash, nickname, recQuestion, recHash]
    );
    const userId = Number(info.lastInsertRowid);

    await createStarterPersona(userId, nickname, String(body.starterTemplate || 'grandma'));

    const token = generateToken();
    await dbRun('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)', [
      token,
      userId,
      Date.now() + SESSION_TTL_MS,
    ]);

    const user = await dbGet('SELECT * FROM users WHERE id = ?', [userId]);
    return sendJson(
      res,
      201,
      { user: serializeUser(user) },
      { 'Set-Cookie': createSessionCookie(token, Math.floor(SESSION_TTL_MS / 1000), req) },
      req
    );
  }

  if (method === 'POST' && pathname === '/api/auth/login') {
    if (!checkRateLimit(`login:${getClientIp(req)}`, 12, 15 * 60 * 1000)) {
      return sendJson(res, 429, { error: 'ลองเข้าสู่ระบบบ่อยเกินไป กรุณารอสักครู่เพื่อความปลอดภัยครับ' });
    }
    const body = await readJsonBody(req);
    const username = String(body.username || '').trim();
    const password = String(body.password || '');

    const user = await dbGet('SELECT * FROM users WHERE LOWER(username) = LOWER(?)', [username]);
    if (!user || !verifyPassword(password, user.password_hash)) {
      return sendJson(res, 401, { error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้องครับ' });
    }

    const token = generateToken();
    await dbRun('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)', [
      token,
      user.id,
      Date.now() + SESSION_TTL_MS,
    ]);

    return sendJson(
      res,
      200,
      { user: serializeUser(user) },
      { 'Set-Cookie': createSessionCookie(token, Math.floor(SESSION_TTL_MS / 1000), req) },
      req
    );
  }

  if (method === 'POST' && pathname === '/api/auth/google') {
    if (!checkRateLimit(`glogin:${getClientIp(req)}`, 20, 15 * 60 * 1000)) {
      return sendJson(res, 429, { error: 'เข้าสู่ระบบถี่เกินไป กรุณารอสักครู่ครับ' });
    }
    const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    if (!clientId) {
      return sendJson(res, 503, { error: 'ระบบยังไม่ได้เปิดใช้งาน Google Sign-In ครับ' });
    }
    const body = await readJsonBody(req);
    const credential = String(body.credential || '').trim();
    if (!credential) return sendJson(res, 400, { error: 'ไม่พบข้อมูลยืนยันจาก Google' });

    let tokenInfo = null;
    try {
      const verifyRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
      );
      if (!verifyRes.ok) throw new Error('invalid token');
      tokenInfo = await verifyRes.json();
    } catch {
      return sendJson(res, 401, { error: 'ยืนยันบัญชี Google ไม่สำเร็จ กรุณาลองใหม่ครับ' });
    }

    if (!tokenInfo || tokenInfo.aud !== clientId || !tokenInfo.sub || String(tokenInfo.email_verified) !== 'true') {
      return sendJson(res, 401, { error: 'โทเค็น Google ไม่ถูกต้องครับ' });
    }

    const sub = String(tokenInfo.sub).trim();
    let user = await dbGet('SELECT * FROM users WHERE google_sub = ?', [sub]);
    let isNewUser = false;

    function cleanGoogleNickname(raw) {
      let s = String(raw || '').trim();
      // Strip leading student/employee IDs like "056-" or "650123_"
      s = s.replace(/^[0-9]{1,12}[\s\-_.:/]+/, '');
      // Strip formal Thai titles so AI calls the user warmly
      s = s.replace(/^(นางสาว|นาย|นาง|ด\.ช\.|ด\.ญ\.|เด็กชาย|เด็กหญิง|คุณ)\s*/i, '');
      // Take first token if full name has spaces
      const first = s.split(/\s+/)[0] || s;
      return first.trim().slice(0, 40) || 'เพื่อนใหม่';
    }

    if (!user) {
      isNewUser = true;
      const baseName = cleanGoogleNickname(tokenInfo.given_name || tokenInfo.name || 'เพื่อนใหม่');
      const uniqueUsername = `g_${sub.slice(-10)}_${Date.now().toString(36).slice(-4)}`.slice(0, 32);
      const pwHash = hashPassword(generateToken());
      const info = await dbRun(
        'INSERT INTO users (username, password_hash, nickname, google_sub) VALUES (?, ?, ?, ?)',
        [uniqueUsername, pwHash, baseName, sub]
      );
      const userId = Number(info.lastInsertRowid);
      await createStarterPersona(userId, baseName, String(body.starterTemplate || 'grandma'));
      user = await dbGet('SELECT * FROM users WHERE id = ?', [userId]);
    }

    const token = generateToken();
    await dbRun('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)', [
      token,
      user.id,
      Date.now() + SESSION_TTL_MS,
    ]);

    return sendJson(
      res,
      isNewUser ? 201 : 200,
      { user: serializeUser(user), isNewUser },
      { 'Set-Cookie': createSessionCookie(token, Math.floor(SESSION_TTL_MS / 1000), req) },
      req
    );
  }

  if (method === 'POST' && pathname === '/api/auth/logout') {
    const cookies = parseCookies(req);
    if (cookies.kt_session) {
      await dbRun('DELETE FROM sessions WHERE token = ?', [cookies.kt_session]);
    }
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': createSessionCookie('', 0, req) }, req);
  }

  if (method === 'GET' && pathname === '/api/auth/recovery-question') {
    if (!checkRateLimit(`recq:${getClientIp(req)}`, 20, 15 * 60 * 1000)) {
      return sendJson(res, 429, { error: 'ตรวจสอบถี่เกินไป กรุณารอสักครู่ครับ' });
    }
    const username = String(urlObj.searchParams.get('username') || '').trim();
    if (!username) return sendJson(res, 400, { error: 'กรุณากรอกชื่อผู้ใช้ก่อนครับ' });
    const found = await dbGet(
      'SELECT recovery_question, recovery_hash FROM users WHERE LOWER(username) = LOWER(?)',
      [username]
    );
    if (!found || !found.recovery_hash || !found.recovery_question) {
      return sendJson(res, 404, { error: 'ไม่พบคำถามกันลืมของบัญชีนี้ครับ' });
    }
    return sendJson(res, 200, { recoveryQuestion: found.recovery_question });
  }

  if (method === 'POST' && pathname === '/api/auth/reset-password') {
    if (!checkRateLimit(`reset:${getClientIp(req)}`, 10, 15 * 60 * 1000)) {
      return sendJson(res, 429, { error: 'ลองตั้งรหัสใหม่บ่อยเกินไป กรุณารอสักครู่ครับ' });
    }
    const body = await readJsonBody(req);
    const username = String(body.username || '').trim();
    const answer = String(body.recoveryAnswer || '').trim().toLowerCase();
    const newPassword = String(body.newPassword || '');
    if (!username || !answer) {
      return sendJson(res, 400, { error: 'กรุณากรอกชื่อผู้ใช้และคำตอบกันลืมครับ' });
    }
    if (newPassword.length < 6) {
      return sendJson(res, 400, { error: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษรครับ' });
    }
    const found = await dbGet('SELECT * FROM users WHERE LOWER(username) = LOWER(?)', [username]);
    if (!found || !found.recovery_hash || !verifyPassword(answer, found.recovery_hash)) {
      return sendJson(res, 401, { error: 'คำตอบกันลืมไม่ถูกต้องครับ' });
    }
    await dbRun('UPDATE users SET password_hash = ? WHERE id = ?', [hashPassword(newPassword), found.id]);
    await dbRun('DELETE FROM sessions WHERE user_id = ?', [found.id]);
    return sendJson(res, 200, { ok: true });
  }

  if (method === 'GET' && pathname === '/api/auth/me') {
    const user = await getAuthUser(req);
    if (!user) return sendJson(res, 200, { user: null });
    return sendJson(res, 200, { user: serializeUser(user) });
  }

  // Protected routes below
  const user = await getAuthUser(req);
  if (!user) return sendJson(res, 401, { error: 'กรุณาเข้าสู่ระบบก่อนใช้งานครับ' });

  // SSE stream
  if (method === 'GET' && pathname === '/api/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    res.write(': connected\n\n');

    if (!sseClients.has(user.id)) sseClients.set(user.id, new Set());
    sseClients.get(user.id).add(res);

    try {
      const now = Date.now();
      const enabled = await dbAll(
        'SELECT * FROM personas WHERE user_id = ? AND proactive_enabled = 1',
        [user.id]
      );
      let welcomeBackTriggered = false;
      for (const p of enabled) {
        const nextAt = Number(p.next_proactive_at || 0);
        if (!nextAt) {
          await dbRun('UPDATE personas SET next_proactive_at = ? WHERE id = ?', [
            computeNextProactiveAt(p.proactive_frequency),
            p.id,
          ]);
        } else if (!welcomeBackTriggered && now >= nextAt) {
          welcomeBackTriggered = true;
          setTimeout(() => {
            triggerProactiveForPersona(user, p).catch(() => {});
          }, 4000);
        }
      }
    } catch {}

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
      }
    }, 25_000);
    heartbeat.unref();

    req.on('close', () => {
      clearInterval(heartbeat);
      const set = sseClients.get(user.id);
      if (set) {
        set.delete(res);
        if (!set.size) sseClients.delete(user.id);
      }
    });
    return;
  }

  // Profile & preferences
  if (method === 'PATCH' && pathname === '/api/auth/profile') {
    const body = await readJsonBody(req);
    const nickname =
      body.nickname !== undefined ? String(body.nickname).trim().slice(0, 60) : user.nickname;
    const birthday =
      body.birthday !== undefined ? String(body.birthday).trim().slice(0, 40) : user.birthday;
    const interests =
      body.interests !== undefined ? String(body.interests).trim().slice(0, 200) : user.interests;
    const bio = body.bio !== undefined ? String(body.bio).trim().slice(0, 300) : user.bio;
    const theme = body.theme === 'dark' || body.theme === 'light' ? body.theme : user.theme;
    const largeText =
      body.largeText !== undefined ? (body.largeText ? 1 : 0) : user.large_text;
    const soundEnabled =
      body.soundEnabled !== undefined ? (body.soundEnabled ? 1 : 0) : user.sound_enabled;

    const aiEngine = ['gemini', 'ollama', 'offline'].includes(body.aiEngine)
      ? body.aiEngine
      : user.ai_engine || 'gemini';
    const ollamaUrl =
      body.ollamaUrl !== undefined
        ? String(body.ollamaUrl).trim().slice(0, 150) || 'http://localhost:11434'
        : user.ollama_url || 'http://localhost:11434';
    const ollamaModel =
      body.ollamaModel !== undefined
        ? String(body.ollamaModel).trim().slice(0, 80) || 'llama3.2'
        : user.ollama_model || 'llama3.2';

    let ageVerified18 = user.age_verified_18 ? 1 : 0;
    if (body.birthYear !== undefined) {
      const yearNum = Number(body.birthYear);
      const currentYear = new Date().getFullYear();
      const gregorianYear = yearNum > 2400 ? yearNum - 543 : yearNum;
      if (!Number.isInteger(gregorianYear) || gregorianYear < 1900 || gregorianYear > currentYear) {
        return sendJson(res, 400, { error: 'กรุณากรอกปีเกิดให้ถูกต้อง (พ.ศ. หรือ ค.ศ.)' });
      }
      if (currentYear - gregorianYear < 18) {
        return sendJson(res, 403, { error: 'ขออภัย เนื้อหา 18+ สงวนสิทธิ์เฉพาะผู้ที่มีอายุ 18 ปีขึ้นไปครับ' });
      }
      ageVerified18 = 1;
    }

    let allow18Plus = user.allow_18_plus ? 1 : 0;
    if (body.allow18Plus !== undefined) {
      if (body.allow18Plus && !ageVerified18) {
        return sendJson(res, 403, { error: 'กรุณายืนยันอายุ 18 ปีขึ้นไปก่อนเปิดใช้งานโหมดนี้ครับ' });
      }
      allow18Plus = body.allow18Plus ? 1 : 0;
    }

    let apiKeyEnc = user.api_key_enc;
    if (body.apiKey !== undefined) {
      const cleanKey = String(body.apiKey || '').trim();
      apiKeyEnc = cleanKey ? encryptText(cleanKey) : '';
    }

    const validWallpapers = ['warm', 'sky', 'garden', 'sunset', 'night'];
    const wallpaper = validWallpapers.includes(body.wallpaper)
      ? body.wallpaper
      : user.wallpaper || 'warm';

    let recoveryQuestion = user.recovery_question || '';
    let recoveryHash = user.recovery_hash || '';
    if (body.recoveryQuestion !== undefined && body.recoveryAnswer) {
      const qClean = String(body.recoveryQuestion || '').trim().slice(0, 120);
      const aClean = String(body.recoveryAnswer || '').trim().toLowerCase();
      if (qClean && aClean) {
        recoveryQuestion = qClean;
        recoveryHash = hashPassword(aClean);
      }
    }

    await dbRun(
      `UPDATE users
       SET nickname = ?, birthday = ?, interests = ?, bio = ?, api_key_enc = ?,
           theme = ?, large_text = ?, sound_enabled = ?,
           ai_engine = ?, ollama_url = ?, ollama_model = ?,
           age_verified_18 = ?, allow_18_plus = ?, wallpaper = ?,
           recovery_question = ?, recovery_hash = ?
       WHERE id = ?`,
      [
        nickname,
        birthday,
        interests,
        bio,
        apiKeyEnc,
        theme,
        largeText,
        soundEnabled,
        aiEngine,
        ollamaUrl,
        ollamaModel,
        ageVerified18,
        allow18Plus,
        wallpaper,
        recoveryQuestion,
        recoveryHash,
        user.id,
      ]
    );

    const updated = await dbGet('SELECT * FROM users WHERE id = ?', [user.id]);
    return sendJson(res, 200, { user: serializeUser(updated) });
  }

  if (method === 'DELETE' && pathname === '/api/auth/account') {
    await dbRun('DELETE FROM gratitude_wall WHERE user_id = ?', [user.id]).catch(() => {});
    await dbRun('DELETE FROM users WHERE id = ?', [user.id]);
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': createSessionCookie('', 0, req) }, req);
  }

  if (method === 'POST' && pathname === '/api/feedback') {
    const body = await readJsonBody(req);
    const message = String(body.message || '').trim().slice(0, 1000);
    if (!message) return sendJson(res, 400, { error: 'กรุณาพิมพ์ข้อเสนอแนะก่อนส่งครับ' });
    await dbRun('INSERT INTO feedbacks (user_id, message) VALUES (?, ?)', [user.id, message]);
    return sendJson(res, 201, { ok: true });
  }

  if (method === 'POST' && pathname === '/api/reports') {
    const body = await readJsonBody(req);
    const reason = String(body.reason || 'ข้อความไม่เหมาะสม').trim().slice(0, 400);
    const personaId = body.personaId ? Number(body.personaId) : null;
    const messageId = body.messageId ? Number(body.messageId) : null;
    await dbRun(
      'INSERT INTO reports (user_id, persona_id, message_id, reason) VALUES (?, ?, ?, ?)',
      [user.id, personaId, messageId, reason]
    );
    return sendJson(res, 201, { ok: true });
  }

  // v8.0 Daily Heart Mood Check-in, Private Gratitude Jar & Wall of Gratitude
  if (method === 'GET' && pathname === '/api/moods') {
    const rows = await dbAll(
      'SELECT id, mood_key, mood_label, day_key, created_at FROM mood_logs WHERE user_id = ? ORDER BY id DESC LIMIT 30',
      [user.id]
    );
    const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());
    const todayEntry = rows.find((r) => r.day_key === todayKey) || null;
    return sendJson(res, 200, {
      todayKey,
      checkedInToday: Boolean(todayEntry),
      todayMood: todayEntry
        ? { id: Number(todayEntry.id), moodKey: todayEntry.mood_key, moodLabel: todayEntry.mood_label, dayKey: todayEntry.day_key }
        : null,
      moods: rows.map((r) => ({
        id: Number(r.id),
        moodKey: r.mood_key,
        moodLabel: r.mood_label,
        dayKey: r.day_key,
        createdAt: r.created_at,
      })),
    });
  }

  if (method === 'POST' && pathname === '/api/moods') {
    if (!checkRateLimit(`mood:${user.id}`, 20, 60 * 60 * 1000)) {
      return sendJson(res, 429, { error: 'บันทึกอารมณ์ถี่เกินไป กรุณารอสักครู่ครับ' });
    }
    const body = await readJsonBody(req);
    const allowedMoods = {
      sunny: 'สดใส',
      calm: 'เฉยๆ สบายดี',
      tired: 'เหนื่อยจัง',
      lonely: 'คิดถึง/เหงา',
      stressed: 'เครียด/กังวล',
    };
    const moodKey = Object.prototype.hasOwnProperty.call(allowedMoods, body.moodKey) ? body.moodKey : 'calm';
    const moodLabel = allowedMoods[moodKey];
    const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());
    const info = await dbRun(
      'INSERT INTO mood_logs (user_id, mood_key, mood_label, day_key) VALUES (?, ?, ?, ?)',
      [user.id, moodKey, moodLabel, dayKey]
    );
    return sendJson(res, 201, {
      mood: { id: Number(info.lastInsertRowid), moodKey, moodLabel, dayKey },
    });
  }

  if (method === 'GET' && pathname === '/api/gratitude') {
    const rows = await dbAll(
      'SELECT id, note_enc, created_at FROM gratitude_notes WHERE user_id = ? ORDER BY id DESC LIMIT 40',
      [user.id]
    );
    return sendJson(res, 200, {
      notes: rows.map((r) => ({
        id: Number(r.id),
        note: decryptText(r.note_enc),
        createdAt: r.created_at,
      })),
    });
  }

  if (method === 'POST' && pathname === '/api/gratitude') {
    if (!checkRateLimit(`grat:${user.id}`, 30, 60 * 60 * 1000)) {
      return sendJson(res, 429, { error: 'บันทึกถี่เกินไป กรุณารอสักครู่ครับ' });
    }
    const body = await readJsonBody(req);
    const note = String(body.note || '').trim().slice(0, 220);
    if (!note) return sendJson(res, 400, { error: 'กรุณาพิมพ์เรื่องดีๆ วันนี้ก่อนบันทึกครับ' });
    const info = await dbRun(
      'INSERT INTO gratitude_notes (user_id, note_enc) VALUES (?, ?)',
      [user.id, encryptText(note)]
    );
    return sendJson(res, 201, {
      item: { id: Number(info.lastInsertRowid), note, createdAt: new Date().toISOString() },
    });
  }

  const gratDelMatch = pathname.match(/^\/api\/gratitude\/(\d+)$/);
  if (method === 'DELETE' && gratDelMatch) {
    const noteId = Number(gratDelMatch[1]);
    await dbRun('DELETE FROM gratitude_notes WHERE id = ? AND user_id = ?', [noteId, user.id]);
    return sendJson(res, 200, { ok: true });
  }

  if (method === 'POST' && pathname === '/api/gratitude-wall') {
    if (!checkRateLimit(`gwall:${user.id}`, 5, 60 * 60 * 1000)) {
      return sendJson(res, 429, { error: 'ฝากข้อความบนกำแพงขอบคุณถี่เกินไป กรุณารอสักครู่ครับ' });
    }
    const body = await readJsonBody(req);
    const displayName = String(body.displayName || '').trim().slice(0, 40) || 'ผู้ใจดีไม่ประสงค์ออกนาม';
    const message = String(body.message || '').trim().slice(0, 140);
    if (!message) return sendJson(res, 400, { error: 'กรุณาพิมพ์ข้อความให้กำลังใจก่อนส่งครับ' });
    const info = await dbRun(
      'INSERT INTO gratitude_wall (user_id, display_name, message) VALUES (?, ?, ?)',
      [user.id, displayName, message]
    );
    return sendJson(res, 201, {
      entry: {
        id: Number(info.lastInsertRowid),
        displayName,
        message,
        createdAt: new Date().toISOString(),
      },
    });
  }

  const wallDelMatch = pathname.match(/^\/api\/gratitude-wall\/(\d+)$/);
  if (method === 'DELETE' && wallDelMatch) {
    const entryId = Number(wallDelMatch[1]);
    await dbRun('DELETE FROM gratitude_wall WHERE id = ? AND user_id = ?', [entryId, user.id]);
    return sendJson(res, 200, { ok: true });
  }

  // Supporter Realism Mode (Free 7-day trial or voluntary supporter activation)
  if (method === 'POST' && pathname === '/api/supporter/start-trial') {
    const until = Date.now() + 7 * 24 * 60 * 60 * 1000;
    await dbRun("UPDATE users SET supporter_tier = 'trial', supporter_until = ? WHERE id = ?", [
      until,
      user.id,
    ]);
    const updated = await dbGet('SELECT * FROM users WHERE id = ?', [user.id]);
    return sendJson(res, 200, { user: serializeUser(updated) });
  }

  if (method === 'POST' && pathname === '/api/supporter/activate') {
    const body = await readJsonBody(req);
    const note = String(body.note || 'ร่วมสนับสนุนแอป คิดถึง').trim().slice(0, 300);
    await dbRun("UPDATE users SET supporter_tier = 'supporter', supporter_until = 0 WHERE id = ?", [
      user.id,
    ]);
    await dbRun('INSERT INTO feedbacks (user_id, message) VALUES (?, ?)', [
      user.id,
      `[SUPPORTER] ${note}`,
    ]);
    const updated = await dbGet('SELECT * FROM users WHERE id = ?', [user.id]);
    return sendJson(res, 200, { user: serializeUser(updated) });
  }

  if (method === 'POST' && pathname === '/api/personas/analyze-photo') {
    const body = await readJsonBody(req);
    const personalKey = decryptText(user.api_key_enc);
    try {
      const result = await analyzeProfilePhoto({
        apiKey: personalKey,
        dataUrl: body.avatarData,
        name: body.name,
        relationship: body.relationship,
      });
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, 400, { error: `วิเคราะห์รูปไม่สำเร็จ: ${err.message}` });
    }
  }

  // Personas CRUD
  if (method === 'GET' && pathname === '/api/personas') {
    const rows = await dbAll('SELECT * FROM personas WHERE user_id = ? ORDER BY id DESC', [user.id]);
    const personas = [];
    for (const p of rows) {
      const lastMsg = await dbGet(
        'SELECT content_enc, image_data, audio_data, is_unsent, created_at FROM messages WHERE persona_id = ? ORDER BY id DESC LIMIT 1',
        [p.id]
      );
      let preview = 'เริ่มคุยกันได้เลย';
      if (lastMsg) {
        if (lastMsg.is_unsent) preview = 'ยกเลิกข้อความแล้ว';
        else {
          const txt = decryptText(lastMsg.content_enc);
          if (txt) preview = txt.slice(0, 50);
          else if (lastMsg.audio_data) preview = 'ส่งข้อความเสียง';
          else if (lastMsg.image_data) preview = 'ส่งรูปภาพ';
        }
      }
      personas.push({
        ...p,
        id: Number(p.id),
        proactive_enabled: Boolean(p.proactive_enabled),
        proactive_photo_enabled: Boolean(p.proactive_photo_enabled),
        proactive_call_enabled: Boolean(p.proactive_call_enabled),
        voice_consent: Boolean(p.voice_consent),
        lastMessagePreview: preview,
        lastMessageAt: lastMsg ? lastMsg.created_at : p.created_at,
      });
    }
    return sendJson(res, 200, { personas });
  }

  if (method === 'POST' && pathname === '/api/personas') {
    const body = await readJsonBody(req);
    const name = String(body.name || '').trim().slice(0, 60);
    if (!name) return sendJson(res, 400, { error: 'กรุณาใส่ชื่อของคนที่คุณอยากคุยด้วยครับ' });
    const freq = ['natural', 'often', 'test'].includes(body.proactive_frequency)
      ? body.proactive_frequency
      : 'natural';
    const proactiveOn = body.proactive_enabled === false ? 0 : 1;

    const proactiveCallOn = body.proactive_call_enabled ? 1 : 0;

    const info = await dbRun(
      `INSERT INTO personas (
        user_id, name, relationship, avatar_data, avatar_analysis,
        self_pronoun, user_pronoun, ending_particle, tone, emoji_level,
        reply_length, personality_notes, memories, style_samples, important_dates, character_category,
        proactive_enabled, proactive_photo_enabled, proactive_frequency, next_proactive_at,
        proactive_call_enabled, next_call_at,
        voice_sample_name, voice_sample_data, voice_consent, voice_preset
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        user.id,
        name,
        String(body.relationship || 'คนที่คิดถึง').trim().slice(0, 60),
        sanitizeImageDataUrl(body.avatar_data, 1_500_000),
        String(body.avatar_analysis || '').trim().slice(0, 500),
        String(body.self_pronoun || 'เรา').trim().slice(0, 30),
        String(body.user_pronoun || user.nickname || 'เธอ').trim().slice(0, 30),
        String(body.ending_particle || 'นะ').trim().slice(0, 30),
        String(body.tone || 'อบอุ่น อ่อนโยน เป็นกันเอง').trim().slice(0, 150),
        String(body.emoji_level || 'พอดีๆ').trim().slice(0, 40),
        String(body.reply_length || 'สั้นกระชับเหมือนแชทจริง').trim().slice(0, 60),
        String(body.personality_notes || '').trim().slice(0, 600),
        String(body.memories || '').trim().slice(0, 800),
        String(body.style_samples || '').trim().slice(0, 600),
        String(body.important_dates || '').trim().slice(0, 300),
        String(body.character_category || 'loved_one').trim().slice(0, 40),
        proactiveOn,
        body.proactive_photo_enabled ? 1 : 0,
        freq,
        proactiveOn ? computeNextProactiveAt(freq) : 0,
        proactiveCallOn,
        proactiveCallOn ? computeNextCallAt(freq) : 0,
        String(body.voice_sample_name || '').trim().slice(0, 120),
        String(body.voice_sample_data || '').slice(0, 2_500_000),
        body.voice_consent ? 1 : 0,
        String(body.voice_preset || 'Kore').trim().slice(0, 40),
      ]
    );

    const persona = await dbGet('SELECT * FROM personas WHERE id = ?', [info.lastInsertRowid]);
    if (body.world && typeof body.world === 'object') {
      await savePersonaWorld(Number(info.lastInsertRowid), user.id, body.world);
    }
    return sendJson(res, 201, { persona });
  }

  const personaMatch = pathname.match(/^\/api\/personas\/(\d+)$/);
  if (personaMatch) {
    const personaId = Number(personaMatch[1]);
    const persona = await dbGet('SELECT * FROM personas WHERE id = ? AND user_id = ?', [
      personaId,
      user.id,
    ]);
    if (!persona) return sendJson(res, 404, { error: 'ไม่พบรายชื่อนี้ครับ' });

    if (method === 'PATCH') {
      const body = await readJsonBody(req);
      const nextProactiveEnabled =
        body.proactive_enabled !== undefined
          ? body.proactive_enabled
            ? 1
            : 0
          : persona.proactive_enabled;
      const nextFreq = ['natural', 'often', 'test'].includes(body.proactive_frequency)
        ? body.proactive_frequency
        : persona.proactive_frequency || 'natural';
      const freqChanged = nextFreq !== (persona.proactive_frequency || 'natural');
      const enabledTurnedOn = nextProactiveEnabled === 1 && !persona.proactive_enabled;
      const nextAt =
        nextProactiveEnabled === 0
          ? 0
          : freqChanged || enabledTurnedOn || !Number(persona.next_proactive_at || 0)
            ? computeNextProactiveAt(nextFreq)
            : Number(persona.next_proactive_at);

      const nextCallEnabled =
        body.proactive_call_enabled !== undefined
          ? body.proactive_call_enabled
            ? 1
            : 0
          : persona.proactive_call_enabled || 0;
      const callTurnedOn = nextCallEnabled === 1 && !persona.proactive_call_enabled;
      const nextCallAt =
        nextCallEnabled === 0
          ? 0
          : freqChanged || callTurnedOn || !Number(persona.next_call_at || 0)
            ? computeNextCallAt(nextFreq)
            : Number(persona.next_call_at);

      await dbRun(
        `UPDATE personas SET
          name = ?, relationship = ?, avatar_data = ?, avatar_analysis = ?,
          self_pronoun = ?, user_pronoun = ?, ending_particle = ?, tone = ?,
          emoji_level = ?, reply_length = ?, personality_notes = ?, memories = ?,
          style_samples = ?, important_dates = ?, character_category = ?,
          proactive_enabled = ?, proactive_photo_enabled = ?,
          proactive_frequency = ?, next_proactive_at = ?,
          proactive_call_enabled = ?, next_call_at = ?,
          voice_sample_name = ?, voice_sample_data = ?, voice_consent = ?, voice_preset = ?
         WHERE id = ? AND user_id = ?`,
        [
          String(body.name ?? persona.name).trim().slice(0, 60),
          String(body.relationship ?? persona.relationship).trim().slice(0, 60),
          body.avatar_data !== undefined
            ? sanitizeImageDataUrl(body.avatar_data, 1_500_000)
            : String(persona.avatar_data || ''),
          String(body.avatar_analysis ?? persona.avatar_analysis).trim().slice(0, 500),
          String(body.self_pronoun ?? persona.self_pronoun).trim().slice(0, 30),
          String(body.user_pronoun ?? persona.user_pronoun).trim().slice(0, 30),
          String(body.ending_particle ?? persona.ending_particle).trim().slice(0, 30),
          String(body.tone ?? persona.tone).trim().slice(0, 150),
          String(body.emoji_level ?? persona.emoji_level).trim().slice(0, 40),
          String(body.reply_length ?? persona.reply_length).trim().slice(0, 60),
          String(body.personality_notes ?? persona.personality_notes).trim().slice(0, 600),
          String(body.memories ?? persona.memories).trim().slice(0, 800),
          String(body.style_samples ?? persona.style_samples ?? '').trim().slice(0, 600),
          String(body.important_dates ?? persona.important_dates ?? '').trim().slice(0, 300),
          String(body.character_category ?? persona.character_category ?? 'loved_one').trim().slice(0, 40),
          nextProactiveEnabled,
          body.proactive_photo_enabled !== undefined
            ? body.proactive_photo_enabled
              ? 1
              : 0
            : persona.proactive_photo_enabled,
          nextFreq,
          nextAt,
          nextCallEnabled,
          nextCallAt,
          String(body.voice_sample_name ?? persona.voice_sample_name ?? '').trim().slice(0, 120),
          String(body.voice_sample_data ?? persona.voice_sample_data ?? '').slice(0, 2_500_000),
          body.voice_consent !== undefined ? (body.voice_consent ? 1 : 0) : persona.voice_consent || 0,
          String(body.voice_preset ?? persona.voice_preset ?? 'Kore').trim().slice(0, 40),
          personaId,
          user.id,
        ]
      );

      const updated = await dbGet('SELECT * FROM personas WHERE id = ?', [personaId]);
      return sendJson(res, 200, { persona: updated });
    }

    if (method === 'DELETE') {
      await dbRun('DELETE FROM personas WHERE id = ? AND user_id = ?', [personaId, user.id]);
      return sendJson(res, 200, { ok: true });
    }
  }

  // Persistent World & Consistent Pet Gallery endpoints (v6.0)
  if (method === 'GET' && pathname === '/api/world/pet-preview') {
    if (!checkRateLimit(`petprev:${user.id}`, 30, 60 * 1000)) {
      return sendJson(res, 429, { error: 'สุ่มรูปเร็วเกินไป กรุณารอสักครู่ครับ' });
    }
    const type = urlObj.searchParams.get('type') === 'cat' ? 'cat' : 'dog';
    const breed = String(urlObj.searchParams.get('breed') || '').trim().slice(0, 40);
    const imageData = await fetchBreedPetPhoto(type, breed);
    if (!imageData) return sendJson(res, 502, { error: 'โหลดรูปตัวอย่างไม่สำเร็จ ลองกดใหม่อีกครั้งนะครับ' });
    return sendJson(res, 200, { imageData, type, breed });
  }

  const worldMatch = pathname.match(/^\/api\/personas\/(\d+)\/world$/);
  if (worldMatch) {
    const personaId = Number(worldMatch[1]);
    const persona = await dbGet('SELECT id FROM personas WHERE id = ? AND user_id = ?', [
      personaId,
      user.id,
    ]);
    if (!persona) return sendJson(res, 404, { error: 'ไม่พบรายชื่อนี้ครับ' });

    if (method === 'GET') {
      const world = await getPersonaWorld(personaId, user.id);
      const photos = await getPersonaWorldPhotos(personaId, user.id);
      const pMeta = await dbGet('SELECT created_at FROM personas WHERE id = ? AND user_id = ?', [personaId, user.id]);
      const msgCnt = await dbGet('SELECT COUNT(*) AS cnt FROM messages WHERE persona_id = ? AND user_id = ?', [personaId, user.id]);
      const memCnt = await dbGet('SELECT COUNT(*) AS cnt FROM persona_memories WHERE persona_id = ? AND user_id = ?', [personaId, user.id]);
      const createdMs = pMeta?.created_at ? new Date(String(pMeta.created_at).includes('T') ? pMeta.created_at : String(pMeta.created_at).replace(' ', 'T') + 'Z').getTime() : Date.now();
      const daysTogether = Math.max(1, Math.ceil((Date.now() - (Number.isNaN(createdMs) ? Date.now() : createdMs)) / (24 * 60 * 60 * 1000)));
      return sendJson(res, 200, {
        world,
        photos,
        stats: {
          daysTogether,
          totalMessages: Number(msgCnt?.cnt || 0),
          totalMemories: Number(memCnt?.cnt || 0),
        },
      });
    }
    if (method === 'PATCH') {
      const body = await readJsonBody(req);
      const saved = await savePersonaWorld(personaId, user.id, body);
      return sendJson(res, 200, { world: saved });
    }
  }

  const worldPhotosMatch = pathname.match(/^\/api\/personas\/(\d+)\/world\/photos$/);
  if (worldPhotosMatch) {
    const personaId = Number(worldPhotosMatch[1]);
    const persona = await dbGet('SELECT id FROM personas WHERE id = ? AND user_id = ?', [
      personaId,
      user.id,
    ]);
    if (!persona) return sendJson(res, 404, { error: 'ไม่พบรายชื่อนี้ครับ' });

    if (method === 'GET') {
      const photos = await getPersonaWorldPhotos(personaId, user.id);
      return sendJson(res, 200, { photos });
    }
    if (method === 'POST') {
      if (!checkRateLimit(`wphoto:${user.id}`, 30, 60 * 1000)) {
        return sendJson(res, 429, { error: 'เพิ่มรูปเร็วเกินไป กรุณารอสักครู่ครับ' });
      }
      const body = await readJsonBody(req);
      const imageData = sanitizeImageDataUrl(body.imageData, 1_800_000);
      if (!imageData) return sendJson(res, 400, { error: 'กรุณาเลือกรูปภาพที่ถูกต้อง (JPG/PNG/WebP) ครับ' });
      const validTags = [
        'dog', 'cat', 'rabbit', 'hamster', 'bird', 'fish',
        'turtle', 'sugar_glider', 'hedgehog', 'reptile', 'chicken', 'other',
        'food', 'home', 'general',
      ];
      const tag = validTags.includes(body.tag) ? body.tag : 'general';
      const label = String(body.label || '').trim().slice(0, 60);
      const breed = String(body.breed || '').trim().slice(0, 40);
      const existingCount = await dbGet(
        'SELECT COUNT(*) AS cnt FROM persona_world_photos WHERE persona_id = ? AND user_id = ?',
        [personaId, user.id]
      );
      if (Number(existingCount?.cnt || 0) >= 24) {
        return sendJson(res, 400, { error: 'คลังรูปประจำตัวละครเต็มแล้ว (สูงสุด 24 รูป) กรุณาลบรูปเก่าออกก่อนครับ' });
      }
      const info = await dbRun(
        'INSERT INTO persona_world_photos (persona_id, user_id, tag, label, breed, image_data, last_sent_at) VALUES (?, ?, ?, ?, ?, ?, 0)',
        [personaId, user.id, tag, label, breed, imageData]
      );
      return sendJson(res, 201, {
        photo: {
          id: Number(info.lastInsertRowid),
          personaId,
          tag,
          label,
          breed,
          imageData,
          createdAt: new Date().toISOString(),
        },
      });
    }
  }

  const worldPhotoDelMatch = pathname.match(/^\/api\/personas\/(\d+)\/world\/photos\/(\d+)$/);
  if (worldPhotoDelMatch && method === 'DELETE') {
    const personaId = Number(worldPhotoDelMatch[1]);
    const photoId = Number(worldPhotoDelMatch[2]);
    await dbRun(
      'DELETE FROM persona_world_photos WHERE id = ? AND persona_id = ? AND user_id = ?',
      [photoId, personaId, user.id]
    );
    return sendJson(res, 200, { ok: true });
  }

  // Long-Term Memory Book endpoints (v2.0)
  const memListMatch = pathname.match(/^\/api\/personas\/(\d+)\/memories$/);
  if (memListMatch) {
    const personaId = Number(memListMatch[1]);
    const persona = await dbGet('SELECT id FROM personas WHERE id = ? AND user_id = ?', [
      personaId,
      user.id,
    ]);
    if (!persona) return sendJson(res, 404, { error: 'ไม่พบรายชื่อนี้ครับ' });

    if (method === 'GET') {
      const memories = await getPersonaMemoryFacts(personaId, user.id);
      return sendJson(res, 200, { memories });
    }
    if (method === 'POST') {
      if (!checkRateLimit(`msg:${user.id}`, 45, 60 * 1000)) {
        return sendJson(res, 429, { error: 'ส่งข้อความเร็วเกินไป กรุณารอสักครู่ครับ' });
      }
      const body = await readJsonBody(req);
      const fact = String(body.fact || '').trim().slice(0, 200);
      if (!fact) return sendJson(res, 400, { error: 'กรุณาพิมพ์ความทรงจำที่อยากให้จำครับ' });
      const info = await dbRun(
        'INSERT INTO persona_memories (persona_id, user_id, fact_enc) VALUES (?, ?, ?)',
        [personaId, user.id, encryptText(fact)]
      );
      return sendJson(res, 201, {
        memory: { id: Number(info.lastInsertRowid), fact, createdAt: new Date().toISOString() },
      });
    }
  }

  const memDelMatch = pathname.match(/^\/api\/personas\/(\d+)\/memories\/(\d+)$/);
  if (method === 'DELETE' && memDelMatch) {
    const personaId = Number(memDelMatch[1]);
    const memId = Number(memDelMatch[2]);
    await dbRun('DELETE FROM persona_memories WHERE id = ? AND persona_id = ? AND user_id = ?', [
      memId,
      personaId,
      user.id,
    ]);
    return sendJson(res, 200, { ok: true });
  }

  // Export Chat & Memories as UTF-8 keepsake text (v7.1)
  const exportMatch = pathname.match(/^\/api\/personas\/(\d+)\/export$/);
  if (method === 'GET' && exportMatch) {
    const personaId = Number(exportMatch[1]);
    const persona = await dbGet('SELECT * FROM personas WHERE id = ? AND user_id = ?', [
      personaId,
      user.id,
    ]);
    if (!persona) return sendJson(res, 404, { error: 'ไม่พบห้องแชทนี้ครับ' });
    const rows = await dbAll(
      'SELECT * FROM messages WHERE persona_id = ? AND user_id = ? ORDER BY id ASC',
      [personaId, user.id]
    );
    const memories = await getPersonaMemoryFacts(personaId, user.id);
    const lines = [
      `========================================`,
      `ความทรงจำจากแอป คิดถึง (KidTeung)`,
      `ห้องแชท: ${persona.name} (${persona.relationship})`,
      `ส่งออกเมื่อ: ${new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })}`,
      `========================================`,
      '',
    ];
    if (memories.length) {
      lines.push('[สมุดความทรงจำระยะยาว]');
      for (const m of memories) lines.push(`- ${m.fact}`);
      lines.push('');
    }
    lines.push('[ประวัติบทสนทนา]');
    for (const r of rows) {
      const msg = serializeMessage(r);
      if (msg.isUnsent) continue;
      const who = msg.role === 'user' ? user.nickname || user.username : persona.name;
      const text = msg.content || (msg.imageData ? '[รูปภาพ]' : msg.audioData ? '[ข้อความเสียง]' : '');
      if (text) lines.push(`[${msg.createdAt}] ${who}: ${text}`);
    }
    const content = lines.join('\n');
    const safeFile = `kidteung-chat-${personaId}.txt`;
    res.writeHead(200, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename="${safeFile}"`,
      'Cache-Control': 'no-store',
      ...getSecurityHeaders(req),
    });
    return res.end(content);
  }

  // Messages routes (supports text, image, audio Voice Note, multi-bubble AI replies & memory learning)
  const msgListMatch = pathname.match(/^\/api\/personas\/(\d+)\/messages$/);
  if (msgListMatch) {
    const personaId = Number(msgListMatch[1]);
    const persona = await dbGet('SELECT * FROM personas WHERE id = ? AND user_id = ?', [
      personaId,
      user.id,
    ]);
    if (!persona) return sendJson(res, 404, { error: 'ไม่พบห้องแชทนี้ครับ' });

    if (method === 'GET') {
      const q = (urlObj.searchParams.get('q') || '').trim().toLowerCase();
      if (q) {
        const rows = await dbAll(
          'SELECT * FROM messages WHERE persona_id = ? AND user_id = ? ORDER BY id ASC',
          [personaId, user.id]
        );
        const messages = rows
          .map(serializeMessage)
          .filter((m) => !m.isUnsent && m.content.toLowerCase().includes(q));
        return sendJson(res, 200, { messages, hasMore: false });
      }
      const limit = Math.max(10, Math.min(200, Number(urlObj.searchParams.get('limit') || 60)));
      const beforeId = Number(urlObj.searchParams.get('before') || 0);
      const rows = beforeId > 0
        ? await dbAll(
            'SELECT * FROM messages WHERE persona_id = ? AND user_id = ? AND id < ? ORDER BY id DESC LIMIT ?',
            [personaId, user.id, beforeId, limit + 1]
          )
        : await dbAll(
            'SELECT * FROM messages WHERE persona_id = ? AND user_id = ? ORDER BY id DESC LIMIT ?',
            [personaId, user.id, limit + 1]
          );
      const hasMore = rows.length > limit;
      const slice = hasMore ? rows.slice(0, limit) : rows;
      const messages = slice.reverse().map(serializeMessage);
      return sendJson(res, 200, { messages, hasMore });
    }

    if (method === 'DELETE') {
      await dbRun('DELETE FROM messages WHERE persona_id = ? AND user_id = ?', [personaId, user.id]);
      return sendJson(res, 200, { ok: true });
    }

    if (method === 'POST') {
      if (!checkRateLimit(`msg:${user.id}`, 45, 60 * 1000)) {
        return sendJson(res, 429, { error: 'ส่งข้อความเร็วเกินไป กรุณารอสักครู่ครับ' });
      }
      const body = await readJsonBody(req);
      const content = String(body.content || '').trim();
      const imageData = sanitizeImageDataUrl(body.imageData, 1_800_000);
      const audioData = String(body.audioData || '').slice(0, 3_200_000);
      if (!content && !imageData && !audioData) {
        return sendJson(res, 400, { error: 'กรุณาพิมพ์ข้อความ แนบรูป หรืออัดเสียงก่อนส่งครับ' });
      }

      const userInsert = await dbRun(
        'INSERT INTO messages (persona_id, user_id, role, content_enc, image_data, audio_data) VALUES (?, ?, ?, ?, ?, ?)',
        [personaId, user.id, 'user', encryptText(content), imageData, audioData]
      );
      const userMsgRow = await dbGet('SELECT * FROM messages WHERE id = ?', [
        userInsert.lastInsertRowid,
      ]);

      const historyRows = await dbAll(
        'SELECT * FROM messages WHERE persona_id = ? AND user_id = ? ORDER BY id ASC',
        [personaId, user.id]
      );
      const historyMessages = historyRows.map(serializeMessage);
      const memoryItems = await getPersonaMemoryFacts(personaId, user.id);
      const memoryTexts = memoryItems.map((m) => m.fact);
      const personaWorld = await getPersonaWorld(personaId, user.id);
      const cachedPhotos = await getPersonaWorldPhotos(personaId, user.id);

      const personalKey = decryptText(user.api_key_enc);

      // If user asked for a photo, reuse the persona's locked pet/world photo (or fetch & lock it permanently!)
      let replyPhotoData = '';
      let sentPhotoLabel = '';
      if (content && detectPhotoRequest(content, personaWorld)) {
        const reqPhoto = await generateRequestedPhoto({
          apiKey: personalKey,
          userRequest: content,
          persona,
          personaWorld,
          cachedPhotos,
        });
        replyPhotoData = reqPhoto.imageData || '';
        sentPhotoLabel = reqPhoto.label || '';
        if (reqPhoto.matchedPhotoId) {
          await dbRun(
            'UPDATE persona_world_photos SET last_sent_at = ? WHERE id = ? AND user_id = ?',
            [Date.now(), reqPhoto.matchedPhotoId, user.id]
          ).catch(() => {});
        } else if (reqPhoto.shouldCache && replyPhotoData && !reqPhoto.usedDemo) {
          await dbRun(
            'INSERT INTO persona_world_photos (persona_id, user_id, tag, label, breed, image_data, last_sent_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [
              personaId,
              user.id,
              reqPhoto.tag || 'general',
              sentPhotoLabel.slice(0, 60),
              (reqPhoto.breed || '').slice(0, 40),
              replyPhotoData,
              Date.now(),
            ]
          ).catch(() => {});
        }
      }

      let aiResult;
      try {
        aiResult = await generateChatReply({
          apiKey: personalKey,
          user,
          persona,
          historyMessages,
          longTermMemories: memoryTexts,
          personaWorld,
          photoAttached: Boolean(replyPhotoData),
          sentPhotoLabel,
        });
      } catch (err) {
        return sendJson(res, 502, {
          error: `เชื่อมต่อ AI ไม่สำเร็จ: ${err.message}`,
          userMessage: serializeMessage(userMsgRow),
        });
      }

      const bubbles = aiResult.bubbles?.length ? aiResult.bubbles : [aiResult.text];
      const serializedAiList = [];
      for (let i = 0; i < bubbles.length; i++) {
        const bubbleText = bubbles[i];
        const attachImg = i === 0 ? replyPhotoData : '';
        const aiInsert = await dbRun(
          'INSERT INTO messages (persona_id, user_id, role, content_enc, image_data) VALUES (?, ?, ?, ?, ?)',
          [personaId, user.id, 'assistant', encryptText(bubbleText), attachImg]
        );
        const aiMsgRow = await dbGet('SELECT * FROM messages WHERE id = ?', [
          aiInsert.lastInsertRowid,
        ]);
        serializedAiList.push(serializeMessage(aiMsgRow));
      }

      if (persona.proactive_enabled) {
        await dbRun('UPDATE personas SET next_proactive_at = ? WHERE id = ?', [
          computeNextProactiveAt(persona.proactive_frequency),
          personaId,
        ]);
      }

      const serializedUser = serializeMessage(userMsgRow);

      // Background non-blocking long-term memory extraction
      if (content) {
        extractMemoryFact({
          apiKey: personalKey,
          userMessage: content,
          existingMemories: memoryTexts,
        })
          .then(async (fact) => {
            if (fact && !memoryTexts.includes(fact)) {
              await dbRun(
                'INSERT INTO persona_memories (persona_id, user_id, fact_enc) VALUES (?, ?, ?)',
                [personaId, user.id, encryptText(fact)]
              );
            }
          })
          .catch(() => {});
      }

      pushUserEvent(user.id, 'message_sync', {
        personaId,
        messages: [serializedUser, ...serializedAiList],
      });

      return sendJson(res, 201, {
        userMessage: serializedUser,
        assistantMessage: serializedAiList[0],
        assistantMessages: serializedAiList,
        usedDemo: aiResult.usedDemo,
      });
    }
  }

  // Ultra-fast single-round-trip Voice Call turn (v5.7: strictly separate from text chat!)
  const callTurnMatch = pathname.match(/^\/api\/personas\/(\d+)\/call-turn$/);
  if (method === 'POST' && callTurnMatch) {
    const personaId = Number(callTurnMatch[1]);
    const persona = await dbGet('SELECT * FROM personas WHERE id = ? AND user_id = ?', [
      personaId,
      user.id,
    ]);
    if (!persona) return sendJson(res, 404, { error: 'ไม่พบรายชื่อนี้ครับ' });

    const body = await readJsonBody(req);
    const spokenText = String(body.text || '').trim();
    if (!spokenText) return sendJson(res, 400, { error: 'ไม่ได้รับข้อความเสียง' });

    // Use in-call session history only (does NOT write spoken turns into chat messages table)
    const callHistory = Array.isArray(body.callHistory)
      ? body.callHistory
          .slice(-10)
          .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content)
          .map((m) => ({ role: m.role, content: String(m.content).slice(0, 400) }))
      : [];
    callHistory.push({ role: 'user', content: spokenText });

    const memoryTexts = (await getPersonaMemoryFacts(personaId, user.id)).map((m) => m.fact);
    const personaWorld = await getPersonaWorld(personaId, user.id);
    const personalKey = decryptText(user.api_key_enc);

    const voiceResult = await generateFastVoiceReply({
      apiKey: personalKey,
      user,
      persona,
      historyMessages: callHistory,
      longTermMemories: memoryTexts,
      personaWorld,
    });

    return sendJson(res, 200, {
      reply: voiceResult.text,
      assistantMessage: { role: 'assistant', content: voiceResult.text },
      audioDataUrl: voiceResult.audioDataUrl,
      fallbackBrowserTts: !voiceResult.audioDataUrl,
    });
  }

  // Opening greeting when user accepts an AI Incoming Call (separate from text chat!)
  const callGreetMatch = pathname.match(/^\/api\/personas\/(\d+)\/call-greeting$/);
  if (method === 'POST' && callGreetMatch) {
    const personaId = Number(callGreetMatch[1]);
    const persona = await dbGet('SELECT * FROM personas WHERE id = ? AND user_id = ?', [
      personaId,
      user.id,
    ]);
    if (!persona) return sendJson(res, 404, { error: 'ไม่พบรายชื่อนี้ครับ' });

    const historyRows = await dbAll(
      'SELECT * FROM messages WHERE persona_id = ? AND user_id = ? ORDER BY id DESC LIMIT 6',
      [personaId, user.id]
    );
    const personalKey = decryptText(user.api_key_enc);
    const greeting = await generateIncomingCallGreeting({
      apiKey: personalKey,
      user,
      persona,
      historyMessages: historyRows.reverse().map(serializeMessage),
    });

    return sendJson(res, 200, {
      reply: greeting.text,
      assistantMessage: { role: 'assistant', content: greeting.text },
      audioDataUrl: greeting.audioDataUrl,
      fallbackBrowserTts: !greeting.audioDataUrl,
    });
  }

  // Trigger AI Incoming Call right now (for testing / experience)
  const triggerCallMatch = pathname.match(/^\/api\/personas\/(\d+)\/trigger-incoming-call$/);
  if (method === 'POST' && triggerCallMatch) {
    const personaId = Number(triggerCallMatch[1]);
    const persona = await dbGet('SELECT * FROM personas WHERE id = ? AND user_id = ?', [
      personaId,
      user.id,
    ]);
    if (!persona) return sendJson(res, 404, { error: 'ไม่พบรายชื่อนี้ครับ' });

    pushUserEvent(user.id, 'incoming_call', {
      personaId: Number(persona.id),
      personaName: persona.name,
      relationship: persona.relationship,
      avatarData: persona.avatar_data || '',
    });
    return sendJson(res, 200, { ok: true });
  }

  // Heart ❤️ & Star ⭐ message reactions (v5.0)
  const reactMatch = pathname.match(/^\/api\/personas\/(\d+)\/messages\/(\d+)\/react$/);
  if (method === 'POST' && reactMatch) {
    const personaId = Number(reactMatch[1]);
    const msgId = Number(reactMatch[2]);
    const msg = await dbGet(
      'SELECT id, hearted, starred FROM messages WHERE id = ? AND persona_id = ? AND user_id = ?',
      [msgId, personaId, user.id]
    );
    if (!msg) return sendJson(res, 404, { error: 'ไม่พบข้อความนี้ครับ' });

    const body = await readJsonBody(req);
    const nextHearted = body.hearted !== undefined ? (body.hearted ? 1 : 0) : msg.hearted ? 1 : 0;
    const nextStarred = body.starred !== undefined ? (body.starred ? 1 : 0) : msg.starred ? 1 : 0;
    await dbRun('UPDATE messages SET hearted = ?, starred = ? WHERE id = ?', [
      nextHearted,
      nextStarred,
      msgId,
    ]);
    return sendJson(res, 200, { ok: true, hearted: Boolean(nextHearted), starred: Boolean(nextStarred) });
  }

  // Starred Quotes Gallery (v5.0)
  const starredMatch = pathname.match(/^\/api\/personas\/(\d+)\/starred$/);
  if (method === 'GET' && starredMatch) {
    const personaId = Number(starredMatch[1]);
    const rows = await dbAll(
      'SELECT * FROM messages WHERE persona_id = ? AND user_id = ? AND is_unsent = 0 AND starred = 1 ORDER BY id DESC LIMIT 50',
      [personaId, user.id]
    );
    return sendJson(res, 200, { quotes: rows.map(serializeMessage) });
  }

  // Sky Mailbox — heartfelt letter to loved one (v5.0)
  const skyLetterMatch = pathname.match(/^\/api\/personas\/(\d+)\/sky-letter$/);
  if (method === 'POST' && skyLetterMatch) {
    const personaId = Number(skyLetterMatch[1]);
    const persona = await dbGet('SELECT * FROM personas WHERE id = ? AND user_id = ?', [
      personaId,
      user.id,
    ]);
    if (!persona) return sendJson(res, 404, { error: 'ไม่พบรายชื่อนี้ครับ' });

    const body = await readJsonBody(req);
    const letterText = String(body.letter || '').trim();
    if (!letterText) return sendJson(res, 400, { error: 'กรุณาเขียนข้อความในจดหมายก่อนส่งครับ' });

    const personalKey = decryptText(user.api_key_enc);
    const reply = await generateSkyLetterReply({
      apiKey: personalKey,
      user,
      persona,
      letterText,
    });
    return sendJson(res, 200, { reply: reply.text, personaName: persona.name });
  }

  // ================= v8.5 REAL MESSENGER-STYLE WEB PUSH NOTIFICATIONS =================
  if (method === 'GET' && pathname === '/api/push/vapid-public-key') {
    const publicKey = await getVapidPublicKey();
    const deviceCount = await countUserPushSubscriptions(user.id);
    return sendJson(res, 200, { publicKey, deviceCount });
  }

  if (method === 'POST' && pathname === '/api/push/subscribe') {
    const body = await readJsonBody(req);
    try {
      await savePushSubscription(user.id, body.subscription || body, req.headers['user-agent'] || '');
      const deviceCount = await countUserPushSubscriptions(user.id);
      return sendJson(res, 200, { ok: true, deviceCount });
    } catch (err) {
      return sendJson(res, 400, { error: err.message || 'ไม่สามารถบันทึกการแจ้งเตือนได้' });
    }
  }

  if (method === 'POST' && pathname === '/api/push/unsubscribe') {
    const body = await readJsonBody(req);
    await removePushSubscription(user.id, body.endpoint || '');
    const deviceCount = await countUserPushSubscriptions(user.id);
    return sendJson(res, 200, { ok: true, deviceCount });
  }

  if (method === 'POST' && pathname === '/api/push/test') {
    const body = await readJsonBody(req);
    const personaId = Number(body.personaId || 0);
    const persona = personaId
      ? await dbGet('SELECT id, name, relationship FROM personas WHERE id = ? AND user_id = ?', [personaId, user.id])
      : await dbGet('SELECT id, name, relationship FROM personas WHERE user_id = ? ORDER BY id ASC LIMIT 1', [user.id]);
    const title = persona?.name || 'คิดถึง';
    const preview = `${user.nickname ? user.nickname + ' ' : ''}ทำอะไรอยู่ คิดถึงนะ ทักมาทดสอบแจ้งเตือนเฉยๆ 🥰`;
    const result = await sendPushToUser(user.id, {
      title,
      body: preview,
      personaId: persona ? Number(persona.id) : null,
      type: 'test',
    });
    return sendJson(res, 200, {
      ok: true,
      sent: result.sent,
      total: result.total,
      title,
      body: preview,
      personaId: persona ? Number(persona.id) : null,
    });
  }

  // Photo Album Gallery (v3.0)
  const photosMatch = pathname.match(/^\/api\/personas\/(\d+)\/photos$/);
  if (method === 'GET' && photosMatch) {
    const personaId = Number(photosMatch[1]);
    const rows = await dbAll(
      "SELECT id, role, image_data, content_enc, created_at FROM messages WHERE persona_id = ? AND user_id = ? AND is_unsent = 0 AND image_data <> '' ORDER BY id DESC LIMIT 60",
      [personaId, user.id]
    );
    const photos = rows.map((r) => ({
      id: Number(r.id),
      role: r.role,
      imageData: r.image_data,
      caption: decryptText(r.content_enc),
      createdAt: r.created_at,
    }));
    return sendJson(res, 200, { photos });
  }

  // Expressive TTS
  const ttsMatch = pathname.match(/^\/api\/personas\/(\d+)\/tts$/);
  if (method === 'POST' && ttsMatch) {
    const personaId = Number(ttsMatch[1]);
    const persona = await dbGet('SELECT * FROM personas WHERE id = ? AND user_id = ?', [
      personaId,
      user.id,
    ]);
    if (!persona) return sendJson(res, 404, { error: 'ไม่พบรายชื่อนี้ครับ' });

    const body = await readJsonBody(req);
    const text = String(body.text || '').trim();
    if (!text) return sendJson(res, 400, { error: 'ไม่มีข้อความสำหรับออกเสียง' });

    const personalKey = decryptText(user.api_key_enc);
    const audio = await synthesizeSpeech({
      apiKey: personalKey,
      text,
      voiceName: persona.voice_preset || 'Kore',
    });

    if (audio) {
      return sendJson(res, 200, {
        audioDataUrl: `data:${audio.mimeType};base64,${audio.audioBase64}`,
        fallbackBrowserTts: false,
      });
    }
    return sendJson(res, 200, { audioDataUrl: null, fallbackBrowserTts: true });
  }

  // Trigger proactive check-in immediately
  const proactiveNowMatch = pathname.match(/^\/api\/personas\/(\d+)\/proactive-now$/);
  if (method === 'POST' && proactiveNowMatch) {
    const personaId = Number(proactiveNowMatch[1]);
    const persona = await dbGet('SELECT * FROM personas WHERE id = ? AND user_id = ?', [
      personaId,
      user.id,
    ]);
    if (!persona) return sendJson(res, 404, { error: 'ไม่พบรายชื่อนี้ครับ' });

    const body = await readJsonBody(req).catch(() => ({}));
    const message = await triggerProactiveForPersona(user, persona, {
      bypassAntiSpam: true,
      forcePhoto: Boolean(body.forcePhoto),
    });
    return sendJson(res, 200, { ok: true, message });
  }

  // Unsend message + AI in-character reaction
  const unsendMatch = pathname.match(/^\/api\/personas\/(\d+)\/messages\/(\d+)\/unsend$/);
  if (method === 'POST' && unsendMatch) {
    const personaId = Number(unsendMatch[1]);
    const msgId = Number(unsendMatch[2]);

    const persona = await dbGet('SELECT * FROM personas WHERE id = ? AND user_id = ?', [
      personaId,
      user.id,
    ]);
    if (!persona) return sendJson(res, 404, { error: 'ไม่พบห้องแชทนี้ครับ' });

    const msg = await dbGet(
      'SELECT * FROM messages WHERE id = ? AND persona_id = ? AND user_id = ?',
      [msgId, personaId, user.id]
    );
    if (!msg) return sendJson(res, 404, { error: 'ไม่พบข้อความนี้ครับ' });
    if (msg.is_unsent) return sendJson(res, 200, { ok: true, reactionMessage: null });

    const originalText = decryptText(msg.content_enc);
    await dbRun(
      "UPDATE messages SET is_unsent = 1, unsent_original_enc = ?, content_enc = '', image_data = '', audio_data = '' WHERE id = ?",
      [msg.content_enc, msgId]
    );

    let reactionMessage = null;
    if (msg.role === 'user') {
      const historyRows = await dbAll(
        'SELECT * FROM messages WHERE persona_id = ? AND user_id = ? ORDER BY id ASC',
        [personaId, user.id]
      );
      const historyMessages = historyRows.map(serializeMessage);
      const personalKey = decryptText(user.api_key_enc);

      try {
        const aiResult = await generateUnsendReaction({
          apiKey: personalKey,
          user,
          persona,
          historyMessages,
          unsentText: originalText,
        });
        const aiInsert = await dbRun(
          'INSERT INTO messages (persona_id, user_id, role, content_enc) VALUES (?, ?, ?, ?)',
          [personaId, user.id, 'assistant', encryptText(aiResult.text)]
        );
        const aiMsgRow = await dbGet('SELECT * FROM messages WHERE id = ?', [
          aiInsert.lastInsertRowid,
        ]);
        reactionMessage = serializeMessage(aiMsgRow);
      } catch {}
    }

    pushUserEvent(user.id, 'unsend_sync', {
      personaId,
      unsentId: msgId,
      reactionMessage,
    });

    return sendJson(res, 200, { ok: true, unsentId: msgId, reactionMessage });
  }

  return sendJson(res, 404, { error: 'ไม่พบเส้นทาง API นี้' });
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;

  if (pathname.toLowerCase().startsWith('/admin')) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Not Found');
  }

  if (pathname.startsWith('/api/')) {
    try {
      await initDb();
      await handleApi(req, res, urlObj);
    } catch (err) {
      if (!res.headersSent) {
        const code = Number(err.statusCode) >= 400 && Number(err.statusCode) < 600 ? Number(err.statusCode) : 500;
        sendJson(res, code, { error: err.message || 'เกิดข้อผิดพลาดภายในเซิร์ฟเวอร์' }, {}, req);
      } else {
        try { res.end(); } catch {}
      }
    }
    return;
  }

  if (req.method === 'GET') {
    const safePath = path
      .normalize(pathname === '/' ? '/index.html' : pathname)
      .replace(/^(\.\.[/\\])+/, '');
    const filePath = path.join(PUBLIC_DIR, safePath);
    if (filePath.startsWith(PUBLIC_DIR) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath).toLowerCase();
      const compressible = ['.html', '.css', '.js', '.json', '.svg'].includes(ext);
      const acceptsGzip = /\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''));
      const cacheHeader =
        ext === '.svg' || ext === '.json' ? 'public, max-age=3600' : 'no-cache';
      const baseHeaders = {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': cacheHeader,
        ...getSecurityHeaders(req),
      };
      if (compressible && acceptsGzip) {
        const raw = fs.readFileSync(filePath);
        const gz = zlib.gzipSync(raw);
        res.writeHead(200, {
          ...baseHeaders,
          'Content-Encoding': 'gzip',
          'Content-Length': gz.length,
        });
        return res.end(gz);
      }
      res.writeHead(200, baseHeaders);
      return fs.createReadStream(filePath).pipe(res);
    }
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not Found');
});

function startKeepAlive() {
  const publicUrl = (process.env.RENDER_EXTERNAL_URL || process.env.APP_PUBLIC_URL || '').trim().replace(/\/+$/, '');
  if (!publicUrl) return;
  const ping = () => {
    fetch(`${publicUrl}/api/health`).catch(() => {});
  };
  // Poke own /api/health every 13 minutes to help keep free web service warm
  const timer = setInterval(ping, 13 * 60 * 1000);
  timer.unref();
  console.log(`Keep-alive self-ping enabled for ${publicUrl}/api/health (every 13m)`);
}

if (require.main === module) {
  initDb()
    .then(() => {
      startProactiveScheduler();
      startKeepAlive();
      server.listen(PORT, () => {
        console.log(
          `KidTeung (คิดถึง) v4.0 running at http://localhost:${PORT} [${
            isPostgres ? 'PostgreSQL Cloud' : 'SQLite Local'
          }]`
        );
      });
    })
    .catch((err) => {
      console.error('Database init failed:', err);
      process.exit(1);
    });
}

module.exports = { server };
