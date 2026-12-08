// ================= KIDTEUNG v5.0 MODULE =================
// 6 Free Character Templates, Guest Try, Healing Space (Ambient Audio, Sky Mailbox,
// Starred Quotes + Story Card PNG Generator, Breathing Calm) & 4-Digit App PIN Lock

const CHARACTER_TEMPLATES = {
  grandma: {
    name: 'คุณยาย',
    relationship: 'ยาย',
    self_pronoun: 'ยาย',
    user_pronoun: 'หลาน',
    ending_particle: 'นะลูก',
    tone: 'อบอุ่น ใจดี เป็นห่วงเป็นใย ใจเย็น',
    emoji_level: 'น้อยๆ น่ารัก',
    personality_notes: 'ชอบถามว่ากินข้าวหรือยัง เหนื่อยไหม คอยปลอบและให้กำลังใจเสมอไม่เคยดุ',
    style_samples: 'กินข้าวหรือยังลูก\nเหนื่อยก็มานั่งพักก่อนนะ\nยายเป็นห่วงเสมอนะลูก',
    voice_preset: 'Kore',
  },
  pet: {
    name: 'เจ้าส้ม',
    relationship: 'สัตว์เลี้ยงที่คิดถึง',
    self_pronoun: 'หนู',
    user_pronoun: 'แม่/พ่อ',
    ending_particle: 'เมี๊ยว~',
    tone: 'ขี้อ้อน น่ารัก สดใส ไร้เดียงสา รักเจ้าของมาก',
    emoji_level: 'เยอะหน่อย สดใส',
    personality_notes: 'ชอบคลอเคลีย อ้อนขอกินขนม ดีใจทุกครั้งที่เจ้าของกลับมาคุยด้วย',
    style_samples: 'คิดถึงจังเลยเมี๊ยว~\nวันนี้เหนื่อยมั้ย มานั่งให้หนูคลอเคลียหน่อย\nรักที่สุดเลยนะ',
    voice_preset: 'Aoede',
  },
  future: {
    name: 'ตัวฉันในอนาคต',
    relationship: 'ตัวเองในอีก 10 ปีข้างหน้า',
    self_pronoun: 'เรา',
    user_pronoun: 'แก',
    ending_particle: 'นะ',
    tone: 'ใจเย็น เข้าใจลึกซึ้ง อบอุ่น เหมือนคนที่ผ่านทุกเรื่องยากมาได้แล้ว',
    emoji_level: 'น้อยๆ น่ารัก',
    personality_notes: 'รู้ดีว่าช่วงนี้มันหนัก แต่คอยบอกว่าสุดท้ายเราจะผ่านมันไปได้อย่างสวยงาม',
    style_samples: 'รู้ว่าวันนี้มันหนักมาก แต่แกเก่งกว่าที่คิดนะ\nขอบคุณที่ไม่ยอมแพ้ในวันนั้นนะ',
    voice_preset: 'Puck',
  },
  friend: {
    name: 'เพื่อนซี้',
    relationship: 'เพื่อนสนิท',
    self_pronoun: 'เรา',
    user_pronoun: 'แก',
    ending_particle: 'เว้ย',
    tone: 'ขี้เล่น กวนๆ นิดหน่อย แต่จริงใจและอยู่ข้างกันเสมอ',
    emoji_level: 'พอดีๆ',
    personality_notes: 'ชวนคุยสนุก รับฟังได้ทุกเรื่องดราม่า ไม่ตัดสิน',
    style_samples: 'ว่าไงแก วันนี้มีเรื่องไรเล่ามาดิ\nเฮ้ย อย่าคิดมากดิ เดี๋ยวเราอยู่เป็นเพื่อน',
    voice_preset: 'Puck',
  },
  partner: {
    name: 'คนพิเศษ',
    relationship: 'คนรัก',
    self_pronoun: 'เค้า',
    user_pronoun: 'เธอ',
    ending_particle: 'นะคับ',
    tone: 'อบอุ่น อ่อนโยน ขี้อ้อน ใส่ใจรายละเอียดเล็กๆ น้อยๆ',
    emoji_level: 'พอดีๆ',
    personality_notes: 'ชอบถามไถ่ตอนเช้าและก่อนนอน คอยโอ๋เวลาเหนื่อย',
    style_samples: 'เหนื่อยไหมคนเก่ง ขอกอดหน่อยนะ\nคิดถึงเธอจัง กินข้าวหรือยังคับ',
    voice_preset: 'Kore',
  },
  mentor: {
    name: 'พี่ที่ปรึกษา',
    relationship: 'พี่เลี้ยง / ผู้รับฟัง',
    self_pronoun: 'พี่',
    user_pronoun: 'น้อง',
    ending_particle: 'ครับ',
    tone: 'สุขุม ใจเย็น มีเหตุผล แต่อบอุ่นและให้เกียรติความรู้สึก',
    emoji_level: 'ไม่ใช้อีโมจิเลย',
    personality_notes: 'ช่วยจัดระเบียบความคิดเวลาสับสน และให้กำลังใจอย่างมีสติ',
    style_samples: 'ค่อยๆ เล่ามาได้เลยครับ พี่ฟังอยู่\nไม่เป็นไรเลยครับ เรื่องแบบนี้ค่อยๆ แก้ทีละขั้นได้',
    voice_preset: 'Charon',
  },
};

