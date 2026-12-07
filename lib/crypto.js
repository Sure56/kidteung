const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SECRET_FILE = path.join(__dirname, '..', 'data', '.app_secret');

let cachedKey = null;

function getMasterKey() {
  if (cachedKey) return cachedKey;

  let rawSecret = (process.env.APP_SECRET || '').trim();
  if (!rawSecret) {
    const dir = path.dirname(SECRET_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(SECRET_FILE)) {
      rawSecret = fs.readFileSync(SECRET_FILE, 'utf8').trim();
    } else {
      rawSecret = crypto.randomBytes(32).toString('hex');
      fs.writeFileSync(SECRET_FILE, rawSecret, { mode: 0o600 });
    }
  }

  cachedKey = crypto.createHash('sha256').update(rawSecret).digest();
  return cachedKey;
}

function encryptText(plainText) {
  if (!plainText) return '';
  const key = getMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plainText), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}.${tag.toString('base64')}.${encrypted.toString('base64')}`;
}

function decryptText(payload) {
  if (!payload) return '';
  try {
    const parts = String(payload).split('.');
    if (parts.length !== 3) return '';
    const [ivB64, tagB64, dataB64] = parts;
    const key = getMasterKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  const parts = String(storedHash || '').split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const expected = Buffer.from(keyHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function generateToken() {
  return crypto.randomBytes(32).toString('hex');
}

module.exports = {
  encryptText,
  decryptText,
  hashPassword,
  verifyPassword,
  generateToken,
};
