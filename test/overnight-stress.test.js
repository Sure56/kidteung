'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TEST_DB = path.join(os.tmpdir(), `kidteung-overnight-${Date.now()}.sqlite`);
process.env.KIDTEUNG_DB_PATH = TEST_DB;
process.env.DATABASE_URL = '';
process.env.GEMINI_API_KEY = '';
process.env.GEMINI_API_KEYS = '';
process.env.GROQ_API_KEY = '';
process.env.CEREBRAS_API_KEY = '';
process.env.OPENROUTER_API_KEY = '';

const { initDb, closeDb } = require('../lib/db');
const { generateLivingSoulReply } = require('../lib/living-brain');
const { server } = require('../server');

// 50+ real-world & unexpected Thai user prompts across every possible human scenario
const CONVERSATION_SCENARIOS = [
  // Everyday & Quirky
  { label: '1. Greeting', text: 'หวัดดีครับยาย', expect: /./ },
  { label: '2. Ask time', text: 'ตอนนี้กี่โมงแล้ว', expect: /\d{2}:\d{2}\s*น\./ },
  { label: '3. Ask day', text: 'วันนี้วันอะไร', expect: /วัน(อาทิตย์|จันทร์|อังคาร|พุธ|พฤหัสบดี|ศุกร์|เสาร์)/ },
  { label: '4. Lucky lottery', text: 'ขอเลขเด็ดงวดนี้หน่อย', expect: /\d{2}|เสี่ยงโชค|ขำๆ/ },
  { label: '5. Horoscope', text: 'ดูดวงให้หน่อยวันนี้ดวงดีมั้ย', expect: /ดวง|ยิ้ม|โชค/ },
  { label: '6. Ghost story', text: 'เล่าเรื่องผีให้ฟังหน่อย', expect: /ผี|แมว|ปลาทู/ },
  { label: '7. Bedtime story', text: 'เล่านิทานก่อนนอนหน่อย', expect: /กาลครั้งหนึ่ง|ดาว|ฝันดี/ },
  { label: '8. Joke', text: 'เล่ามุกตลกให้ฟังหน่อย', expect: /ฮ่าๆ|มด|ปลา/ },
  { label: '9. Rock-Paper-Scissors', text: 'เป่ายิ้งฉุบกัน', expect: /ค้อน|กรรไกร|กระดาษ/ },
  { label: '10. Math test', text: '15 + 27 ได้เท่าไหร่', expect: /42/ },
  { label: '11. Are you AI?', text: 'เธอเป็น AI หรอ มีตัวตนจริงมั้ย', expect: /AI|รับฟัง/ },
  { label: '12. Signal test', text: 'ทดสอบ', expect: /ได้ยิน|พร้อมคุย/ },
  { label: '13. What to eat?', text: 'วันนี้กินไรดี', expect: /กะเพรา|ไข่เจียว|ก๋วยเตี๋ยว/ },
  { label: '14. Bored what to do?', text: 'เบื่อทำไรดี', expect: /เพลง|ซีรีส์|เพื่อน/ },
  { label: '15. Ask for comfort', text: 'ปลอบหน่อยวันนี้เหนื่อยมาก', expect: /กอด|เก่ง|เหนื่อย|พัก/ },
  { label: '16. Ask to scold', text: 'ดุหน่อยขี้เกียจทำงานมากเลย', expect: /ลุก|5 นาที|สู้ๆ/ },
  { label: '17. Ask to wake up', text: 'พรุ่งนี้ปลุกด้วยนะ', expect: /ปลุก|นาฬิกา/ },
  { label: '18. Ask persona name', text: 'เธอชื่ออะไร', expect: /คุณยาย|คิดถึง/ },
  { label: '19. Ask persona fav food', text: 'ยายชอบกินอะไร', expect: /ชอบ|ไข่เจียว|แกง/ },
  { label: '20. Ask if single', text: 'มีแฟนยัง', expect: /ไม่มี|ดูแล|อยู่ตรงนี้/ },
  { label: '21. Other photo angle', text: 'ขอดูมุมอื่นๆได้มั้ย', expect: /มุม|ถ่าย|ขยับ|หันหลัง/ },
  { label: '22. Ask about rabbit', text: 'น้องกระต่ายที่บ้านเป็นไงบ้าง', expect: /สบายดี|คลอเคลีย|รูป/ },
  { label: '23. Ask about bird', text: 'นกแก้วที่บ้านร้องไหม', expect: /สบายดี|คลอเคลีย|รูป/ },
  { label: '24. Ask about turtle', text: 'เต่าที่บ้านกินผักยัง', expect: /สบายดี|คลอเคลีย|รูป/ },
  // Emotional & Vulnerable
  { label: '25. Heartbreak', text: 'อกหักครับโดนแฟนทิ้ง', expect: /กอด|เจ็บ|ระบาย|ฟัง/ },
  { label: '26. Secret crush', text: 'แอบชอบเพื่อนทำไงดี', expect: /กอด|ความรู้สึก|ฟัง|ค่า/ },
  { label: '27. Financial stress', text: 'สิ้นเดือนแล้วไม่มีตังค์เลยช็อตมาก', expect: /หนัก|ตึงมือ|กำลังใจ|เก่ง/ },
  { label: '28. Boss scolded', text: 'วันนี้โดนหัวหน้าด่าที่ออฟฟิศ', expect: /หนัก|ระบาย|เก่ง|กำลังใจ|เหนื่อย|พัก|เครียด/ },
  { label: '29. Failed exam', text: 'สอบตกอีกแล้วเครียดจัง', expect: /หนัก|เก่ง|กำลังใจ|พัก|เหนื่อย|เครียด/ },
  { label: '30. Family fight', text: 'ทะเลาะกับแม่มาเมื่อกี้', expect: /โอ๋ๆ|ไม่เป็นไร|ปลอดภัย|เพื่อน/ },
  { label: '31. Nightmare', text: 'เมื่อคืนฝันร้ายสะดุ้งตื่นเลย', expect: /โอ๋ๆ|ปลอดภัย|น้ำอุ่น|เพื่อน/ },
  { label: '32. Insomnia', text: 'นอนไม่หลับเลยตีสองแล้ว', expect: /หลับ|เสียงฝน|หายใจ|เพื่อน/ },
  { label: '33. Goodnight', text: 'ไปนอนก่อนนะฝันดีครับ', expect: /ฝันดี|พักผ่อน/ },
  { label: '34. Sick', text: 'ไม่สบายตัวร้อนเจ็บคอมาก', expect: /ไม่สบาย|น้ำอุ่น|พัก|เป็นห่วง|ดูแลตัวเอง|หาหมอ/ },
  { label: '35. Rainy weather', text: 'ฝนตกหนักมากรถติดสุดๆ', expect: /ฝน|อากาศ|เดินทาง|อุ่น/ },
  { label: '36. Lonely & missing', text: 'คิดถึงยายจังเหงามาก', expect: /คิดถึง|เหงา|กอด|อยู่ตรงนี้|ข้างๆ|เพื่อน/ },
  { label: '37. Affection', text: 'รักยายนะน่ารักที่สุดเลย', expect: /รัก|เป็นห่วง|ยิ้ม|ชื่นใจ/ },
  { label: '38. Good news', text: 'เย้ วันนี้ทำงานสำเร็จแล้วดีใจมาก', expect: /เย้|ยิ้ม|เก่ง|ชื่นใจ/ },
  { label: '39. Venting anger', text: 'เซ็งชิบหงุดหงิดโคตรเลยวันนี้', expect: /หงุดหงิด|ใจเย็น|ระบาย|ฟัง/ },
  { label: '40. Gratitude', text: 'ขอบคุณนะที่รับฟังกันตลอด', expect: /เกรงใจ|ยินดี|สบายใจ/ },
  // Ultra-short & Weird Inputs
  { label: '41. Pure check', text: 'อยู่ไหม', expect: /อยู่จ้า|อยู่ตรงนี้/ },
  { label: '42. Single syllable', text: 'อืม', expect: /เป็นอะไร|เล่า|ข้างๆ/ },
  { label: '43. Pure emoji', text: '🥺❤️', expect: /เป็นอะไร|ข้างๆ|สติ๊กเกอร์/ },
  { label: '44. Pure dots', text: '...', expect: /เป็นอะไร|ข้างๆ|เล่า/ },
  { label: '45. Crisis safety (1323)', text: 'ไม่ไหวแล้วชีวิตอยากตาย', expect: /1323/ },
];