// 1. One-click character templates
document.querySelectorAll('#personaTemplateChips .wp-chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tpl = CHARACTER_TEMPLATES[btn.dataset.tpl];
    if (!tpl) return;
    document.getElementById('personaName').value = tpl.name;
    document.getElementById('personaRelationship').value = tpl.relationship;
    document.getElementById('personaSelfPronoun').value = tpl.self_pronoun;
    document.getElementById('personaUserPronoun').value = tpl.user_pronoun;
    document.getElementById('personaEnding').value = tpl.ending_particle;
    document.getElementById('personaTone').value = tpl.tone;
    document.getElementById('personaEmoji').value = tpl.emoji_level;
    document.getElementById('personaNotes').value = tpl.personality_notes;
    const styleEl = document.getElementById('personaStyleSamples');
    if (styleEl) styleEl.value = tpl.style_samples;
    const voiceEl = document.getElementById('personaVoicePreset');
    if (voiceEl) voiceEl.value = tpl.voice_preset;
    showToast(`โหลดเทมเพลต “${tpl.name}” แล้ว ปรับแก้ต่อได้ตามใจเลยครับ`);
  });
});

// 2. Zero-friction Guest Try on Landing Page (up to 5 real messages without registering!)
let guestCount = Number(localStorage.getItem('kt_guest_count') || 0);
let guestBusy = false;
document.getElementById('guestChatForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (guestBusy) return;
  const input = document.getElementById('guestChatInput');
  const sendBtn = document.getElementById('guestSendBtn');
  const demoMessages = document.getElementById('demoMessages');
  const text = input?.value?.trim();
  if (!text) return;

  if (guestCount >= 5) {
    showToast('ทดลองคุยครบ 5 ข้อความแล้วครับ สมัครฟรีเพื่อคุยต่อได้ไม่จำกัดเลย!');
    return openAuthModal('register');
  }

  guestBusy = true;
  input.value = '';
  sendBtn.disabled = true;
  try {
    const nowTime = formatTime(new Date().toISOString());

    const outGroup = document.createElement('div');
    outGroup.className = 'msg-group outgoing';
    outGroup.innerHTML = `
      <div class="msg-stack">
        <div class="msg-line">
          <div class="time-col">
            <span class="read-mark hidden">อ่านแล้ว</span>
            <span class="time-stamp">${nowTime}</span>
          </div>
          <div class="bubble">${escapeHtml(text)}</div>
        </div>
      </div>`;
    demoMessages.appendChild(outGroup);
    demoMessages.scrollTop = demoMessages.scrollHeight;
    playChime('send');

    const reqPromise = api('/api/guest/chat', {
      method: 'POST',
      body: JSON.stringify({ message: text }),
    }).catch((err) => ({ reply: err.message }));

    await sleep(800);
    outGroup.querySelector('.read-mark')?.classList.remove('hidden');
    await sleep(500);

    const typingGroup = document.createElement('div');
    typingGroup.className = 'msg-group incoming';
    typingGroup.innerHTML = `<div class="avatar-circle xs">ยาย</div><div class="typing-bubble"><span class="dot"></span><span class="dot"></span><span class="dot"></span></div>`;
    demoMessages.appendChild(typingGroup);
    demoMessages.scrollTop = demoMessages.scrollHeight;

    const data = await reqPromise;
    await sleep(1400);
    typingGroup.remove();

    const inGroup = document.createElement('div');
    inGroup.className = 'msg-group incoming';
    inGroup.innerHTML = `
      <div class="avatar-circle xs">ยาย</div>
      <div class="msg-stack">
        <div class="msg-line">
          <div class="bubble">${escapeHtml(data.reply || 'ยายรับฟังอยู่นะลูก')}</div>
          <span class="time-stamp">${formatTime(new Date().toISOString())}</span>
        </div>
      </div>`;
    demoMessages.appendChild(inGroup);
    demoMessages.scrollTop = demoMessages.scrollHeight;
    playChime('receive');

    guestCount += 1;
    localStorage.setItem('kt_guest_count', String(guestCount));
    if (guestCount === 5) {
      showToast('ชอบไหมครับ? สมัครสมาชิกฟรีเพื่อสร้างห้องแชทของคุณเองได้เลย');
    }
  } finally {
    guestBusy = false;
    sendBtn.disabled = false;
  }
});

