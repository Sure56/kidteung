// คิดถึง (KidTeung) v6.0 — World & Pet Studio, Lightbox, Stickers, Accent Palettes & Native PWA Feel
(function () {
  // ================= 1. CUSTOM NATIVE APP DIALOGS (NO BROWSER alert/confirm) =================
  let dialogResolver = null;
  const dialogModal = document.getElementById('appDialogModal');
  const dialogTitle = document.getElementById('appDialogTitle');
  const dialogMessage = document.getElementById('appDialogMessage');
  const dialogOkBtn = document.getElementById('appDialogOkBtn');
  const dialogCancelBtn = document.getElementById('appDialogCancelBtn');

  function closeAppDialog(result) {
    dialogModal?.classList.add('hidden');
    if (dialogResolver) {
      const fn = dialogResolver;
      dialogResolver = null;
      fn(result);
    }
  }

  dialogOkBtn?.addEventListener('click', () => closeAppDialog(true));
  dialogCancelBtn?.addEventListener('click', () => closeAppDialog(false));

  window.ktConfirm = function (message, title = 'ยืนยัน') {
    if (!dialogModal) return Promise.resolve(true);
    dialogTitle.textContent = title;
    dialogMessage.textContent = message;
    dialogCancelBtn.classList.remove('hidden');
    dialogModal.classList.remove('hidden');
    return new Promise((resolve) => {
      dialogResolver = resolve;
    });
  };

  window.ktAlert = function (message, title = 'แจ้งให้ทราบ') {
    if (!dialogModal) return Promise.resolve(true);
    dialogTitle.textContent = title;
    dialogMessage.textContent = message;
    dialogCancelBtn.classList.add('hidden');
    dialogModal.classList.remove('hidden');
    return new Promise((resolve) => {
      dialogResolver = resolve;
    });
  };

  // ================= 2. IN-APP PHOTO LIGHTBOX =================
  const lightboxModal = document.getElementById('lightboxModal');
  const lightboxImg = document.getElementById('lightboxImg');
  const lightboxCaption = document.getElementById('lightboxCaption');
  const lightboxDownloadBtn = document.getElementById('lightboxDownloadBtn');

  function closeLightbox() {
    lightboxModal?.classList.add('hidden');
    if (lightboxImg) lightboxImg.src = '';
  }

  window.ktOpenLightbox = function (src, caption = 'รูปภาพในแชท') {
    if (!src || !lightboxModal || !lightboxImg) return;
    lightboxImg.src = src;
    if (lightboxCaption) lightboxCaption.textContent = caption;
    if (lightboxDownloadBtn) {
      lightboxDownloadBtn.href = src;
      lightboxDownloadBtn.download = `kidteung-${Date.now()}.jpg`;
    }
    lightboxModal.classList.remove('hidden');
    try { history.pushState({ ktOverlay: 'lightbox' }, ''); } catch {}
  };

  document.getElementById('closeLightboxBtn')?.addEventListener('click', closeLightbox);
  lightboxModal?.addEventListener('click', (e) => {
    if (e.target === lightboxModal) closeLightbox();
  });

  // ================= 3. HEADER OVERFLOW MENU =================
  const chatMoreBtn = document.getElementById('chatMoreBtn');
  const chatMoreMenu = document.getElementById('chatMoreMenu');

  chatMoreBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    chatMoreMenu?.classList.toggle('hidden');
  });
  chatMoreMenu?.addEventListener('click', () => {
    chatMoreMenu.classList.add('hidden');
  });
  document.addEventListener('click', (e) => {
    if (chatMoreMenu && !chatMoreMenu.classList.contains('hidden')) {
      if (!chatMoreMenu.contains(e.target) && e.target !== chatMoreBtn) {
        chatMoreMenu.classList.add('hidden');
      }
    }
  });

  // ================= 4. 5 ACCENT COLOR PALETTES =================
  function applyAccent(accent) {
    const valid = ['sage', 'latte', 'ocean', 'sakura', 'lavender'];
    const chosen = valid.includes(accent) ? accent : 'sage';
    document.documentElement.dataset.accent = chosen;
    localStorage.setItem('kt_accent', chosen);
    document.querySelectorAll('#accentPicker .wp-chip').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.accent === chosen);
    });
  }
  applyAccent(localStorage.getItem('kt_accent') || 'sage');
  document.querySelectorAll('#accentPicker .wp-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyAccent(btn.dataset.accent);
      if (typeof showToast === 'function') showToast('เปลี่ยนโทนสีแอปเรียบร้อยครับ');
    });
  });

  // ================= 5. WARM STICKERS PICKER =================
  const WARM_STICKERS = [
    { emoji: '🤗', label: 'กอดแน่นๆ', text: '🤗 ส่งอ้อมกอดแน่นๆ ให้เลยนะ' },
    { emoji: '🤍', label: 'ส่งใจ', text: '🤍 ส่งหัวใจให้เต็มร้อยเลย' },
    { emoji: '🍚', label: 'กินข้าวหรือยัง', text: '🍚 กินข้าวหรือยังเอ่ย อย่าปล่อยให้หิวนะ' },
    { emoji: '🌙', label: 'ฝันดีนะ', text: '🌙 ฝันดีนะ คืนนี้หลับสบายๆ ล่ะ' },
    { emoji: '😮‍💨', label: 'เหนื่อยจัง', text: '😮‍💨 วันนี้เหนื่อยจังเลย ขอนั่งพักด้วยหน่อยนะ' },
    { emoji: '🍵', label: 'ชาอุ่นๆ', text: '🍵 ชงชาอุ่นๆ มาฝาก ดื่มให้สบายใจนะ' },
    { emoji: '💛', label: 'คิดถึงนะ', text: '💛 คิดถึงจังเลย วันนี้เป็นยังไงบ้าง' },
    { emoji: '✨', label: 'เก่งมากเลย', text: '✨ วันนี้เก่งมากเลยนะ ขอบคุณที่อยู่ตรงนี้' },
  ];

  const stickerBtn = document.getElementById('stickerBtn');
  const stickerTray = document.getElementById('stickerTray');

  if (stickerTray) {
    stickerTray.innerHTML = '';
    for (const st of WARM_STICKERS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sticker-item';
      btn.innerHTML = `<span class="sticker-emoji">${st.emoji}</span><span>${st.label}</span>`;
      btn.addEventListener('click', () => {
        if (st.emoji === '🤗') {
          try { navigator.vibrate?.(18); } catch {}
          const burst = document.createElement('div');
          burst.className = 'hug-float-burst';
          burst.textContent = '🤗🤍';
          document.body.appendChild(burst);
          setTimeout(() => burst.remove(), 1250);
        }
        const input = document.getElementById('messageInput');
        const form = document.getElementById('messageForm');
        if (input && form) {
          input.value = st.text;
          stickerTray.classList.add('hidden');
          form.dispatchEvent(new Event('submit', { cancelable: true }));
        }
      });
      stickerTray.appendChild(btn);
    }
  }

  stickerBtn?.addEventListener('click', () => {
    stickerTray?.classList.toggle('hidden');
  });

  // ================= 6. WORLD & CONSISTENT PET STUDIO =================
  let currentWorldData = { pets: [], home: '', favoriteFoods: '', surroundings: '', dailyRoutine: '', boundaries: '' };
  let currentWorldPhotos = [];
  let pendingPreviewPhoto = '';

  function renderWorldPets() {
    const listEl = document.getElementById('worldPetsList');
    const countEl = document.getElementById('worldPetsCount');
    if (!listEl) return;
    const pets = currentWorldData.pets || [];
    if (countEl) countEl.textContent = `${pets.length} ตัว`;
    listEl.innerHTML = '';
    if (!pets.length) {
      listEl.innerHTML = '<div class="help-text" style="padding:8px;">ยังไม่ได้เพิ่มสัตว์เลี้ยงประจำตัว — เพิ่มด้านล่างได้เลยครับ</div>';
      return;
    }
    for (const pet of pets) {
      const row = document.createElement('div');
      row.className = 'memory-item';
      const info = document.createElement('span');
      const icon = pet.type === 'cat' ? '🐱' : '🐶';
      info.textContent = `${icon} ${pet.name}${pet.breed ? ` (${pet.breed})` : ''}${pet.notes ? ` — ${pet.notes}` : ''}`;
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-subtle';
      delBtn.style.cssText = 'padding:3px 9px;font-size:12px;';
      delBtn.textContent = 'ลบ';
      delBtn.addEventListener('click', async () => {
        currentWorldData.pets = currentWorldData.pets.filter((p) => p.id !== pet.id);
        await saveWorldToServer();
        renderWorldPets();
      });
      row.appendChild(info);
      row.appendChild(delBtn);
      listEl.appendChild(row);
    }
  }

  function renderWorldPhotos() {
    const grid = document.getElementById('worldPhotosGrid');
    if (!grid) return;
    grid.innerHTML = '';
    if (!currentWorldPhotos.length) {
      grid.innerHTML = '<div class="help-text" style="grid-column:1/-1;padding:8px;">ยังไม่มีรูปในคลัง — กด “สุ่มหาน้องที่ถูกใจ” หรืออัปโหลดรูปจริง เพื่อล็อกให้ AI ส่งรูปตัวเดิมเสมอครับ</div>';
      return;
    }
    const tagNames = { dog: 'หมา', cat: 'แมว', home: 'บ้าน/สวน', food: 'อาหาร', general: 'ทั่วไป' };
    for (const ph of currentWorldPhotos) {
      const card = document.createElement('div');
      card.className = 'album-card world-photo-card';
      const img = document.createElement('img');
      img.src = ph.imageData;
      img.alt = ph.label || 'รูปประจำบ้าน';
      img.addEventListener('click', () => window.ktOpenLightbox(ph.imageData, ph.label || tagNames[ph.tag] || 'รูปประจำบ้าน'));
      const cap = document.createElement('span');
      cap.textContent = `${tagNames[ph.tag] || ph.tag}: ${ph.label || 'ประจำบ้าน'}`;
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'world-photo-del';
      del.title = 'ลบรูปนี้';
      del.textContent = '✕';
      del.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (typeof activePersonaId === 'undefined' || !activePersonaId) return;
        await api(`/api/personas/${activePersonaId}/world/photos/${ph.id}`, { method: 'DELETE' });
        currentWorldPhotos = currentWorldPhotos.filter((item) => item.id !== ph.id);
        renderWorldPhotos();
        if (typeof showToast === 'function') showToast('ลบรูปออกจากคลังแล้ว');
      });
      card.appendChild(img);
      card.appendChild(cap);
      card.appendChild(del);
      grid.appendChild(card);
    }
  }

  async function saveWorldToServer() {
    if (typeof activePersonaId === 'undefined' || !activePersonaId) return;
    const res = await api(`/api/personas/${activePersonaId}/world`, {
      method: 'PATCH',
      body: JSON.stringify(currentWorldData),
    });
    if (res.world) currentWorldData = res.world;
  }

  async function openWorldModal() {
    if (typeof activePersonaId === 'undefined' || !activePersonaId) return;
    const p = typeof getActivePersona === 'function' ? getActivePersona() : null;
    const titleEl = document.getElementById('worldModalTitle');
    if (titleEl) titleEl.textContent = `โลกส่วนตัว & สัตว์เลี้ยงของ ${p?.name || 'ตัวละคร'}`;
    document.getElementById('petPreviewBox')?.classList.add('hidden');
    pendingPreviewPhoto = '';
    try {
      const data = await api(`/api/personas/${activePersonaId}/world`);
      currentWorldData = data.world || { pets: [], home: '', favoriteFoods: '', surroundings: '', dailyRoutine: '', boundaries: '' };
      currentWorldPhotos = data.photos || [];
      const bondEl = document.getElementById('worldBondStrip');
      if (bondEl && data.stats) {
        bondEl.textContent = `🤍 อยู่เป็นเพื่อนกันมาแล้ว ${data.stats.daysTogether} วัน • คุยกันแล้ว ${data.stats.totalMessages} ข้อความ • ความทรงจำ ${data.stats.totalMemories} เรื่อง`;
        bondEl.classList.remove('hidden');
      }
      document.getElementById('worldHomeInput').value = currentWorldData.home || '';
      document.getElementById('worldFoodInput').value = currentWorldData.favoriteFoods || '';
      document.getElementById('worldSurroundingsInput').value = currentWorldData.surroundings || '';
      document.getElementById('worldRoutineInput').value = currentWorldData.dailyRoutine || '';
      document.getElementById('worldBoundariesInput').value = currentWorldData.boundaries || '';
      renderWorldPets();
      renderWorldPhotos();
      if (typeof openModal === 'function') openModal('worldModal');
    } catch (err) {
      if (typeof showToast === 'function') showToast(err.message);
    }
  }

  document.getElementById('openWorldBtn')?.addEventListener('click', openWorldModal);

  document.getElementById('newPetType')?.addEventListener('change', (e) => {
    const breedSel = document.getElementById('newPetBreed');
    if (breedSel) breedSel.disabled = e.target.value === 'cat';
    const tagSel = document.getElementById('worldPhotoTagSelect');
    if (tagSel && (e.target.value === 'dog' || e.target.value === 'cat')) tagSel.value = e.target.value;
  });

  document.getElementById('addPetBtn')?.addEventListener('click', async () => {
    const type = document.getElementById('newPetType')?.value || 'dog';
    const name = (document.getElementById('newPetName')?.value || '').trim();
    const breed = type === 'dog' ? (document.getElementById('newPetBreed')?.value || '') : '';
    const notes = (document.getElementById('newPetNotes')?.value || '').trim();
    if (!name) return typeof showToast === 'function' && showToast('กรุณาใส่ชื่อสัตว์เลี้ยงก่อนครับ');
    currentWorldData.pets = currentWorldData.pets || [];
    currentWorldData.pets.push({ id: `pet_${Date.now()}`, type, name, breed, notes });
    try {
      await saveWorldToServer();
      document.getElementById('newPetName').value = '';
      document.getElementById('newPetNotes').value = '';
      renderWorldPets();
      if (typeof showToast === 'function') showToast(`เพิ่ม "${name}" เข้าโลกส่วนตัวแล้วครับ`);
    } catch (err) {
      if (typeof showToast === 'function') showToast(err.message);
    }
  });

  async function fetchPetPreview() {
    const tagSel = document.getElementById('worldPhotoTagSelect')?.value || 'dog';
    const type = tagSel === 'cat' ? 'cat' : 'dog';
    const petMatch = (currentWorldData.pets || []).find((p) => p.type === type);
    const breed = type === 'dog' ? (petMatch?.breed || document.getElementById('newPetBreed')?.value || 'shiba') : '';
    const btn = document.getElementById('previewPetPhotoBtn');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'กำลังสุ่มรูป...';
    }
    try {
      const data = await api(`/api/world/pet-preview?type=${encodeURIComponent(type)}&breed=${encodeURIComponent(breed)}`);
      pendingPreviewPhoto = data.imageData;
      const previewImg = document.getElementById('petPreviewImg');
      if (previewImg) previewImg.src = pendingPreviewPhoto;
      const labelInput = document.getElementById('petPreviewLabel');
      if (labelInput) labelInput.value = petMatch?.name || (type === 'cat' ? 'เจ้าส้ม' : 'เจ้าด่าง');
      document.getElementById('petPreviewBox')?.classList.remove('hidden');
    } catch (err) {
      if (typeof showToast === 'function') showToast(err.message);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'สุ่มหาน้องที่ถูกใจ';
      }
    }
  }

  document.getElementById('previewPetPhotoBtn')?.addEventListener('click', fetchPetPreview);
  document.getElementById('nextPetPreviewBtn')?.addEventListener('click', fetchPetPreview);

  document.getElementById('lockPetPhotoBtn')?.addEventListener('click', async () => {
    if (!pendingPreviewPhoto || typeof activePersonaId === 'undefined' || !activePersonaId) return;
    const tagSel = document.getElementById('worldPhotoTagSelect')?.value || 'dog';
    const tag = tagSel === 'cat' ? 'cat' : 'dog';
    const label = (document.getElementById('petPreviewLabel')?.value || '').trim() || (tag === 'cat' ? 'เจ้าส้ม' : 'เจ้าด่าง');
    const breed = tag === 'dog' ? (document.getElementById('newPetBreed')?.value || '') : '';
    try {
      const res = await api(`/api/personas/${activePersonaId}/world/photos`, {
        method: 'POST',
        body: JSON.stringify({ tag, label, breed, imageData: pendingPreviewPhoto }),
      });
      if (res.photo) currentWorldPhotos.unshift(res.photo);
      document.getElementById('petPreviewBox')?.classList.add('hidden');
      pendingPreviewPhoto = '';
      renderWorldPhotos();
      if (typeof showToast === 'function') showToast(`ล็อกรูป "${label}" เป็นตัวประจำบ้านแล้วครับ!`);
    } catch (err) {
      if (typeof showToast === 'function') showToast(err.message);
    }
  });

  document.getElementById('worldPhotoUpload')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || typeof activePersonaId === 'undefined' || !activePersonaId) return;
    try {
      const resized = typeof resizeImageFile === 'function' ? await resizeImageFile(file, 720) : '';
      if (!resized) return;
      const tag = document.getElementById('worldPhotoTagSelect')?.value || 'dog';
      const petMatch = (currentWorldData.pets || []).find((p) => p.type === tag);
      const label = petMatch?.name || file.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'รูปประจำบ้าน';
      const res = await api(`/api/personas/${activePersonaId}/world/photos`, {
        method: 'POST',
        body: JSON.stringify({ tag, label, imageData: resized }),
      });
      if (res.photo) currentWorldPhotos.unshift(res.photo);
      renderWorldPhotos();
      if (typeof showToast === 'function') showToast('เพิ่มรูปจริงเข้าคลังประจำบ้านเรียบร้อยครับ');
    } catch (err) {
      if (typeof showToast === 'function') showToast(err.message);
    }
  });

  document.getElementById('worldCanonForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    currentWorldData.home = document.getElementById('worldHomeInput').value.trim();
    currentWorldData.favoriteFoods = document.getElementById('worldFoodInput').value.trim();
    currentWorldData.surroundings = document.getElementById('worldSurroundingsInput').value.trim();
    currentWorldData.dailyRoutine = document.getElementById('worldRoutineInput').value.trim();
    currentWorldData.boundaries = document.getElementById('worldBoundariesInput').value.trim();
    try {
      await saveWorldToServer();
      if (typeof closeModal === 'function') closeModal('worldModal');
      if (typeof showToast === 'function') showToast('บันทึกโลกส่วนตัวเรียบร้อย AI จะจำต่อเนื่องเสมอครับ');
    } catch (err) {
      if (typeof showToast === 'function') showToast(err.message);
    }
  });

  // ================= 7. NUMPAD PIN LOCK =================
  document.querySelectorAll('#pinNumpad button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = document.getElementById('pinUnlockInput');
      if (!input) return;
      const key = btn.dataset.pinKey;
      if (key === 'clear') {
        input.value = '';
      } else if (key === 'back') {
        input.value = input.value.slice(0, -1);
      } else if (input.value.length < 4) {
        input.value += key;
        if (input.value.length === 4) {
          setTimeout(() => document.getElementById('pinUnlockBtn')?.click(), 120);
        }
      }
    });
  });

  // ================= 8. SAVE QR PNG BUTTON =================
  document.getElementById('saveQrBtn')?.addEventListener('click', () => {
    const img = document.getElementById('donateQrImg');
    if (!img?.src || !img.src.startsWith('data:image/')) return;
    const a = document.createElement('a');
    a.href = img.src;
    a.download = `kidteung-promptpay-qr.png`;
    a.click();
    if (typeof showToast === 'function') showToast('บันทึกรูป QR ลงเครื่องแล้วครับ');
  });

  // ================= 9. SCROLL TO BOTTOM BUTTON =================
  const chatFeed = document.getElementById('chatFeed');
  const scrollBtn = document.getElementById('scrollBottomBtn');
  chatFeed?.addEventListener('scroll', () => {
    if (!scrollBtn) return;
    const distFromBottom = chatFeed.scrollHeight - chatFeed.scrollTop - chatFeed.clientHeight;
    scrollBtn.classList.toggle('hidden', distFromBottom < 180);
  });
  scrollBtn?.addEventListener('click', () => {
    if (chatFeed) chatFeed.scrollTo({ top: chatFeed.scrollHeight, behavior: 'smooth' });
  });

  // ================= 10. NATIVE APP FEEL (STANDALONE, BACK BUTTON, KEYBOARD, OFFLINE, WAKE LOCK) =================
  const isStandaloneApp =
    window.matchMedia?.('(display-mode: standalone)').matches || window.navigator?.standalone === true;
  if (isStandaloneApp) {
    document.documentElement.dataset.appMode = 'standalone';
    document.getElementById('landingInstallBtn')?.classList.add('hidden');
    document.getElementById('sidebarInstallBtn')?.classList.add('hidden');
  }

  // Offline / Online indicator
  const offlineBanner = document.getElementById('offlineBanner');
  function syncOnlineStatus() {
    if (!offlineBanner) return;
    offlineBanner.classList.toggle('hidden', navigator.onLine !== false);
  }
  window.addEventListener('online', () => {
    syncOnlineStatus();
    if (typeof showToast === 'function') showToast('เชื่อมต่ออินเทอร์เน็ตกลับมาแล้วครับ');
    if (typeof currentUser !== 'undefined' && currentUser && typeof connectEventStream === 'function') {
      connectEventStream();
    }
  });
  window.addEventListener('offline', syncOnlineStatus);
  syncOnlineStatus();

  // Reconnect SSE when returning to mobile app from background
  document.addEventListener('visibilitychange', () => {
    if (
      document.visibilityState === 'visible' &&
      typeof currentUser !== 'undefined' &&
      currentUser &&
      typeof connectEventStream === 'function'
    ) {
      connectEventStream();
    }
  });

  // Mobile Back Button support (popstate) + Esc key for Lightbox
  window.addEventListener('popstate', () => {
    if (lightboxModal && !lightboxModal.classList.contains('hidden')) {
      closeLightbox();
      return;
    }
    const openModals = document.querySelectorAll('.modal-overlay:not(.hidden):not(#pinLockOverlay)');
    if (openModals.length) {
      openModals[openModals.length - 1].classList.add('hidden');
      return;
    }
    const sb = document.getElementById('sidebar');
    if (sb && window.innerWidth <= 860 && sb.classList.contains('mobile-hidden')) {
      sb.classList.remove('mobile-hidden');
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && lightboxModal && !lightboxModal.classList.contains('hidden')) {
      closeLightbox();
    }
  });

  // Mobile keyboard resize handler (visualViewport)
  if (window.visualViewport) {
    const syncViewportHeight = () => {
      const appShell = document.getElementById('appView');
      if (appShell && !appShell.classList.contains('hidden')) {
        appShell.style.height = `${window.visualViewport.height}px`;
      }
    };
    window.visualViewport.addEventListener('resize', syncViewportHeight);
  }

  // Screen Wake Lock for Voice Calls
  let wakeLockSentinel = null;
  async function requestWakeLock() {
    try {
      if ('wakeLock' in navigator) {
        wakeLockSentinel = await navigator.wakeLock.request('screen');
      }
    } catch {}
  }
  async function releaseWakeLock() {
    try {
      if (wakeLockSentinel) {
        await wakeLockSentinel.release();
        wakeLockSentinel = null;
      }
    } catch {}
  }

  window.KidTeungV6 = {
    openWorldModal,
    closeLightbox,
    requestWakeLock,
    releaseWakeLock,
  };
})();


