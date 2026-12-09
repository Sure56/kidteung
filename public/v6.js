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

  // ================= 6. WORLD & CONSISTENT PET STUDIO (12 SPECIES — v8.6) =================
  const PET_SPECIES = {
    dog: {
      icon: '🐶',
      label: 'น้องหมา',
      breeds: [
        ['shiba', 'ชิบะ'],
        ['retriever/golden', 'โกลเด้น'],
        ['corgi', 'คอร์กี้'],
        ['pomeranian', 'ปอมเมอเรเนียน'],
        ['poodle', 'พุดเดิ้ล'],
        ['beagle', 'บีเกิล'],
        ['husky', 'ไซบีเรียน'],
        ['chihuahua', 'ชิวาวา'],
        ['pug', 'ปั๊ก'],
        ['ไทยหลังอาน', 'ไทยหลังอาน'],
        ['พันธุ์ทาง', 'น้องหมาบ้าน / พันธุ์ทาง'],
        ['__custom__', 'พิมพ์สายพันธุ์เอง...'],
      ],
    },
    cat: {
      icon: '🐱',
      label: 'น้องแมว',
      breeds: [
        ['แมวส้ม', 'แมวส้ม'],
        ['วิเชียรมาศ', 'วิเชียรมาศ'],
        ['สก็อตติชโฟลด์', 'สก็อตติชโฟลด์'],
        ['เปอร์เซีย', 'เปอร์เซีย'],
        ['อเมริกันชอร์ตแฮร์', 'อเมริกันชอร์ตแฮร์'],
        ['แมวสามสี', 'แมวสามสี'],
        ['แมวดำ', 'แมวดำ'],
        ['แมวไทยบ้าน', 'แมวไทยบ้าน'],
        ['__custom__', 'พิมพ์สายพันธุ์เอง...'],
      ],
    },
    rabbit: {
      icon: '🐰',
      label: 'กระต่าย',
      breeds: [
        ['ฮอลแลนด์ลอป', 'ฮอลแลนด์ลอป (หูตก)'],
        ['เนเธอร์แลนด์ดวอร์ฟ', 'เนเธอร์แลนด์ดวอร์ฟ'],
        ['กระต่ายไทย', 'กระต่ายไทย'],
        ['__custom__', 'พิมพ์สายพันธุ์เอง...'],
      ],
    },
    hamster: {
      icon: '🐹',
      label: 'แฮมสเตอร์ / แกสบี้',
      breeds: [
        ['วินเทอร์ไวท์', 'วินเทอร์ไวท์'],
        ['โรโบรอฟสกี้', 'โรโบรอฟสกี้'],
        ['ไจแอนท์', 'แฮมสเตอร์ไจแอนท์'],
        ['หนูแกสบี้', 'หนูแกสบี้'],
        ['__custom__', 'พิมพ์สายพันธุ์เอง...'],
      ],
    },
    bird: {
      icon: '🐦',
      label: 'นก / นกแก้ว',
      breeds: [
        ['ฟอพัส', 'นกแก้วฟอพัส'],
        ['ค็อกคาเทล', 'ค็อกคาเทล'],
        ['เลิฟเบิร์ด', 'เลิฟเบิร์ด'],
        ['ซันคอนัวร์', 'ซันคอนัวร์'],
        ['หงส์หยก', 'นกหงส์หยก'],
        ['__custom__', 'พิมพ์สายพันธุ์เอง...'],
      ],
    },
    fish: {
      icon: '🐠',
      label: 'ปลาสวยงาม',
      breeds: [
        ['ปลากัด', 'ปลากัด'],
        ['ปลาทอง', 'ปลาทอง'],
        ['ปลาหางนกยูง', 'ปลาหางนกยูง'],
        ['ปลาคาร์ป', 'ปลาคาร์ป'],
        ['__custom__', 'พิมพ์สายพันธุ์เอง...'],
      ],
    },
    turtle: {
      icon: '🐢',
      label: 'เต่า',
      breeds: [
        ['เต่าซูคาต้า', 'เต่าซูคาต้า'],
        ['เต่าญี่ปุ่น', 'เต่าญี่ปุ่น'],
        ['เต่าดาว', 'เต่าดาว'],
        ['__custom__', 'พิมพ์สายพันธุ์เอง...'],
      ],
    },
    sugar_glider: {
      icon: '🐿️',
      label: 'ชูการ์ไกลเดอร์',
      breeds: [
        ['ชูการ์ไกลเดอร์', 'ชูการ์ไกลเดอร์'],
        ['ไวท์เฟส', 'ชูการ์ไวท์เฟส'],
        ['__custom__', 'พิมพ์ลักษณะเอง...'],
      ],
    },
    hedgehog: {
      icon: '🦔',
      label: 'เม่นแคระ',
      breeds: [
        ['เม่นแคระ', 'เม่นแคระ'],
        ['เม่นแคระเผือก', 'เม่นแคระสีขาว'],
        ['__custom__', 'พิมพ์ลักษณะเอง...'],
      ],
    },
    reptile: {
      icon: '🦎',
      label: 'สัตว์เลื้อยคลาน',
      breeds: [
        ['เบียร์ดดราก้อน', 'เบียร์ดดราก้อน'],
        ['ตุ๊กแกเสือดาว', 'ตุ๊กแกเสือดาว'],
        ['บอลไพธอน', 'งูบอลไพธอน'],
        ['__custom__', 'พิมพ์ชนิดเอง...'],
      ],
    },
    chicken: {
      icon: '🐥',
      label: 'ไก่ / เป็ด',
      breeds: [
        ['ไก่ซิลกี้', 'ไก่ซิลกี้'],
        ['เป็ดคอลดัก', 'เป็ดคอลดัก'],
        ['ไก่บ้าน', 'ไก่บ้าน'],
        ['__custom__', 'พิมพ์ชนิดเอง...'],
      ],
    },
    other: {
      icon: '🐾',
      label: 'สัตว์อื่นๆ',
      breeds: [['__custom__', 'พิมพ์ชนิด / สายพันธุ์เอง...']],
    },
  };

  const BREED_THAI_MAP = {
    shiba: 'ชิบะ',
    'retriever/golden': 'โกลเด้น',
    corgi: 'คอร์กี้',
    pomeranian: 'ปอมเมอเรเนียน',
    poodle: 'พุดเดิ้ล',
    beagle: 'บีเกิล',
    husky: 'ไซบีเรียน',
    chihuahua: 'ชิวาวา',
    pug: 'ปั๊ก',
    labrador: 'ลาบราดอร์',
  };

  let currentWorldData = { pets: [], home: '', favoriteFoods: '', surroundings: '', dailyRoutine: '', boundaries: '' };
  let currentWorldPhotos = [];
  let pendingPreviewPhoto = '';

  function syncBreedDropdown(speciesKey) {
    const meta = PET_SPECIES[speciesKey] || PET_SPECIES.other;
    const breedSel = document.getElementById('newPetBreed');
    const customInput = document.getElementById('newPetCustomBreed');
    if (!breedSel) return;
    breedSel.innerHTML = '';
    for (const [val, label] of meta.breeds) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = label;
      breedSel.appendChild(opt);
    }
    const isCustomOnly = meta.breeds.length === 1 && meta.breeds[0][0] === '__custom__';
    breedSel.classList.toggle('hidden', isCustomOnly);
    if (customInput) {
      customInput.classList.toggle('hidden', !isCustomOnly);
      if (!isCustomOnly) customInput.value = '';
    }
    const tagSel = document.getElementById('worldPhotoTagSelect');
    if (tagSel && [...tagSel.options].some((o) => o.value === speciesKey)) {
      tagSel.value = speciesKey;
    }
    const previewBtn = document.getElementById('previewPetPhotoBtn');
    if (previewBtn) {
      previewBtn.classList.toggle('hidden', speciesKey !== 'dog' && speciesKey !== 'cat');
    }
  }

  document.getElementById('petSpeciesPicker')?.addEventListener('click', (e) => {
    const pill = e.target.closest('.pet-species-pill');
    if (!pill) return;
    const sp = pill.dataset.species || 'dog';
    document.querySelectorAll('#petSpeciesPicker .pet-species-pill').forEach((b) => {
      b.classList.toggle('active', b === pill);
    });
    const hiddenType = document.getElementById('newPetType');
    if (hiddenType) hiddenType.value = sp;
    syncBreedDropdown(sp);
  });

  document.getElementById('newPetBreed')?.addEventListener('change', (e) => {
    const customInput = document.getElementById('newPetCustomBreed');
    if (customInput) {
      const showCustom = e.target.value === '__custom__';
      customInput.classList.toggle('hidden', !showCustom);
      if (showCustom) customInput.focus();
    }
  });

  document.getElementById('worldPhotoTagSelect')?.addEventListener('change', (e) => {
    const previewBtn = document.getElementById('previewPetPhotoBtn');
    if (previewBtn) {
      previewBtn.classList.toggle('hidden', e.target.value !== 'dog' && e.target.value !== 'cat');
    }
  });

  syncBreedDropdown('dog');

  function renderWorldPets() {
    const listEl = document.getElementById('worldPetsList');
    const countEl = document.getElementById('worldPetsCount');
    if (!listEl) return;
    const pets = currentWorldData.pets || [];
    if (countEl) countEl.textContent = `${pets.length} ตัว`;
    listEl.innerHTML = '';
    if (!pets.length) {
      listEl.innerHTML = '<div class="pet-empty-state">ยังไม่มีสัตว์เลี้ยงในบ้าน — เลือกชนิดด้านล่างแล้วเพิ่มน้องได้เลยครับ</div>';
      return;
    }
    for (const pet of pets) {
      const meta = PET_SPECIES[pet.type] || PET_SPECIES.other;
      const breedLabel = BREED_THAI_MAP[pet.breed] || pet.breed || meta.label;
      const card = document.createElement('div');
      card.className = 'pet-studio-card';
      card.innerHTML = `
        <div class="pet-studio-avatar">${meta.icon}</div>
        <div class="pet-studio-info">
          <div class="pet-studio-top">
            <strong class="pet-studio-name"></strong>
            <span class="pet-studio-badge"></span>
          </div>
          <div class="pet-studio-notes"></div>
        </div>
        <button type="button" class="pet-studio-del" aria-label="ลบสัตว์เลี้ยง">ลบ</button>
      `;
      card.querySelector('.pet-studio-name').textContent = pet.name;
      card.querySelector('.pet-studio-badge').textContent = breedLabel;
      const notesEl = card.querySelector('.pet-studio-notes');
      if (pet.notes) {
        notesEl.textContent = pet.notes;
      } else {
        notesEl.classList.add('hidden');
      }
      card.querySelector('.pet-studio-del').addEventListener('click', async () => {
        currentWorldData.pets = currentWorldData.pets.filter((p) => p.id !== pet.id);
        await saveWorldToServer();
        renderWorldPets();
      });
      listEl.appendChild(card);
    }
  }

  function renderWorldPhotos() {
    const grid = document.getElementById('worldPhotosGrid');
    if (!grid) return;
    grid.innerHTML = '';
    if (!currentWorldPhotos.length) {
      grid.innerHTML = '<div class="pet-empty-state" style="grid-column:1/-1;">ยังไม่มีรูปในคลัง — กด “📷 อัปโหลดรูปจริง” เพื่อเก็บภาพน้องตัวจริงไว้ให้ AI ส่งได้ตลอดครับ</div>';
      return;
    }
    const tagNames = {
      dog: 'น้องหมา', cat: 'น้องแมว', rabbit: 'กระต่าย', hamster: 'แฮมสเตอร์',
      bird: 'นก', fish: 'ปลา', turtle: 'เต่า', sugar_glider: 'ชูการ์',
      hedgehog: 'เม่นแคระ', reptile: 'สัตว์เลื้อยคลาน', chicken: 'ไก่/เป็ด',
      other: 'สัตว์เลี้ยง', home: 'บ้าน/สวน', food: 'ของกิน', general: 'ทั่วไป',
    };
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

  document.getElementById('addPetBtn')?.addEventListener('click', async () => {
    const type = document.getElementById('newPetType')?.value || 'dog';
    const name = (document.getElementById('newPetName')?.value || '').trim();
    const breedSelVal = document.getElementById('newPetBreed')?.value || '';
    const customBreed = (document.getElementById('newPetCustomBreed')?.value || '').trim();
    const breed = breedSelVal === '__custom__' || type === 'other' ? customBreed : breedSelVal;
    const notes = (document.getElementById('newPetNotes')?.value || '').trim();
    if (!name) return typeof showToast === 'function' && showToast('กรุณาใส่ชื่อสัตว์เลี้ยงก่อนครับ');
    currentWorldData.pets = currentWorldData.pets || [];
    currentWorldData.pets.push({ id: `pet_${Date.now()}`, type, name, breed, notes });
    try {
      await saveWorldToServer();
      document.getElementById('newPetName').value = '';
      document.getElementById('newPetNotes').value = '';
      if (document.getElementById('newPetCustomBreed')) document.getElementById('newPetCustomBreed').value = '';
      renderWorldPets();
      if (typeof showToast === 'function') showToast(`เพิ่ม "${name}" เข้าบ้านเรียบร้อยแล้วครับ`);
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
