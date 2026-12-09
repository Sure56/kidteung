const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmpDb = path.join(os.tmpdir(), `kidteung-sec-${Date.now()}.db`);
process.env.KIDTEUNG_DB_PATH = tmpDb;
process.env.DATABASE_URL = '';
process.env.GEMINI_API_KEY = '';

const { server } = require('../server');
const { initDb, dbGet, closeDb } = require('../lib/db');

async function runSecurityAudit() {
  await initDb();
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  async function req(method, urlPath, body, cookie = '') {
    const res = await fetch(`${base}${urlPath}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(cookie ? { Cookie: cookie } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const setCookie = res.headers.get('set-cookie');
    const newCookie = setCookie ? setCookie.split(';')[0] : cookie;
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    return { status: res.status, headers: res.headers, json, text, cookie: newCookie };
  }

  try {
    console.log('[SEC 1] Auditing HTTP Security Headers (CSP, Frame, Nosniff, Referrer)...');
    const home = await req('GET', '/');
    assert.strictEqual(home.status, 200);
    assert.strictEqual(home.headers.get('x-content-type-options'), 'nosniff');
    assert.strictEqual(home.headers.get('x-frame-options'), 'DENY');
    assert.strictEqual(home.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.ok(home.headers.get('content-security-policy')?.includes("default-src 'self'"));

    console.log('[SEC 2] Testing /admin route exposure (all variants must be 404)...');
    for (const p of ['/admin', '/ADMIN', '/admin/login', '/admin/dashboard']) {
      const r = await req('GET', p);
      assert.strictEqual(r.status, 404, `Expected 404 for ${p}`);
    }

    console.log('[SEC 3] Testing Path Traversal attacks...');
    for (const p of ['/../../server.js', '/../package.json', '/..%2fserver.js', '/../data/.app_secret']) {
      const r = await req('GET', p);
      assert.strictEqual(r.status, 404, `Path traversal not blocked for ${p}`);
    }

    console.log('[SEC 4] Testing Cross-User IDOR (User B attacking User A data)...');
    const userA = await req('POST', '/api/auth/register', {
      username: 'victim_a',
      password: 'VictimPassword123!',
      nickname: 'เหยื่อ',
    });
    assert.strictEqual(userA.status, 201);
    const cookieA = userA.cookie;

    // Victim saves secret message, secret memory & personal API key
    const personasA = await req('GET', '/api/personas', undefined, cookieA);
    const victimPersonaId = personasA.json.personas[0].id;
    const msgA = await req('POST', `/api/personas/${victimPersonaId}/messages`, {
      content: 'ความลับส่วนตัวของเหยื่อ 9999',
    }, cookieA);
    assert.strictEqual(msgA.status, 201);
    const victimMsgId = msgA.json.userMessage.id;
    await req('POST', `/api/personas/${victimPersonaId}/memories`, {
      fact: 'รหัสลับบ้านเหยื่อ 7777',
    }, cookieA);
    await req('PATCH', '/api/auth/profile', { apiKey: 'AIzaSecretVictimKey999' }, cookieA);

    // Attacker B registers
    const userB = await req('POST', '/api/auth/register', {
      username: 'attacker_b',
      password: 'AttackerPassword123!',
      nickname: 'ผู้โจมตี',
    });
    assert.strictEqual(userB.status, 201);
    const cookieB = userB.cookie;

    // Attacker B tries to access/modify/delete Victim A's private data
    assert.strictEqual((await req('GET', `/api/personas/${victimPersonaId}/messages`, undefined, cookieB)).status, 404);
    assert.strictEqual((await req('GET', `/api/personas/${victimPersonaId}/memories`, undefined, cookieB)).status, 404);
    assert.strictEqual((await req('PATCH', `/api/personas/${victimPersonaId}`, { name: 'Hacked' }, cookieB)).status, 404);
    assert.strictEqual((await req('DELETE', `/api/personas/${victimPersonaId}`, undefined, cookieB)).status, 404);
    assert.strictEqual((await req('POST', `/api/personas/${victimPersonaId}/messages/${victimMsgId}/unsend`, {}, cookieB)).status, 404);
    assert.strictEqual((await req('POST', `/api/personas/${victimPersonaId}/call-turn`, { text: 'hack' }, cookieB)).status, 404);
    assert.strictEqual((await req('POST', `/api/personas/${victimPersonaId}/trigger-incoming-call`, {}, cookieB)).status, 404);
    const leakPhotos = await req('GET', `/api/personas/${victimPersonaId}/photos`, undefined, cookieB);
    assert.strictEqual(leakPhotos.json.photos.length, 0);

    console.log('[SEC 5] Testing Encryption-at-Rest (Zero plaintext secrets in DB)...');
    const rawUser = await dbGet('SELECT password_hash, api_key_enc FROM users WHERE username = ?', ['victim_a']);
    assert.ok(!rawUser.password_hash.includes('VictimPassword123!'));
    assert.ok(rawUser.api_key_enc && !rawUser.api_key_enc.includes('AIzaSecretVictimKey999'));
    const rawMsg = await dbGet('SELECT content_enc FROM messages WHERE id = ?', [victimMsgId]);
    assert.ok(!rawMsg.content_enc.includes('ความลับส่วนตัว'));
    const rawMem = await dbGet('SELECT fact_enc FROM persona_memories WHERE persona_id = ?', [victimPersonaId]);
    assert.ok(!rawMem.fact_enc.includes('7777'));

    console.log('[SEC 6] Testing SQL Injection payloads on Login...');
    const sqli = await req('POST', '/api/auth/login', {
      username: "' OR '1'='1' --",
      password: "' OR '1'='1' --",
    });
    assert.strictEqual(sqli.status, 401);

    console.log('[SEC 7] Testing Supporter Realism Trial & Activation...');
    const trialRes = await req('POST', '/api/supporter/start-trial', {}, cookieA);
    assert.strictEqual(trialRes.status, 200);
    assert.strictEqual(trialRes.json.user.isSupporterActive, true);
    const supRes = await req('POST', '/api/supporter/activate', { note: 'ทดสอบ' }, cookieA);
    assert.strictEqual(supRes.status, 200);
    assert.strictEqual(supRes.json.user.supporterTier, 'supporter');

    console.log('[SEC 8] Testing Brute-Force Rate Limiting (must block with 429)...');
    let hit429 = false;
    for (let i = 0; i < 15; i++) {
      const r = await req('POST', '/api/auth/login', { username: 'victim_a', password: `wrong${i}` });
      if (r.status === 429) {
        hit429 = true;
        break;
      }
    }
    assert.strictEqual(hit429, true, 'Brute-force rate limiter did not trigger 429!');

    console.log('🛡️ ALL 8 SECURITY PENETRATION TESTS PASSED! ZERO DATA LEAKS FOUND.');
  } finally {
    server.closeAllConnections?.();
    server.close();
    await closeDb();
    for (const suffix of ['', '-wal', '-shm']) {
      if (fs.existsSync(tmpDb + suffix)) fs.unlinkSync(tmpDb + suffix);
    }
  }
}

runSecurityAudit().catch((err) => {
  console.error('❌ SECURITY AUDIT FAILED:', err);
  process.exit(1);
});
