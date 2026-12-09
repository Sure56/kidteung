// ================= STATE =================
let appConfig = null;
let currentUser = null;
let personas = [];
let activePersonaId = null;
let currentMessages = [];
let authMode = 'login';
let isSending = false;
let pendingAvatarData = '';
let pendingChatPhotoData = '';
let pendingVoiceName = '';
let pendingVoiceData = '';
let eventSource = null;
const unreadCounts = new Map(); // personaId -> count

// Voice note recording state (v2.0)
let mediaRecorder = null;
let recordedChunks = [];
let recordingTimer = null;
let recordingSec = 0;
let recordingCanceled = false;

// Voice call state (strictly separate from text chat!)
let callActive = false;
let callTimerInterval = null;
let callSeconds = 0;
let speechRecognition = null;
let currentCallAudio = null;
let callSessionHistory = [];

// Local preferences before login
let localTheme = localStorage.getItem('kt_theme') || 'light';
let localLargeText = localStorage.getItem('kt_large_text') === '1';
let localWallpaper = localStorage.getItem('kt_wallpaper') || 'warm';
let soundEnabled = localStorage.getItem('kt_sound') !== '0';
let soundStyle = localStorage.getItem('kt_sound_style') || 'messenger';
let customSoundData = localStorage.getItem('kt_custom_sound') || '';

// Incoming call & ringtone state (v3.0)
let incomingCallData = null;
let ringtoneTimer = null;

// Minimal SVG icons
const ICON_MOON = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;
const ICON_SUN = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>`;
const ICON_BELL = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>`;
const ICON_BELL_OFF = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M13.73 21a2 2 0 0 1-3.46 0"/><path d="M18.63 13A17.89 17.89 0 0 1 18 8"/><path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14"/><path d="M18 8a6 6 0 0 0-9.33-5"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`;

// ================= DOM =================
const landingView = document.getElementById('landingView');
const appView = document.getElementById('appView');
const sidebar = document.getElementById('sidebar');
const contactListEl = document.getElementById('contactList');
const chatFeedEl = document.getElementById('chatFeed');
const emptyChatState = document.getElementById('emptyChatState');
const typingIndicator = document.getElementById('typingIndicator');
const typingAvatar = document.getElementById('typingAvatar');
const activeAvatar = document.getElementById('activeAvatar');
const activePersonaName = document.getElementById('activePersonaName');
const activePersonaSub = document.getElementById('activePersonaSub');
const messageForm = document.getElementById('messageForm');
const messageInput = document.getElementById('messageInput');
const sendMsgBtn = document.getElementById('sendMsgBtn');
const demoModeBadge = document.getElementById('demoModeBadge');
const searchBar = document.getElementById('searchBar');
const searchInput = document.getElementById('searchInput');
const toastEl = document.getElementById('toast');

// ================= HELPERS =================
const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));
const randBetween = (min, max) => Math.floor(min + Math.random() * (max - min));

/**
 * Computes realistic human typing time based on Thai/Latin message length.
 * Humans typically type ~18-24 chars/sec on phone, capped so long replies never feel frozen.
 */
function calcHumanTypingMs(text) {
  const len = String(text || '').trim().length;
  const base = 1500 + len * 52 + randBetween(-300, 450);
  return Math.max(1800, Math.min(6200, base));
}

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toastEl.classList.add('hidden'), 3200);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function parseDate(isoStr) {
  if (!isoStr) return new Date();
  const d = new Date(isoStr.includes('T') ? isoStr : isoStr.replace(' ', 'T') + 'Z');
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

function formatTime(isoStr) {
  return parseDate(isoStr).toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDateLabel(isoStr) {
  const d = parseDate(isoStr);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return 'วันนี้';
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'เมื่อวาน';
  return d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
}

function openDataImageSafely(dataUrl, caption = 'รูปภาพในแชท') {
  if (!dataUrl) return;
  if (typeof window.ktOpenLightbox === 'function') {
    window.ktOpenLightbox(dataUrl, caption);
    return;
  }
  fetch(dataUrl)
    .then((r) => r.blob())
    .then((blob) => {
      const objUrl = URL.createObjectURL(blob);
      window.open(objUrl, '_blank', 'noopener,noreferrer');
      setTimeout(() => URL.revokeObjectURL(objUrl), 60_000);
    })
    .catch(() => {});
}

function renderAvatar(el, persona) {
  if (!el) return;
  el.textContent = '';
  if (persona && persona.avatar_data && /^data:image\//i.test(persona.avatar_data)) {
    const img = document.createElement('img');
    img.src = persona.avatar_data;
    img.alt = persona.name || 'avatar';
    el.appendChild(img);
  } else {
    el.textContent = persona?.name ? persona.name.trim().slice(0, 2) : 'ค';
  }
}

// Authentic LINE / Messenger style synthesized notification sounds (Q50)
let sharedAudioCtx = null;
function getAudioCtx() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
  if (sharedAudioCtx.state === 'suspended') sharedAudioCtx.resume().catch(() => {});
  return sharedAudioCtx;
}

function playTone(ctx, { freq, endFreq, start, duration, type = 'sine', volume = 0.08 }) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (endFreq) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, start + duration);
  }
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

function playChime(type = 'receive', styleOverride = null) {
  if (!soundEnabled && !styleOverride) return;
  try {
    const style = styleOverride || soundStyle;
    if (type === 'send') {
      if (window.KidTeungAudio) return window.KidTeungAudio.playSend();
      return;
    }
    if (style === 'custom' && customSoundData) {
      const a = new Audio(customSoundData);
      a.volume = 0.9;
      a.play().catch(() => {});
      return;
    }
    if (window.KidTeungAudio) {
      if (style === 'messenger') return window.KidTeungAudio.playMessengerReceive();
      return window.KidTeungAudio.playLineReceive();
    }
  } catch {
    // Ignore browser autoplay restrictions
  }
}

function applyAppearance() {
  const theme = currentUser ? currentUser.theme : localTheme;
  const large = currentUser ? currentUser.largeText : localLargeText;
  const wallpaper = currentUser ? currentUser.wallpaper || 'warm' : localWallpaper;
  soundEnabled = currentUser ? currentUser.soundEnabled : soundEnabled;

  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.setAttribute('data-large-text', large ? 'true' : 'false');
  document.documentElement.setAttribute('data-wallpaper', wallpaper);

  const landingThemeBtn = document.getElementById('landingThemeBtn');
  if (landingThemeBtn) {
    landingThemeBtn.innerHTML = `${theme === 'dark' ? ICON_SUN : ICON_MOON}<span>${
      theme === 'dark' ? 'โหมดสว่าง' : 'โหมดมืด'
    }</span>`;
  }
  const themeToggleBtn = document.getElementById('themeToggleBtn');
  if (themeToggleBtn) themeToggleBtn.innerHTML = theme === 'dark' ? ICON_SUN : ICON_MOON;

  const soundToggleBtn = document.getElementById('soundToggleBtn');
  if (soundToggleBtn) soundToggleBtn.innerHTML = soundEnabled ? ICON_BELL : ICON_BELL_OFF;
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && currentUser && !url.startsWith('/api/auth/')) {
      document.querySelectorAll('.modal-overlay:not(#pinLockOverlay)').forEach((m) => m.classList.add('hidden'));
      enterLanding();
      openAuthModal('login');
    }
    throw new Error(data.error || `เกิดข้อผิดพลาด (${res.status})`);
  }
  return data;
}

function resizeImageFile(file, maxSize = 360) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => reject(new Error('อ่านไฟล์รูปไม่สำเร็จ'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('โหลดไฟล์ไม่สำเร็จ'));
    reader.readAsDataURL(file);
  });
}

// ================= LANDING INTERACTIVE DEMO =================
function initLandingDemo() {
  const demoMessages = document.getElementById('demoMessages');
  let demoBusy = false;

  document.querySelectorAll('.demo-chip').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (demoBusy) return;
      demoBusy = true;
      const kind = btn.dataset.demo;
      const nowTime = formatTime(new Date().toISOString());

      const outGroup = document.createElement('div');
      outGroup.className = 'msg-group outgoing';
      if (kind === 'vent') {
        outGroup.innerHTML = `
          <div class="msg-stack">
            <div class="msg-line">
              <div class="time-col">
                <span class="read-mark hidden">อ่านแล้ว</span>
                <span class="time-stamp">${nowTime}</span>
              </div>
              <div class="bubble">วันนี้ท้อมากเลยยาย รู้สึกไม่มีใครเข้าใจเลย</div>
            </div>
          </div>`;
        playChime('send');
      } else {
        outGroup.innerHTML = `
          <div class="msg-stack">
            <div class="msg-line">
              <span class="time-stamp">${nowTime}</span>
              <div class="bubble unsent">คุณยกเลิกข้อความแล้ว</div>
            </div>
          </div>`;
      }
      demoMessages.appendChild(outGroup);
      demoMessages.scrollTop = demoMessages.scrollHeight;

      // 1. Realistic delay before "อ่านแล้ว"
      await sleep(randBetween(750, 1150));
      const readEl = outGroup.querySelector('.read-mark');
      if (readEl) readEl.classList.remove('hidden');

      // 2. Pause briefly, then show typing indicator
      await sleep(randBetween(500, 800));
      const typingGroup = document.createElement('div');
      typingGroup.className = 'msg-group incoming';
      typingGroup.innerHTML = `
        <div class="avatar-circle xs">ยาย</div>
        <div class="typing-bubble">
          <span class="dot"></span><span class="dot"></span><span class="dot"></span>
        </div>`;
      demoMessages.appendChild(typingGroup);
      demoMessages.scrollTop = demoMessages.scrollHeight;

      const replyText =
        kind === 'vent'
          ? 'มานั่งข้างๆ ยายก่อนนะลูก ไม่ต้องฝืนเก่งทุกวันก็ได้ ยายเข้าใจหนูเสมอนะ อยากร้องไห้ก็ร้องออกมาได้เลย ยายอยู่ตรงนี้'
          : 'อ้าว ลบอะไรอ่ะลูก พิมพ์อะไรไว้บอกยายได้นะ ไม่ต้องเกรงใจยายหรอก';

      // 3. Natural human typing duration
      await sleep(Math.min(3400, calcHumanTypingMs(replyText)));
      typingGroup.remove();

      const inGroup = document.createElement('div');
      inGroup.className = 'msg-group incoming';
      inGroup.innerHTML = `
        <div class="avatar-circle xs">ยาย</div>
        <div class="msg-stack">
          <div class="msg-line">
            <div class="bubble">${escapeHtml(replyText)}</div>
            <span class="time-stamp">${formatTime(new Date().toISOString())}</span>
          </div>
        </div>`;
      demoMessages.appendChild(inGroup);
      demoMessages.scrollTop = demoMessages.scrollHeight;
      playChime('receive');
      demoBusy = false;
    });
  });

  document.getElementById('tryDemoScrollBtn').addEventListener('click', () => {
    document.getElementById('demoSection').scrollIntoView({ behavior: 'smooth' });
  });
}

// ================= MODALS =================
function openModal(id) {
  document.getElementById(id).classList.remove('hidden');
}
function closeModal(id) {
  document.getElementById(id)?.classList.add('hidden');
  if (id === 'healingModal') {
    window.KidTeungV5?.stopBreathing?.();
  }
}
document.querySelectorAll('.close-modal').forEach((btn) => {
  btn.addEventListener('click', () => closeModal(btn.dataset.close));
});

function openAuthModal(mode = 'login') {
  authMode = mode;
  document.getElementById('tabLogin').classList.toggle('active', mode === 'login');
  document.getElementById('tabRegister').classList.toggle('active', mode === 'register');
  document.getElementById('authTitle').textContent = mode === 'login' ? 'เข้าสู่ระบบ' : 'สมัครสมาชิกฟรี';
  document.getElementById('authSubmitBtn').textContent = mode === 'login' ? 'เข้าสู่ระบบ' : 'สร้างบัญชีฟรี';
  document.getElementById('nicknameFieldWrap').classList.toggle('hidden', mode === 'login');
  document.getElementById('recoverySetupWrap')?.classList.toggle('hidden', mode === 'login');
  document.getElementById('forgotPasswordBtn')?.classList.toggle('hidden', mode !== 'login');
  document.getElementById('authError').classList.add('hidden');
  openModal('authModal');
  document.getElementById('authUsername').focus();
}

async function loadDonateQr(amount = 0) {
  const qrSection = document.getElementById('donateQrSection');
  const qrImg = document.getElementById('donateQrImg');
  const qrCaption = document.getElementById('donateQrCaption');
  try {
    const data = await api(`/api/donate/qr?amount=${encodeURIComponent(amount)}`);
    if (data.configured && data.dataUrl) {
      qrImg.src = data.dataUrl;
      qrCaption.textContent =
        amount > 0
          ? `ยอด ${amount} บาท • สแกนผ่านแอปธนาคารทุกแห่ง (PromptPay)`
          : 'ระบุยอดเองได้ • สแกนผ่านแอปธนาคารทุกแห่ง (PromptPay)';
      qrSection.classList.remove('hidden');
    } else {
      qrSection.classList.add('hidden');
    }
  } catch {
    qrSection.classList.add('hidden');
  }
}

function openDonateModal() {
  if (appConfig?.donate) {
    const nameWrap = document.getElementById('donateNameWrap');
    if (appConfig.donate.name) {
      document.getElementById('donateName').textContent = appConfig.donate.name;
      nameWrap?.classList.remove('hidden');
    } else {
      nameWrap?.classList.add('hidden');
    }
    document.getElementById('donateNote').textContent = appConfig.donate.note;
    if (appConfig.donate.promptpay) {
      document.getElementById('donatePromptPay').textContent = appConfig.donate.promptpay;
      document.getElementById('donatePromptPayWrap').classList.remove('hidden');
      const amtInput = document.getElementById('donateAmountInput');
      if (amtInput) amtInput.value = '';
      loadDonateQr(0);
    } else {
      document.getElementById('donatePromptPayWrap').classList.add('hidden');
      document.getElementById('donateQrSection').classList.add('hidden');
    }
    if (appConfig.donate.link) {
      const link = appConfig.donate.link;
      document.getElementById('donateLink').href = link;
      document.getElementById('donateLinkWrap').classList.remove('hidden');
      const embedWrap = document.getElementById('donateEmbedWrap');
      const embedFrame = document.getElementById('donateEmbedFrame');
      // Embed Ko-fi directly inside the website modal!
      const kofiMatch = link.match(/^https?:\/\/(?:www\.)?ko-fi\.com\/([a-zA-Z0-9_-]+)/i);
      if (kofiMatch && embedWrap && embedFrame) {
        embedFrame.src = `https://ko-fi.com/${kofiMatch[1]}/?hidefeed=true&widget=true&embed=true`;
        embedWrap.classList.remove('hidden');
      } else {
        embedWrap?.classList.add('hidden');
      }
    } else {
      document.getElementById('donateLinkWrap').classList.add('hidden');
      document.getElementById('donateEmbedWrap')?.classList.add('hidden');
    }
  }
  openModal('donateModal');
}