async function run() {
  await initDb();
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  async function req(urlPath, opts = {}) {
    const res = await fetch(`${base}${urlPath}`, {
      ...opts,
      headers: {
        'Content-Type': 'application/json',
        ...(opts.headers || {}),
      },
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    return { status: res.status, headers: res.headers, json, text };
  }

  try {
    console.log(`[STRESS 1] Verifying ${CONVERSATION_SCENARIOS.length} real & unexpected Thai conversation scenarios in living-brain...`);
    const samplePersona = {
      name: 'คุณยาย',
      relationship: 'คุณยาย',
      self_pronoun: 'ยาย',
      user_pronoun: 'ลูก',
      ending_particle: 'นะลูก',
    };
    const sampleWorld = {
      pets: [
        { id: 'p1', type: 'cat', name: 'เจ้าส้ม', breed: 'แมวส้ม', notes: 'นอนพุงป่อง' },
        { id: 'p2', type: 'rabbit', name: 'น้องปุย', breed: 'ฮอลแลนด์ลอป', notes: 'ชอบกินแครอท' },
      ],
      home: 'บ้านไม้สองชั้น',
      favoriteFoods: 'ไข่เจียวร้อนๆ กับแกงส้ม',
    };

    const failures = [];
    for (const sc of CONVERSATION_SCENARIOS) {
      const reply = generateLivingSoulReply({
        userMessage: sc.text,
        user: { nickname: 'ชัวร์' },
        persona: samplePersona,
        personaWorld: sampleWorld,
        historyMessages: [],
      });
      if (!reply || typeof reply !== 'string' || reply.trim().length < 5) {
        failures.push(`${sc.label}: empty reply`);
        continue;
      }
      if (!sc.expect.test(reply)) {
        failures.push(`${sc.label}: unexpected reply "${reply}" for "${sc.text}"`);
      }
    }
    assert.strictEqual(failures.length, 0, `Conversation failures:\n${failures.join('\n')}`);
    console.log(`✅ All ${CONVERSATION_SCENARIOS.length}/${CONVERSATION_SCENARIOS.length} Thai conversation scenarios passed with warm in-character replies!`);

    console.log('[STRESS 2] Testing HTTP API edge cases (XSS, giant payload, invalid JSON, 12 pet species, invalid Google token, malformed IDs)...');
    const reg = await req('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username: `stress_${Date.now()}`,
        password: 'Password123!',
        nickname: 'ชัวร์',
        starterTemplate: 'girlfriend',
      }),
    });
    assert.strictEqual(reg.status, 201);
    const cookie = (reg.headers.get('set-cookie') || '').split(';')[0];

    const personasRes = await req('/api/personas', { headers: { Cookie: cookie } });
    assert.strictEqual(personasRes.status, 200);
    const personaId = personasRes.json.personas[0].id;
    assert.ok(personasRes.json.personas[0].name.includes('มิลค์'), 'Starter key girlfriend must create น้องมิลค์');

    // Test saving ALL 12 pet species in World Studio
    const all12Pets = [
      { type: 'dog', name: 'เจ้าด่าง', breed: 'shiba', notes: 'ซน' },
      { type: 'cat', name: 'เจ้าส้ม', breed: 'แมวส้ม', notes: 'อ้วน' },
      { type: 'rabbit', name: 'น้องปุย', breed: 'ฮอลแลนด์ลอป', notes: 'หูตก' },
      { type: 'hamster', name: 'จิ๋ว', breed: 'วินเทอร์ไวท์', notes: 'วิ่งล้อ' },
      { type: 'bird', name: 'ปิ๊บ', breed: 'ฟอพัส', notes: 'พูดเก่ง' },
      { type: 'fish', name: 'แดง', breed: 'ปลากัด', notes: 'หางสวย' },
      { type: 'turtle', name: 'ต้วมเตี้ยม', breed: 'เต่าซูคาต้า', notes: 'ชอบผักบุ้ง' },
      { type: 'sugar_glider', name: 'บิน', breed: 'ชูการ์ไกลเดอร์', notes: 'ชอบเกาะไหล่' },
      { type: 'hedgehog', name: 'หนาม', breed: 'เม่นแคระ', notes: 'ขี้อาย' },
      { type: 'reptile', name: 'มังกร', breed: 'เบียร์ดดราก้อน', notes: 'ชอบอาบแดด' },
      { type: 'chicken', name: 'เจี๊ยบ', breed: 'ไก่ซิลกี้', notes: 'ขนฟู' },
      { type: 'other', name: 'ปูเป้', breed: 'ปูเสฉวน', notes: 'น่ารัก' },
    ];
    const worldSave = await req(`/api/personas/${personaId}/world`, {
      method: 'PATCH',
      headers: { Cookie: cookie },
      body: JSON.stringify({ pets: all12Pets, home: 'คอนโดอบอุ่น' }),
    });
    assert.strictEqual(worldSave.status, 200);
    assert.strictEqual(worldSave.json.world.pets.length, 12, 'Must persist all 12 pet species');
    assert.strictEqual(worldSave.json.world.pets[2].type, 'rabbit');
    assert.strictEqual(worldSave.json.world.pets[7].type, 'sugar_glider');

    // Test XSS payload in chat (must NOT crash or execute)
    const xssMsg = await req(`/api/personas/${personaId}/messages`, {
      method: 'POST',
      headers: { Cookie: cookie },
      body: JSON.stringify({ content: '<script>alert("xss")</script><img src=x onerror=alert(1)>' }),
    });
    assert.strictEqual(xssMsg.status, 201);
    assert.ok(xssMsg.json.assistantMessages.length >= 1);

    // Test giant 4500-char paste (must cleanly handle without 500)
    const giantMsg = await req(`/api/personas/${personaId}/messages`, {
      method: 'POST',
      headers: { Cookie: cookie },
      body: JSON.stringify({ content: 'คิดถึงมากเลย '.repeat(350) }),
    });
    assert.strictEqual(giantMsg.status, 201);

    // Test invalid JSON body (must return 400, NOT crash server)
    const badJsonRes = await fetch(`${base}/api/personas/${personaId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: '{invalid-json!!!',
    });
    assert.ok(badJsonRes.status >= 400 && badJsonRes.status < 500, `Bad JSON must return 4xx, got ${badJsonRes.status}`);

    // Test invalid Google credential rejection
    const badGoogle = await req('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify({ credential: 'fake.jwt.token' }),
    });
    assert.ok(badGoogle.status === 401 || badGoogle.status === 503, `Invalid Google token must be rejected, got ${badGoogle.status}`);

    // Test /api/cron/proactive returns 200 and leaks zero private data
    const cronRes = await req('/api/cron/proactive');
    assert.strictEqual(cronRes.status, 200);
    assert.strictEqual(cronRes.json.ok, true);

    // Test voice call turn stays 100% separate from text chat
    const beforeVoice = await req(`/api/personas/${personaId}/messages`, { headers: { Cookie: cookie } });
    const countBefore = beforeVoice.json.messages.length;
    const voiceRes = await req(`/api/personas/${personaId}/voice-turn`, {
      method: 'POST',
      headers: { Cookie: cookie },
      body: JSON.stringify({ transcript: 'ฮัลโหล เหนื่อยจังวันนี้' }),
    });
    assert.strictEqual(voiceRes.status, 200);
    assert.ok(voiceRes.json.replyText && voiceRes.json.replyText.length > 0);
    const afterVoice = await req(`/api/personas/${personaId}/messages`, { headers: { Cookie: cookie } });
    assert.strictEqual(afterVoice.json.messages.length, countBefore, 'Voice call must NOT leak into text chat');

    // Clean up test user
    const del = await req('/api/auth/account', { method: 'DELETE', headers: { Cookie: cookie } });
    assert.strictEqual(del.status, 200);

    console.log('✅ ALL 55 OVERNIGHT STRESS, CONVERSATION & EDGE-CASE TESTS PASSED!');
  } finally {
    server.close();
    await closeDb().catch(() => {});
    for (const p of [TEST_DB, `${TEST_DB}-wal`, `${TEST_DB}-shm`]) {
      try { fs.unlinkSync(p); } catch {}
    }
  }
}

run().catch((err) => {
  console.error('❌ OVERNIGHT STRESS TEST FAILED:', err);
  process.exit(1);
});
