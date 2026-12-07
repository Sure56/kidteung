const http = require('http');
const fs = require('fs');
const path = require('path');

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

const { db } = require('./lib/db');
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
  getApiAlerts,
  DEFAULT_MODEL,
} = require('./lib/gemini');

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, 'public');
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

// ================= REAL-TIME SSE CLIENTS & RANDOM PROACTIVE SCHEDULER =================
const sseClients = new Map(); // userId -> Set<res>
const proactiveInFlight = new Set(); // personaId currently generating proactive check-in

function computeNextProactiveAt(frequency = 'natural') {
  const now = Date.now();
  let minMs, maxMs;
  if (frequency === 'test') {
    minMs = 45 * 1000;
    maxMs = 90 * 1000;
  } else if (frequency === 'often') {
    minMs = 8 * 60 * 1000;
    maxMs = 25 * 60 * 1000;
  } else {
    // natural (default): random 25–90 minutes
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

async function triggerProactiveForPersona(user, persona, { bypassAntiSpam = false } = {}) {
  if (proactiveInFlight.has(persona.id)) return null;
  proactiveInFlight.add(persona.id);

  try {
    // Anti-spam: do not send another proactive message if user hasn't replied to the previous one
    if (!bypassAntiSpam && persona.last_proactive_msg_id) {
      const latest = db
        .prepare('SELECT id, role FROM messages WHERE persona_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1')
        .get(persona.id, user.id);
      if (latest && latest.id === persona.last_proactive_msg_id) {
        const nextAt = computeNextProactiveAt(persona.proactive_frequency);
        db.prepare('UPDATE personas SET next_proactive_at = ? WHERE id = ?').run(nextAt, persona.id);
        return null;
      }
    }

    // Reschedule next random time immediately so it never double-fires
    const nextAt = computeNextProactiveAt(persona.proactive_frequency);
    db.prepare('UPDATE personas SET next_proactive_at = ? WHERE id = ?').run(nextAt, persona.id);

    // Notify client that persona started typing
    pushUserEvent(user.id, 'proactive_typing', {
      personaId: persona.id,
      personaName: persona.name,
    });

    const historyRows = db
      .prepare('SELECT * FROM messages WHERE persona_id = ? AND user_id = ? ORDER BY id ASC')
      .all(persona.id, user.id);
    const historyMessages = historyRows.map(serializeMessage);
    const personalKey = decryptText(user.api_key_enc);

    const typingStart = Date.now();
    const shouldSendPhoto =
      Boolean(persona.proactive_photo_enabled) &&
      (bypassAntiSpam || Math.random() < 0.45);
    const aiResult = await generateProactiveCheckin({
      apiKey: personalKey,
      user,
      persona,
      historyMessages,
      includePhoto: shouldSendPhoto,
    });

    // Brief realistic typing pause before delivering live proactive message
    if (!bypassAntiSpam) {
      const targetMs = Math.min(3500, Math.max(1600, 1200 + aiResult.text.length * 40));
      const elapsed = Date.now() - typingStart;
      if (elapsed < targetMs) {
        await new Promise((r) => setTimeout(r, targetMs - elapsed));
      }
    }

    const aiInsert = db
      .prepare('INSERT INTO messages (persona_id, user_id, role, content_enc, image_data) VALUES (?, ?, ?, ?, ?)')
      .run(persona.id, user.id, 'assistant', encryptText(aiResult.text), aiResult.imageData || '');
    const aiMsgId = Number(aiInsert.lastInsertRowid);
    db.prepare('UPDATE personas SET last_proactive_msg_id = ? WHERE id = ?').run(aiMsgId, persona.id);

    const aiMsgRow = db.prepare('SELECT * FROM messages WHERE id = ?').get(aiMsgId);
    const serialized = serializeMessage(aiMsgRow);

    pushUserEvent(user.id, 'proactive_message', {
      personaId: persona.id,
      personaName: persona.name,
      message: serialized,
    });

    return serialized;
  } catch (err) {
    pushUserEvent(user.id, 'proactive_typing_stop', { personaId: persona.id });
    return null;
  } finally {
    proactiveInFlight.delete(persona.id);
  }
}

function startProactiveScheduler() {
  const timer = setInterval(() => {
    if (!sseClients.size) return;
    const now = Date.now();

    for (const [userId, clients] of sseClients.entries()) {
      if (!clients.size) continue;
      const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
      if (!user) continue;

      const enabledPersonas = db
        .prepare('SELECT * FROM personas WHERE user_id = ? AND proactive_enabled = 1')
        .all(userId);

      for (const persona of enabledPersonas) {
        if (!persona.next_proactive_at || persona.next_proactive_at === 0) {
          const nextAt = computeNextProactiveAt(persona.proactive_frequency);
          db.prepare('UPDATE personas SET next_proactive_at = ? WHERE id = ?').run(nextAt, persona.id);
          continue;
        }
        if (now >= persona.next_proactive_at) {
          triggerProactiveForPersona(user, persona).catch(() => {});
          break; // At most one check-in per tick per user so it never feels spammy
        }
      }
    }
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

function sendJson(res, status, data, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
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
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      cookies[k] = decodeURIComponent(v);
    }
  }
  return cookies;
}

function readJsonBody(req, limitBytes = 4 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limitBytes) {
        reject(new Error('ไฟล์หรือข้อความมีขนาดใหญ่เกินไป'));
        req.destroy();
        return;
      }
      raw += chunk.toString('utf8');
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('รูปแบบข้อมูลไม่ถูกต้อง (Invalid JSON)'));
      }
    });
    req.on('error', reject);
  });
}

