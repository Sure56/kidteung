'use strict';

const webpush = require('web-push');
const { dbGet, dbAll, dbRun } = require('./db');
const { encryptText, decryptText } = require('./crypto');

let cachedVapid = null;
let vapidInitPromise = null;

async function ensureVapidKeys() {
  if (cachedVapid) return cachedVapid;
  if (vapidInitPromise) return vapidInitPromise;

  vapidInitPromise = (async () => {
    const envPub = String(process.env.VAPID_PUBLIC_KEY || '').trim();
    const envPriv = String(process.env.VAPID_PRIVATE_KEY || '').trim();
    const subject = String(process.env.VAPID_SUBJECT || 'mailto:kidteung@kidteung.app').trim();

    if (envPub && envPriv) {
      webpush.setVapidDetails(subject, envPub, envPriv);
      cachedVapid = { publicKey: envPub, privateKey: envPriv, subject };
      return cachedVapid;
    }

    // Load or auto-generate & persist VAPID keys in app_meta so Render works out-of-the-box
    const rowPub = await dbGet('SELECT value FROM app_meta WHERE key = ?', ['vapid_public_key']);
    const rowPriv = await dbGet('SELECT value FROM app_meta WHERE key = ?', ['vapid_private_key_enc']);
    let publicKey = rowPub?.value || '';
    let privateKey = rowPriv?.value ? decryptText(rowPriv.value) : '';

    if (!publicKey || !privateKey) {
      const keys = webpush.generateVAPIDKeys();
      publicKey = keys.publicKey;
      privateKey = keys.privateKey;
      const privEnc = encryptText(privateKey);
      // Upsert safely across SQLite & Postgres
      const existingPub = await dbGet('SELECT key FROM app_meta WHERE key = ?', ['vapid_public_key']);
      if (existingPub) {
        await dbRun('UPDATE app_meta SET value = ? WHERE key = ?', [publicKey, 'vapid_public_key']);
      } else {
        await dbRun('INSERT INTO app_meta (key, value) VALUES (?, ?)', ['vapid_public_key', publicKey]);
      }
      const existingPriv = await dbGet('SELECT key FROM app_meta WHERE key = ?', ['vapid_private_key_enc']);
      if (existingPriv) {
        await dbRun('UPDATE app_meta SET value = ? WHERE key = ?', [privEnc, 'vapid_private_key_enc']);
      } else {
        await dbRun('INSERT INTO app_meta (key, value) VALUES (?, ?)', ['vapid_private_key_enc', privEnc]);
      }
    }

    webpush.setVapidDetails(subject, publicKey, privateKey);
    cachedVapid = { publicKey, privateKey, subject };
    return cachedVapid;
  })().catch((err) => {
    vapidInitPromise = null;
    throw err;
  });

  return vapidInitPromise;
}

async function getVapidPublicKey() {
  const keys = await ensureVapidKeys();
  return keys.publicKey;
}

async function savePushSubscription(userId, sub, userAgent = '') {
  const endpoint = String(sub?.endpoint || '').trim();
  const p256dh = String(sub?.keys?.p256dh || '').trim();
  const auth = String(sub?.keys?.auth || '').trim();
  if (!endpoint || !p256dh || !auth) {
    throw new Error('ข้อมูลการสมัครแจ้งเตือนไม่ครบถ้วน');
  }
  if (!/^https:\/\//i.test(endpoint)) {
    throw new Error('endpoint ต้องเป็น HTTPS');
  }

  const existing = await dbGet('SELECT id FROM push_subscriptions WHERE endpoint = ?', [endpoint]);
  if (existing) {
    await dbRun(
      'UPDATE push_subscriptions SET user_id = ?, p256dh = ?, auth = ?, user_agent = ? WHERE id = ?',
      [userId, p256dh, auth, String(userAgent || '').slice(0, 240), existing.id]
    );
    return existing.id;
  }
  const r = await dbRun(
    'INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent) VALUES (?, ?, ?, ?, ?)',
    [userId, endpoint, p256dh, auth, String(userAgent || '').slice(0, 240)]
  );
  return r.lastInsertRowid;
}

async function removePushSubscription(userId, endpoint) {
  const ep = String(endpoint || '').trim();
  if (!ep) return;
  await dbRun('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?', [userId, ep]);
}

async function countUserPushSubscriptions(userId) {
  const rows = await dbAll('SELECT id FROM push_subscriptions WHERE user_id = ?', [userId]);
  return rows.length;
}

async function sendPushToUser(userId, payload) {
  try {
    const subs = await dbAll(
      'SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?',
      [userId]
    );
    if (!subs.length) return { sent: 0, total: 0 };

    await ensureVapidKeys();
    const jsonPayload = JSON.stringify({
      title: String(payload?.title || 'คิดถึง').slice(0, 80),
      body: String(payload?.body || 'มีข้อความใหม่ถึงคุณ').slice(0, 220),
      personaId: payload?.personaId || null,
      tag: String(payload?.tag || `kidteung-msg-${payload?.personaId || 'general'}`),
      url: String(payload?.url || (payload?.personaId ? `/?persona=${payload.personaId}` : '/')),
      type: String(payload?.type || 'message'),
      ts: Date.now(),
    });

    let sent = 0;
    await Promise.all(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            jsonPayload,
            { TTL: 86400, urgency: 'high' }
          );
          sent += 1;
        } catch (err) {
          const code = Number(err?.statusCode || 0);
          if (code === 404 || code === 410) {
            // Subscription expired or unsubscribed — clean up automatically
            await dbRun('DELETE FROM push_subscriptions WHERE id = ?', [s.id]).catch(() => {});
          }
        }
      })
    );
    return { sent, total: subs.length };
  } catch (err) {
    console.warn('[push] sendPushToUser error:', err.message);
    return { sent: 0, total: 0 };
  }
}

module.exports = {
  ensureVapidKeys,
  getVapidPublicKey,
  savePushSubscription,
  removePushSubscription,
  countUserPushSubscriptions,
  sendPushToUser,
};