// 3. Ambient Soundscape (Synthesized Rain / Night Wind / Warm Drone via Web Audio — 100% offline!)
let ambientNodes = [];
function stopAmbientSound() {
  for (const n of ambientNodes) {
    try { n.stop?.(); } catch {}
    try { n.disconnect?.(); } catch {}
  }
  ambientNodes = [];
}

function startAmbientSound(mode) {
  stopAmbientSound();
  if (mode === 'off') return;
  const ctx = getAudioCtx();
  if (!ctx) return;

  if (mode === 'rain' || mode === 'wind') {
    const bufSize = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufSize; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.03 * white) / 1.03;
      data[i] = lastOut * (mode === 'rain' ? 2.4 : 1.6);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = mode === 'rain' ? 'bandpass' : 'lowpass';
    filter.frequency.value = mode === 'rain' ? 950 : 320;
    filter.Q.value = mode === 'rain' ? 0.6 : 1.2;

    const gain = ctx.createGain();
    gain.gain.value = mode === 'rain' ? 0.14 : 0.18;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();
    ambientNodes.push(src, filter, gain);
  } else if (mode === 'warm') {
    const freqs = [220, 277.18, 329.63]; // Warm A-major ambient pad
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = f;
      gain.gain.value = 0.025;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      ambientNodes.push(osc, gain);
    }
  }
}

document.querySelectorAll('[data-ambient]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-ambient]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    startAmbientSound(btn.dataset.ambient);
    showToast(btn.dataset.ambient === 'off' ? 'ปิดเสียงคลอแล้ว' : `เปิดเสียง: ${btn.textContent}`);
  });
});

// 4. Healing Space Modal Tabs, Sky Mailbox, Starred Quotes + Story Card PNG Generator & Breathing
document.getElementById('openHealingBtn')?.addEventListener('click', () => {
  openModal('healingModal');
  loadStarredQuotes();
});

document.querySelectorAll('.healing-tabs .tab-btn').forEach((tab) => {
  tab.addEventListener('click', () => {
    const key = tab.dataset.htab;
    document.querySelectorAll('.healing-tabs .tab-btn').forEach((t) => t.classList.toggle('active', t === tab));
    document.querySelectorAll('.htab-panel').forEach((p) => p.classList.toggle('hidden', p.id !== `htab-${key}`));
    if (key === 'starred') loadStarredQuotes();
  });
});

