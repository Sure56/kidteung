const fs = require('fs');
const path = require('path');

const DATABASE_URL = (process.env.DATABASE_URL || '').trim();
const isPostgres = /^postgres(ql)?:\/\//i.test(DATABASE_URL);

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = process.env.KIDTEUNG_DB_PATH || path.join(DATA_DIR, 'kidteung.db');

let sqliteDb = null;
let pgPool = null;
let initialized = false;

function toPgSql(sql) {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

async function initDb() {
  if (initialized) return;

  if (isPostgres) {
    const { Pool } = require('pg');
    pgPool = new Pool({
      connectionString: DATABASE_URL,
      ssl: DATABASE_URL.includes('localhost') ? false : { rejectUnauthorized: false },
    });
    pgPool.on('error', (err) => {
      console.error('[PG Pool Error]', err.message);
    });

    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        nickname TEXT NOT NULL DEFAULT '',
        birthday TEXT NOT NULL DEFAULT '',
        interests TEXT NOT NULL DEFAULT '',
        bio TEXT NOT NULL DEFAULT '',
        api_key_enc TEXT NOT NULL DEFAULT '',
        theme TEXT NOT NULL DEFAULT 'light',
        large_text INTEGER NOT NULL DEFAULT 0,
        sound_enabled INTEGER NOT NULL DEFAULT 1,
        ai_engine TEXT NOT NULL DEFAULT 'gemini',
        ollama_url TEXT NOT NULL DEFAULT 'http://localhost:11434',
        ollama_model TEXT NOT NULL DEFAULT 'llama3.2',
        age_verified_18 INTEGER NOT NULL DEFAULT 0,
        allow_18_plus INTEGER NOT NULL DEFAULT 0,
        wallpaper TEXT NOT NULL DEFAULT 'warm',
        supporter_tier TEXT NOT NULL DEFAULT 'free',
        supporter_until BIGINT NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS personas (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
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
        style_samples TEXT NOT NULL DEFAULT '',
        important_dates TEXT NOT NULL DEFAULT '',
        character_category TEXT NOT NULL DEFAULT 'loved_one',
        proactive_enabled INTEGER NOT NULL DEFAULT 1,
        proactive_photo_enabled INTEGER NOT NULL DEFAULT 0,
        proactive_frequency TEXT NOT NULL DEFAULT 'natural',
        next_proactive_at BIGINT NOT NULL DEFAULT 0,
        last_proactive_msg_id INTEGER NOT NULL DEFAULT 0,
        proactive_call_enabled INTEGER NOT NULL DEFAULT 0,
        next_call_at BIGINT NOT NULL DEFAULT 0,
        voice_sample_name TEXT NOT NULL DEFAULT '',
        voice_sample_data TEXT NOT NULL DEFAULT '',
        voice_consent INTEGER NOT NULL DEFAULT 0,
        voice_preset TEXT NOT NULL DEFAULT 'Kore',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS messages (
        id SERIAL PRIMARY KEY,
        persona_id INTEGER NOT NULL REFERENCES personas(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
        content_enc TEXT NOT NULL DEFAULT '',
        image_data TEXT NOT NULL DEFAULT '',
        audio_data TEXT NOT NULL DEFAULT '',
        hearted INTEGER NOT NULL DEFAULT 0,
        starred INTEGER NOT NULL DEFAULT 0,
        is_unsent INTEGER NOT NULL DEFAULT 0,
        unsent_original_enc TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_messages_persona ON messages(persona_id, id);

      CREATE TABLE IF NOT EXISTS persona_memories (
        id SERIAL PRIMARY KEY,
        persona_id INTEGER NOT NULL REFERENCES personas(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        fact_enc TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS feedbacks (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        message TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS reports (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        persona_id INTEGER,
        message_id INTEGER,
        reason TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS persona_world (
        persona_id INTEGER PRIMARY KEY REFERENCES personas(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        world_enc TEXT NOT NULL DEFAULT '',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS persona_world_photos (
        id SERIAL PRIMARY KEY,
        persona_id INTEGER NOT NULL REFERENCES personas(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        tag TEXT NOT NULL DEFAULT 'general',
        label TEXT NOT NULL DEFAULT '',
        breed TEXT NOT NULL DEFAULT '',
        image_data TEXT NOT NULL,
        last_sent_at BIGINT NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_world_photos_persona_tag ON persona_world_photos(persona_id, tag);
      CREATE INDEX IF NOT EXISTS idx_memories_persona ON persona_memories(persona_id, id);

      CREATE TABLE IF NOT EXISTS mood_logs (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        mood_key TEXT NOT NULL,
        mood_label TEXT NOT NULL DEFAULT '',
        day_key TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_mood_logs_user ON mood_logs(user_id, id);

      CREATE TABLE IF NOT EXISTS gratitude_notes (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        note_enc TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_gratitude_notes_user ON gratitude_notes(user_id, id);

      CREATE TABLE IF NOT EXISTS gratitude_wall (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        display_name TEXT NOT NULL DEFAULT 'ผู้ใจดีไม่ประสงค์ออกนาม',
        message TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS app_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL DEFAULT '',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS push_subscriptions (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        endpoint TEXT NOT NULL UNIQUE,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        user_agent TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subscriptions(user_id);
    `);
  } else {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    const { DatabaseSync } = require('node:sqlite');
    sqliteDb = new DatabaseSync(DB_PATH);

    sqliteDb.exec(`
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
        ai_engine TEXT NOT NULL DEFAULT 'gemini',
        ollama_url TEXT NOT NULL DEFAULT 'http://localhost:11434',
        ollama_model TEXT NOT NULL DEFAULT 'llama3.2',
        age_verified_18 INTEGER NOT NULL DEFAULT 0,
        allow_18_plus INTEGER NOT NULL DEFAULT 0,
        wallpaper TEXT NOT NULL DEFAULT 'warm',
        supporter_tier TEXT NOT NULL DEFAULT 'free',
        supporter_until INTEGER NOT NULL DEFAULT 0,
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
        style_samples TEXT NOT NULL DEFAULT '',
        important_dates TEXT NOT NULL DEFAULT '',
        character_category TEXT NOT NULL DEFAULT 'loved_one',
        proactive_enabled INTEGER NOT NULL DEFAULT 1,
        proactive_photo_enabled INTEGER NOT NULL DEFAULT 0,
        proactive_frequency TEXT NOT NULL DEFAULT 'natural',
        next_proactive_at INTEGER NOT NULL DEFAULT 0,
        last_proactive_msg_id INTEGER NOT NULL DEFAULT 0,
        proactive_call_enabled INTEGER NOT NULL DEFAULT 0,
        next_call_at INTEGER NOT NULL DEFAULT 0,
        voice_sample_name TEXT NOT NULL DEFAULT '',
        voice_sample_data TEXT NOT NULL DEFAULT '',
        voice_consent INTEGER NOT NULL DEFAULT 0,
        voice_preset TEXT NOT NULL DEFAULT 'Kore',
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
        audio_data TEXT NOT NULL DEFAULT '',
        hearted INTEGER NOT NULL DEFAULT 0,
        starred INTEGER NOT NULL DEFAULT 0,
        is_unsent INTEGER NOT NULL DEFAULT 0,
        unsent_original_enc TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (persona_id) REFERENCES personas(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_messages_persona ON messages(persona_id, id);

      CREATE TABLE IF NOT EXISTS persona_memories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        persona_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        fact_enc TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (persona_id) REFERENCES personas(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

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

      CREATE TABLE IF NOT EXISTS persona_world (
        persona_id INTEGER PRIMARY KEY,
        user_id INTEGER NOT NULL,
        world_enc TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (persona_id) REFERENCES personas(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS persona_world_photos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        persona_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        tag TEXT NOT NULL DEFAULT 'general',
        label TEXT NOT NULL DEFAULT '',
        breed TEXT NOT NULL DEFAULT '',
        image_data TEXT NOT NULL,
        last_sent_at INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (persona_id) REFERENCES personas(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_world_photos_persona_tag ON persona_world_photos(persona_id, tag);
      CREATE INDEX IF NOT EXISTS idx_memories_persona ON persona_memories(persona_id, id);

      CREATE TABLE IF NOT EXISTS mood_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        mood_key TEXT NOT NULL,
        mood_label TEXT NOT NULL DEFAULT '',
        day_key TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_mood_logs_user ON mood_logs(user_id, id);

      CREATE TABLE IF NOT EXISTS gratitude_notes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        note_enc TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_gratitude_notes_user ON gratitude_notes(user_id, id);

      CREATE TABLE IF NOT EXISTS gratitude_wall (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        display_name TEXT NOT NULL DEFAULT 'ผู้ใจดีไม่ประสงค์ออกนาม',
        message TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS app_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS push_subscriptions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        endpoint TEXT NOT NULL UNIQUE,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        user_agent TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subscriptions(user_id);
    `);

    // Incremental SQLite column migrations for existing local DBs
    const userCols = sqliteDb.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
    if (!userCols.includes('ai_engine')) sqliteDb.exec("ALTER TABLE users ADD COLUMN ai_engine TEXT NOT NULL DEFAULT 'gemini'");
    if (!userCols.includes('ollama_url')) sqliteDb.exec("ALTER TABLE users ADD COLUMN ollama_url TEXT NOT NULL DEFAULT 'http://localhost:11434'");
    if (!userCols.includes('ollama_model')) sqliteDb.exec("ALTER TABLE users ADD COLUMN ollama_model TEXT NOT NULL DEFAULT 'llama3.2'");
    if (!userCols.includes('age_verified_18')) sqliteDb.exec('ALTER TABLE users ADD COLUMN age_verified_18 INTEGER NOT NULL DEFAULT 0');
    if (!userCols.includes('allow_18_plus')) sqliteDb.exec('ALTER TABLE users ADD COLUMN allow_18_plus INTEGER NOT NULL DEFAULT 0');
    if (!userCols.includes('wallpaper')) sqliteDb.exec("ALTER TABLE users ADD COLUMN wallpaper TEXT NOT NULL DEFAULT 'warm'");
    if (!userCols.includes('supporter_tier')) sqliteDb.exec("ALTER TABLE users ADD COLUMN supporter_tier TEXT NOT NULL DEFAULT 'free'");
    if (!userCols.includes('supporter_until')) sqliteDb.exec('ALTER TABLE users ADD COLUMN supporter_until INTEGER NOT NULL DEFAULT 0');
    if (!userCols.includes('recovery_question')) sqliteDb.exec("ALTER TABLE users ADD COLUMN recovery_question TEXT NOT NULL DEFAULT ''");
    if (!userCols.includes('recovery_hash')) sqliteDb.exec("ALTER TABLE users ADD COLUMN recovery_hash TEXT NOT NULL DEFAULT ''");
    if (!userCols.includes('google_sub')) sqliteDb.exec("ALTER TABLE users ADD COLUMN google_sub TEXT NOT NULL DEFAULT ''");

    const personaCols = sqliteDb.prepare('PRAGMA table_info(personas)').all().map((c) => c.name);
    if (!personaCols.includes('proactive_frequency')) sqliteDb.exec("ALTER TABLE personas ADD COLUMN proactive_frequency TEXT NOT NULL DEFAULT 'natural'");
    if (!personaCols.includes('next_proactive_at')) sqliteDb.exec('ALTER TABLE personas ADD COLUMN next_proactive_at INTEGER NOT NULL DEFAULT 0');
    if (!personaCols.includes('last_proactive_msg_id')) sqliteDb.exec('ALTER TABLE personas ADD COLUMN last_proactive_msg_id INTEGER NOT NULL DEFAULT 0');
    if (!personaCols.includes('proactive_call_enabled')) sqliteDb.exec('ALTER TABLE personas ADD COLUMN proactive_call_enabled INTEGER NOT NULL DEFAULT 0');
    if (!personaCols.includes('next_call_at')) sqliteDb.exec('ALTER TABLE personas ADD COLUMN next_call_at INTEGER NOT NULL DEFAULT 0');
    if (!personaCols.includes('voice_sample_name')) sqliteDb.exec("ALTER TABLE personas ADD COLUMN voice_sample_name TEXT NOT NULL DEFAULT ''");
    if (!personaCols.includes('voice_sample_data')) sqliteDb.exec("ALTER TABLE personas ADD COLUMN voice_sample_data TEXT NOT NULL DEFAULT ''");
    if (!personaCols.includes('voice_consent')) sqliteDb.exec('ALTER TABLE personas ADD COLUMN voice_consent INTEGER NOT NULL DEFAULT 0');
    if (!personaCols.includes('voice_preset')) sqliteDb.exec("ALTER TABLE personas ADD COLUMN voice_preset TEXT NOT NULL DEFAULT 'Kore'");
    if (!personaCols.includes('style_samples')) sqliteDb.exec("ALTER TABLE personas ADD COLUMN style_samples TEXT NOT NULL DEFAULT ''");
    if (!personaCols.includes('important_dates')) sqliteDb.exec("ALTER TABLE personas ADD COLUMN important_dates TEXT NOT NULL DEFAULT ''");
    if (!personaCols.includes('character_category')) sqliteDb.exec("ALTER TABLE personas ADD COLUMN character_category TEXT NOT NULL DEFAULT 'loved_one'");

    const msgCols = sqliteDb.prepare('PRAGMA table_info(messages)').all().map((c) => c.name);
    if (!msgCols.includes('audio_data')) sqliteDb.exec("ALTER TABLE messages ADD COLUMN audio_data TEXT NOT NULL DEFAULT ''");
    if (!msgCols.includes('hearted')) sqliteDb.exec('ALTER TABLE messages ADD COLUMN hearted INTEGER NOT NULL DEFAULT 0');
    if (!msgCols.includes('starred')) sqliteDb.exec('ALTER TABLE messages ADD COLUMN starred INTEGER NOT NULL DEFAULT 0');
  }

  // Also ensure Postgres incremental columns exist on already-created Neon tables!
  if (isPostgres) {
    const pgAlters = [
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS wallpaper TEXT NOT NULL DEFAULT 'warm'",
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS supporter_tier TEXT NOT NULL DEFAULT 'free'",
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS supporter_until BIGINT NOT NULL DEFAULT 0",
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS recovery_question TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS recovery_hash TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE personas ADD COLUMN IF NOT EXISTS proactive_call_enabled INTEGER NOT NULL DEFAULT 0",
      "ALTER TABLE personas ADD COLUMN IF NOT EXISTS next_call_at BIGINT NOT NULL DEFAULT 0",
      "ALTER TABLE personas ADD COLUMN IF NOT EXISTS style_samples TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE personas ADD COLUMN IF NOT EXISTS important_dates TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE personas ADD COLUMN IF NOT EXISTS character_category TEXT NOT NULL DEFAULT 'loved_one'",
      "ALTER TABLE messages ADD COLUMN IF NOT EXISTS audio_data TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE messages ADD COLUMN IF NOT EXISTS hearted INTEGER NOT NULL DEFAULT 0",
      "ALTER TABLE messages ADD COLUMN IF NOT EXISTS starred INTEGER NOT NULL DEFAULT 0",
      "DELETE FROM gratitude_wall WHERE display_name = 'เทสชั่วคราว'",
    ];
    for (const stmt of pgAlters) {
      await pgPool.query(stmt).catch(() => {});
    }
  }

  initialized = true;
}

async function dbGet(sql, params = []) {
  await initDb();
  if (isPostgres) {
    const res = await pgPool.query(toPgSql(sql), params);
    return res.rows[0] || null;
  }
  return sqliteDb.prepare(sql).get(...params) || null;
}

async function dbAll(sql, params = []) {
  await initDb();
  if (isPostgres) {
    const res = await pgPool.query(toPgSql(sql), params);
    return res.rows;
  }
  return sqliteDb.prepare(sql).all(...params);
}

async function dbRun(sql, params = []) {
  await initDb();
  if (isPostgres) {
    let pgSql = toPgSql(sql).trim();
    const isInsert = /^INSERT\s+INTO/i.test(pgSql) && !/\bRETURNING\b/i.test(pgSql);
    // Tables without an `id` PK (`sessions` uses `token`, `persona_world` uses `persona_id`, `app_meta` uses `key`)
    const hasIdPk = isInsert && !/^INSERT\s+INTO\s+(sessions|persona_world|app_meta)\b/i.test(pgSql);
    if (hasIdPk) pgSql += ' RETURNING id';
    const res = await pgPool.query(pgSql, params);
    return {
      lastInsertRowid: hasIdPk && res.rows[0] ? Number(res.rows[0].id) : 0,
      changes: res.rowCount || 0,
    };
  }
  const info = sqliteDb.prepare(sql).run(...params);
  return {
    lastInsertRowid: Number(info.lastInsertRowid || 0),
    changes: Number(info.changes || 0),
  };
}

async function closeDb() {
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
  if (sqliteDb) {
    sqliteDb.close();
    sqliteDb = null;
  }
  initialized = false;
}

module.exports = {
  initDb,
  dbGet,
  dbAll,
  dbRun,
  closeDb,
  isPostgres,
  DB_PATH,
};
