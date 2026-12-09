// คิดถึง (KidTeung) v8.0 — All-Gen Human Heart, Voice Dictation, Read-Aloud,
// Daily Mood Check-in, 3 Good Things, Bedtime Sleep Timer, Meaningful Donation QR & Wall of Gratitude
(function () {
  const MOOD_EMOJI = {
    sunny: '🌤️',
    calm: '☁️',
    tired: '🌧️',
    lonely: '🌙',
    stressed: '🌊',
  };
  const MOOD_PROMPTS = {
    sunny: 'วันนี้รู้สึกสดใสจังเลย อยากมาเล่าเรื่องดีๆ ให้ฟังนะ',
    calm: 'วันนี้ก็เรื่อยๆ สบายดีนะ แวะมาทักทายเฉยๆ',
    tired: 'วันนี้เหนื่อยมากเลย ขอนั่งพักคุยด้วยหน่อยนะ',
    lonely: 'วันนี้รู้สึกคิดถึงและเหงาๆ อยู่เป็นเพื่อนหน่อยนะ',
    stressed: 'วันนี้เครียดและกังวลหลายเรื่องเลย ขอมาระบายหน่อยนะ',
  };

  // ================= 1. HIDE INSTALL BUTTON INSIDE NATIVE CAPACITOR APP =================
  if (window.Capacitor?.isNativePlatform?.() || window.Capacitor) {
    document.getElementById('landingInstallBtn')?.classList.add('hidden');
    document.getElementById('sidebarInstallBtn')?.classList.add('hidden');
  }

  // ================= 2. ALL-GEN CARDS ON LANDING PAGE =================
  document.querySelectorAll('#allGenCards .allgen-card').forEach((card) => {
    card.addEventListener('click', () => {
      const tplKey = card.dataset.genTpl;
      if (tplKey) localStorage.setItem('kt_preferred_tpl', tplKey);
      if (typeof openAuthModal === 'function') openAuthModal('register');
    });
  });

  // ================= 3. SHOW / HIDE PASSWORD EYE BUTTON =================
  document.getElementById('toggleAuthPwBtn')?.addEventListener('click', () => {
    const pw = document.getElementById('authPassword');
    if (!pw) return;
    pw.type = pw.type === 'password' ? 'text' : 'password';
  });

  // ================= 4. VOICE-TO-TEXT DICTATION IN CHAT COMPOSER (FOR ELDERLY & MOBILE!) =================
  let dictRec = null;
  let dictActive = false;
  const voiceTypeBtn = document.getElementById('voiceTypeBtn');

  voiceTypeBtn?.addEventListener('click', () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      if (typeof showToast === 'function') {
        showToast('อุปกรณ์นี้ไม่รองรับพูดแทนพิมพ์ สามารถกดปุ่มลำโพงข้างๆ เพื่ออัดเสียงส่งแทนได้ครับ');
      }
      return;
    }
    if (dictActive && dictRec) {
      try { dictRec.stop(); } catch {}
      return;
    }
    try {
      dictRec = new SR();
      dictRec.lang = 'th-TH';
      dictRec.interimResults = false;
      dictRec.maxAlternatives = 1;
      dictRec.onstart = () => {
        dictActive = true;
        voiceTypeBtn.classList.add('recording');
        if (typeof showToast === 'function') showToast('กำลังฟังเสียงพูด... พูดข้อความภาษาไทยได้เลยครับ');
      };
      dictRec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim() || '';
        const input = document.getElementById('messageInput');
        if (transcript && input) {
          input.value = input.value ? `${input.value} ${transcript}` : transcript;
          input.dispatchEvent(new Event('input'));
          input.focus();
          if (typeof showToast === 'function') showToast('แปลงเสียงเป็นข้อความแล้ว กดปุ่มส่งได้เลยครับ');
        }
      };
      dictRec.onerror = () => {
        if (typeof showToast === 'function') showToast('ไม่ได้ยินเสียงหรือยังไม่ได้อนุญาตไมโครโฟนครับ');
      };
      dictRec.onend = () => {
        dictActive = false;
        voiceTypeBtn.classList.remove('recording');
      };
      dictRec.start();
    } catch {
      dictActive = false;
      voiceTypeBtn.classList.remove('recording');
    }
  });

  // ================= 5. SEND-A-HUG BUTTON (TACTILE HEART BURST) =================
  document.getElementById('sendHugBtn')?.addEventListener('click', () => {
    try { navigator.vibrate?.(18); } catch {}
    const burst = document.createElement('div');
    burst.className = 'hug-float-burst';
    burst.textContent = '🤗🤍';
    document.body.appendChild(burst);
    setTimeout(() => burst.remove(), 1250);

    const input = document.getElementById('messageInput');
    const form = document.getElementById('messageForm');
    if (input && form) {
      input.value = '🤗 ส่งอ้อมกอดแน่นๆ ให้เลยนะ';
      form.dispatchEvent(new Event('submit', { cancelable: true }));
    }
  });

  // ================= 6. READ-ALOUD ANY AI MESSAGE (FOR ELDERLY & LOW VISION) =================
  let speakingBtn = null;
  window.ktSpeakMessage = function (text, btn) {
    if (!('speechSynthesis' in window) || !text) {
      if (typeof showToast === 'function') showToast('อุปกรณ์นี้ไม่รองรับการอ่านออกเสียงครับ');
      return;
    }
    if (speakingBtn === btn) {
      window.speechSynthesis.cancel();
      if (speakingBtn) speakingBtn.textContent = '🔊 ฟัง';
      speakingBtn = null;
      return;
    }
    window.speechSynthesis.cancel();
    if (speakingBtn) speakingBtn.textContent = '🔊 ฟัง';
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'th-TH';
      u.rate = 0.94;
      const voices = window.speechSynthesis.getVoices() || [];
      const thVoices = voices.filter((v) => /th/i.test(v.lang));
      if (thVoices.length) {
        const best = thVoices.find((v) => /natural|neural|enhanced|google|premwadee|kanya/i.test(v.name)) || thVoices[0];
        u.voice = best;
      }
      speakingBtn = btn;
      if (btn) btn.textContent = '⏹ หยุด';
      u.onend = () => {
        if (btn) btn.textContent = '🔊 ฟัง';
        if (speakingBtn === btn) speakingBtn = null;
      };
      u.onerror = () => {
        if (btn) btn.textContent = '🔊 ฟัง';
        if (speakingBtn === btn) speakingBtn = null;
      };
      window.speechSynthesis.speak(u);
    } catch {}
  };

  // ================= 7. DAILY HEART CHECK-IN & 7-DAY JOURNAL & 3 GOOD THINGS =================
  function getTimeGreetingPrompt() {
    const h = new Date().getHours();
    if (h >= 5 && h < 11) return 'อรุณสวัสดิ์ครับ เช้านี้ใจเป็นยังไงบ้าง? แตะบอกกันได้นะ';
    if (h >= 11 && h < 17) return 'บ่ายนี้เหนื่อยไหม? แตะเช็คอินอารมณ์วันนี้ได้นะ';
    if (h >= 17 && h < 22) return 'เย็นนี้ใจเป็นยังไงบ้าง? แตะบอกกันได้เลยนะ';
    return 'ดึกแล้วนะ คืนนี้ใจเป็นยังไงบ้าง? แตะบอกกันได้นะ';
  }

  async function refreshMoodCheckin() {
    const bar = document.getElementById('dailyMoodBar');
    if (!bar || typeof currentUser === 'undefined' || !currentUser) return;
    try {
      const data = await api('/api/moods');
      const dismissedDay = localStorage.getItem('kt_mood_dismissed_day') || '';
      const promptEl = document.getElementById('dailyMoodPrompt');
      if (promptEl) promptEl.textContent = getTimeGreetingPrompt();
      const shouldShow = !data.checkedInToday && dismissedDay !== data.todayKey;
      bar.classList.toggle('hidden', !shouldShow);
      renderMoodTimeline(data.moods || []);
    } catch {}
  }

  function renderMoodTimeline(moods) {
    const el = document.getElementById('moodTimeline');
    if (!el) return;
    el.innerHTML = '';
    if (!moods.length) {
      el.innerHTML = '<span class="help-text">ยังไม่มีบันทึกอารมณ์ — แตะเช็คอินด้านบนห้องแชทได้เลยครับ</span>';
      return;
    }
    const byDay = new Map();
    for (const m of moods) {
      if (!byDay.has(m.dayKey)) byDay.set(m.dayKey, m);
    }
    const days = [...byDay.values()].slice(0, 7).reverse();
    for (const d of days) {
      const pill = document.createElement('div');
      pill.className = 'mood-day-pill';
      const shortDate = String(d.dayKey || '').slice(5);
      pill.innerHTML = `<span class="m-emoji">${MOOD_EMOJI[d.moodKey] || '☁️'}</span><span>${shortDate}</span><small style="color:var(--muted);font-size:10.5px;">${d.moodLabel}</small>`;
      el.appendChild(pill);
    }
  }

  document.querySelectorAll('#dailyMoodBar [data-checkin]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const moodKey = btn.dataset.checkin;
      try {
        await api('/api/moods', { method: 'POST', body: JSON.stringify({ moodKey }) });
        document.getElementById('dailyMoodBar')?.classList.add('hidden');
        if (typeof showToast === 'function') showToast('บันทึกอารมณ์วันนี้ไว้ในบันทึกหัวใจแล้วครับ 🤍');
        const input = document.getElementById('messageInput');
        const form = document.getElementById('messageForm');
        if (input && form && MOOD_PROMPTS[moodKey] && typeof activePersonaId !== 'undefined' && activePersonaId) {
          input.value = MOOD_PROMPTS[moodKey];
          form.dispatchEvent(new Event('submit', { cancelable: true }));
        }
      } catch (err) {
        if (typeof showToast === 'function') showToast(err.message);
      }
    });
  });

  document.getElementById('dismissDailyMoodBtn')?.addEventListener('click', () => {
    const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());
    localStorage.setItem('kt_mood_dismissed_day', todayKey);
    document.getElementById('dailyMoodBar')?.classList.add('hidden');
  });

  async function refreshGratitudeJar() {
    const listEl = document.getElementById('gratitudeList');
    if (!listEl || typeof currentUser === 'undefined' || !currentUser) return;
    try {
      const data = await api('/api/gratitude');
      const notes = data.notes || [];
      listEl.innerHTML = '';
      if (!notes.length) {
        listEl.innerHTML = '<div class="help-text" style="padding:8px;">ยังไม่มีบันทึก — ลองเขียนเรื่องดีๆ เล็กๆ ที่เกิดขึ้นวันนี้สัก 1 อย่างนะครับ</div>';
        return;
      }
      for (const item of notes) {
        const row = document.createElement('div');
        row.className = 'memory-item';
        const span = document.createElement('span');
        span.textContent = `✨ ${item.note}`;
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'btn-subtle';
        del.style.cssText = 'padding:3px 9px;font-size:12px;';
        del.textContent = 'ลบ';
        del.addEventListener('click', async () => {
          await api(`/api/gratitude/${item.id}`, { method: 'DELETE' });
          refreshGratitudeJar();
        });
        row.appendChild(span);
        row.appendChild(del);
        listEl.appendChild(row);
      }
    } catch {}
  }

  document.getElementById('gratitudeForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('gratitudeInput');
    const note = input?.value?.trim();
    if (!note) return;
    try {
      await api('/api/gratitude', { method: 'POST', body: JSON.stringify({ note }) });
      input.value = '';
      await refreshGratitudeJar();
      if (typeof showToast === 'function') showToast('เก็บเรื่องดีๆ ไว้ในโหลความสุขแล้วครับ 🤍');
    } catch (err) {
      if (typeof showToast === 'function') showToast(err.message);
    }
  });

  document.querySelector('[data-htab="journal"]')?.addEventListener('click', () => {
    refreshMoodCheckin();
    refreshGratitudeJar();
  });

  // ================= 8. BEDTIME WIND-DOWN MODE (30-MIN SLEEP TIMER + MINI PILL) =================
  let bedtimeTimer = null;
  let bedtimeMinsLeft = 0;
  const miniAudioPill = document.getElementById('miniAudioPill');
  const miniAudioText = document.getElementById('miniAudioText');

  function stopBedtime() {
    clearInterval(bedtimeTimer);
    bedtimeTimer = null;
    bedtimeMinsLeft = 0;
    window.KidTeungV5?.stopAmbientSound?.();
    miniAudioPill?.classList.add('hidden');
  }

  document.querySelectorAll('#htab-ambient [data-ambient]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.ambient;
      if (mode === 'off') {
        stopBedtime();
      } else {
        clearInterval(bedtimeTimer);
        bedtimeTimer = null;
        if (miniAudioText) miniAudioText.textContent = `🎵 กำลังเปิดเสียง: ${btn.textContent}`;
        miniAudioPill?.classList.remove('hidden');
      }
    });
  });

  document.getElementById('startBedtimeBtn')?.addEventListener('click', () => {
    const rainBtn = document.querySelector('#htab-ambient [data-ambient="rain"]');
    rainBtn?.click();
    bedtimeMinsLeft = 30;
    if (miniAudioText) miniAudioText.textContent = `🌙 โหมดก่อนนอน • เสียงฝน (ปิดเองใน ${bedtimeMinsLeft} นาที)`;
    miniAudioPill?.classList.remove('hidden');
    clearInterval(bedtimeTimer);
    bedtimeTimer = setInterval(() => {
      bedtimeMinsLeft -= 1;
      if (bedtimeMinsLeft <= 0) {
        stopBedtime();
        if (typeof showToast === 'function') showToast('ครบเวลาโหมดก่อนนอนแล้ว ฝันดีนะครับ 🌙');
      } else if (miniAudioText) {
        miniAudioText.textContent = `🌙 โหมดก่อนนอน • เสียงฝน (ปิดเองใน ${bedtimeMinsLeft} นาที)`;
      }
    }, 60_000);
    if (typeof closeModal === 'function') closeModal('healingModal');
    if (typeof showToast === 'function') showToast('เริ่มโหมดส่งเข้านอน 30 นาทีแล้วครับ หลับสบายนะครับ 🌙');
  });

  document.getElementById('miniAudioStopBtn')?.addEventListener('click', () => {
    stopBedtime();
    document.querySelector('#htab-ambient [data-ambient="off"]')?.click();
  });

  // ================= 9. MEANINGFUL QUICK DONATE AMOUNTS + WALL OF GRATITUDE + SHARE =================
  document.querySelectorAll('#donateQuickAmounts .donate-tier-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const amt = Number(btn.dataset.amt || 0);
      document.querySelectorAll('#donateQuickAmounts .donate-tier-btn').forEach((b) =>
        b.classList.toggle('active', b === btn)
      );
      const amtInput = document.getElementById('donateAmountInput');
      if (amtInput) amtInput.value = String(amt);
      if (typeof loadDonateQr === 'function') loadDonateQr(amt);
    });
  });

  async function refreshGratitudeWall() {
    const listEl = document.getElementById('gratitudeWallList');
    const countEl = document.getElementById('gratitudeWallCount');
    if (!listEl) return;
    try {
      const data = await api('/api/gratitude-wall');
      const entries = data.entries || [];
      if (countEl) {
        countEl.textContent = entries.length ? `มีข้อความกำลังใจ ${data.totalCount} ข้อความ` : 'เปิดบ้านต้อนรับทุกคน';
      }
      listEl.innerHTML = '';
      if (!entries.length) {
        const starter = document.createElement('div');
        starter.className = 'memory-item';
        starter.textContent = '🤍 ผู้สร้างแอป: ขอบคุณทุกคนที่แวะมาพักใจที่นี่นะครับ ขอให้ทุกคืนเป็นคืนที่อ่อนโยนกับคุณครับ';
        listEl.appendChild(starter);
        return;
      }
      for (const item of entries) {
        const row = document.createElement('div');
        row.className = 'memory-item';
        const left = document.createElement('div');
        left.style.cssText = 'display:flex;flex-direction:column;gap:2px;flex:1;';
        const msg = document.createElement('div');
        msg.textContent = `🤍 “${item.message}”`;
        const meta = document.createElement('small');
        meta.style.color = 'var(--muted)';
        meta.textContent = `— ${item.displayName}`;
        left.appendChild(msg);
        left.appendChild(meta);
        row.appendChild(left);
        if (item.isOwner) {
          const del = document.createElement('button');
          del.type = 'button';
          del.className = 'btn-subtle';
          del.style.cssText = 'padding:3px 8px;font-size:11.5px;';
          del.textContent = 'ลบ';
          del.addEventListener('click', async () => {
            await api(`/api/gratitude-wall/${item.id}`, { method: 'DELETE' });
            refreshGratitudeWall();
          });
          row.appendChild(del);
        }
        listEl.appendChild(row);
      }
    } catch {}
  }

  document.getElementById('gratitudeWallForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (typeof currentUser === 'undefined' || !currentUser) {
      if (typeof showToast === 'function') showToast('กรุณาเข้าสู่ระบบก่อนฝากข้อความบนกำแพงขอบคุณครับ');
      return;
    }
    const nameInput = document.getElementById('wallNameInput');
    const msgInput = document.getElementById('wallMsgInput');
    const message = msgInput?.value?.trim();
    if (!message) return;
    try {
      await api('/api/gratitude-wall', {
        method: 'POST',
        body: JSON.stringify({
          displayName: nameInput?.value?.trim() || currentUser.nickname || 'ผู้ใจดีไม่ประสงค์ออกนาม',
          message,
        }),
      });
      if (msgInput) msgInput.value = '';
      await refreshGratitudeWall();
      if (typeof showToast === 'function') showToast('ขอบคุณสำหรับกำลังใจที่แสนอบอุ่นมากครับ 🤍');
    } catch (err) {
      if (typeof showToast === 'function') showToast(err.message);
    }
  });

  // Load wall whenever donate modal buttons are clicked
  ['landingDonateBtn', 'appDonateBtn', 'gentleSupportOpenBtn'].forEach((id) => {
    document.getElementById(id)?.addEventListener('click', () => {
      refreshGratitudeWall();
    });
  });

  // Native Share App ("ส่งต่อพื้นที่พักใจให้เพื่อน")
  async function shareKidTeungApp() {
    const shareData = {
      title: 'คิดถึง (KidTeung) — พื้นที่พักใจ คุยกับคนที่คิดถึง',
      text: 'ลองมาพักใจที่นี่ดูนะ ชื่อแอป "คิดถึง" คุยฟรี อบอุ่นมาก เหมือนมีคนใกล้ชิดคอยนั่งฟังอยู่ข้างๆ เลย 🤍',
      url: 'https://kidteung-chat.onrender.com',
    };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
        return;
      }
    } catch {}
    try {
      await navigator.clipboard?.writeText(`${shareData.text}\n${shareData.url}`);
      if (typeof showToast === 'function') showToast('คัดลอกลิงก์ชวนเพื่อนแล้ว ส่งต่อใน LINE ได้เลยครับ 🤍');
    } catch {
      if (typeof showToast === 'function') showToast('แชร์ลิงก์: https://kidteung-chat.onrender.com');
    }
  }
  document.getElementById('shareAppBtn')?.addEventListener('click', shareKidTeungApp);
  document.getElementById('donateShareBtn')?.addEventListener('click', shareKidTeungApp);

  // ================= 10. GENTLE NON-BLOCKING SUPPORT RIBBON (MAX ONCE PER 7 DAYS AFTER 12+ MESSAGES) =================
  function maybeShowGentleRibbon() {
    const bar = document.getElementById('gentleSupportBar');
    if (!bar) return;
    if (localStorage.getItem('kt_gentle_dismissed_forever') === '1') return;
    const lastShown = Number(localStorage.getItem('kt_gentle_last_shown') || 0);
    if (Date.now() - lastShown < 7 * 24 * 60 * 60 * 1000) return;
    const sentCount = Number(localStorage.getItem('kt_msg_sent_count') || 0);
    if (sentCount >= 12) {
      bar.classList.remove('hidden');
      localStorage.setItem('kt_gentle_last_shown', String(Date.now()));
    }
  }

  document.getElementById('gentleSupportOpenBtn')?.addEventListener('click', () => {
    document.getElementById('gentleSupportBar')?.classList.add('hidden');
    if (typeof openDonateModal === 'function') openDonateModal();
  });
  document.getElementById('gentleSupportCloseBtn')?.addEventListener('click', () => {
    document.getElementById('gentleSupportBar')?.classList.add('hidden');
    localStorage.setItem('kt_gentle_dismissed_forever', '1');
  });

  // Update mobile status bar theme-color dynamically with accent palette
  const ACCENT_HEX = { sage: '#3d6b59', latte: '#8c6239', ocean: '#3b6e8c', sakura: '#b85d79', lavender: '#6b5b95' };
  document.querySelectorAll('#accentPicker .wp-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const hex = ACCENT_HEX[btn.dataset.accent] || '#3d6b59';
      document.getElementById('metaThemeColor')?.setAttribute('content', hex);
    });
  });

  window.KidTeungV8 = {
    onAppEntered() {
      refreshMoodCheckin();
    },
    onMessageSent() {
      const next = Number(localStorage.getItem('kt_msg_sent_count') || 0) + 1;
      localStorage.setItem('kt_msg_sent_count', String(next));
      maybeShowGentleRibbon();
    },
    stopAll() {
      stopBedtime();
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      document.getElementById('dailyMoodBar')?.classList.add('hidden');
      document.getElementById('gentleSupportBar')?.classList.add('hidden');
    },
    refreshGratitudeWall,
  };
})();