// ================= RENDERING APP =================
function updateDemoBadge() {
  const ready = Boolean(appConfig?.freeCloudReady || appConfig?.hasServerApiKey || currentUser?.hasPersonalApiKey);
  demoModeBadge.classList.toggle('hidden', ready);
}

function getActivePersona() {
  return personas.find((p) => p.id === activePersonaId) || null;
}

function getDailyRoutineStatus(persona) {
  const h = new Date().getHours();
  if (h >= 5 && h < 11) return 'กำลังจิบชาร้อนตอนเช้า';
  if (h >= 11 && h < 14) return 'เพิ่งกินข้าวเที่ยงเสร็จ';
  if (h >= 14 && h < 17) return 'นั่งพักรับลมตอนบ่าย';
  if (h >= 17 && h < 20) return 'กำลังพักผ่อนช่วงเย็น';
  if (h >= 20 && h < 23) return 'นั่งฟังเพลงเบาๆ รอคุณทัก';
  return 'ยังไม่นอน นั่งเป็นเพื่อนคุณ';
}

function setHeaderStatus(isTyping = false) {
  const p = getActivePersona();
  if (!p) {
    activePersonaSub.innerHTML = `<span class="status-dot"></span> พร้อมรับฟังเสมอ`;
    return;
  }
  if (isTyping) {
    activePersonaSub.innerHTML = `<span class="status-dot"></span> กำลังพิมพ์...`;
  } else {
    activePersonaSub.innerHTML = `<span class="status-dot"></span> ${escapeHtml(p.relationship)} • ${getDailyRoutineStatus(p)}`;
  }
}

function renderContacts() {
  contactListEl.innerHTML = '';
  if (!personas.length) {
    contactListEl.innerHTML = `<div style="padding:20px;text-align:center;color:var(--muted);font-size:13px;">ยังไม่มีรายชื่อ กด “เพิ่มคนใหม่” ด้านบนได้เลยครับ</div>`;
    return;
  }

  for (const p of personas) {
    const el = document.createElement('div');
    el.className = `contact-item${p.id === activePersonaId ? ' active' : ''}`;
    const avatarHtml = p.avatar_data
      ? `<img src="${p.avatar_data}" alt="${escapeHtml(p.name)}" />`
      : escapeHtml(p.name.trim().slice(0, 2));

    const unread = unreadCounts.get(p.id) || 0;
    const timeLabel = p.lastMessageAt ? formatTime(p.lastMessageAt) : '';
    el.innerHTML = `
      <div class="avatar-circle">${avatarHtml}</div>
      <div class="contact-meta">
        <div class="contact-name-row">
          <span class="contact-name">${escapeHtml(p.name)}</span>
          <span class="contact-time">${escapeHtml(timeLabel)}</span>
        </div>
        <div class="contact-preview-row">
          <div class="contact-preview">${escapeHtml(p.lastMessagePreview || 'เริ่มคุยกันได้เลย')}</div>
          ${unread > 0 ? `<span class="unread-badge">${unread}</span>` : ''}
        </div>
      </div>
    `;
    el.addEventListener('click', () => selectPersona(p.id));
    contactListEl.appendChild(el);
  }
}

function renderChatHeader() {
  const p = getActivePersona();
  if (!p) {
    activePersonaName.textContent = 'เลือกห้องแชท';
    renderAvatar(activeAvatar, null);
    setHeaderStatus(false);
    return;
  }
  activePersonaName.textContent = p.name;
  renderAvatar(activeAvatar, p);
  renderAvatar(typingAvatar, p);
  setHeaderStatus(false);
}

function renderMessages(opts = {}) {
  const p = getActivePersona();
  chatFeedEl.innerHTML = '';

  if (!p || !currentMessages.length) {
    chatFeedEl.appendChild(emptyChatState);
    emptyChatState.classList.remove('hidden');
    return;
  }

  if (hasMoreMessages) {
    const moreWrap = document.createElement('div');
    moreWrap.style.cssText = 'text-align:center;margin-bottom:8px;';
    const moreBtn = document.createElement('button');
    moreBtn.type = 'button';
    moreBtn.className = 'btn-subtle';
    moreBtn.id = 'loadOlderBtn';
    moreBtn.style.cssText = 'font-size:12.5px;padding:6px 14px;border:1px solid var(--border);';
    moreBtn.textContent = 'โหลดข้อความเก่ากว่า';
    moreBtn.addEventListener('click', loadOlderMessages);
    moreWrap.appendChild(moreBtn);
    chatFeedEl.appendChild(moreWrap);
  }

  let lastDateLabel = '';
  let prevRole = '';

  for (const m of currentMessages) {
    const dateLabel = formatDateLabel(m.createdAt);
    if (dateLabel !== lastDateLabel) {
      const pill = document.createElement('div');
      pill.className = 'date-pill';
      pill.textContent = dateLabel;
      chatFeedEl.appendChild(pill);
      lastDateLabel = dateLabel;
      prevRole = '';
    }

    const isUser = m.role === 'user';
    const isGrouped = prevRole === m.role;
    prevRole = m.role;
    const group = document.createElement('div');
    group.className = `msg-group ${isUser ? 'outgoing' : 'incoming'}${isGrouped ? ' grouped' : ''}`;
    group.dataset.msgId = String(m.id);

    if (!isUser) {
      const av = document.createElement('div');
      av.className = 'avatar-circle xs';
      renderAvatar(av, p);
      group.appendChild(av);
    }

    const stack = document.createElement('div');
    stack.className = 'msg-stack';

    const line = document.createElement('div');
    line.className = 'msg-line';

    const bubble = document.createElement('div');
    const isPhotoOnly = !m.isUnsent && Boolean(m.imageData) && !m.content && !m.audioData;
    bubble.className = `bubble${m.isUnsent ? ' unsent' : ''}${isPhotoOnly ? ' photo-only' : ''}`;
    if (m.isUnsent) {
      bubble.textContent = isUser
        ? 'คุณยกเลิกข้อความแล้ว'
        : `${p.name} ยกเลิกข้อความแล้ว`;
    } else {
      if (m.imageData) {
        const img = document.createElement('img');
        img.src = m.imageData;
        img.alt = 'รูปภาพในแชท';
        img.className = 'bubble-photo';
        img.addEventListener('click', () => openDataImageSafely(m.imageData));
        bubble.appendChild(img);
      }
      if (m.audioData) {
        const audio = document.createElement('audio');
        audio.controls = true;
        audio.src = m.audioData;
        audio.className = 'bubble-audio';
        bubble.appendChild(audio);
      }
      if (m.content) {
        const txt = document.createElement('div');
        txt.textContent = m.content;
        bubble.appendChild(txt);
      }
    }

    if (m.hearted && !m.isUnsent) {
      bubble.classList.add('bubble-wrap-rel');
      const hp = document.createElement('span');
      hp.className = 'heart-pill';
      hp.textContent = '❤️';
      bubble.appendChild(hp);
    }

    if (isUser) {
      const timeCol = document.createElement('div');
      timeCol.className = 'time-col';
      if (!m.isUnsent) {
        const readMark = document.createElement('span');
        readMark.className = `read-mark${m._unread ? ' hidden' : ''}`;
        readMark.textContent = 'อ่านแล้ว';
        timeCol.appendChild(readMark);
      }
      const ts = document.createElement('span');
      ts.className = 'time-stamp';
      ts.textContent = formatTime(m.createdAt);
      timeCol.appendChild(ts);

      line.appendChild(timeCol);
      line.appendChild(bubble);
    } else {
      const ts = document.createElement('span');
      ts.className = 'time-stamp';
      ts.textContent = formatTime(m.createdAt);
      line.appendChild(bubble);
      line.appendChild(ts);
    }

    stack.appendChild(line);

    // Authentic LINE/Messenger actions: Heart ❤️, Star ⭐, Unsend, Report
    if (isUser && !m.isUnsent && m.id > 0) {
      const actions = document.createElement('div');
      actions.className = 'msg-actions';
      const unsendBtn = document.createElement('button');
      unsendBtn.type = 'button';
      unsendBtn.className = 'unsend-btn';
      unsendBtn.textContent = 'ยกเลิกข้อความ';
      unsendBtn.addEventListener('click', () => handleUnsendMessage(m.id));
      actions.appendChild(unsendBtn);
      stack.appendChild(actions);
    } else if (!isUser && !m.isUnsent && m.id > 0) {
      const actions = document.createElement('div');
      actions.className = 'msg-actions';

      const heartBtn = document.createElement('button');
      heartBtn.type = 'button';
      heartBtn.className = 'unsend-btn';
      heartBtn.textContent = m.hearted ? '❤️ ถูกใจแล้ว' : '🤍 ถูกใจ';
      heartBtn.addEventListener('click', async () => {
        const res = await api(`/api/personas/${activePersonaId}/messages/${m.id}/react`, {
          method: 'POST',
          body: JSON.stringify({ hearted: !m.hearted }),
        }).catch(() => null);
        if (res) {
          m.hearted = res.hearted;
          renderMessages();
        }
      });
      actions.appendChild(heartBtn);

      const starBtn = document.createElement('button');
      starBtn.type = 'button';
      starBtn.className = 'unsend-btn';
      starBtn.textContent = m.starred ? '⭐ ติดดาวแล้ว' : '☆ ติดดาว';
      starBtn.addEventListener('click', async () => {
        const res = await api(`/api/personas/${activePersonaId}/messages/${m.id}/react`, {
          method: 'POST',
          body: JSON.stringify({ starred: !m.starred }),
        }).catch(() => null);
        if (res) {
          m.starred = res.starred;
          renderMessages();
          showToast(res.starred ? 'เก็บไว้ใน “ข้อความติดดาว” แล้วครับ' : 'เอาออกจากข้อความติดดาวแล้ว');
        }
      });
      actions.appendChild(starBtn);

      if (m.content) {
        const speakBtn = document.createElement('button');
        speakBtn.type = 'button';
        speakBtn.className = 'unsend-btn';
        speakBtn.textContent = '🔊 ฟัง';
        speakBtn.addEventListener('click', () => window.ktSpeakMessage?.(m.content, speakBtn));
        actions.appendChild(speakBtn);
      }

      const reportBtn = document.createElement('button');
      reportBtn.type = 'button';
      reportBtn.className = 'unsend-btn';
      reportBtn.textContent = 'รายงาน';
      reportBtn.addEventListener('click', () => handleReportMessage(m.id));
      actions.appendChild(reportBtn);
      stack.appendChild(actions);
    }

    group.appendChild(stack);
    chatFeedEl.appendChild(group);
  }

  if (opts.keepScrollOffset) {
    chatFeedEl.scrollTop = Math.max(0, chatFeedEl.scrollHeight - opts.keepScrollOffset);
  } else {
    chatFeedEl.scrollTop = chatFeedEl.scrollHeight;
  }
}