function getAuthUser(req) {
  const cookies = parseCookies(req);
  const token = cookies.kt_session;
  if (!token) return null;

  const session = db
    .prepare('SELECT token, user_id, expires_at FROM sessions WHERE token = ?')
    .get(token);
  if (!session) return null;

  if (session.expires_at < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(session.user_id);
  return user || null;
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
    createdAt: user.created_at,
  };
}

function serializeMessage(row) {
  return {
    id: row.id,
    personaId: row.persona_id,
    role: row.role,
    content: row.is_unsent ? '' : decryptText(row.content_enc),
    imageData: row.is_unsent ? '' : row.image_data || '',
    isUnsent: Boolean(row.is_unsent),
    createdAt: row.created_at,
  };
}

function createSessionCookie(token, maxAgeSeconds) {
  return `kt_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

function createStarterPersona(userId, nickname) {
  const result = db
    .prepare(
      `INSERT INTO personas (
        user_id, name, relationship, self_pronoun, user_pronoun,
        ending_particle, tone, emoji_level, reply_length, personality_notes, memories
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      userId,
      'คุณยาย',
      'ยาย',
      'ยาย',
      nickname || 'หลาน',
      'นะลูก',
      'อบอุ่น ใจดี เป็นห่วงเป็นใย คอยรับฟังเสมอ',
      'น้อยๆ น่ารัก',
      'สั้นกระชับเหมือนแชทจริง',
      'ใจเย็น ชอบถามไถ่ว่ากินข้าวหรือยัง เหนื่อยไหม คอยให้กำลังใจเสมอไม่เคยดุ',
      'เคยทำกับข้าวอร่อยๆ ให้กิน และชอบนั่งคุยกันก่อนนอน'
    );

  const personaId = Number(result.lastInsertRowid);
  const welcomeMsg = `ว่าไง${nickname || 'หลาน'} คิดถึงยายเหรอ วันนี้เป็นยังไงบ้าง เหนื่อยไหม มาเล่าให้ยายฟังได้นะลูก`;
  db.prepare(
    'INSERT INTO messages (persona_id, user_id, role, content_enc) VALUES (?, ?, ?, ?)'
  ).run(personaId, userId, 'assistant', encryptText(welcomeMsg));
}