// ================= v8.2 SENIOR EASY MODE (GIANT 3-BUTTON DOCK + AUTO READ-ALOUD + SPEAK-AND-SEND) =================
(function () {
  let seniorMode = localStorage.getItem('kt_senior_mode') === '1';
  let autoReadAloud = localStorage.getItem('kt_senior_autoread') !== '0';

  function syncSeniorUi() {
    document.documentElement.dataset.senior = seniorMode ? '1' : '0';
    const dock = document.getElementById('seniorDock');
    if (dock) dock.classList.toggle('hidden', !seniorMode);
    const autoBtn = document.getElementById('seniorAutoReadBtn');
    if (autoBtn) autoBtn.textContent = autoReadAloud ? '🔊 อ่านเอง: เปิด' : '🔇 อ่านเอง: ปิด';
  }

  function toggleSeniorMode(forceState) {
    seniorMode = typeof forceState === 'boolean' ? forceState : !seniorMode;
    localStorage.setItem('kt_senior_mode', seniorMode ? '1' : '0');
    syncSeniorUi();
    if (typeof showToast === 'function') {
      showToast(
        seniorMode
          ? 'เปิดโหมดผู้สูงอายุแล้ว (ตัวโต + ปุ่มใหญ่ + อ่านข้อความให้ฟังอัตโนมัติ) 👵'
          : 'กลับสู่โหมดปกติแล้วครับ'
      );
    }
  }

  document.getElementById('landingSeniorBtn')?.addEventListener('click', () => toggleSeniorMode());
  document.getElementById('seniorModeBtn')?.addEventListener('click', () => toggleSeniorMode());
  document.getElementById('seniorExitBtn')?.addEventListener('click', () => toggleSeniorMode(false));

  document.getElementById('seniorCallBtn')?.addEventListener('click', () => {
    document.getElementById('startCallBtn')?.click();
  });

  document.getElementById('seniorAutoReadBtn')?.addEventListener('click', () => {
    autoReadAloud = !autoReadAloud;
    localStorage.setItem('kt_senior_autoread', autoReadAloud ? '1' : '0');
    if (!autoReadAloud && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    syncSeniorUi();
    if (typeof showToast === 'function') {
      showToast(autoReadAloud ? 'เปิดอ่านข้อความอัตโนมัติแล้วครับ 🔊' : 'ปิดการอ่านอัตโนมัติแล้ว');
    }
  });

  // Giant "แตะเพื่อพูด" — listens in Thai and automatically sends the message so seniors don't have to hunt for tiny buttons!
  let seniorRec = null;
  let seniorListening = false;
  const seniorSpeakBtn = document.getElementById('seniorSpeakBtn');

  seniorSpeakBtn?.addEventListener('click', () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      document.getElementById('startCallBtn')?.click();
      return;
    }
    if (seniorListening && seniorRec) {
      try { seniorRec.stop(); } catch {}
      return;
    }
    try {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      seniorRec = new SR();
      seniorRec.lang = 'th-TH';
      seniorRec.interimResults = false;
      seniorRec.maxAlternatives = 1;
      seniorRec.onstart = () => {
        seniorListening = true;
        seniorSpeakBtn.classList.add('recording');
        seniorSpeakBtn.textContent = '🔴 กำลังฟัง... พูดได้เลย';
      };
      seniorRec.onresult = (ev) => {
        const spoken = ev.results?.[0]?.[0]?.transcript?.trim() || '';
        const input = document.getElementById('messageInput');
        const form = document.getElementById('messageForm');
        if (spoken && input && form) {
          input.value = spoken;
          form.dispatchEvent(new Event('submit', { cancelable: true }));
        }
      };
      seniorRec.onerror = () => {
        if (typeof showToast === 'function') showToast('ไม่ได้ยินเสียงครับ ลองแตะพูดใหม่อีกครั้งนะ');
      };
      seniorRec.onend = () => {
        seniorListening = false;
        seniorSpeakBtn.classList.remove('recording');
        seniorSpeakBtn.textContent = '🎙️ แตะเพื่อพูด';
      };
      seniorRec.start();
    } catch {
      seniorListening = false;
      seniorSpeakBtn.classList.remove('recording');
      seniorSpeakBtn.textContent = '🎙️ แตะเพื่อพูด';
    }
  });

  syncSeniorUi();

  if (window.KidTeungV8) {
    window.KidTeungV8.onAssistantReply = function (text) {
      if (!seniorMode || !autoReadAloud || !text) return;
      if (typeof callActive !== 'undefined' && callActive) return;
      if (typeof window.ktSpeakMessage === 'function') {
        window.ktSpeakMessage(text, null);
      }
    };
  }
})();