async function loadPersonas(keepSelection = true) {
  const data = await api('/api/personas');
  personas = data.personas || [];
  if (!keepSelection || !personas.some((p) => p.id === activePersonaId)) {
    activePersonaId = personas[0]?.id || null;
  }
  renderContacts();
  renderChatHeader();
  if (activePersonaId) {
    await loadMessages(activePersonaId);
  } else {
    currentMessages = [];
    renderMessages();
  }
}

let loadMessagesSeq = 0;
let hasMoreMessages = false;

async function selectPersona(personaId) {
  activePersonaId = personaId;
  hasMoreMessages = false;
  unreadCounts.delete(personaId);
  typingIndicator.classList.add('hidden');
  searchBar.classList.add('hidden');
  searchInput.value = '';
  renderContacts();
  renderChatHeader();
  sidebar.classList.add('mobile-hidden');
  await loadMessages(personaId);
  messageInput.focus();
}

async function loadMessages(personaId, query = '') {
  const seq = ++loadMessagesSeq;
  emptyChatState.classList.add('hidden');
  if (!query && !currentMessages.length) {
    chatFeedEl.innerHTML =
      '<div class="chat-skeleton"><div class="skel-bar left"></div><div class="skel-bar right"></div><div class="skel-bar left"></div></div>';
  }
  const qs = query ? `?q=${encodeURIComponent(query)}` : '?limit=60';
  const data = await api(`/api/personas/${personaId}/messages${qs}`);
  if (seq !== loadMessagesSeq || activePersonaId !== personaId) return;
  currentMessages = data.messages || [];
  hasMoreMessages = Boolean(data.hasMore) && !query;
  renderMessages();
}

async function loadOlderMessages() {
  if (!activePersonaId || !hasMoreMessages || !currentMessages.length) return;
  const oldestId = currentMessages[0].id;
  const prevHeight = chatFeedEl.scrollHeight;
  const data = await api(`/api/personas/${activePersonaId}/messages?limit=60&before=${oldestId}`);
  const older = data.messages || [];
  hasMoreMessages = Boolean(data.hasMore);
  if (older.length) {
    const existingIds = new Set(currentMessages.map((m) => m.id));
    const uniqueOlder = older.filter((m) => !existingIds.has(m.id));
    currentMessages = [...uniqueOlder, ...currentMessages];
    renderMessages({ keepScrollOffset: prevHeight });
  } else {
    renderMessages({ keepScrollOffset: prevHeight });
  }
}