// ================= v7.1 FORGOT PASSWORD, PDPA LINK & CHAT EXPORT =================
(function () {
  document.getElementById('openTermsFromAuth')?.addEventListener('click', (e) => {
    e.preventDefault();
    if (typeof openModal === 'function') openModal('termsModal');
  });

  document.getElementById('exportChatBtn')?.addEventListener('click', () => {
    if (typeof activePersonaId === 'undefined' || !activePersonaId) return;
    window.location.href = `/api/personas/${activePersonaId}/export`;
    if (typeof showToast === 'function') showToast('กำลังดาวน์โหลดไฟล์ความทรงจำ (.txt) ครับ');
  });

  document.getElementById('forgotPasswordBtn')?.addEventListener('click', () => {
    if (typeof closeModal === 'function') closeModal('authModal');
    document.getElementById('forgotStep2')?.classList.add('hidden');
    document.getElementById('forgotError')?.classList.add('hidden');
    const uVal = document.getElementById('authUsername')?.value?.trim() || '';
    const fInput = document.getElementById('forgotUsername');
    if (fInput) fInput.value = uVal;
    if (typeof openModal === 'function') openModal('forgotModal');
  });

  document.getElementById('lookupRecoveryBtn')?.addEventListener('click', async () => {
    const errEl = document.getElementById('forgotError');
    errEl?.classList.add('hidden');
    const username = document.getElementById('forgotUsername')?.value?.trim();
    if (!username) {
      if (errEl) {
        errEl.textContent = 'กรุณากรอกชื่อผู้ใช้ก่อนครับ';
        errEl.classList.remove('hidden');
      }
      return;
    }
    try {
      const data = await api(`/api/auth/recovery-question?username=${encodeURIComponent(username)}`);
      document.getElementById('forgotQuestionText').textContent = data.recoveryQuestion;
      document.getElementById('forgotStep2')?.classList.remove('hidden');
    } catch (err) {
      if (errEl) {
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
      }
    }
  });

  document.getElementById('forgotForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('forgotError');
    errEl?.classList.add('hidden');
    const username = document.getElementById('forgotUsername')?.value?.trim();
    const recoveryAnswer = document.getElementById('forgotAnswer')?.value?.trim();
    const newPassword = document.getElementById('forgotNewPassword')?.value || '';
    try {
      await api('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ username, recoveryAnswer, newPassword }),
      });
      if (typeof closeModal === 'function') closeModal('forgotModal');
      document.getElementById('forgotForm').reset();
      if (typeof openAuthModal === 'function') openAuthModal('login');
      const authU = document.getElementById('authUsername');
      if (authU) authU.value = username;
      if (typeof showToast === 'function') showToast('ตั้งรหัสผ่านใหม่สำเร็จแล้ว! เข้าสู่ระบบได้เลยครับ');
    } catch (err) {
      if (errEl) {
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
      }
    }
  });
})();
