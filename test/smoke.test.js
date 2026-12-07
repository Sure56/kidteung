const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Use an isolated temporary SQLite DB for tests
const tmpDb = path.join(os.tmpdir(), `kidteung-test-${Date.now()}.db`);
process.env.KIDTEUNG_DB_PATH = tmpDb;
process.env.GEMINI_API_KEY = ''; // Test deterministically without consuming API quota

const { server } = require('../server');
const { db } = require('../lib/db');

async function runTests() {
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  let cookie = '';

  async function req(method, urlPath, body) {
    const res = await fetch(`${base}${urlPath}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(cookie ? { Cookie: cookie } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {}
    return { status: res.status, json, text };
  }

  try {
    console.log('1. Testing /api/health and /api/config...');
    const health = await req('GET', '/api/health');
    assert.strictEqual(health.status, 200);
    assert.strictEqual(health.json.ok, true);

    const cfg = await req('GET', '/api/config');
    assert.strictEqual(cfg.status, 200);
    assert.ok(cfg.json.donate);

    console.log('2. Verifying /admin is strictly blocked (404)...');
    const adminRes = await req('GET', '/admin');
    assert.strictEqual(adminRes.status, 404);

    console.log('3. Testing user registration & starter persona...');
    const reg = await req('POST', '/api/auth/register', {
      username: 'testuser1',
      password: 'password123',
      nickname: 'บาส',
    });
    assert.strictEqual(reg.status, 201);
    assert.strictEqual(reg.json.user.nickname, 'บาส');

    const personasRes = await req('GET', '/api/personas');
    assert.strictEqual(personasRes.status, 200);
    assert.strictEqual(personasRes.json.personas.length, 1);
    const starterId = personasRes.json.personas[0].id;

    console.log('4. Testing encrypted chat messaging & search...');
    const sendRes = await req('POST', `/api/personas/${starterId}/messages`, {
      content: 'คิดถึงยายจังเลยครับวันนี้',
    });
    assert.strictEqual(sendRes.status, 201);
    assert.ok(sendRes.json.userMessage.id);
    assert.ok(sendRes.json.assistantMessage.content.length > 0);

    // Verify raw SQLite DB stores encrypted text (NOT plaintext!)
    const rawRow = db
      .prepare('SELECT content_enc FROM messages WHERE id = ?')
      .get(sendRes.json.userMessage.id);
    assert.ok(rawRow.content_enc && !rawRow.content_enc.includes('คิดถึงยาย'));

    const searchRes = await req(
      'GET',
      `/api/personas/${starterId}/messages?q=${encodeURIComponent('จังเลยครับวันนี้')}`
    );
    assert.strictEqual(searchRes.status, 200);
    assert.strictEqual(searchRes.json.messages.length, 1);

    console.log('5. Testing Unsend + AI in-character reaction...');
    const unsendRes = await req(
      'POST',
      `/api/personas/${starterId}/messages/${sendRes.json.userMessage.id}/unsend`
    );
    assert.strictEqual(unsendRes.status, 200);
    assert.strictEqual(unsendRes.json.ok, true);
    assert.ok(unsendRes.json.reactionMessage && unsendRes.json.reactionMessage.content.length > 0);

    console.log('6. Testing profile photo analysis & feedback...');
    const tinyPng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const photoRes = await req('POST', '/api/personas/analyze-photo', {
      avatarData: tinyPng,
      name: 'คุณยาย',
      relationship: 'ยาย',
    });
    assert.strictEqual(photoRes.status, 200);
    assert.ok(photoRes.json.analysis.length > 0);

    const fbRes = await req('POST', '/api/feedback', { message: 'แอปน่ารักมากครับ' });
    assert.strictEqual(fbRes.status, 201);

    console.log('6.5. Testing random proactive check-in + proactive photo...');
    await req('PATCH', `/api/personas/${starterId}`, { proactive_photo_enabled: true });
    const proRes = await req('POST', `/api/personas/${starterId}/proactive-now`);
    assert.strictEqual(proRes.status, 200);
    assert.strictEqual(proRes.json.ok, true);
    assert.ok(proRes.json.message && proRes.json.message.content.length > 0);
    assert.ok(proRes.json.message.imageData && proRes.json.message.imageData.startsWith('data:image/'));

    console.log('6.6. Testing user photo message, report, age gate, TTS & PWA assets...');
    const imgMsgRes = await req('POST', `/api/personas/${starterId}/messages`, {
      content: 'ดูรูปนี้สิยาย',
      imageData: tinyPng,
    });
    assert.strictEqual(imgMsgRes.status, 201);
    assert.strictEqual(imgMsgRes.json.userMessage.imageData, tinyPng);

    const reportRes = await req('POST', '/api/reports', {
      personaId: starterId,
      messageId: imgMsgRes.json.assistantMessage.id,
      reason: 'ทดสอบระบบรายงาน',
    });
    assert.strictEqual(reportRes.status, 201);

    const underageRes = await req('PATCH', '/api/auth/profile', { birthYear: 2560 });
    assert.strictEqual(underageRes.status, 403);
    const adultRes = await req('PATCH', '/api/auth/profile', { birthYear: 2540, allow18Plus: true });
    assert.strictEqual(adultRes.status, 200);
    assert.strictEqual(adultRes.json.user.ageVerified18, true);

    const ttsRes = await req('POST', `/api/personas/${starterId}/tts`, { text: 'สวัสดีลูก' });
    assert.strictEqual(ttsRes.status, 200);
    assert.strictEqual(ttsRes.json.fallbackBrowserTts, true);

    const manifestRes = await req('GET', '/manifest.json');
    assert.strictEqual(manifestRes.status, 200);
    assert.strictEqual(manifestRes.json.short_name, 'คิดถึง');

    console.log('7. Testing account deletion...');
    const delRes = await req('DELETE', '/api/auth/account');
    assert.strictEqual(delRes.status, 200);

    console.log('✅ ALL SMOKE TESTS PASSED!');
  } finally {
    server.closeAllConnections?.();
    server.close();
    db.close();
    for (const suffix of ['', '-wal', '-shm']) {
      if (fs.existsSync(tmpDb + suffix)) fs.unlinkSync(tmpDb + suffix);
    }
  }
}

runTests().catch((err) => {
  console.error('❌ TEST FAILED:', err);
  process.exit(1);
});