// ================= CHAT ACTIONS WITH REALISTIC HUMAN TIMING =================
async function handleSendMessage(e) {
  e.preventDefault();
  const text = messageInput.value.trim();
  const attachedImage = pendingChatPhotoData;
  if ((!text && !attachedImage) || !activePersonaId || isSending) return;

  const targetPersonaId = activePersonaId;
  isSending = true;
  sendMsgBtn.disabled = true;
  messageInput.value = '';
  messageInput.style.height = 'auto';
  pendingChatPhotoData = '';
  document.getElementById('composerImagePreview')?.classList.add('hidden');
  const photoInput = document.getElementById('chatPhotoInput');
  if (photoInput) photoInput.value = '';

  // 1. Show outgoing message immediately (initially UNREAD, like real LINE)
  const tempMsg = {
    id: -Date.now(),
    personaId: targetPersonaId,
    role: 'user',
    content: text,
    imageData: attachedImage,
    isUnsent: false,
    _unread: true,
    createdAt: new Date().toISOString(),
  };
  currentMessages.push(tempMsg);
  renderMessages();
  playChime('send');

  // Fire API call immediately in parallel while simulating natural human read + typing cadence
  const apiPromise = api(`/api/personas/${targetPersonaId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ content: text, imageData: attachedImage }),
  }).then(
    (data) => ({ ok: true, data }),
    (err) => ({ ok: false, err })
  );

  try {
    // 2. Natural delay before person opens/reads the message (0.75s - 1.35s)
    await sleep(randBetween(750, 1350));
    tempMsg._unread = false;
    const tempEl = chatFeedEl.querySelector(`[data-msg-id="${tempMsg.id}"] .read-mark`);
    if (tempEl) tempEl.classList.remove('hidden');

    // 3. Natural thinking pause before starting to type (0.5s - 0.95s)
    await sleep(randBetween(500, 950));
    const typingStartedAt = Date.now();
    if (activePersonaId === targetPersonaId) {
      typingIndicator.classList.remove('hidden');
      setHeaderStatus(true);
      chatFeedEl.scrollTop = chatFeedEl.scrollHeight;
    }

    // 4. Wait for API reply, then deliver 1–3 human bubbles sequentially (v2.0)
    const result = await apiPromise;
    if (!result.ok) throw result.err;
    window.KidTeungV8?.onMessageSent?.();

    const replyList =
      Array.isArray(result.data.assistantMessages) && result.data.assistantMessages.length
        ? result.data.assistantMessages
        : [result.data.assistantMessage].filter(Boolean);

    if (activePersonaId === targetPersonaId) {
      currentMessages = currentMessages.filter((m) => m.id !== tempMsg.id);
      if (result.data.userMessage && !currentMessages.some((m) => m.id === result.data.userMessage.id)) {
        currentMessages.push(result.data.userMessage);
      }
    }

    for (let i = 0; i < replyList.length; i++) {
      const replyMsg = replyList[i];
      const desiredTypingMs =
        i === 0
          ? calcHumanTypingMs(replyMsg.content)
          : Math.min(2600, Math.max(950, 700 + (replyMsg.content || '').length * 38));

      if (i > 0 && activePersonaId === targetPersonaId) {
        typingIndicator.classList.remove('hidden');
        setHeaderStatus(true);
        chatFeedEl.scrollTop = chatFeedEl.scrollHeight;
      }

      const elapsed = i === 0 ? Date.now() - typingStartedAt : 0;
      if (elapsed < desiredTypingMs) {
        await sleep(desiredTypingMs - elapsed);
      }

      if (activePersonaId === targetPersonaId) {
        typingIndicator.classList.add('hidden');
        if (!currentMessages.some((m) => m.id === replyMsg.id)) {
          currentMessages.push(replyMsg);
        }
        renderMessages();
        playChime('receive');
        if (i === replyList.length - 1) {
          const combined = replyList.map((r) => r.content).filter(Boolean).join(' ');
          window.KidTeungV8?.onAssistantReply?.(combined);
        }
      }
    }

    const lastBubble = replyList[replyList.length - 1];
    const p = personas.find((item) => item.id === targetPersonaId);
    if (p && lastBubble) {
      p.lastMessagePreview = (lastBubble.content || '').slice(0, 50);
      renderContacts();
    }
  } catch (err) {
    showToast(err.message);
    if (activePersonaId === targetPersonaId) {
      await loadMessages(targetPersonaId);
    }
  } finally {
    typingIndicator.classList.add('hidden');
    setHeaderStatus(false);
    isSending = false;
    sendMsgBtn.disabled = false;
    messageInput.focus();
  }
}

async function handleUnsendMessage(msgId) {
  if (!activePersonaId || isSending) return;
  const targetPersonaId = activePersonaId;
  isSending = true;

  // Mark unsent locally immediately
  const target = currentMessages.find((m) => m.id === msgId);
  if (target) {
    target.isUnsent = true;
    target.content = '';
    renderMessages();
  }

  const apiPromise = api(`/api/personas/${targetPersonaId}/messages/${msgId}/unsend`, {
    method: 'POST',
  }).then(
    (data) => ({ ok: true, data }),
    (err) => ({ ok: false, err })
  );

  try {
    // Brief human pause noticing the unsent message (0.9s - 1.4s)
    await sleep(randBetween(900, 1400));
    const typingStartedAt = Date.now();
    if (activePersonaId === targetPersonaId) {
      typingIndicator.classList.remove('hidden');
      setHeaderStatus(true);
      chatFeedEl.scrollTop = chatFeedEl.scrollHeight;
    }

    const result = await apiPromise;
    if (!result.ok) throw result.err;
    window.KidTeungV8?.onMessageSent?.();

    if (result.data.reactionMessage) {
      const desiredTypingMs = calcHumanTypingMs(result.data.reactionMessage.content);
      const alreadyTypedMs = Date.now() - typingStartedAt;
      if (alreadyTypedMs < desiredTypingMs) {
        await sleep(desiredTypingMs - alreadyTypedMs);
      }

      if (activePersonaId === targetPersonaId) {
        if (!currentMessages.some((m) => m.id === result.data.reactionMessage.id)) {
          currentMessages.push(result.data.reactionMessage);
        }
        renderMessages();
        playChime('receive');
      }
      const p = personas.find((item) => item.id === targetPersonaId);
      if (p) {
        p.lastMessagePreview = result.data.reactionMessage.content.slice(0, 50);
        renderContacts();
      }
    }
  } catch (err) {
    showToast(err.message);
    if (activePersonaId === targetPersonaId) {
      await loadMessages(targetPersonaId);
    }
  } finally {
    typingIndicator.classList.add('hidden');
    setHeaderStatus(false);
    isSending = false;
  }
}

// ================= PERSONA BUILDER =================
function openPersonaModal(persona = null) {
  const isEdit = Boolean(persona);
  document.getElementById('personaModalTitle').textContent = isEdit
    ? `แก้ไขข้อมูลของ ${persona.name}`
    : 'สร้างคนที่คุณคิดถึง';
  document.getElementById('personaIdInput').value = isEdit ? persona.id : '';
  document.getElementById('personaName').value = persona?.name || '';
  document.getElementById('personaRelationship').value = persona?.relationship || '';
  document.getElementById('personaSelfPronoun').value = persona?.self_pronoun || '';
  document.getElementById('personaUserPronoun').value =
    persona?.user_pronoun || currentUser?.nickname || '';
  document.getElementById('personaEnding').value = persona?.ending_particle || '';
  document.getElementById('personaTone').value = persona?.tone || 'อบอุ่น อ่อนโยน เป็นกันเอง';
  document.getElementById('personaEmoji').value = persona?.emoji_level || 'พอดีๆ';
  document.getElementById('personaLength').value =
    persona?.reply_length || 'สั้นกระชับเหมือนแชทจริง';
  document.getElementById('personaNotes').value = persona?.personality_notes || '';
  document.getElementById('personaMemories').value = persona?.memories || '';
  const styleEl = document.getElementById('personaStyleSamples');
  if (styleEl) styleEl.value = persona?.style_samples || '';
  const datesEl = document.getElementById('personaImportantDates');
  if (datesEl) datesEl.value = persona?.important_dates || '';
  document.getElementById('personaProactive').checked =
    persona ? Boolean(persona.proactive_enabled) : true;
  document.getElementById('personaProactiveFreq').value =
    persona?.proactive_frequency || 'natural';
  document.getElementById('proactiveFreqWrap').classList.toggle(
    'hidden',
    !document.getElementById('personaProactive').checked
  );
  document.getElementById('personaProactivePhoto').checked = Boolean(
    persona?.proactive_photo_enabled
  );
  document.getElementById('testPhotoWrap')?.classList.toggle('hidden', !isEdit);
  const callCheck = document.getElementById('personaProactiveCall');
  if (callCheck) {
    callCheck.checked = Boolean(persona?.proactive_call_enabled);
    document.getElementById('testIncomingCallWrap')?.classList.toggle('hidden', !isEdit);
  }

  document.getElementById('personaVoicePreset').value = persona?.voice_preset || 'Kore';
  document.getElementById('personaVoiceConsent').checked = Boolean(persona?.voice_consent);
  pendingVoiceName = persona?.voice_sample_name || '';
  pendingVoiceData = persona?.voice_sample_data || '';
  document.getElementById('voiceSampleLabel').textContent = pendingVoiceName
    ? `อัปโหลดแล้ว: ${pendingVoiceName}`
    : 'ยังไม่ได้อัปโหลดไฟล์เสียง';

  pendingAvatarData = persona?.avatar_data || '';
  const avFile = document.getElementById('personaAvatarFile');
  if (avFile) avFile.value = '';
  const vFile = document.getElementById('personaVoiceFile');
  if (vFile) vFile.value = '';
  renderAvatar(document.getElementById('personaAvatarPreview'), {
    name: persona?.name || 'ค',
    avatar_data: pendingAvatarData,
  });

  const analysisText = persona?.avatar_analysis || '';
  document.getElementById('personaAvatarAnalysis').value = analysisText;
  document.getElementById('photoAnalysisBox').classList.toggle('hidden', !analysisText);

  document.getElementById('deletePersonaBtn').classList.toggle('hidden', !isEdit);
  openModal('personaModal');
}

// ================= PROFILE & PREFERENCES =================
async function toggleTheme() {
  const next = (currentUser ? currentUser.theme : localTheme) === 'dark' ? 'light' : 'dark';
  localTheme = next;
  localStorage.setItem('kt_theme', next);
  if (currentUser) {
    currentUser.theme = next;
    applyAppearance();
    await api('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ theme: next }),
    }).catch(() => {});
  } else {
    applyAppearance();
  }
}

async function toggleLargeText() {
  const next = !(currentUser ? currentUser.largeText : localLargeText);
  localLargeText = next;
  localStorage.setItem('kt_large_text', next ? '1' : '0');
  if (currentUser) {
    currentUser.largeText = next;
    applyAppearance();
    await api('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ largeText: next }),
    }).catch(() => {});
  } else {
    applyAppearance();
  }
  showToast(next ? 'เปิดโหมดตัวอักษรใหญ่แล้วครับ' : 'กลับสู่ขนาดตัวอักษรปกติ');
}

async function toggleSound() {
  const next = !soundEnabled;
  soundEnabled = next;
  localStorage.setItem('kt_sound', next ? '1' : '0');
  if (currentUser) {
    currentUser.soundEnabled = next;
    applyAppearance();
    await api('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ soundEnabled: next }),
    }).catch(() => {});
  } else {
    applyAppearance();
  }
  showToast(next ? 'เปิดเสียงแจ้งเตือนแล้ว' : 'ปิดเสียงแจ้งเตือนแล้ว');
}

function openProfileModal() {
  if (!currentUser) return;
  document.getElementById('profNickname').value = currentUser.nickname || '';
  document.getElementById('profBirthday').value = currentUser.birthday || '';
  document.getElementById('profInterests').value = currentUser.interests || '';
  document.getElementById('profBio').value = currentUser.bio || '';
  document.getElementById('profApiKey').value = '';
  const soundSelect = document.getElementById('profSoundStyle');
  if (soundSelect) soundSelect.value = soundStyle;

  const activeWp = currentUser.wallpaper || localWallpaper || 'warm';
  document.querySelectorAll('#wallpaperPicker .wp-chip').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.wp === activeWp);
  });

  const engineSel = document.getElementById('profAiEngine');
  if (engineSel) engineSel.value = currentUser.aiEngine || 'gemini';
  document.getElementById('profOllamaUrl').value = currentUser.ollamaUrl || 'http://localhost:11434';
  document.getElementById('profOllamaModel').value = currentUser.ollamaModel || 'llama3.2';
  document.getElementById('ollamaConfigWrap').classList.toggle('hidden', (currentUser.aiEngine || 'gemini') !== 'ollama');

  const notifBtn = document.getElementById('enableNotifBtn');
  const notifStatus = document.getElementById('notifStatusText');
  if ('Notification' in window) {
    if (Notification.permission === 'granted') {
      notifStatus.textContent = 'เปิดแจ้งเตือนเด้งบนหน้าจอเรียบร้อยแล้ว';
      notifBtn.textContent = 'เปิดอยู่แล้ว';
    } else if (Notification.permission === 'denied') {
      notifStatus.textContent = 'เบราว์เซอร์บล็อกแจ้งเตือนอยู่ (เปิดได้ที่ไอคอนรูปกุญแจข้าง URL)';
      notifBtn.textContent = 'ถูกบล็อก';
    } else {
      notifStatus.textContent = 'แจ้งเตือนเด้งบนหน้าจอเมื่อ AI ทักมา';
      notifBtn.textContent = 'เปิดแจ้งเตือนหน้าจอ';
    }
  } else {
    notifStatus.textContent = 'เบราว์เซอร์นี้ไม่รองรับแจ้งเตือนหน้าจอ';
    notifBtn.classList.add('hidden');
  }

  document.getElementById('ageGateWrap').classList.toggle('hidden', Boolean(currentUser.ageVerified18));
  document.getElementById('allow18Wrap').classList.toggle('hidden', !currentUser.ageVerified18);
  document.getElementById('profAllow18').checked = Boolean(currentUser.allow18Plus);

  document.getElementById('apiKeyStatusText').textContent = currentUser.hasPersonalApiKey
    ? 'บันทึกคีย์ส่วนตัวแบบเข้ารหัสไว้แล้ว (พิมพ์ใหม่เพื่อเปลี่ยน)'
    : 'ทุกคนใช้งานฟรีเต็มระบบเท่ากันโดยไม่ต้องตั้งค่าคีย์ใดๆ ครับ';
  openModal('profileModal');
}

// ================= VOICE NOTE (AUDIO IN CHAT) & MEMORY BOOK (v2.0) =================
async function sendVoiceNotePayload(audioDataUrl) {
  if (!activePersonaId || isSending) return;
  const targetPersonaId = activePersonaId;
  isSending = true;
  sendMsgBtn.disabled = true;

  const tempMsg = {
    id: -Date.now(),
    personaId: targetPersonaId,
    role: 'user',
    content: '',
    audioData: audioDataUrl,
    isUnsent: false,
    _unread: true,
    createdAt: new Date().toISOString(),
  };
  currentMessages.push(tempMsg);
  renderMessages();
  playChime('send');

  const apiPromise = api(`/api/personas/${targetPersonaId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ content: '', audioData: audioDataUrl }),
  }).then(
    (data) => ({ ok: true, data }),
    (err) => ({ ok: false, err })
  );

  try {
    await sleep(randBetween(800, 1300));
    tempMsg._unread = false;
    const tempEl = chatFeedEl.querySelector(`[data-msg-id="${tempMsg.id}"] .read-mark`);
    if (tempEl) tempEl.classList.remove('hidden');

    await sleep(randBetween(500, 900));
    const typingStartedAt = Date.now();
    if (activePersonaId === targetPersonaId) {
      typingIndicator.classList.remove('hidden');
      setHeaderStatus(true);
      chatFeedEl.scrollTop = chatFeedEl.scrollHeight;
    }

    const result = await apiPromise;
    if (!result.ok) throw result.err;
    window.KidTeungV8?.onMessageSent?.();

    const replyList =
      Array.isArray(result.data.assistantMessages) && result.data.assistantMessages.length
        ? result.data.assistantMessages
        : [result.data.assistantMessage].filter(Boolean);

    if (activePersonaId === targetPersonaId) {
      currentMessages = currentMessages.filter((m) => m.id !== tempMsg.id);
      if (result.data.userMessage && !currentMessages.some((m) => m.id === result.data.userMessage.id)) {
        currentMessages.push(result.data.userMessage);
      }
    }

    for (let i = 0; i < replyList.length; i++) {
      const replyMsg = replyList[i];
      const desiredMs = i === 0 ? calcHumanTypingMs(replyMsg.content) : 1300;
      const elapsed = i === 0 ? Date.now() - typingStartedAt : 0;
      if (i > 0 && activePersonaId === targetPersonaId) {
        typingIndicator.classList.remove('hidden');
        setHeaderStatus(true);
      }
      if (elapsed < desiredMs) await sleep(desiredMs - elapsed);
      if (activePersonaId === targetPersonaId) {
        typingIndicator.classList.add('hidden');
        if (!currentMessages.some((m) => m.id === replyMsg.id)) currentMessages.push(replyMsg);
        renderMessages();
        playChime('receive');
        if (i === replyList.length - 1) {
          const combined = replyList.map((r) => r.content).filter(Boolean).join(' ');
          window.KidTeungV8?.onAssistantReply?.(combined);
        }
      }
    }
    const lastB = replyList[replyList.length - 1];
    const p = personas.find((item) => item.id === targetPersonaId);
    if (p && lastB) {
      p.lastMessagePreview = (lastB.content || '').slice(0, 50);
      renderContacts();
    }
  } catch (err) {
    showToast(err.message);
    if (activePersonaId === targetPersonaId) await loadMessages(targetPersonaId);
  } finally {
    typingIndicator.classList.add('hidden');
    setHeaderStatus(false);
    isSending = false;
    sendMsgBtn.disabled = false;
  }
}

async function toggleVoiceNoteRecording() {
  const btn = document.getElementById('voiceNoteBtn');
  const bar = document.getElementById('recordingBar');
  const timerTxt = document.getElementById('recordingTimerText');

  if (mediaRecorder && mediaRecorder.state === 'recording') {
    recordingCanceled = false;
    mediaRecorder.stop();
    return;
  }

  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    return showToast('เบราว์เซอร์นี้ไม่รองรับการอัดข้อความเสียงครับ');
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recordedChunks = [];
    recordingSec = 0;
    recordingCanceled = false;
    const candidateMimes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/aac'];
    const mimeType = candidateMimes.find((m) => MediaRecorder.isTypeSupported(m)) || '';
    mediaRecorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

    mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) recordedChunks.push(e.data);
    };
    mediaRecorder.onstop = () => {
      clearInterval(recordingTimer);
      stream.getTracks().forEach((t) => t.stop());
      btn.classList.remove('recording');
      bar.classList.add('hidden');

      if (recordingCanceled || !recordedChunks.length) return;
      const blob = new Blob(recordedChunks, { type: mediaRecorder.mimeType || mimeType || 'audio/mp4' });
      if (blob.size > 1.8 * 1024 * 1024) {
        return showToast('ข้อความเสียงยาวเกินไป ลองอัดให้สั้นลงนิดนึงนะครับ');
      }
      const reader = new FileReader();
      reader.onload = () => sendVoiceNotePayload(String(reader.result || ''));
      reader.readAsDataURL(blob);
    };

    mediaRecorder.start();
    btn.classList.add('recording');
    bar.classList.remove('hidden');
    timerTxt.textContent = 'กำลังอัดข้อความเสียง 0:00 — แตะปุ่มไมค์อีกครั้งเพื่อส่ง';
    recordingTimer = setInterval(() => {
      recordingSec += 1;
      const m = Math.floor(recordingSec / 60);
      const s = String(recordingSec % 60).padStart(2, '0');
      timerTxt.textContent = `กำลังอัดข้อความเสียง ${m}:${s} — แตะปุ่มไมค์อีกครั้งเพื่อส่ง`;
      if (recordingSec >= 45 && mediaRecorder?.state === 'recording') mediaRecorder.stop();
    }, 1000);
  } catch {
    showToast('กรุณาอนุญาตการใช้ไมโครโฟนก่อนอัดเสียงนะครับ');
  }
}

