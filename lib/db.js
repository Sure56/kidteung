const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.join(__dirname, '..', 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = process.env.KIDTEUNG_DB_PATH || path.join(DATA_DIR, 'kidteung.db');
const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    nickname TEXT NOT NULL DEFAULT '',
    birthday TEXT NOT NULL DEFAULT '',
    interests TEXT NOT NULL DEFAULT '',
    bio TEXT NOT NULL DEFAULT '',
    api_key_enc TEXT NOT NULL DEFAULT '',
    theme TEXT NOT NULL DEFAULT 'light',
    large_text INTEGER NOT NULL DEFAULT 0,
    sound_enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS personas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    relationship TEXT NOT NULL DEFAULT 'คนที่คิดถึง',
    avatar_data TEXT NOT NULL DEFAULT '',
    avatar_analysis TEXT NOT NULL DEFAULT '',
    self_pronoun TEXT NOT NULL DEFAULT 'เรา',
    user_pronoun TEXT NOT NULL DEFAULT 'เธอ',
    ending_particle TEXT NOT NULL DEFAULT 'นะ',
    tone TEXT NOT NULL DEFAULT 'อบอุ่น อ่อนโยน เป็นกันเอง',
    emoji_level TEXT NOT NULL DEFAULT 'พอดีๆ',
    reply_length TEXT NOT NULL DEFAULT 'สั้นกระชับเหมือนแชทจริง',
    personality_notes TEXT NOT NULL DEFAULT '',
    memories TEXT NOT NULL DEFAULT '',
    proactive_enabled INTEGER NOT NULL DEFAULT 1,
    proactive_photo_enabled INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    persona_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
    content_enc TEXT NOT NULL DEFAULT '',
    image_data TEXT NOT NULL DEFAULT '',
    is_unsent INTEGER NOT NULL DEFAULT 0,
    unsent_original_enc TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (persona_id) REFERENCES personas(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_messages_persona ON messages(persona_id, id);

  CREATE TABLE IF NOT EXISTS feedbacks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    persona_id INTEGER,
    message_id INTEGER,
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
  );
`);

// Safe incremental migrations for existing databases
const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
if (!userCols.includes('ai_engine')) {
  db.exec("ALTER TABLE users ADD COLUMN ai_engine TEXT NOT NULL DEFAULT 'gemini'");
}
if (!userCols.includes('ollama_url')) {
  db.exec("ALTER TABLE users ADD COLUMN ollama_url TEXT NOT NULL DEFAULT 'http://localhost:11434'");
}
if (!userCols.includes('ollama_model')) {
  db.exec("ALTER TABLE users ADD COLUMN ollama_model TEXT NOT NULL DEFAULT 'llama3.2'");
}
if (!userCols.includes('age_verified_18')) {
  db.exec('ALTER TABLE users ADD COLUMN age_verified_18 INTEGER NOT NULL DEFAULT 0');
}
if (!userCols.includes('allow_18_plus')) {
  db.exec('ALTER TABLE users ADD COLUMN allow_18_plus INTEGER NOT NULL DEFAULT 0');
}

const personaCols = db.prepare('PRAGMA table_info(personas)').all().map((c) => c.name);
if (!personaCols.includes('proactive_frequency')) {
  db.exec("ALTER TABLE personas ADD COLUMN proactive_frequency TEXT NOT NULL DEFAULT 'natural'");
}
if (!personaCols.includes('next_proactive_at')) {
  db.exec('ALTER TABLE personas ADD COLUMN next_proactive_at INTEGER NOT NULL DEFAULT 0');
}
if (!personaCols.includes('last_proactive_msg_id')) {
  db.exec('ALTER TABLE personas ADD COLUMN last_proactive_msg_id INTEGER NOT NULL DEFAULT 0');
}
if (!personaCols.includes('voice_sample_name')) {
  db.exec("ALTER TABLE personas ADD COLUMN voice_sample_name TEXT NOT NULL DEFAULT ''");
}
if (!personaCols.includes('voice_sample_data')) {
  db.exec("ALTER TABLE personas ADD COLUMN voice_sample_data TEXT NOT NULL DEFAULT ''");
}
if (!personaCols.includes('voice_consent')) {
  db.exec('ALTER TABLE personas ADD COLUMN voice_consent INTEGER NOT NULL DEFAULT 0');
}
if (!personaCols.includes('voice_preset')) {
  db.exec("ALTER TABLE personas ADD COLUMN voice_preset TEXT NOT NULL DEFAULT 'Kore'");
}

module.exports = { db, DB_PATH };
