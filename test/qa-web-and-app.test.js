const assert = require('assert');
const fs = require('fs');
const path = require('path');

const TEST_DB = path.join(__dirname, '..', 'data', `qa_v6_${Date.now()}.db`);
process.env.KIDTEUNG_DB_PATH = TEST_DB;
process.env.PORT = '0';
process.env.KIDTEUNG_DISABLE_PUBLIC_AI = '1';

const { server } = require('../server');
const { initDb, dbGet } = require('../lib/db');

let baseUrl = '';

async function req(p, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (opts.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${p}`, { ...opts, headers });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, headers: res.headers, text, json };
}

function getCookie(res) {
  const raw = res.headers.get('set-cookie') || '';
  return raw.split(';')[0] || '';
}

async function run() {
  await initDb();
  await new Promise((resolve) => server.listen(0, resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    console.log('[QA-APP 1] Auditing PWA Manifest, Shortcuts, Service Worker & Gzip...');
    const manifestRes = await req('/manifest.json');
    assert.strictEqual(manifestRes.status, 200);
    assert.strictEqual(manifestRes.json.display, 'standalone', 'App manifest must be standalone');
    assert.ok(Array.isArray(manifestRes.json.shortcuts) && manifestRes.json.shortcuts.length >= 2, 'App shortcuts missing');
    assert.ok(Array.isArray(manifestRes.json.icons) && manifestRes.json.icons.length >= 1, 'App icons missing');

    const swRes = await req('/sw.js');
    assert.strictEqual(swRes.status, 200);
    assert.ok(swRes.text.includes('/v6.js'), 'Service Worker must cache /v6.js');
    assert.ok(swRes.text.includes("url.pathname.startsWith('/api/')"), 'Service Worker must never cache /api/');

    for (const asset of ['/', '/index.html', '/privacy.html', '/style.css', '/audio-engine.js', '/i18n.js', '/app.js', '/v5.js', '/v6.js', '/v8.js', '/icon.svg', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png']) {
      const aRes = await req(asset, { headers: { 'Accept-Encoding': 'gzip' } });
      assert.strictEqual(aRes.status, 200, `Asset ${asset} must return 200`);
    }
    assert.ok(manifestRes.json.icons.some((i) => i.src === '/icon-192.png' && i.type === 'image/png'), 'Android 192 PNG icon required');
    assert.ok(manifestRes.json.icons.some((i) => i.src === '/icon-512.png' && i.type === 'image/png'), 'Android 512 PNG icon required');

    console.log('[QA-WORLD 2] Testing Persistent World & Consistent Pet Photo Continuity...');
    const regA = await req('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username: 'world_user_a', password: 'password123', nickname: 'ชัวร์' }),
    });
    assert.strictEqual(regA.status, 201);
    const cookieA = getCookie(regA);

    const pList = await req('/api/personas', { headers: { Cookie: cookieA } });
    const personaId = pList.json.personas[0].id;

    const worldGet = await req(`/api/personas/${personaId}/world`, { headers: { Cookie: cookieA } });
    assert.strictEqual(worldGet.status, 200);
    assert.ok(worldGet.json.world.pets.some((p) => p.name === 'เจ้าด่าง'), 'Starter grandma must have pet เจ้าด่าง');

    // Lock a specific dog photo into the persona's world gallery
    const lockedDogImg =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const addPhoto = await req(`/api/personas/${personaId}/world/photos`, {
      method: 'POST',
      headers: { Cookie: cookieA },
      body: JSON.stringify({ tag: 'dog', label: 'เจ้าด่าง', breed: 'shiba', imageData: lockedDogImg }),
    });
    assert.strictEqual(addPhoto.status, 201);

    // Ask for the dog photo TWICE -> must return the EXACT same locked dog photo both times!
    const ask1 = await req(`/api/personas/${personaId}/messages`, {
      method: 'POST',
      headers: { Cookie: cookieA },
      body: JSON.stringify({ content: 'ขอดูเจ้าด่างหน่อย' }),
    });
    assert.strictEqual(ask1.status, 201);
    const img1 = ask1.json.assistantMessages[0].imageData;
    assert.strictEqual(img1, lockedDogImg, '1st dog request must return locked pet photo');

    const ask2 = await req(`/api/personas/${personaId}/messages`, {
      method: 'POST',
      headers: { Cookie: cookieA },
      body: JSON.stringify({ content: 'ขอดูหมาอีกรอบหน่อย' }),
    });
    assert.strictEqual(ask2.status, 201);
    const img2 = ask2.json.assistantMessages[0].imageData;
    assert.strictEqual(img2, lockedDogImg, '2nd dog request must return the EXACT same dog photo');

    console.log('[QA-CALL 3] Verifying Voice Call stays 100% separate from Text Chat...');
    const beforeCall = await req(`/api/personas/${personaId}/messages`, { headers: { Cookie: cookieA } });
    const countBefore = beforeCall.json.messages.length;

    const greet = await req(`/api/personas/${personaId}/call-greeting`, {
      method: 'POST',
      headers: { Cookie: cookieA },
    });
    assert.strictEqual(greet.status, 200);
    const turn = await req(`/api/personas/${personaId}/call-turn`, {
      method: 'POST',
      headers: { Cookie: cookieA },
      body: JSON.stringify({ text: 'ฮัลโหลยาย สบายดีไหม', callHistory: [] }),
    });
    assert.strictEqual(turn.status, 200);

    const afterCall = await req(`/api/personas/${personaId}/messages`, { headers: { Cookie: cookieA } });
    assert.strictEqual(
      afterCall.json.messages.length,
      countBefore,
      'Voice call must NOT insert spoken turns into text chat messages'
    );

    console.log('[QA-SEC 4] Testing Cross-User IDOR on World & Pet Photos (User B -> User A)...');
    const regB = await req('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username: 'world_user_b', password: 'password123', nickname: 'ผู้บุกรุก' }),
    });
    const cookieB = getCookie(regB);

    const idorGet = await req(`/api/personas/${personaId}/world`, { headers: { Cookie: cookieB } });
    assert.strictEqual(idorGet.status, 404, 'User B must NOT read User A world');
    const idorPatch = await req(`/api/personas/${personaId}/world`, {
      method: 'PATCH',
      headers: { Cookie: cookieB },
      body: JSON.stringify({ home: 'hacked' }),
    });
    assert.strictEqual(idorPatch.status, 404, 'User B must NOT edit User A world');
    const idorPhoto = await req(`/api/personas/${personaId}/world/photos`, {
      method: 'POST',
      headers: { Cookie: cookieB },
      body: JSON.stringify({ tag: 'dog', imageData: lockedDogImg }),
    });
    assert.strictEqual(idorPhoto.status, 404, 'User B must NOT add photos to User A world');

    console.log('[QA-EQUAL 4.5] Testing Zero-API Living Soul Engine & 1-Tap AI Girlfriend World...');
    const cfgRes = await req('/api/config');
    assert.strictEqual(cfgRes.json.freeCloudReady, true, 'freeCloudReady must be true for equal access');

    const createGf = await req('/api/personas', {
      method: 'POST',
      headers: { Cookie: cookieA },
      body: JSON.stringify({
        name: 'น้องมิลค์',
        relationship: 'แฟนสาว AI',
        self_pronoun: 'เค้า',
        user_pronoun: 'เธอ',
        ending_particle: 'นะงับ',
        world: {
          pets: [{ id: 'p1', type: 'cat', name: 'เจ้าโมจิ', notes: 'แมวอ้วนขนฟู' }],
          home: 'คอนโดอบอุ่น',
          favoriteFoods: 'ชาไทยหวานน้อย',
        },
      }),
    });
    assert.strictEqual(createGf.status, 201);
    const gfId = createGf.json.persona.id;
    const gfWorld = await req(`/api/personas/${gfId}/world`, { headers: { Cookie: cookieA } });
    assert.ok(gfWorld.json.world.pets.some((p) => p.name === 'เจ้าโมจิ'), 'Template world must seed pet เจ้าโมจิ');

    const r1 = await req(`/api/personas/${gfId}/messages`, {
      method: 'POST',
      headers: { Cookie: cookieA },
      body: JSON.stringify({ content: 'วันนี้ทำงานเหนื่อยมากเลย' }),
    });
    const r2 = await req(`/api/personas/${gfId}/messages`, {
      method: 'POST',
      headers: { Cookie: cookieA },
      body: JSON.stringify({ content: 'หิวข้าวแล้ว กินอะไรดี' }),
    });
    const r3 = await req(`/api/personas/${gfId}/messages`, {
      method: 'POST',
      headers: { Cookie: cookieA },
      body: JSON.stringify({ content: 'เจ้าโมจิทำอะไรอยู่' }),
    });
    assert.notStrictEqual(r1.json.assistantMessage.content, r2.json.assistantMessage.content, 'Living replies must be contextual, not repetitive');
    assert.ok(r3.json.assistantMessage.content.includes('เจ้าโมจิ'), 'Living Soul must remember pet name เจ้าโมจิ without API key');

    console.log('[QA-LAUNCH 4.8] Testing Password Recovery, Pagination & Chat Export...');
    const regRec = await req('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username: 'rec_user_v71',
        password: 'oldpassword123',
        nickname: 'คุณยายเทส',
        recoveryQuestion: 'อาหารจานโปรดของคุณคืออะไร?',
        recoveryAnswer: 'แกงส้ม',
      }),
    });
    assert.strictEqual(regRec.status, 201);
    const recCookie = getCookie(regRec);
    const recQ = await req('/api/auth/recovery-question?username=rec_user_v71');
    assert.strictEqual(recQ.status, 200);
    assert.strictEqual(recQ.json.recoveryQuestion, 'อาหารจานโปรดของคุณคืออะไร?');

    const badReset = await req('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ username: 'rec_user_v71', recoveryAnswer: 'ผิด', newPassword: 'newpassword123' }),
    });
    assert.strictEqual(badReset.status, 401);

    const okReset = await req('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ username: 'rec_user_v71', recoveryAnswer: 'แกงส้ม', newPassword: 'newpassword123' }),
    });
    assert.strictEqual(okReset.status, 200);

    const loginNew = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'rec_user_v71', password: 'newpassword123' }),
    });
    assert.strictEqual(loginNew.status, 200);
    const newRecCookie = getCookie(loginNew);

    const recPersonas = await req('/api/personas', { headers: { Cookie: newRecCookie } });
    const recPid = recPersonas.json.personas[0].id;
    const expRes = await req(`/api/personas/${recPid}/export`, { headers: { Cookie: newRecCookie } });
    assert.strictEqual(expRes.status, 200);
    assert.ok(expRes.text.includes('ความทรงจำจากแอป คิดถึง'), 'Export must return UTF-8 keepsake text');
    await req('/api/auth/account', { method: 'DELETE', headers: { Cookie: newRecCookie } });

    console.log('[QA-V8 4.9] Testing Daily Mood Check-in, Private Gratitude Jar & Wall of Gratitude...');
    const moodPost = await req('/api/moods', {
      method: 'POST',
      headers: { Cookie: cookieA },
      body: JSON.stringify({ moodKey: 'tired' }),
    });
    assert.strictEqual(moodPost.status, 201);
    const moodGet = await req('/api/moods', { headers: { Cookie: cookieA } });
    assert.strictEqual(moodGet.status, 200);
    assert.strictEqual(moodGet.json.checkedInToday, true);

    const gratPost = await req('/api/gratitude', {
      method: 'POST',
      headers: { Cookie: cookieA },
      body: JSON.stringify({ note: 'วันนี้ได้กินข้าวอร่อยๆ และพักสายตา' }),
    });
    assert.strictEqual(gratPost.status, 201);
    const gratId = gratPost.json.item.id;
    // User B tries to delete User A's gratitude note -> must NOT delete!
    await req(`/api/gratitude/${gratId}`, { method: 'DELETE', headers: { Cookie: cookieB } });
    const gratAfterB = await req('/api/gratitude', { headers: { Cookie: cookieA } });
    assert.ok(gratAfterB.json.notes.some((n) => n.id === gratId), 'User B must NOT delete User A gratitude note');

    const wallPost = await req('/api/gratitude-wall', {
      method: 'POST',
      headers: { Cookie: cookieA },
      body: JSON.stringify({ displayName: 'พี่เมย์', message: 'ขอบคุณที่สร้างพื้นที่อบอุ่นนี้นะครับ' }),
    });
    assert.strictEqual(wallPost.status, 201);
    const wallGet = await req('/api/gratitude-wall');
    assert.strictEqual(wallGet.status, 200);
    assert.ok(wallGet.json.entries.some((e) => e.displayName === 'พี่เมย์'));
    await req(`/api/gratitude-wall/${wallPost.json.entry.id}`, { method: 'DELETE', headers: { Cookie: cookieA } });

    console.log('[QA-PUSH 4.95] Testing Web Push VAPID Key Generation, Subscription & CASCADE...');
    const vapidRes = await req('/api/push/vapid-public-key', { headers: { Cookie: cookieA } });
    assert.strictEqual(vapidRes.status, 200);
    assert.ok(vapidRes.json.publicKey && vapidRes.json.publicKey.length > 40, 'VAPID public key must auto-generate');
    const subRes = await req('/api/push/subscribe', {
      method: 'POST',
      headers: { Cookie: cookieA },
      body: JSON.stringify({
        subscription: {
          endpoint: 'https://fcm.googleapis.com/fcm/send/test-endpoint-123',
          keys: { p256dh: 'BTestKeyP256dh1234567890', auth: 'TestAuth123' },
        },
      }),
    });
    assert.strictEqual(subRes.status, 200);
    assert.strictEqual(subRes.json.deviceCount, 1);

    console.log('[QA-DEL 5] Testing Account Deletion CASCADE on World, Moods, Gratitude, Push & Photos...');
    const delA = await req('/api/auth/account', { method: 'DELETE', headers: { Cookie: cookieA } });
    assert.strictEqual(delA.status, 200);
    const leftWorld = await dbGet('SELECT persona_id FROM persona_world WHERE persona_id = ?', [personaId]);
    const leftPhoto = await dbGet('SELECT id FROM persona_world_photos WHERE persona_id = ?', [personaId]);
    const leftMood = await dbGet('SELECT id FROM mood_logs WHERE user_id = ?', [regA.json.user.id]);
    const leftGrat = await dbGet('SELECT id FROM gratitude_notes WHERE user_id = ?', [regA.json.user.id]);
    const leftPush = await dbGet('SELECT id FROM push_subscriptions WHERE user_id = ?', [regA.json.user.id]);
    assert.strictEqual(leftWorld, null, 'persona_world must cascade delete');
    assert.strictEqual(leftPhoto, null, 'persona_world_photos must cascade delete');
    assert.strictEqual(leftMood, null, 'mood_logs must cascade delete');
    assert.strictEqual(leftGrat, null, 'gratitude_notes must cascade delete');
    assert.strictEqual(leftPush, null, 'push_subscriptions must cascade delete');

    console.log('✅ ALL DUAL WEB + APP & PERSISTENT WORLD QA TESTS PASSED!');
  } finally {
    server.close();
    try {
      fs.unlinkSync(TEST_DB);
    } catch {}
    try {
      fs.unlinkSync(`${TEST_DB}-wal`);
    } catch {}
    try {
      fs.unlinkSync(`${TEST_DB}-shm`);
    } catch {}
  }
}

run().catch((err) => {
  console.error('❌ QA TEST FAILED:', err);
  process.exit(1);
});