async function openMemoryModal() {
  const p = getActivePersona();
  if (!p) return showToast('กรุณาเลือกห้องแชทก่อนครับ');
  document.getElementById('memoryModalTitle').textContent = `สมุดความทรงจำของ ${p.name}`;
  openModal('memoryModal');
  await refreshMemoryList();
}

async function refreshMemoryList() {
  if (!activePersonaId) return;
  const listEl = document.getElementById('memoryList');
  listEl.innerHTML = `<div class="help-text">กำลังโหลด...</div>`;
  try {
    const data = await api(`/api/personas/${activePersonaId}/memories`);
    const memories = data.memories || [];
    if (!memories.length) {
      listEl.innerHTML = `<div class="help-text" style="padding:10px 0;">ยังไม่มีความจำที่บันทึกไว้ — ลองคุยเล่าเรื่องของคุณ หรือพิมพ์เพิ่มด้านบนได้เลยครับ</div>`;
      return;
    }
    listEl.innerHTML = '';
    for (const mem of memories) {
      const row = document.createElement('div');
      row.className = 'memory-item';
      row.innerHTML = `<span>${escapeHtml(mem.fact)}</span><button type="button" class="unsend-btn">ลบ</button>`;
      row.querySelector('button').addEventListener('click', async () => {
        await api(`/api/personas/${activePersonaId}/memories/${mem.id}`, { method: 'DELETE' });
        await refreshMemoryList();
      });
      listEl.appendChild(row);
    }
  } catch (err) {
    listEl.innerHTML = `<div class="form-error">${escapeHtml(err.message)}</div>`;
  }
}

// ================= DESKTOP & MOBILE NOTIFICATIONS, REPORT & VOICE CALL =================
function showDesktopNotification(title, body, icon, personaId = null) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  if (document.visibilityState === 'visible' && document.hasFocus()) return;
  const cleanBody = String(body || '').slice(0, 140);
  const opts = {
    body: cleanBody,
    icon: icon && icon.startsWith('http') ? icon : '/icon-192.png',
    badge: '/icon-192.png',
    tag: `kidteung-msg-${personaId || 'general'}`,
    renotify: true,
    vibrate: [100, 50, 100],
    data: { url: personaId ? `/?persona=${personaId}` : '/', personaId },
  };
  try {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then((reg) => reg.showNotification(title || 'คิดถึง', opts))
        .catch(() => {
          try {
            const n = new Notification(title || 'คิดถึง', { body: cleanBody, icon: '/icon-192.png' });
            n.onclick = () => { window.focus(); n.close(); };
          } catch {}
        });
      return;
    }
    const n = new Notification(title || 'คิดถึง', { body: cleanBody, icon: '/icon-192.png' });
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {}
}

async function handleReportMessage(msgId) {
  const reason = prompt('กรุณาระบุสาเหตุที่ต้องการรายงานข้อความนี้ (เช่น คำพูดไม่เหมาะสม):');
  if (!reason || !reason.trim()) return;
  try {
    await api('/api/reports', {
      method: 'POST',
      body: JSON.stringify({ personaId: activePersonaId, messageId: msgId, reason: reason.trim() }),
    });
    showToast('ส่งรายงานเรียบร้อย ขอบคุณที่ช่วยดูแลพื้นที่ปลอดภัยครับ');
  } catch (err) {
    showToast(err.message);
  }
}

function updateCallTimer() {
  callSeconds += 1;
  const mm = String(Math.floor(callSeconds / 60)).padStart(2, '0');
  const ss = String(callSeconds % 60).padStart(2, '0');
  document.getElementById('callTimer').textContent = `${mm}:${ss}`;
}

// ================= RINGTONE, BULLETPROOF CALL AUDIO & INCOMING CALLS (v3.0) =================
function unlockCallAudio() {
  try {
    getAudioCtx();
    const player = document.getElementById('callAudioPlayer');
    if (player && !player.dataset.unlocked) {
      player.src = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
      player.play().then(() => {
        player.pause();
        player.dataset.unlocked = '1';
      }).catch(() => {});
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
    }
  } catch {}
}

function playRingtoneOnce() {
  if (!soundEnabled) return;
  try {
    if (window.KidTeungAudio) {
      window.KidTeungAudio.playMessengerRingtone();
    }
  } catch {}
}

function startRingtone() {
  stopRingtone();
  playRingtoneOnce();
  ringtoneTimer = setInterval(playRingtoneOnce, 2500);
}

function stopRingtone() {
  if (ringtoneTimer) {
    clearInterval(ringtoneTimer);
    ringtoneTimer = null;
  }
}

let resolvePendingCallAudio = null;

function showIncomingCall(payload) {
  if (callActive || incomingCallData || !payload) return;
  const pinLocked = !document.getElementById('pinLockOverlay')?.classList.contains('hidden');
  if (pinLocked) return;
  window.KidTeungV5?.stopAmbientSound?.();
  incomingCallData = payload;
  document.getElementById('incomingCallName').textContent = payload.personaName || 'คนที่คิดถึง';
  document.getElementById('incomingCallRel').textContent = `${payload.relationship || 'คนสำคัญ'} • กำลังโทรหาคุณ...`;
  renderAvatar(document.getElementById('incomingCallAvatar'), {
    name: payload.personaName,
    avatar_data: payload.avatarData,
  });
  const incScreen = document.querySelector('#incomingCallModal .call-screen');
  if (incScreen) {
    incScreen.style.setProperty(
      '--call-bg-img',
      payload.avatarData ? `url("${payload.avatarData}")` : 'none'
    );
  }
  openModal('incomingCallModal');
  startRingtone();
  showDesktopNotification(
    `${payload.personaName || 'คิดถึง'} กำลังโทรหาคุณ`,
    'แตะเพื่อรับสายพูดคุยด้วยเสียง',
    payload.avatarData
  );
}

function declineIncomingCall() {
  stopRingtone();
  incomingCallData = null;
  closeModal('incomingCallModal');
}

async function acceptIncomingCall() {
  if (!incomingCallData) return;
  const target = incomingCallData;
  stopRingtone();
  unlockCallAudio();
  closeModal('incomingCallModal');
  incomingCallData = null;

  if (target.personaId && target.personaId !== activePersonaId) {
    await selectPersona(target.personaId);
  }
  startVoiceCall({ isIncoming: true });

  const statusEl = document.getElementById('callStatusText');
  const transcriptEl = document.getElementById('callTranscript');
  statusEl.textContent = 'เชื่อมต่อสายแล้ว กำลังพูด...';

  try {
    const res = await api(`/api/personas/${target.personaId}/call-greeting`, { method: 'POST' });
    if (!callActive) return;
    const greetText = res.reply || res.assistantMessage?.content || '';
    if (greetText) {
      callSessionHistory.push({ role: 'assistant', content: greetText });
      transcriptEl.textContent = `${target.personaName}: "${greetText}"`;
      await playCallAudio(res.audioDataUrl, greetText);
      const handsFree = document.getElementById('callHandsFreeToggle')?.checked;
      if (handsFree && callActive && (window.SpeechRecognition || window.webkitSpeechRecognition)) {
        await sleep(600);
        if (callActive && !speechRecognition) toggleCallMic();
      }
    }
  } catch (err) {
    if (callActive) statusEl.textContent = `รับสายแล้ว กดปุ่มไมค์พูดได้เลยครับ`;
  }
}

async function playCallAudio(audioDataUrl, fallbackText) {
  const ring = document.getElementById('callAvatarRing');
  const wave = document.getElementById('callWave');
  const statusEl = document.getElementById('callStatusText');
  ring.classList.add('active');
  wave?.classList.remove('hidden');
  statusEl.textContent = audioDataUrl ? 'กำลังพูด (เสียง Gemini TTS)...' : 'กำลังพูด...';

  let playedRealAudio = false;
  if (resolvePendingCallAudio) {
    resolvePendingCallAudio();
    resolvePendingCallAudio = null;
  }
  if (audioDataUrl && callActive) {
    try {
      const player = document.getElementById('callAudioPlayer');
      if (player) {
        player.pause();
        player.src = audioDataUrl;
        player.volume = 1;
        await new Promise((resolve, reject) => {
          resolvePendingCallAudio = resolve;
          player.onended = () => {
            resolvePendingCallAudio = null;
            playedRealAudio = true;
            resolve();
          };
          player.onerror = (e) => {
            resolvePendingCallAudio = null;
            reject(e);
          };
          const playPromise = player.play();
          if (playPromise) {
            playPromise.catch((e) => {
              resolvePendingCallAudio = null;
              reject(e);
            });
          }
        });
      }
    } catch {
      playedRealAudio = false;
    }
  }

  // Bulletproof Natural Browser TTS fallback (picks warmest Enhanced/Natural Thai voice on iOS/Android/Windows)
  if (!playedRealAudio && 'speechSynthesis' in window && callActive && fallbackText) {
    await new Promise((resolve) => {
      try {
        window.speechSynthesis.cancel();
        window.speechSynthesis.resume();
        const u = new SpeechSynthesisUtterance(fallbackText);
        u.lang = 'th-TH';
        const activeP = getActivePersona();
        const preset = activeP?.voice_preset || 'Kore';
        const isMale = ['Puck', 'Charon', 'Fenrir'].includes(preset);
        const isElder = /ยาย|ตา|ย่า|ปู่/.test(`${activeP?.name || ''} ${activeP?.relationship || ''}`);
        u.rate = isElder ? 0.9 : 0.98;
        u.pitch = isMale ? 0.92 : preset === 'Aoede' ? 1.08 : 1.0;
        u.volume = 1;
        const voices = window.speechSynthesis.getVoices() || [];
        const thVoices = voices.filter((v) => /th/i.test(v.lang));
        let chosen = null;
        if (thVoices.length) {
          const scoreVoice = (v) => {
            const n = `${v.name} ${v.voiceURI}`.toLowerCase();
            let s = 0;
            if (/natural|neural|enhanced|premium|google/.test(n)) s += 10;
            if (isMale && /niwat|male|pattara|man/.test(n)) s += 8;
            if (!isMale && /premwadee|kanya|narisa|achara|female/.test(n)) s += 8;
            return s;
          };
          chosen = [...thVoices].sort((a, b) => scoreVoice(b) - scoreVoice(a))[0];
        }
        if (chosen) u.voice = chosen;
        u.onend = resolve;
        u.onerror = resolve;
        window.speechSynthesis.speak(u);
      } catch {
        resolve();
      }
    });
  }

  ring.classList.remove('active');
  wave?.classList.add('hidden');
  if (callActive) statusEl.textContent = 'กดปุ่มไมค์เพื่อพูดต่อได้เลยครับ';
}

function startVoiceCall({ isIncoming = false } = {}) {
  const p = getActivePersona();
  if (!p) return showToast('กรุณาเลือกห้องแชทก่อนโทรครับ');

  window.KidTeungV5?.stopAmbientSound?.();
  unlockCallAudio();
  callActive = true;
  callSeconds = 0;
  callSessionHistory = [];
  document.getElementById('callTimer').textContent = '00:00';
  document.getElementById('callPersonaName').textContent = p.name;
  renderAvatar(document.getElementById('callAvatar'), p);
  const callScreen = document.querySelector('#voiceCallModal .call-screen');
  if (callScreen) {
    callScreen.style.setProperty(
      '--call-bg-img',
      p.avatar_data ? `url("${p.avatar_data}")` : 'none'
    );
  }
  document.getElementById('callStatusText').textContent = isIncoming
    ? 'กำลังรับสาย...'
    : p.voice_sample_name
      ? `พร้อมคุยด้วยเสียง (${p.voice_sample_name}) • กดปุ่มไมค์เพื่อพูด`
      : 'เชื่อมต่อสายแล้ว • กดปุ่มไมค์เพื่อพูดได้เลยครับ';
  document.getElementById('callTranscript').textContent = '';

  openModal('voiceCallModal');
  window.KidTeungV6?.requestWakeLock?.();
  if (window.KidTeungAudio) window.KidTeungAudio.playCallConnect();
  clearInterval(callTimerInterval);
  callTimerInterval = setInterval(updateCallTimer, 1000);
}