// ================= v8.4 1-TAP SIGN IN WITH GOOGLE =================
(function () {
  let gsiInitialized = false;

  async function handleGoogleCredential(response) {
    const credential = response?.credential;
    if (!credential) return;
    const errEl = document.getElementById('authError');
    errEl?.classList.add('hidden');
    try {
      const starterTemplate = localStorage.getItem('kt_preferred_tpl') || 'grandma';
      const data = await api('/api/auth/google', {
        method: 'POST',
        body: JSON.stringify({ credential, starterTemplate }),
      });
      localStorage.removeItem('kt_preferred_tpl');
      if (typeof closeModal === 'function') closeModal('authModal');
      if (typeof enterApp === 'function') await enterApp(data.user);
      if (typeof showToast === 'function') {
        showToast(data.isNewUser ? 'สร้างบัญชีด้วย Google เรียบร้อย ยินดีต้อนรับครับ 🤍' : 'เข้าสู่ระบบด้วย Google เรียบร้อยครับ');
      }
    } catch (err) {
      if (errEl) {
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
      }
    }
  }

  function tryInitGoogleSignIn() {
    if (gsiInitialized) return;
    const clientId = typeof appConfig !== 'undefined' ? appConfig?.googleClientId : '';
    const wrap = document.getElementById('googleSignInWrap');
    const btnHost = document.getElementById('googleSignInBtn');
    if (!clientId || !wrap || !btnHost || !window.google?.accounts?.id) return;

    gsiInitialized = true;
    wrap.classList.remove('hidden');
    window.google.accounts.id.initialize({
      client_id: clientId,
      callback: handleGoogleCredential,
    });
    window.google.accounts.id.renderButton(btnHost, {
      theme: 'outline',
      size: 'large',
      text: 'continue_with',
      shape: 'pill',
      width: 300,
      locale: 'th',
    });
  }

  // Poll briefly after page load while async Google GSI script & /api/config finish loading
  let tries = 0;
  const gsiTimer = setInterval(() => {
    tries += 1;
    tryInitGoogleSignIn();
    if (gsiInitialized || tries >= 25) clearInterval(gsiTimer);
  }, 400);
})();