async function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;
  const method = req.method;

  // Health & Public Config (Q96 monitoring)
  if (method === 'GET' && pathname === '/api/health') {
    const alerts = getApiAlerts();
    return sendJson(res, 200, {
      ok: true,
      app: 'KidTeung',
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
      hasServerApiKey: Boolean((process.env.GEMINI_API_KEY || '').trim()),
      donate: {
        name: process.env.DONATE_NAME || 'ผู้พัฒนาแอป คิดถึง (KidTeung)',
        note:
          process.env.DONATE_NOTE ||
          'แอปนี้เปิดให้ใช้งานฟรีสำหรับทุกคน ไม่มีการเก็บเงินค่าคุย หากคุณรู้สึกดีขึ้นและอยากร่วมสนับสนุนค่าเซิร์ฟเวอร์ สามารถบริจาคได้ตามกำลังศรัทธาครับ',
        link: process.env.DONATE_LINK || '',
        promptpay: process.env.DONATE_PROMPTPAY || '',
      },
    });
  }

  // Auth routes
  if (method === 'POST' && pathname === '/api/auth/register') {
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

    const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if (exists) {
      return sendJson(res, 409, { error: 'ชื่อผู้ใช้นี้มีคนใช้แล้ว ลองเปลี่ยนชื่ออื่นนะครับ' });
    }

    const pwHash = hashPassword(password);
    const info = db
      .prepare('INSERT INTO users (username, password_hash, nickname) VALUES (?, ?, ?)')
      .run(username, pwHash, nickname);
    const userId = Number(info.lastInsertRowid);

    createStarterPersona(userId, nickname);

    const token = generateToken();
    db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(
      token,
      userId,
      Date.now() + SESSION_TTL_MS
    );

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    return sendJson(
      res,
      201,
      { user: serializeUser(user) },
      { 'Set-Cookie': createSessionCookie(token, Math.floor(SESSION_TTL_MS / 1000)) }
    );
  }

  if (method === 'POST' && pathname === '/api/auth/login') {
    const body = await readJsonBody(req);
    const username = String(body.username || '').trim();
    const password = String(body.password || '');

    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!user || !verifyPassword(password, user.password_hash)) {
      return sendJson(res, 401, { error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้องครับ' });
    }

    const token = generateToken();
    db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(
      token,
      user.id,
      Date.now() + SESSION_TTL_MS
    );

    return sendJson(
      res,
      200,
      { user: serializeUser(user) },
      { 'Set-Cookie': createSessionCookie(token, Math.floor(SESSION_TTL_MS / 1000)) }
    );
  }

  if (method === 'POST' && pathname === '/api/auth/logout') {
    const cookies = parseCookies(req);
    if (cookies.kt_session) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(cookies.kt_session);
    }
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': createSessionCookie('', 0) });
  }

  if (method === 'GET' && pathname === '/api/auth/me') {
    const user = getAuthUser(req);
    if (!user) return sendJson(res, 200, { user: null });
    return sendJson(res, 200, { user: serializeUser(user) });
  }

  // Protected routes below
  const user = getAuthUser(req);
  if (!user) {
    return sendJson(res, 401, { error: 'กรุณาเข้าสู่ระบบก่อนใช้งานครับ' });
  }

  // Real-time Server-Sent Events (SSE) for proactive messages & multi-tab sync
  if (method === 'GET' && pathname === '/api/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    res.write(': connected\n\n');

    if (!sseClients.has(user.id)) sseClients.set(user.id, new Set());
    sseClients.get(user.id).add(res);

    // Initialize next_proactive_at for any enabled persona that doesn't have one yet
    const enabled = db
      .prepare('SELECT id, proactive_frequency, next_proactive_at FROM personas WHERE user_id = ? AND proactive_enabled = 1')
      .all(user.id);
    for (const p of enabled) {
      if (!p.next_proactive_at) {
        db.prepare('UPDATE personas SET next_proactive_at = ? WHERE id = ?').run(
          computeNextProactiveAt(p.proactive_frequency),
          p.id
        );
      }
    }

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

  // Update user profile & preferences (includes AI Engine & Age 18+ gate)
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
      const gregorianYear = yearNum > 2400 ? yearNum - 543 : yearNum; // Support Thai BE year too!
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

    db.prepare(
      `UPDATE users
       SET nickname = ?, birthday = ?, interests = ?, bio = ?, api_key_enc = ?,
           theme = ?, large_text = ?, sound_enabled = ?,
           ai_engine = ?, ollama_url = ?, ollama_model = ?,
           age_verified_18 = ?, allow_18_plus = ?
       WHERE id = ?`
    ).run(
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
      user.id
    );

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    return sendJson(res, 200, { user: serializeUser(updated) });
  }

  // Report inappropriate message (Q78)
  if (method === 'POST' && pathname === '/api/reports') {
    const body = await readJsonBody(req);
    const reason = String(body.reason || 'ข้อความไม่เหมาะสม').trim().slice(0, 400);
    const personaId = body.personaId ? Number(body.personaId) : null;
    const messageId = body.messageId ? Number(body.messageId) : null;
    db.prepare(
      'INSERT INTO reports (user_id, persona_id, message_id, reason) VALUES (?, ?, ?, ?)'
    ).run(user.id, personaId, messageId, reason);
    return sendJson(res, 201, { ok: true });
  }

  // Delete account
  if (method === 'DELETE' && pathname === '/api/auth/account') {
    db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': createSessionCookie('', 0) });
  }

  // Feedback
  if (method === 'POST' && pathname === '/api/feedback') {
    const body = await readJsonBody(req);
    const message = String(body.message || '').trim().slice(0, 1000);
    if (!message) return sendJson(res, 400, { error: 'กรุณาพิมพ์ข้อเสนอแนะก่อนส่งครับ' });
    db.prepare('INSERT INTO feedbacks (user_id, message) VALUES (?, ?)').run(user.id, message);
    return sendJson(res, 201, { ok: true });
  }

  // Analyze uploaded profile photo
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
    const rows = db
      .prepare('SELECT * FROM personas WHERE user_id = ? ORDER BY id DESC')
      .all(user.id);

    const personas = rows.map((p) => {
      const lastMsg = db
        .prepare(
          'SELECT content_enc, is_unsent, created_at FROM messages WHERE persona_id = ? ORDER BY id DESC LIMIT 1'
        )
        .get(p.id);
      return {
        ...p,
        proactive_enabled: Boolean(p.proactive_enabled),
        proactive_photo_enabled: Boolean(p.proactive_photo_enabled),
        lastMessagePreview: lastMsg
          ? lastMsg.is_unsent
            ? 'ยกเลิกข้อความแล้ว'
            : decryptText(lastMsg.content_enc).slice(0, 50)
          : 'เริ่มคุยกันได้เลย',
        lastMessageAt: lastMsg ? lastMsg.created_at : p.created_at,
      };
    });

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

    const info = db
      .prepare(
        `INSERT INTO personas (
          user_id, name, relationship, avatar_data, avatar_analysis,
          self_pronoun, user_pronoun, ending_particle, tone, emoji_level,
          reply_length, personality_notes, memories, proactive_enabled,
          proactive_photo_enabled, proactive_frequency, next_proactive_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        user.id,
        name,
        String(body.relationship || 'คนที่คิดถึง').trim().slice(0, 60),
        String(body.avatar_data || '').slice(0, 1_500_000),
        String(body.avatar_analysis || '').trim().slice(0, 500),
        String(body.self_pronoun || 'เรา').trim().slice(0, 30),
        String(body.user_pronoun || user.nickname || 'เธอ').trim().slice(0, 30),
        String(body.ending_particle || 'นะ').trim().slice(0, 30),
        String(body.tone || 'อบอุ่น อ่อนโยน เป็นกันเอง').trim().slice(0, 150),
        String(body.emoji_level || 'พอดีๆ').trim().slice(0, 40),
        String(body.reply_length || 'สั้นกระชับเหมือนแชทจริง').trim().slice(0, 60),
        String(body.personality_notes || '').trim().slice(0, 600),
        String(body.memories || '').trim().slice(0, 800),
        proactiveOn,
        body.proactive_photo_enabled ? 1 : 0,
        freq,
        proactiveOn ? computeNextProactiveAt(freq) : 0
      );

    const persona = db.prepare('SELECT * FROM personas WHERE id = ?').get(info.lastInsertRowid);
    return sendJson(res, 201, { persona });
  }

  const personaMatch = pathname.match(/^\/api\/personas\/(\d+)$/);
  if (personaMatch) {
    const personaId = Number(personaMatch[1]);
    const persona = db
      .prepare('SELECT * FROM personas WHERE id = ? AND user_id = ?')
      .get(personaId, user.id);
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
      const enabledTurnedOn = nextProactiveEnabled === 1 && persona.proactive_enabled === 0;
      const nextAt =
        nextProactiveEnabled === 0
          ? 0
          : freqChanged || enabledTurnedOn || !persona.next_proactive_at
            ? computeNextProactiveAt(nextFreq)
            : persona.next_proactive_at;

      db.prepare(
        `UPDATE personas SET
          name = ?, relationship = ?, avatar_data = ?, avatar_analysis = ?,
          self_pronoun = ?, user_pronoun = ?, ending_particle = ?, tone = ?,
          emoji_level = ?, reply_length = ?, personality_notes = ?, memories = ?,
          proactive_enabled = ?, proactive_photo_enabled = ?,
          proactive_frequency = ?, next_proactive_at = ?,
          voice_sample_name = ?, voice_sample_data = ?, voice_consent = ?, voice_preset = ?
         WHERE id = ? AND user_id = ?`
      ).run(
        String(body.name ?? persona.name).trim().slice(0, 60),
        String(body.relationship ?? persona.relationship).trim().slice(0, 60),
        String(body.avatar_data ?? persona.avatar_data).slice(0, 1_500_000),
        String(body.avatar_analysis ?? persona.avatar_analysis).trim().slice(0, 500),
        String(body.self_pronoun ?? persona.self_pronoun).trim().slice(0, 30),
        String(body.user_pronoun ?? persona.user_pronoun).trim().slice(0, 30),
        String(body.ending_particle ?? persona.ending_particle).trim().slice(0, 30),
        String(body.tone ?? persona.tone).trim().slice(0, 150),
        String(body.emoji_level ?? persona.emoji_level).trim().slice(0, 40),
        String(body.reply_length ?? persona.reply_length).trim().slice(0, 60),
        String(body.personality_notes ?? persona.personality_notes).trim().slice(0, 600),
        String(body.memories ?? persona.memories).trim().slice(0, 800),
        nextProactiveEnabled,
        body.proactive_photo_enabled !== undefined
          ? body.proactive_photo_enabled
            ? 1
            : 0
          : persona.proactive_photo_enabled,
        nextFreq,
        nextAt,
        String(body.voice_sample_name ?? persona.voice_sample_name ?? '').trim().slice(0, 120),
        String(body.voice_sample_data ?? persona.voice_sample_data ?? '').slice(0, 2_500_000),
        body.voice_consent !== undefined ? (body.voice_consent ? 1 : 0) : persona.voice_consent || 0,
        String(body.voice_preset ?? persona.voice_preset ?? 'Kore').trim().slice(0, 40),
        personaId,
        user.id
      );

      const updated = db.prepare('SELECT * FROM personas WHERE id = ?').get(personaId);
      return sendJson(res, 200, { persona: updated });
    }

    if (method === 'DELETE') {
      db.prepare('DELETE FROM personas WHERE id = ? AND user_id = ?').run(personaId, user.id);
      return sendJson(res, 200, { ok: true });
    }
  }

  // Messages routes
  const msgListMatch = pathname.match(/^\/api\/personas\/(\d+)\/messages$/);
  if (msgListMatch) {
    const personaId = Number(msgListMatch[1]);
    const persona = db
      .prepare('SELECT * FROM personas WHERE id = ? AND user_id = ?')
      .get(personaId, user.id);
    if (!persona) return sendJson(res, 404, { error: 'ไม่พบห้องแชทนี้ครับ' });

    if (method === 'GET') {
      const q = (urlObj.searchParams.get('q') || '').trim().toLowerCase();
      const rows = db
        .prepare('SELECT * FROM messages WHERE persona_id = ? AND user_id = ? ORDER BY id ASC')
        .all(personaId, user.id);

      let messages = rows.map(serializeMessage);
      if (q) {
        messages = messages.filter(
          (m) => !m.isUnsent && m.content.toLowerCase().includes(q)
        );
      }
      return sendJson(res, 200, { messages });
    }

    if (method === 'DELETE') {
      db.prepare('DELETE FROM messages WHERE persona_id = ? AND user_id = ?').run(
        personaId,
        user.id
      );
      return sendJson(res, 200, { ok: true });
    }

    if (method === 'POST') {
      const body = await readJsonBody(req);
      const content = String(body.content || '').trim();
      const imageData = String(body.imageData || '').slice(0, 1_800_000);
      if (!content && !imageData) {
        return sendJson(res, 400, { error: 'กรุณาพิมพ์ข้อความหรือแนบรูปภาพก่อนส่งครับ' });
      }

      const userInsert = db
        .prepare(
          'INSERT INTO messages (persona_id, user_id, role, content_enc, image_data) VALUES (?, ?, ?, ?, ?)'
        )
        .run(personaId, user.id, 'user', encryptText(content), imageData);
      const userMsgRow = db
        .prepare('SELECT * FROM messages WHERE id = ?')
        .get(userInsert.lastInsertRowid);

      const historyRows = db
        .prepare('SELECT * FROM messages WHERE persona_id = ? AND user_id = ? ORDER BY id ASC')
        .all(personaId, user.id);
      const historyMessages = historyRows.map(serializeMessage);

      const personalKey = decryptText(user.api_key_enc);
      let aiResult;
      try {
        aiResult = await generateChatReply({
          apiKey: personalKey,
          user,
          persona,
          historyMessages,
        });
      } catch (err) {
        return sendJson(res, 502, {
          error: `เชื่อมต่อ AI ไม่สำเร็จ: ${err.message}`,
          userMessage: serializeMessage(userMsgRow),
        });
      }

      const aiInsert = db
        .prepare(
          'INSERT INTO messages (persona_id, user_id, role, content_enc) VALUES (?, ?, ?, ?)'
        )
        .run(personaId, user.id, 'assistant', encryptText(aiResult.text));
      const aiMsgRow = db
        .prepare('SELECT * FROM messages WHERE id = ?')
        .get(aiInsert.lastInsertRowid);

      // Push back next random check-in so AI doesn't interrupt right after a live conversation
      if (persona.proactive_enabled) {
        db.prepare('UPDATE personas SET next_proactive_at = ? WHERE id = ?').run(
          computeNextProactiveAt(persona.proactive_frequency),
          personaId
        );
      }

      const serializedUser = serializeMessage(userMsgRow);
      const serializedAi = serializeMessage(aiMsgRow);

      // Multi-tab real-time sync (Q70)
      pushUserEvent(user.id, 'message_sync', {
        personaId,
        messages: [serializedUser, serializedAi],
      });

      return sendJson(res, 201, {
        userMessage: serializedUser,
        assistantMessage: serializedAi,
        usedDemo: aiResult.usedDemo,
      });
    }
  }

  // Expressive TTS for Voice Calls (Phase 3)
  const ttsMatch = pathname.match(/^\/api\/personas\/(\d+)\/tts$/);
  if (method === 'POST' && ttsMatch) {
    const personaId = Number(ttsMatch[1]);
    const persona = db
      .prepare('SELECT * FROM personas WHERE id = ? AND user_id = ?')
      .get(personaId, user.id);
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

  // Trigger a proactive check-in immediately (for testing / manual preview)
  const proactiveNowMatch = pathname.match(/^\/api\/personas\/(\d+)\/proactive-now$/);
  if (method === 'POST' && proactiveNowMatch) {
    const personaId = Number(proactiveNowMatch[1]);
    const persona = db
      .prepare('SELECT * FROM personas WHERE id = ? AND user_id = ?')
      .get(personaId, user.id);
    if (!persona) return sendJson(res, 404, { error: 'ไม่พบรายชื่อนี้ครับ' });

    const message = await triggerProactiveForPersona(user, persona, { bypassAntiSpam: true });
    return sendJson(res, 200, { ok: true, message });
  }

  // Unsend message + AI in-character reaction (Q46)
  const unsendMatch = pathname.match(/^\/api\/personas\/(\d+)\/messages\/(\d+)\/unsend$/);
  if (method === 'POST' && unsendMatch) {
    const personaId = Number(unsendMatch[1]);
    const msgId = Number(unsendMatch[2]);

    const persona = db
      .prepare('SELECT * FROM personas WHERE id = ? AND user_id = ?')
      .get(personaId, user.id);
    if (!persona) return sendJson(res, 404, { error: 'ไม่พบห้องแชทนี้ครับ' });

    const msg = db
      .prepare('SELECT * FROM messages WHERE id = ? AND persona_id = ? AND user_id = ?')
      .get(msgId, personaId, user.id);
    if (!msg) return sendJson(res, 404, { error: 'ไม่พบข้อความนี้ครับ' });
    if (msg.is_unsent) return sendJson(res, 200, { ok: true, reactionMessage: null });

    const originalText = decryptText(msg.content_enc);
    db.prepare(
      "UPDATE messages SET is_unsent = 1, unsent_original_enc = ?, content_enc = '' WHERE id = ?"
    ).run(msg.content_enc, msgId);

    let reactionMessage = null;
    if (msg.role === 'user') {
      const historyRows = db
        .prepare('SELECT * FROM messages WHERE persona_id = ? AND user_id = ? ORDER BY id ASC')
        .all(personaId, user.id);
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
        const aiInsert = db
          .prepare(
            'INSERT INTO messages (persona_id, user_id, role, content_enc) VALUES (?, ?, ?, ?)'
          )
          .run(personaId, user.id, 'assistant', encryptText(aiResult.text));
        const aiMsgRow = db
          .prepare('SELECT * FROM messages WHERE id = ?')
          .get(aiInsert.lastInsertRowid);
        reactionMessage = serializeMessage(aiMsgRow);
      } catch {
        // Unsend still succeeds even if AI reaction fails
      }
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

  // Explicitly ensure no /admin endpoint exists (Q66)
  if (pathname.toLowerCase().startsWith('/admin')) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Not Found');
  }

  if (pathname.startsWith('/api/')) {
    try {
      await handleApi(req, res, urlObj);
    } catch (err) {
      sendJson(res, 500, { error: err.message || 'เกิดข้อผิดพลาดภายในเซิร์ฟเวอร์' });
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
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      return fs.createReadStream(filePath).pipe(res);
    }
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not Found');
});

if (require.main === module) {
  startProactiveScheduler();
  server.listen(PORT, () => {
    console.log(`KidTeung (คิดถึง) running at http://localhost:${PORT}`);
  });
}

module.exports = { server };