function hangupVoiceCall() {
  const wasActive = callActive;
  callActive = false;
  clearInterval(callTimerInterval);
  if (resolvePendingCallAudio) {
    resolvePendingCallAudio();
    resolvePendingCallAudio = null;
  }
  if (speechRecognition) {
    try { speechRecognition.stop(); } catch {}
    speechRecognition = null;
  }
  const player = document.getElementById('callAudioPlayer');
  if (player) {
    player.pause();
    player.currentTime = 0;
  }
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  document.getElementById('callMicBtn').classList.remove('listening');
  document.getElementById('callMicLabel').textContent = 'กดพูด';
  document.getElementById('callAvatarRing').classList.remove('active');
  document.getElementById('callWave')?.classList.add('hidden');
  if (wasActive && window.KidTeungAudio) window.KidTeungAudio.playCallEnd();
  window.KidTeungV6?.releaseWakeLock?.();
  closeModal('voiceCallModal');
}

async function handleVoiceTurn(spokenText) {
  const p = getActivePersona();
  if (!p || !spokenText || !callActive) return;

  const transcriptEl = document.getElementById('callTranscript');
  const statusEl = document.getElementById('callStatusText');
  transcriptEl.textContent = `คุณ: "${spokenText}"`;
  statusEl.textContent = `${p.name} กำลังตอบ...`;

  try {
    // Ultra-fast single-round-trip voice call endpoint (keeps spoken turns out of text chat!)
    const data = await api(`/api/personas/${p.id}/call-turn`, {
      method: 'POST',
      body: JSON.stringify({ text: spokenText, callHistory: callSessionHistory }),
    });
    if (!callActive) return;

    const reply = data.reply || data.assistantMessage?.content || '';
    callSessionHistory.push({ role: 'user', content: spokenText });
    if (reply) callSessionHistory.push({ role: 'assistant', content: reply });

    transcriptEl.textContent = `${p.name}: "${reply}"`;
    await playCallAudio(data.audioDataUrl, reply);

    // Hands-Free continuous phone call mode (v5.0)
    const handsFree = document.getElementById('callHandsFreeToggle')?.checked;
    if (handsFree && callActive && (window.SpeechRecognition || window.webkitSpeechRecognition)) {
      await sleep(600);
      if (callActive && !speechRecognition) toggleCallMic();
    }
  } catch (err) {
    statusEl.textContent = `เกิดข้อผิดพลาด: ${err.message}`;
  }
}

async function openAlbumModal() {
  const p = getActivePersona();
  if (!p) return showToast('กรุณาเลือกห้องแชทก่อนครับ');
  document.getElementById('albumModalTitle').textContent = `อัลบั้มรูปกับ ${p.name}`;
  const grid = document.getElementById('albumGrid');
  grid.innerHTML = `<div class="help-text">กำลังโหลดรูปภาพ...</div>`;
  openModal('albumModal');
  try {
    const data = await api(`/api/personas/${p.id}/photos`);
    const photos = data.photos || [];
    if (!photos.length) {
      grid.innerHTML = `<div class="help-text">ยังไม่มีรูปภาพในห้องแชทนี้ ลองกดปุ่มรูปภาพด้านล่างเพื่อส่งรูปแรกได้เลยครับ</div>`;
      return;
    }
    grid.innerHTML = '';
    for (const item of photos) {
      const card = document.createElement('div');
      card.className = 'album-card';
      const img = document.createElement('img');
      img.src = item.imageData;
      img.alt = 'รูปภาพ';
      const cap = document.createElement('span');
      cap.textContent = item.caption || formatDateLabel(item.createdAt);
      card.appendChild(img);
      card.appendChild(cap);
      card.addEventListener('click', () => openDataImageSafely(item.imageData));
      grid.appendChild(card);
    }
  } catch (err) {
    grid.innerHTML = `<div class="form-error">${escapeHtml(err.message)}</div>`;
  }
}

function toggleCallMic() {
  unlockCallAudio();
  const micBtn = document.getElementById('callMicBtn');
  const micLabel = document.getElementById('callMicLabel');
  const statusEl = document.getElementById('callStatusText');

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    const manual = prompt('เบราว์เซอร์นี้ไม่รองรับไมค์อัตโนมัติ พิมพ์ข้อความเพื่อให้พูดตอบแทนได้เลยครับ:');
    if (manual && manual.trim()) handleVoiceTurn(manual.trim());
    return;
  }

  if (speechRecognition) {
    try { speechRecognition.stop(); } catch {}
    speechRecognition = null;
    micBtn.classList.remove('listening');
    micLabel.textContent = 'กดพูด';
    return;
  }

  speechRecognition = new SR();
  speechRecognition.lang = 'th-TH';
  speechRecognition.interimResults = false;
  speechRecognition.maxAlternatives = 1;

  micBtn.classList.add('listening');
  micLabel.textContent = 'กำลังฟัง...';
  statusEl.textContent = 'กำลังฟังเสียงของคุณ พูดได้เลยครับ...';

  speechRecognition.onresult = (ev) => {
    const transcript = ev.results?.[0]?.[0]?.transcript || '';
    micBtn.classList.remove('listening');
    micLabel.textContent = 'กดพูด';
    speechRecognition = null;
    if (transcript.trim()) handleVoiceTurn(transcript.trim());
  };
  speechRecognition.onerror = () => {
    micBtn.classList.remove('listening');
    micLabel.textContent = 'กดพูด';
    statusEl.textContent = 'ไม่ได้ยินเสียง ลองกดไมค์พูดใหม่อีกครั้งนะครับ';
    speechRecognition = null;
  };
  speechRecognition.onend = () => {
    micBtn.classList.remove('listening');
    micLabel.textContent = 'กดพูด';
    speechRecognition = null;
  };
  try {
    speechRecognition.start();
  } catch {
    micBtn.classList.remove('listening');
    micLabel.textContent = 'กดพูด';
    statusEl.textContent = 'ไม่สามารถเปิดไมค์ได้ กรุณาอนุญาตการใช้ไมโครโฟน';
    speechRecognition = null;
  }
}

// ================= REAL-TIME PROACTIVE SSE STREAM =================
function disconnectEventStream() {
  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }
}

function connectEventStream() {
  disconnectEventStream();
  eventSource = new EventSource('/api/events');

  eventSource.addEventListener('proactive_typing', (e) => {
    try {
      const data = JSON.parse(e.data);
      if (data.personaId === activePersonaId && !isSending) {
        typingIndicator.classList.remove('hidden');
        setHeaderStatus(true);
        chatFeedEl.scrollTop = chatFeedEl.scrollHeight;
      }
    } catch {}
  });

  eventSource.addEventListener('proactive_typing_stop', (e) => {
    try {
      const data = JSON.parse(e.data);
      if (data.personaId === activePersonaId && !isSending) {
        typingIndicator.classList.add('hidden');
        setHeaderStatus(false);
      }
    } catch {}
  });

  eventSource.addEventListener('proactive_message', (e) => {
    try {
      const data = JSON.parse(e.data);
      const { personaId, personaName, message } = data;
      if (!message) return;

      const p = personas.find((item) => item.id === personaId);
      if (p) {
        p.lastMessagePreview = (message.content || '').slice(0, 50);
      }

      if (personaId === activePersonaId) {
        typingIndicator.classList.add('hidden');
        setHeaderStatus(false);
        if (!currentMessages.some((m) => m.id === message.id)) {
          currentMessages.push(message);
          renderMessages();
        }
        playChime('receive');
        renderContacts();
        showDesktopNotification(personaName || 'คิดถึง', message.content || 'ส่งรูปภาพถึงคุณ', p?.avatar_data, personaId);
      } else {
        unreadCounts.set(personaId, (unreadCounts.get(personaId) || 0) + 1);
        renderContacts();
        playChime('receive');
        if (typeof window.showMessengerBanner === 'function') {
          window.showMessengerBanner({
            personaId,
            name: personaName || 'คนที่คิดถึง',
            text: message.content || '📷 ส่งรูปภาพถึงคุณ',
            avatar: p?.avatar_data || '',
          });
        } else {
          showToast(`${personaName || 'คนที่คิดถึง'} ส่งข้อความถึงคุณ`);
        }
        showDesktopNotification(personaName || 'คิดถึง', message.content || 'ส่งรูปภาพถึงคุณ', p?.avatar_data, personaId);
      }
    } catch {}
  });

  eventSource.addEventListener('incoming_call', (e) => {
    try {
      const data = JSON.parse(e.data);
      showIncomingCall(data);
    } catch {}
  });

  // Real-time multi-tab sync (Q70)
  eventSource.addEventListener('message_sync', (e) => {
    try {
      const data = JSON.parse(e.data);
      if (data.personaId === activePersonaId && !isSending) {
        let added = false;
        for (const msg of data.messages || []) {
          if (!currentMessages.some((m) => m.id === msg.id)) {
            currentMessages.push(msg);
            added = true;
          }
        }
        if (added) renderMessages();
      }
    } catch {}
  });

  eventSource.addEventListener('unsend_sync', (e) => {
    try {
      const data = JSON.parse(e.data);
      if (data.personaId === activePersonaId && !isSending) {
        const target = currentMessages.find((m) => m.id === data.unsentId);
        if (target) {
          target.isUnsent = true;
          target.content = '';
          target.imageData = '';
        }
        if (data.reactionMessage && !currentMessages.some((m) => m.id === data.reactionMessage.id)) {
          currentMessages.push(data.reactionMessage);
        }
        renderMessages();
      }
    } catch {}
  });
}

// ================= VIEW SWITCH =================
async function enterApp(user) {
  currentUser = user;
  landingView.classList.add('hidden');
  appView.classList.remove('hidden');
  applyAppearance();
  updateDemoBadge();
  await loadPersonas(false);
  connectEventStream();
  window.KidTeungV5?.checkPinLock?.();
  window.KidTeungV8?.onAppEntered?.();
}

function enterLanding() {
  disconnectEventStream();
  stopRingtone();
  if (callActive) hangupVoiceCall();
  window.KidTeungV5?.stopAmbientSound?.();
  window.KidTeungV5?.stopBreathing?.();
  window.KidTeungV8?.stopAll?.();
  unreadCounts.clear();
  activePersonaId = null;
  personas = [];
  currentMessages = [];
  currentUser = null;
  appView.classList.add('hidden');
  landingView.classList.remove('hidden');
  applyAppearance();
}