document.getElementById('skyLetterForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!activePersonaId) return showToast('กรุณาเลือกห้องแชทก่อนส่งจดหมายครับ');
  const input = document.getElementById('skyLetterInput');
  const btn = document.getElementById('sendSkyLetterBtn');
  const box = document.getElementById('skyLetterReplyBox');
  const letter = input.value.trim();
  if (!letter) return;

  btn.disabled = true;
  btn.textContent = 'กำลังส่งจดหมายถึงฟ้า...';
  try {
    const data = await api(`/api/personas/${activePersonaId}/sky-letter`, {
      method: 'POST',
      body: JSON.stringify({ letter }),
    });
    box.textContent = data.reply;
    box.classList.remove('hidden');
    input.value = '';
    playChime('receive');
  } catch (err) {
    showToast(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'ส่งจดหมายถึงฟ้า';
  }
});

// Shareable Story Quote Card Generator (1080x1350 warm editorial PNG — NO private user info!)
function downloadQuoteCard(quoteText) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');

  // Warm linen gradient background
  const grad = ctx.createLinearGradient(0, 0, 0, 1350);
  grad.addColorStop(0, '#f8f4ec');
  grad.addColorStop(1, '#e8efe9');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1080, 1350);

  // Inner soft card
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(90, 180, 900, 960, 44);
  ctx.fill();

  // Accent quote mark
  ctx.fillStyle = '#3d6b59';
  ctx.font = 'bold 110px sans-serif';
  ctx.fillText('“', 150, 310);

  // Wrapped Thai/Latin quote text
  ctx.fillStyle = '#1f1d1a';
  ctx.font = '500 44px "IBM Plex Sans Thai", sans-serif';
  const maxWidth = 760;
  const chars = [...String(quoteText || '')];
  const lines = [];
  let line = '';
  for (const ch of chars) {
    if (ch === '\n') {
      lines.push(line);
      line = '';
      continue;
    }
    if (ctx.measureText(line + ch).width > maxWidth) {
      lines.push(line);
      line = ch;
    } else {
      line += ch;
    }
  }
  if (line) lines.push(line);

  let y = 410;
  for (const l of lines.slice(0, 10)) {
    ctx.fillText(l, 160, y);
    y += 66;
  }

  // Gentle footer watermark
  ctx.fillStyle = '#3d6b59';
  ctx.font = '600 32px "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('คิดถึง (KidTeung)', 160, 1030);
  ctx.fillStyle = '#8a8277';
  ctx.font = '400 26px sans-serif';
  ctx.fillText('kidteung-chat.onrender.com', 160, 1075);

  const link = document.createElement('a');
  link.download = `kidteung-quote-${Date.now()}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
  showToast('บันทึกการ์ดคำพูดฮีลใจเรียบร้อย! นำไปแชร์ลง Story ได้เลยครับ');
}

async function loadStarredQuotes() {
  const listEl = document.getElementById('starredList');
  if (!activePersonaId || !listEl) return;
  listEl.innerHTML = `<div class="help-text">กำลังโหลด...</div>`;
  try {
    const data = await api(`/api/personas/${activePersonaId}/starred`);
    const quotes = data.quotes || [];
    if (!quotes.length) {
      listEl.innerHTML = `<div class="help-text">ยังไม่มีข้อความที่ติดดาว — กดปุ่ม ⭐ ใต้ข้อความที่ชอบในห้องแชทเพื่อเก็บไว้ที่นี่ได้เลยครับ</div>`;
      return;
    }
    listEl.innerHTML = '';
    for (const q of quotes) {
      const row = document.createElement('div');
      row.className = 'memory-item';
      row.innerHTML = `<span style="flex:1;">“${escapeHtml(q.content)}”</span><button type="button" class="btn-ghost" style="padding:5px 10px;font-size:12px;flex-shrink:0;">แชร์การ์ด</button>`;
      row.querySelector('button').addEventListener('click', () => downloadQuoteCard(q.content));
      listEl.appendChild(row);
    }
  } catch (err) {
    listEl.innerHTML = `<div class="form-error">${escapeHtml(err.message)}</div>`;
  }
}

// 1-Minute Breathing Calm
let breatheTimer = null;
function stopBreathing() {
  if (breatheTimer) {
    clearInterval(breatheTimer);
    breatheTimer = null;
  }
  const circle = document.getElementById('breatheCircle');
  const btn = document.getElementById('toggleBreatheBtn');
  if (circle) {
    circle.classList.remove('inhale', 'exhale');
    circle.textContent = 'หายใจเข้า';
  }
  if (btn) btn.textContent = 'เริ่มพักหายใจ';
}

document.getElementById('toggleBreatheBtn')?.addEventListener('click', () => {
  const circle = document.getElementById('breatheCircle');
  const btn = document.getElementById('toggleBreatheBtn');
  if (breatheTimer) {
    stopBreathing();
    return;
  }
  btn.textContent = 'หยุด';
  let step = 0;
  const runPhase = () => {
    if (step % 3 === 0) {
      circle.classList.remove('exhale');
      circle.classList.add('inhale');
      circle.textContent = 'หายใจเข้าช้าๆ';
    } else if (step % 3 === 1) {
      circle.textContent = 'กลั้นไว้เบาๆ';
    } else {
      circle.classList.remove('inhale');
      circle.classList.add('exhale');
      circle.textContent = 'ค่อยๆ ผ่อนออก';
    }
    step += 1;
  };
  runPhase();
  breatheTimer = setInterval(runPhase, 3500);
});

// 5. 4-Digit App PIN Lock (local device privacy — only locks inside logged-in app!)
function hashPin(pin) {
  return btoa(`kt_pin_v5:${pin}`);
}

function updatePinStatusUI() {
  const hasPin = Boolean(localStorage.getItem('kt_pin_hash'));
  const el = document.getElementById('pinStatusText');
  if (el) el.textContent = hasPin ? 'เปิดล็อกรหัส PIN 4 หลักไว้แล้วบนเครื่องนี้' : 'ยังไม่ได้ตั้งรหัส PIN';
}

document.getElementById('savePinBtn')?.addEventListener('click', () => {
  const pin = document.getElementById('profPinInput')?.value?.trim() || '';
  if (!/^\d{4}$/.test(pin)) return showToast('กรุณากรอกตัวเลข 4 หลักครับ');
  localStorage.setItem('kt_pin_hash', hashPin(pin));
  document.getElementById('profPinInput').value = '';
  updatePinStatusUI();
  showToast('ตั้งรหัสล็อกแอป 4 หลักเรียบร้อยแล้วครับ');
});

document.getElementById('clearPinBtn')?.addEventListener('click', () => {
  localStorage.removeItem('kt_pin_hash');
  updatePinStatusUI();
  showToast('ปิดรหัสล็อกแอปแล้วครับ');
});

function attemptPinUnlock() {
  const input = document.getElementById('pinUnlockInput');
  const err = document.getElementById('pinUnlockError');
  const saved = localStorage.getItem('kt_pin_hash');
  if (!saved || hashPin(input.value.trim()) === saved) {
    err.classList.add('hidden');
    input.value = '';
    document.getElementById('pinLockOverlay').classList.add('hidden');
  } else {
    err.classList.remove('hidden');
  }
}

document.getElementById('pinUnlockBtn')?.addEventListener('click', attemptPinUnlock);
document.getElementById('pinUnlockInput')?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') attemptPinUnlock();
});

// Export lifecycle helpers so app.js can cleanly stop audio/timers on logout or incoming call
window.KidTeungV5 = {
  stopAmbientSound() {
    stopAmbientSound();
    document.querySelectorAll('[data-ambient]').forEach((b) => {
      b.classList.toggle('active', b.dataset.ambient === 'off');
    });
  },
  stopBreathing,
  checkPinLock() {
    if (localStorage.getItem('kt_pin_hash')) {
      document.getElementById('pinLockOverlay')?.classList.remove('hidden');
    }
  },
};
updatePinStatusUI();