// =====================================================================
// v8.5 — REAL MESSENGER-STYLE PHONE PUSH NOTIFICATIONS & FLOATING BANNER
// =====================================================================
(() => {
  let bannerTimer = null;
  let pushSubscribedOnce = false;

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; i += 1) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  }

  function showMessengerBanner({ personaId, name, text, avatar } = {}) {
    let el = document.getElementById('messengerNotifBanner');
    if (!el) {
      el = document.createElement('div');
      el.id = 'messengerNotifBanner';
      el.className = 'messenger-notif-banner hidden';
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');
      document.body.appendChild(el);
    }

    const initial = String(name || 'ค').trim().charAt(0) || 'ค';
    const avatarHtml = avatar
      ? `<img src="${avatar}" alt="" />`
      : `<span>${initial}</span>`;

    el.innerHTML = `
      <div class="mnb-avatar">
        ${avatarHtml}
        <span class="mnb-dot"></span>
      </div>
      <div class="mnb-body">
        <div class="mnb-top">
          <strong class="mnb-name"></strong>
          <span class="mnb-time">เมื่อสักครู่</span>
        </div>
        <div class="mnb-text"></div>
      </div>
      <button type="button" class="mnb-close" aria-label="ปิด">✕</button>
    `;
    el.querySelector('.mnb-name').textContent = name || 'คิดถึง';
    el.querySelector('.mnb-text').textContent = String(text || 'ส่งข้อความถึงคุณ').slice(0, 120);

    el.onclick = (e) => {
      if (e.target.closest('.mnb-close')) {
        el.classList.remove('show');
        setTimeout(() => el.classList.add('hidden'), 260);
        return;
      }
      el.classList.remove('show');
      setTimeout(() => el.classList.add('hidden'), 220);
      if (personaId && typeof selectPersona === 'function') {
        selectPersona(Number(personaId));
      }
    };

    try {
      if (navigator.vibrate) navigator.vibrate([45, 30, 45]);
    } catch {}

    el.classList.remove('hidden');
    requestAnimationFrame(() => el.classList.add('show'));

    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => el.classList.add('hidden'), 280);
    }, 5500);
  }
  window.showMessengerBanner = showMessengerBanner;

  async function subscribeToWebPush({ quiet = false } = {}) {
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        if (!quiet && typeof showToast === 'function') {
          showToast('อุปกรณ์นี้รองรับแจ้งเตือนในแอป (บน iPhone ให้กด "เพิ่มไปยังหน้าจอโฮม" ก่อนเปิดแจ้งเตือน)');
        }
        return false;
      }
      if (!('Notification' in window) || Notification.permission !== 'granted') return false;

      const reg = await navigator.serviceWorker.ready;
      const keyData = await api('/api/push/vapid-public-key');
      if (!keyData?.publicKey) return false;

      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
        });
      }
      await api('/api/push/subscribe', {
        method: 'POST',
        body: JSON.stringify({ subscription: sub.toJSON() }),
      });
      pushSubscribedOnce = true;
      return true;
    } catch (err) {
      if (!quiet && typeof showToast === 'function') {
        showToast('เปิดแจ้งเตือนในแอปแล้ว (Push พื้นหลัง: ' + (err.message || 'ไม่รองรับ') + ')');
      }
      return false;
    }
  }
  window.subscribeToWebPush = subscribeToWebPush;

  // Listen for Service Worker notification clicks -> jump straight to that character's chat
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data?.type === 'OPEN_PERSONA_CHAT' && event.data.personaId) {
        if (typeof selectPersona === 'function') {
          selectPersona(Number(event.data.personaId));
        }
      }
    });
  }

  // Inject "🔔 ทดสอบแจ้งเตือน" button next to #enableNotifBtn in Profile Settings
  function injectTestPushButton() {
    const enableBtn = document.getElementById('enableNotifBtn');
    if (!enableBtn || document.getElementById('testPhonePushBtn')) return;
    const testBtn = document.createElement('button');
    testBtn.type = 'button';
    testBtn.id = 'testPhonePushBtn';
    testBtn.className = 'btn-secondary btn-sm';
    testBtn.style.marginLeft = '6px';
    testBtn.textContent = '🔔 ทดสอบเด้งแจ้งเตือน';
    testBtn.addEventListener('click', async () => {
      if ('Notification' in window && Notification.permission === 'default') {
        const perm = await Notification.requestPermission();
        if (perm === 'granted') {
          await subscribeToWebPush({ quiet: true });
        }
      } else if ('Notification' in window && Notification.permission === 'granted') {
        await subscribeToWebPush({ quiet: true });
      }
      try {
        const activeId = typeof activePersonaId !== 'undefined' ? activePersonaId : null;
        const res = await api('/api/push/test', {
          method: 'POST',
          body: JSON.stringify({ personaId: activeId }),
        });
        const p = typeof personas !== 'undefined' ? personas.find((x) => x.id === res.personaId) : null;
        if (typeof playChime === 'function') playChime('receive');
        showMessengerBanner({
          personaId: res.personaId,
          name: res.title || 'คิดถึง',
          text: res.body || 'ทดสอบแจ้งเตือนเหมือน Messenger 🥰',
          avatar: p?.avatar_data || '',
        });
        if (res.sent > 0 && typeof showToast === 'function') {
          showToast('ส่งแจ้งเตือนเข้ามือถือแล้วครับ! (ลองล็อกหน้าจอไว้จะเด้งขึ้นเหมือน Messenger เลย)');
        }
      } catch (err) {
        if (typeof showToast === 'function') showToast(err.message || 'ทดสอบไม่สำเร็จ');
      }
    });
    enableBtn.insertAdjacentElement('afterend', testBtn);
  }

  // Auto-subscribe silently after user logs in if permission is already granted,
  // and handle ?persona=<id> deep-link from clicking a phone notification
  let bootChecks = 0;
  const pushBootTimer = setInterval(() => {
    bootChecks += 1;
    injectTestPushButton();
    const loggedIn = typeof currentUser !== 'undefined' && currentUser && currentUser.id;
    if (loggedIn) {
      if (!pushSubscribedOnce && 'Notification' in window && Notification.permission === 'granted') {
        subscribeToWebPush({ quiet: true });
      }
      const params = new URLSearchParams(window.location.search);
      const targetPersona = Number(params.get('persona') || 0);
      if (targetPersona && typeof selectPersona === 'function' && typeof personas !== 'undefined' && personas.length) {
        if (personas.some((p) => Number(p.id) === targetPersona)) {
          selectPersona(targetPersona);
          window.history.replaceState({}, '', '/');
        }
      }
      clearInterval(pushBootTimer);
    } else if (bootChecks >= 30) {
      clearInterval(pushBootTimer);
    }
  }, 600);
})();