// ================= EVENT BINDINGS =================
function bindEvents() {
  document.getElementById('openLoginBtn').addEventListener('click', () => openAuthModal('login'));
  document.getElementById('openRegisterBtn').addEventListener('click', () => openAuthModal('register'));
  document.getElementById('landingDonateBtn').addEventListener('click', openDonateModal);
  document.getElementById('appDonateBtn').addEventListener('click', openDonateModal);
  document.getElementById('landingThemeBtn').addEventListener('click', toggleTheme);
  document.getElementById('landingLargeBtn').addEventListener('click', toggleLargeText);
  document.getElementById('themeToggleBtn').addEventListener('click', toggleTheme);
  document.getElementById('largeTextToggleBtn').addEventListener('click', toggleLargeText);
  document.getElementById('soundToggleBtn').addEventListener('click', toggleSound);

  document.getElementById('tabLogin').addEventListener('click', () => openAuthModal('login'));
  document.getElementById('tabRegister').addEventListener('click', () => openAuthModal('register'));

  document.getElementById('authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('authError');
    errEl.classList.add('hidden');
    const username = document.getElementById('authUsername').value.trim();
    const password = document.getElementById('authPassword').value;
    const nickname = document.getElementById('authNickname').value.trim();
    const recoveryQuestion = document.getElementById('authRecoveryQ')?.value || '';
    const recoveryAnswer = document.getElementById('authRecoveryA')?.value?.trim() || '';

    if (authMode === 'register') {
      const pdpaOk = document.getElementById('authPdpaCheck')?.checked !== false;
      if (!pdpaOk) {
        errEl.textContent = 'กรุณายอมรับนโยบายความเป็นส่วนตัว (PDPA) ก่อนสมัครสมาชิกครับ';
        errEl.classList.remove('hidden');
        return;
      }
    }

    try {
      const endpoint = authMode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const starterTemplate = localStorage.getItem('kt_preferred_tpl') || 'grandma';
      const bodyPayload =
        authMode === 'login'
          ? { username, password }
          : { username, password, nickname, recoveryQuestion, recoveryAnswer, starterTemplate };
      if (authMode === 'register') localStorage.removeItem('kt_preferred_tpl');
      const data = await api(endpoint, {
        method: 'POST',
        body: JSON.stringify(bodyPayload),
      });
      closeModal('authModal');
      document.getElementById('authForm').reset();
      await enterApp(data.user);
      showToast(authMode === 'login' ? 'ยินดีต้อนรับกลับมาครับ' : 'สร้างบัญชีเรียบร้อย ยินดีต้อนรับครับ');
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    }
  });

  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    enterLanding();
    showToast('ออกจากระบบแล้วครับ');
  });

  messageForm.addEventListener('submit', handleSendMessage);
  messageInput.addEventListener('keydown', (e) => {
    // On desktop Enter sends; on narrow mobile keyboards Enter makes a newline so users never send half-typed text!
    if (e.key === 'Enter' && !e.shiftKey && window.innerWidth > 860) {
      e.preventDefault();
      handleSendMessage(e);
    }
  });
  messageInput.addEventListener('input', () => {
    messageInput.style.height = 'auto';
    messageInput.style.height = Math.min(messageInput.scrollHeight, 140) + 'px';
  });

  document.getElementById('backToContactsBtn').addEventListener('click', () => {
    sidebar.classList.remove('mobile-hidden');
  });

  let searchTimer;
  const closeAndResetSearch = async () => {
    clearTimeout(searchTimer);
    const hadQuery = Boolean(searchInput.value.trim());
    searchBar.classList.add('hidden');
    searchInput.value = '';
    if (activePersonaId && hadQuery) await loadMessages(activePersonaId, '');
  };
  document.getElementById('toggleSearchBtn').addEventListener('click', () => {
    if (searchBar.classList.contains('hidden')) {
      searchBar.classList.remove('hidden');
      searchInput.focus();
    } else {
      closeAndResetSearch();
    }
  });
  document.getElementById('clearSearchBtn').addEventListener('click', async () => {
    clearTimeout(searchTimer);
    searchBar.classList.add('hidden');
    searchInput.value = '';
    if (activePersonaId) await loadMessages(activePersonaId, '');
  });
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      if (activePersonaId && !searchBar.classList.contains('hidden')) {
        loadMessages(activePersonaId, searchInput.value.trim());
      }
    }, 250);
  });
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      clearTimeout(searchTimer);
      if (activePersonaId) loadMessages(activePersonaId, searchInput.value.trim());
    } else if (e.key === 'Escape') {
      closeAndResetSearch();
    }
  });

  document.getElementById('clearChatBtn').addEventListener('click', async () => {
    const p = getActivePersona();
    if (!p) return;
    const ok = await (window.ktConfirm
      ? window.ktConfirm(`ต้องการล้างข้อความทั้งหมดในห้องแชทของ "${p.name}" ใช่ไหมครับ?`, 'ล้างห้องแชท')
      : Promise.resolve(confirm(`ต้องการล้างข้อความทั้งหมดในห้องแชทของ "${p.name}" ใช่ไหมครับ?`)));
    if (!ok) return;
    await api(`/api/personas/${p.id}/messages`, { method: 'DELETE' });
    currentMessages = [];
    renderMessages();
    p.lastMessagePreview = 'เริ่มคุยกันได้เลย';
    renderContacts();
    showToast('ล้างข้อความในห้องนี้แล้ว');
  });

  document.getElementById('addPersonaBtn').addEventListener('click', () => openPersonaModal(null));
  document.getElementById('personaProactive').addEventListener('change', (e) => {
    document.getElementById('proactiveFreqWrap').classList.toggle('hidden', !e.target.checked);
  });
  document.getElementById('editPersonaBtn').addEventListener('click', () => {
    const p = getActivePersona();
    if (p) openPersonaModal(p);
  });

  document.getElementById('personaAvatarFile').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      pendingAvatarData = await resizeImageFile(file, 360);
      renderAvatar(document.getElementById('personaAvatarPreview'), {
        name: document.getElementById('personaName').value || 'ค',
        avatar_data: pendingAvatarData,
      });
      showToast('อัปโหลดรูปเรียบร้อย กด “วิเคราะห์บรรยากาศจากรูป” ได้เลยครับ');
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById('analyzePhotoBtn').addEventListener('click', async () => {
    if (!pendingAvatarData) {
      return showToast('กรุณาเลือกรูปโปรไฟล์ก่อนวิเคราะห์นะครับ');
    }
    const btn = document.getElementById('analyzePhotoBtn');
    btn.disabled = true;
    btn.textContent = 'กำลังวิเคราะห์รูป...';
    try {
      const data = await api('/api/personas/analyze-photo', {
        method: 'POST',
        body: JSON.stringify({
          avatarData: pendingAvatarData,
          name: document.getElementById('personaName').value,
          relationship: document.getElementById('personaRelationship').value,
        }),
      });
      document.getElementById('personaAvatarAnalysis').value = data.analysis || '';
      document.getElementById('photoAnalysisBox').classList.remove('hidden');
      showToast('วิเคราะห์บรรยากาศจากรูปเสร็จแล้วครับ');
    } catch (err) {
      showToast(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = 'วิเคราะห์บรรยากาศจากรูป';
    }
  });

  document.getElementById('personaForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('personaIdInput').value;
    const payload = {
      name: document.getElementById('personaName').value.trim(),
      relationship: document.getElementById('personaRelationship').value.trim() || 'คนที่คิดถึง',
      avatar_data: pendingAvatarData,
      avatar_analysis: document.getElementById('personaAvatarAnalysis').value.trim(),
      self_pronoun: document.getElementById('personaSelfPronoun').value.trim(),
      user_pronoun: document.getElementById('personaUserPronoun').value.trim(),
      ending_particle: document.getElementById('personaEnding').value.trim(),
      tone: document.getElementById('personaTone').value.trim(),
      emoji_level: document.getElementById('personaEmoji').value,
      reply_length: document.getElementById('personaLength').value,
      personality_notes: document.getElementById('personaNotes').value.trim(),
      memories: document.getElementById('personaMemories').value.trim(),
      style_samples: document.getElementById('personaStyleSamples')?.value?.trim() || '',
      important_dates: document.getElementById('personaImportantDates')?.value?.trim() || '',
      proactive_enabled: document.getElementById('personaProactive').checked,
      proactive_frequency: document.getElementById('personaProactiveFreq').value,
      proactive_photo_enabled: document.getElementById('personaProactivePhoto').checked,
      proactive_call_enabled: document.getElementById('personaProactiveCall')?.checked || false,
      voice_preset: document.getElementById('personaVoicePreset').value,
      voice_sample_name: pendingVoiceName,
      voice_sample_data: pendingVoiceData,
      voice_consent: document.getElementById('personaVoiceConsent').checked,
    };

    try {
      if (id) {
        await api(`/api/personas/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        showToast('อัปเดตข้อมูลเรียบร้อยแล้วครับ');
        closeModal('personaModal');
        await loadPersonas(true);
      } else {
        if (window.__ktPendingTemplateWorld) {
          payload.world = window.__ktPendingTemplateWorld;
          window.__ktPendingTemplateWorld = null;
        }
        const res = await api('/api/personas', { method: 'POST', body: JSON.stringify(payload) });
        showToast(`เพิ่ม "${payload.name}" เรียบร้อยแล้วครับ`);
        closeModal('personaModal');
        await loadPersonas(false);
        if (res.persona?.id) await selectPersona(res.persona.id);
      }
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById('deletePersonaBtn').addEventListener('click', async () => {
    const id = document.getElementById('personaIdInput').value;
    if (!id) return;
    const ok = await (window.ktConfirm
      ? window.ktConfirm('ต้องการลบรายชื่อและประวัติแชททั้งหมดของคนนี้ใช่ไหมครับ?', 'ลบรายชื่อ')
      : Promise.resolve(confirm('ต้องการลบรายชื่อและประวัติแชททั้งหมดของคนนี้ใช่ไหมครับ?')));
    if (!ok) return;
    await api(`/api/personas/${id}`, { method: 'DELETE' });
    closeModal('personaModal');
    await loadPersonas(false);
    showToast('ลบรายชื่อเรียบร้อยแล้ว');
  });

  // v2.0 bindings: Custom-amount PromptPay QR, Memory Book, Voice Note, Terms
  let qrDebounce;
  const triggerCustomQr = () => {
    clearTimeout(qrDebounce);
    const raw = document.getElementById('donateAmountInput')?.value?.trim() || '';
    const num = Number(raw);
    if (raw && (!Number.isFinite(num) || num <= 0 || num > 100000)) {
      return showToast('กรุณากรอกจำนวนเงินระหว่าง 1 – 100,000 บาทครับ');
    }
    loadDonateQr(raw ? num : 0);
  };
  document.getElementById('generateDonateQrBtn')?.addEventListener('click', triggerCustomQr);
  document.getElementById('donateAmountInput')?.addEventListener('input', () => {
    clearTimeout(qrDebounce);
    qrDebounce = setTimeout(triggerCustomQr, 500);
  });

  document.getElementById('copyPromptPayBtn')?.addEventListener('click', async () => {
    const num = document.getElementById('donatePromptPay')?.textContent?.trim();
    if (!num) return;
    await navigator.clipboard?.writeText(num).catch(() => {});
    showToast(`คัดลอกเบอร์พร้อมเพย์ ${num} แล้วครับ`);
  });

  document.getElementById('donateThanksBtn')?.addEventListener('click', () => {
    closeModal('donateModal');
    showToast('ขอบคุณมากเลยครับ กำลังใจของคุณมีความหมายกับเรามากๆ 🤍');
  });

  document.getElementById('openTermsLandingBtn')?.addEventListener('click', () => openModal('termsModal'));
  document.getElementById('openMemoryBtn')?.addEventListener('click', openMemoryModal);
  document.getElementById('addMemoryForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('newMemoryInput');
    const fact = input.value.trim();
    if (!fact || !activePersonaId) return;
    await api(`/api/personas/${activePersonaId}/memories`, {
      method: 'POST',
      body: JSON.stringify({ fact }),
    });
    input.value = '';
    await refreshMemoryList();
    showToast('จดจำไว้ในสมุดความทรงจำแล้วครับ');
  });

  document.getElementById('voiceNoteBtn')?.addEventListener('click', toggleVoiceNoteRecording);
  document.getElementById('cancelRecordingBtn')?.addEventListener('click', () => {
    recordingCanceled = true;
    if (mediaRecorder && mediaRecorder.state === 'recording') mediaRecorder.stop();
  });

  // v4.0 Global i18n & Supporter Realism bindings
  if (window.KidTeungI18n) {
    window.KidTeungI18n.applyLanguage(window.KidTeungI18n.detectDefaultLang());
    document.querySelectorAll('.lang-select').forEach((sel) => {
      sel.addEventListener('change', (e) => window.KidTeungI18n.applyLanguage(e.target.value));
    });
  }

  document.getElementById('startTrialBtn')?.addEventListener('click', async () => {
    if (!currentUser) {
      closeModal('donateModal');
      return openAuthModal('register');
    }
    try {
      const data = await api('/api/supporter/start-trial', { method: 'POST' });
      currentUser = data.user;
      closeModal('donateModal');
      showToast('เปิดทดลองโหมดความสมจริงขั้นสูงฟรี 7 วันเรียบร้อยครับ 🤍');
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById('activateSupporterBtn')?.addEventListener('click', async () => {
    if (!currentUser) {
      closeModal('donateModal');
      return openAuthModal('register');
    }
    try {
      const data = await api('/api/supporter/activate', {
        method: 'POST',
        body: JSON.stringify({ note: 'ยืนยันการสนับสนุนผ่านหน้าต่างโดเนท' }),
      });
      currentUser = data.user;
      closeModal('donateModal');
      showToast('ขอบคุณมากครับ! ปลดล็อกโหมดความสมจริงขั้นสูงให้บัญชีของคุณแล้ว 🤍');
    } catch (err) {
      showToast(err.message);
    }
  });

  // v3.0 bindings: Incoming calls, test voice, album, wallpapers, mood chips
  document.getElementById('openAlbumBtn')?.addEventListener('click', openAlbumModal);
  document.getElementById('acceptIncomingBtn')?.addEventListener('click', acceptIncomingCall);
  document.getElementById('declineIncomingBtn')?.addEventListener('click', declineIncomingCall);
  document.getElementById('callTestVoiceBtn')?.addEventListener('click', async () => {
    unlockCallAudio();
    const p = getActivePersona();
    if (!p) return;
    const sample = `สวัสดีครับ ได้ยินเสียงของ${p.name}ชัดเจนไหมครับ`;
    const res = await api(`/api/personas/${p.id}/tts`, {
      method: 'POST',
      body: JSON.stringify({ text: sample }),
    }).catch(() => ({ audioDataUrl: null }));
    await playCallAudio(res.audioDataUrl, sample);
  });

  document.getElementById('testProactivePhotoBtn')?.addEventListener('click', async () => {
    const id = document.getElementById('personaIdInput').value;
    if (!id) return;
    closeModal('personaModal');
    showToast('กำลังถ่ายรูปส่งมาให้ดู รอสักครู่นะครับ...');
    try {
      await api(`/api/personas/${id}/proactive-now`, {
        method: 'POST',
        body: JSON.stringify({ forcePhoto: true }),
      });
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById('testIncomingCallBtn')?.addEventListener('click', async () => {
    const id = document.getElementById('personaIdInput').value;
    if (!id) return;
    closeModal('personaModal');
    showToast('กำลังจะโทรเข้ามาใน 2 วินาที...');
    await sleep(1800);
    await api(`/api/personas/${id}/trigger-incoming-call`, { method: 'POST' }).catch(() => {});
  });

  document.querySelectorAll('#wallpaperPicker .wp-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const wp = btn.dataset.wp || 'warm';
      localWallpaper = wp;
      localStorage.setItem('kt_wallpaper', wp);
      if (currentUser) currentUser.wallpaper = wp;
      document.querySelectorAll('#wallpaperPicker .wp-chip').forEach((c) => {
        c.classList.toggle('active', c.dataset.wp === wp);
      });
      applyAppearance();
    });
  });

  document.querySelectorAll('.mood-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      messageInput.value = chip.dataset.mood || '';
      messageForm.dispatchEvent(new Event('submit', { cancelable: true }));
    });
  });

  // Voice call & photo attachment events
  document.getElementById('startCallBtn').addEventListener('click', startVoiceCall);
  document.getElementById('callHangupBtn').addEventListener('click', hangupVoiceCall);
  document.getElementById('callMicBtn').addEventListener('click', toggleCallMic);

  document.getElementById('chatPhotoInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      pendingChatPhotoData = await resizeImageFile(file, 720);
      document.getElementById('composerPreviewImg').src = pendingChatPhotoData;
      document.getElementById('composerImagePreview').classList.remove('hidden');
    } catch (err) {
      showToast(err.message);
    }
  });
  document.getElementById('removeAttachedPhotoBtn').addEventListener('click', () => {
    pendingChatPhotoData = '';
    document.getElementById('composerImagePreview').classList.add('hidden');
    document.getElementById('chatPhotoInput').value = '';
  });

  document.getElementById('personaVoiceFile').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1.8 * 1024 * 1024) {
      return showToast('กรุณาเลือกไฟล์เสียงขนาดไม่เกิน 1.8 MB (ประมาณ 10–30 วินาที) ครับ');
    }
    const reader = new FileReader();
    reader.onload = () => {
      pendingVoiceName = file.name;
      pendingVoiceData = String(reader.result || '');
      document.getElementById('voiceSampleLabel').textContent = `อัปโหลดแล้ว: ${file.name}`;
      showToast('แนบไฟล์เสียงต้นฉบับเรียบร้อยครับ');
    };
    reader.readAsDataURL(file);
  });

  document.getElementById('profAiEngine').addEventListener('change', (e) => {
    document.getElementById('ollamaConfigWrap').classList.toggle('hidden', e.target.value !== 'ollama');
  });

  document.getElementById('enableNotifBtn').addEventListener('click', async () => {
    if (!('Notification' in window)) return showToast('เบราว์เซอร์นี้ไม่รองรับแจ้งเตือนหน้าจอ');
    const perm = await Notification.requestPermission();
    const notifBtn = document.getElementById('enableNotifBtn');
    const notifStatus = document.getElementById('notifStatusText');
    if (perm === 'granted') {
      if (notifStatus) notifStatus.textContent = 'เปิดแจ้งเตือนเด้งบนมือถือเรียบร้อยแล้ว (รับได้แม้ปิดแอป)';
      if (notifBtn) notifBtn.textContent = 'เปิดอยู่แล้ว';
      if (typeof window.subscribeToWebPush === 'function') {
        await window.subscribeToWebPush({ quiet: true });
      }
      showToast('เปิดแจ้งเตือนเด้งเหมือน Messenger เรียบร้อยแล้วครับ 🔔');
    } else {
      if (perm === 'denied') {
        if (notifStatus) notifStatus.textContent = 'เบราว์เซอร์บล็อกแจ้งเตือนอยู่ (เปิดได้ที่ไอคอนรูปกุญแจข้าง URL)';
        if (notifBtn) notifBtn.textContent = 'ถูกบล็อก';
      }
      showToast('ไม่ได้รับอนุญาตให้แสดงแจ้งเตือน');
    }
  });

  document.getElementById('verifyAgeBtn').addEventListener('click', async () => {
    const birthYear = document.getElementById('profBirthYear').value.trim();
    if (!birthYear) return showToast('กรุณากรอกปีเกิดก่อนครับ');
    try {
      const data = await api('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ birthYear }),
      });
      currentUser = data.user;
      document.getElementById('ageGateWrap')?.classList.toggle('hidden', Boolean(currentUser.ageVerified18));
      document.getElementById('allow18Wrap')?.classList.toggle('hidden', !currentUser.ageVerified18);
      const allow18El = document.getElementById('profAllow18');
      if (allow18El) allow18El.checked = Boolean(currentUser.allow18Plus);
      showToast('ยืนยันอายุ 18+ เรียบร้อยแล้วครับ');
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById('openProfileBtn').addEventListener('click', openProfileModal);
  const testSoundBtn = document.getElementById('testSoundBtn');
  if (testSoundBtn) {
    testSoundBtn.addEventListener('click', () => {
      const selected = document.getElementById('profSoundStyle')?.value || soundStyle;
      playChime('receive', selected);
    });
  }
  document.getElementById('customSoundFile')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 400 * 1024) {
      return showToast('กรุณาเลือกไฟล์เสียงแจ้งเตือนสั้นๆ ขนาดไม่เกิน 400 KB ครับ');
    }
    const reader = new FileReader();
    reader.onload = () => {
      customSoundData = String(reader.result || '');
      localStorage.setItem('kt_custom_sound', customSoundData);
      soundStyle = 'custom';
      localStorage.setItem('kt_sound_style', 'custom');
      const sel = document.getElementById('profSoundStyle');
      if (sel) sel.value = 'custom';
      const st = document.getElementById('customSoundStatus');
      if (st) st.textContent = `บันทึกเสียง: ${file.name}`;
      playChime('receive', 'custom');
      showToast('อัปโหลดเสียงแจ้งเตือนของคุณเรียบร้อยแล้วครับ');
    };
    reader.readAsDataURL(file);
  });
  document.getElementById('profileForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const chosenSound = document.getElementById('profSoundStyle')?.value;
    if (chosenSound) {
      soundStyle = chosenSound;
      localStorage.setItem('kt_sound_style', chosenSound);
    }
    const payload = {
      nickname: document.getElementById('profNickname').value.trim(),
      birthday: document.getElementById('profBirthday').value.trim(),
      interests: document.getElementById('profInterests').value.trim(),
      bio: document.getElementById('profBio').value.trim(),
      aiEngine: document.getElementById('profAiEngine').value,
      ollamaUrl: document.getElementById('profOllamaUrl').value.trim(),
      ollamaModel: document.getElementById('profOllamaModel').value.trim(),
      allow18Plus: document.getElementById('profAllow18').checked,
      wallpaper: currentUser?.wallpaper || localWallpaper || 'warm',
    };
    const keyVal = document.getElementById('profApiKey').value.trim();
    if (keyVal) payload.apiKey = keyVal;

    try {
      const data = await api('/api/auth/profile', { method: 'PATCH', body: JSON.stringify(payload) });
      currentUser = data.user;
      updateDemoBadge();
      closeModal('profileModal');
      showToast('บันทึกโปรไฟล์เรียบร้อยแล้วครับ');
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById('deleteAccountBtn').addEventListener('click', async () => {
    const ok = await (window.ktConfirm
      ? window.ktConfirm('ยืนยันลบบัญชีและข้อมูลแชททั้งหมดของคุณอย่างถาวรใช่ไหมครับ? (ไม่สามารถกู้คืนได้)', 'ลบบัญชีถาวร')
      : Promise.resolve(confirm('ยืนยันลบบัญชีและข้อมูลแชททั้งหมดของคุณอย่างถาวรใช่ไหมครับ? (ไม่สามารถกู้คืนได้)')));
    if (!ok) return;
    await api('/api/auth/account', { method: 'DELETE' });
    closeModal('profileModal');
    enterLanding();
    showToast('ลบบัญชีและข้อมูลทั้งหมดเรียบร้อยแล้วครับ');
  });

  document.getElementById('openFeedbackBtn').addEventListener('click', () => openModal('feedbackModal'));
  document.getElementById('feedbackForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('feedbackInput').value.trim();
    if (!msg) return;
    try {
      await api('/api/feedback', { method: 'POST', body: JSON.stringify({ message: msg }) });
      document.getElementById('feedbackForm').reset();
      closeModal('feedbackModal');
      showToast('ขอบคุณสำหรับข้อเสนอแนะมากครับ');
    } catch (err) {
      showToast(err.message);
    }
  });
}

// ================= BOOTSTRAP =================
async function init() {
  applyAppearance();
  initLandingDemo();
  bindEvents();

  try {
    appConfig = await api('/api/config');
    if (appConfig.disclaimer) {
      document.getElementById('landingDisclaimer').textContent = appConfig.disclaimer;
    }
    const me = await api('/api/auth/me');
    if (me.user) {
      await enterApp(me.user);
    } else {
      enterLanding();
    }
  } catch (err) {
    showToast(`โหลดระบบไม่สำเร็จ: ${err.message}`);
  }
}

init();

// ================= PWA INSTALL FOR MOBILE (Android / iOS) =================
let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
});

async function handleInstallApp() {
  if (document.getElementById('installAppModal')) {
    openModal('installAppModal');
    return;
  }
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    if (outcome === 'accepted') {
      showToast('กำลังติดตั้งแอป “คิดถึง” ลงบนหน้าจอของคุณครับ');
    }
    return;
  }

  const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const guide = isIOS
    ? 'วิธีติดตั้งลง iPhone / iPad:\n1. แตะปุ่ม "แชร์" ด้านล่างของ Safari\n2. เลื่อนลงแล้วแตะ "เพิ่มไปยังหน้าจอโฮม" (Add to Home Screen)\n3. กด "เพิ่ม" ก็จะได้ไอคอนแอป คิดถึง บนหน้าจอเลยครับ'
    : 'วิธีติดตั้งลงมือถือ Android / Chrome:\n1. แตะจุด 3 จุด (⋮) มุมขวาบนของเบราว์เซอร์\n2. แตะ "ติดตั้งแอป" หรือ "เพิ่มลงหน้าจอหลัก" (Add to Home screen)\nแอปจะเปิดเต็มจอเหมือนแอปจริงเลยครับ';
  if (window.ktAlert) {
    await window.ktAlert(guide, 'ติดตั้งแอปลงมือถือ');
  } else {
    alert(guide);
  }
}

document.getElementById('landingInstallBtn')?.addEventListener('click', handleInstallApp);
document.getElementById('sidebarInstallBtn')?.addEventListener('click', handleInstallApp);

// Register lightweight PWA Service Worker (Phase 4)
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
