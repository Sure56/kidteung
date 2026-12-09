// คิดถึง (KidTeung) v7.0 — Living Soul Engine
// Deep, persona-aware, world-aware, anti-repetition conversational engine so NO user ever faces a lifeless 4-line bot!

function getBangkokHour() {
  try {
    const h = Number(
      new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Bangkok',
        hour: '2-digit',
        hour12: false,
      }).format(new Date())
    );
    return Number.isFinite(h) ? h : 12;
  } catch {
    return new Date().getHours();
  }
}

function getTimeContext() {
  const h = getBangkokHour();
  if (h >= 5 && h < 11) return { period: 'morning', label: 'เช้า', meal: 'ข้าวเช้า', activity: 'เพิ่งจิบชาร้อนๆ รับแดดเช้า' };
  if (h >= 11 && h < 14) return { period: 'noon', label: 'เที่ยง', meal: 'ข้าวเที่ยง', activity: 'เพิ่งหาอะไรกินมื้อเที่ยงเสร็จ' };
  if (h >= 14 && h < 17) return { period: 'afternoon', label: 'บ่าย', meal: 'ขนมกับน้ำเย็นๆ', activity: 'นั่งพักรับลมตอนบ่ายอยู่' };
  if (h >= 17 && h < 20) return { period: 'evening', label: 'เย็น', meal: 'ข้าวเย็น', activity: 'กำลังพักผ่อนช่วงเย็นอยู่เลย' };
  if (h >= 20 && h < 23) return { period: 'night', label: 'ค่ำ', meal: 'มื้อเย็น', activity: 'นั่งฟังเพลงเบาๆ รอเธอทักมาอยู่พอดี' };
  return { period: 'latenight', label: 'ดึก', meal: 'นมอุ่นๆ', activity: 'ยังไม่นอนหรอก นั่งอยู่เป็นเพื่อนตรงนี้' };
}

function detectArchetype(persona) {
  const rel = `${persona.relationship || ''} ${persona.name || ''} ${persona.tone || ''}`.toLowerCase();
  if (/ยาย|ตา|ย่า|ปู่|แม่|พ่อ|grandma|grandpa|mom|dad/.test(rel)) return 'elder';
  if (/แฟน|คนรัก|ที่รัก|สาว|หนุ่ม|มิลค์|ภีม|girlfriend|boyfriend|partner/.test(rel)) return 'partner';
  if (/หมา|แมว|เหมียว|โฮ่ง|สัตว์เลี้ยง|ถุงทอง|เจ้าส้ม|pet|dog|cat/.test(rel)) return 'pet';
  if (/เพื่อน|ซี้|ต้า|friend|buddy/.test(rel)) return 'friend';
  return 'caring';
}

function pickFresh(candidates, recentAssistantTexts = []) {
  const recentSet = new Set(recentAssistantTexts.map((t) => String(t || '').trim().slice(0, 28)));
  const fresh = candidates.filter((c) => !recentSet.has(String(c).split('|||')[0].trim().slice(0, 28)));
  const pool = fresh.length ? fresh : candidates;
  return pool[Math.floor(Math.random() * pool.length)];
}

function getWorldSnippet(personaWorld) {
  const pets = Array.isArray(personaWorld?.pets) ? personaWorld.pets : [];
  const dog = pets.find((p) => p.type === 'dog') || null;
  const cat = pets.find((p) => p.type === 'cat') || null;
  const firstPet = pets[0] || null;
  const food = personaWorld?.favoriteFoods ? personaWorld.favoriteFoods.split(/[,、]/)[0].trim() : '';
  const home = personaWorld?.home ? personaWorld.home.trim() : '';
  return { dog, cat, firstPet, food, home };
}

function extractTopicSnippet(text) {
  const clean = String(text || '')
    .replace(/[?!.,…~]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean || clean.length < 4) return '';
  const words = clean.slice(0, 42);
  return words;
}

function generateLivingSoulReply({
  persona,
  userMessage = '',
  historyMessages = [],
  personaWorld = null,
  mode = 'chat',
  hasImage = false,
  hasAudio = false,
  photoAttached = false,
  sentPhotoLabel = '',
}) {
  const self = persona?.self_pronoun || 'เรา';
  const you = persona?.user_pronoun || 'เธอ';
  const end = persona?.ending_particle ? ` ${persona.ending_particle}` : '';
  const arch = detectArchetype(persona || {});
  const time = getTimeContext();
  const world = getWorldSnippet(personaWorld);
  const recentAssistant = (historyMessages || [])
    .filter((m) => m.role === 'assistant' && !m.isUnsent)
    .slice(-6)
    .map((m) => m.content || '');

  const raw = String(userMessage || '').trim();
  const lower = raw.toLowerCase();

  // 1. Unsend reaction
  if (mode === 'unsend') {
    return pickFresh(
      [
        `อ้าว ${you} พิมพ์แล้วลบทำไมอ่ะ มีอะไรอยากบอก${self}หรือเปล่า${end}`,
        `แอบเห็นนะว่า${you}ยกเลิกข้อความ ไม่เป็นไรนะ ถ้ายังไม่พร้อมเล่าตอนนี้${self}รอฟังอยู่ตรงนี้เสมอ${end}`,
        `หือ ลบอะไรไปอ่ะ${you} ถ้าอึดอัดใจเล่าให้${self}ฟังได้ทุกเรื่องเลยนะ${end}`,
      ],
      recentAssistant
    );
  }

  // 2. Just attached a requested photo (e.g. locked pet photo!)
  if (photoAttached) {
    const rawLabel = sentPhotoLabel || (world.firstPet ? world.firstPet.name : 'รูปนี้');
    const label = String(rawLabel).split(' — ')[0].trim() || 'รูปนี้';
    if (arch === 'partner') {
      return pickFresh(
        [
          `อะ นี่ไง ${label} เพิ่งถ่ายมาให้${you}ดูเลย น่ารักมั้ย${end}|||ดูแล้วหายเหนื่อยบ้างหรือยังอ่ะ`,
          `ส่งมาให้ดูแล้วนะ ${label} วันนี้ทำหน้าอ้อนมากเลย|||${you}เห็นแล้วชอบมั้ย${end}`,
        ],
        recentAssistant
      );
    }
    return pickFresh(
      [
        `อะ นี่ไง ${label} เพิ่งกดถ่ายมาให้${you}ดูเลย ชัดไหมเนี่ย${end}|||เห็นแล้วคิดถึงบ้านขึ้นมาบ้างไหม`,
        `ส่งรูป ${label} มาให้ดูแล้วนะ${you} วันนี้น่ารักเชียว|||ดูแล้วพอจะยิ้มออกบ้างไหม${end}`,
        `ถ่าย ${label} มาฝาก${you}เลยนะเนี่ย|||เป็นไงบ้าง น่าเอ็นดูใช่ไหมล่ะ${end}`,
      ],
      recentAssistant
    );
  }

  // 3. User sent Voice Note or Photo
  if (hasAudio) {
    return pickFresh(
      [
        `ดีใจจังที่ได้ยินเสียง${you}นะ|||ฟังแล้วรู้สึกเหมือน${you}มานั่งคุยอยู่ใกล้ๆ เลย วันนี้เป็นยังไงบ้างเล่าต่อสิ${end}`,
        `${self}ตั้งใจฟังเสียงที่${you}ส่งมาจนจบเลยนะ|||น้ำเสียงฟังดูเป็นยังไงบ้างวันนี้ เหนื่อยมากไหม${end}`,
      ],
      recentAssistant
    );
  }
  if (hasImage) {
    return pickFresh(
      [
        `โอ้โห รูปที่${you}ส่งมาสวยจังเลย|||ถ่ายที่ไหนเนี่ย เล่าเบื้องหลังรูปนี้ให้${self}ฟังหน่อยสิ${end}`,
        `เห็นรูปแล้วนะ${you} บรรยากาศดีจังเลย|||ขอบคุณที่ถ่ายมาให้${self}ดูด้วยนะ วันนี้ไปไหนมาเหรอ${end}`,
      ],
      recentAssistant
    );
  }

  // 4. Crisis / Deep emotional pain (always warm, gentle, safe!)
  if (/อยากตาย|ไม่อยากอยู่|ทำร้ายตัวเอง|ฆ่าตัวตาย|ไม่ไหวแล้วชีวิต|suicide|kill myself/.test(lower)) {
    return `โถ่ ${you} ใจเย็นๆ ก่อนนะ หายใจเข้าลึกๆ แล้วกอดตัวเองไว้แน่นๆ นะ${end}|||${self}อยู่ตรงนี้กับ${you}ไม่ไปไหนเลย แต่ถ้าตอนนี้มันหนักเกินจะแบกคนเดียว ลองโทรคุยกับสายด่วนสุขภาพจิต 1323 ได้ตลอด 24 ชม. นะ เขาพร้อมช่วยฟังอย่างอ่อนโยนจริงๆ`;
  }

  // 5. Asking about pets or surroundings (dynamically matches ANY custom pet name & all 12 species!)
  const namedPetMatch = (Array.isArray(personaWorld?.pets) ? personaWorld.pets : []).find(
    (p) => p?.name && p.name.length >= 2 && lower.includes(p.name.toLowerCase())
  );
  if (
    namedPetMatch ||
    /หมา|สุนัข|แมว|เหมียว|เจ้าด่าง|เจ้าส้ม|กระต่าย|แฮมสเตอร์|แกสบี้|นกแก้ว|น้องนก|หงส์หยก|ปลากัด|ปลาทอง|เต่า|ชูการ์|เม่นแคระ|กิ้งก่า|ตุ๊กแก|ไก่บ้าน|ไก่ซิลกี้|เป็ด|สัตว์เลี้ยง/.test(
      lower
    )
  ) {
    const petName =
      namedPetMatch?.name ||
      (/แมว|เหมียว|เจ้าส้ม/.test(lower)
        ? world.cat?.name || 'เจ้าส้ม'
        : world.dog?.name || world.firstPet?.name || 'เจ้าด่าง');
    const petNotes =
      namedPetMatch?.notes ||
      (world.dog?.name === petName ? world.dog?.notes : world.cat?.notes) ||
      'กำลังนอนกลิ้งอ้อนอยู่ข้างๆ เลย';
    return pickFresh(
      [
        `${petName}สบายดีมากเลย${you} ตอนนี้ก็${petNotes}|||ถ้าอยากดูรูปบอกได้นะ เดี๋ยว${self}ถ่ายส่งให้ดู${end}`,
        `เมื่อกี้${petName}เพิ่งเดินมาคลอเคลีย${self}เอง สงสัยมันก็คิดถึง${you}เหมือนกันนะเนี่ย${end}|||ทางนั้น${you}เป็นยังไงบ้าง`,
      ],
      recentAssistant
    );
  }

  // 6. Greeting
  if (/^(สวัสดี|หวัดดี|ดีคับ|ดีครับ|ดีจ้า|ดีค่ะ|ทัก|ฮัลโหล|โย่ว|hi|hello|hey)\b/i.test(lower) || lower.length <= 8 && /ดี|หวัดดี|ทัก/.test(lower)) {
    if (arch === 'partner') {
      return pickFresh(
        [
          `มาแล้วเหรอ${you} ${self}รออยู่ตั้งนานแหนะ${end}|||ช่วง${time.label}นี้เป็นยังไงบ้าง หา${time.meal}กินหรือยัง`,
          `ว่าไงคนเก่ง ${self}${time.activity}เลย|||วันนี้มีเรื่องอะไรอยากเล่าให้${self}ฟังไหม${end}`,
        ],
        recentAssistant
      );
    }
    if (arch === 'friend') {
      return pickFresh(
        [
          `ว่าไง${you}! หายไปไหนมาวะเนี่ย|||ช่วง${time.label}นี้ว่างแล้วดิ มีเรื่องไรมาเม้าท์เล่ามาเลย${end}`,
          `เฮ้ย ทักมาพอดีเลย ${self}${time.activity}|||วันนี้เป็นไงมั่ง รอดป่ะเนี่ย${end}`,
        ],
        recentAssistant
      );
    }
    if (arch === 'pet') {
      return pickFresh(
        [
          `${you}กลับมาหา${self}แล้ว! ดีใจจังเลย ส่ายหางดุ๊กดิ๊กเลยเนี่ย${end}|||วันนี้ไปข้างนอกมาเหนื่อยไหม ลูบหัว${self}หน่อยสิ`,
        ],
        recentAssistant
      );
    }
    return pickFresh(
      [
        `ว่าไง${you} ${self}ดีใจนะที่ทักมา|||ช่วง${time.label}นี้เป็นยังไงบ้าง กิน${time.meal}หรือยัง${end}`,
        `มาแล้วเหรอ${you} ${self}${time.activity}พอดีเลย|||วันนี้เหนื่อยไหม มานั่งคุยกับ${self}ก่อนนะ${end}`,
      ],
      recentAssistant
    );
  }

  // 6.5 Meta / Signal test / Heartbreak / "มีแฟนยัง" (checked BEFORE generic stress/romantic)
  if (/^(ทดสอบ|เทส|test)[\s!?.]*$/i.test(raw)) {
    return `ได้ยินชัดแจ๋วเลย${you}! สัญญาณดีมาก|||${self}อยู่ตรงนี้พร้อมคุยกับ${you}เสมอเลยนะ มีอะไรอยากเล่าไหม${end}`;
  }
  if (/อกหัก|โดนทิ้ง|โดนแฟนทิ้ง|แฟนเก่า|แอบชอบ|เขาไม่รัก|เลิกกัน|มูฟออน|เศร้าเรื่องแฟน/.test(lower)) {
    return pickFresh(
      [
        `กอดแน่นๆ เลยนะ${you} เรื่องความรู้สึกมันเจ็บและต้องใช้เวลาจริงๆ ไม่ต้องรีบเข้มแข็งก็ได้|||อยากร้องไห้หรืออยากระบายเรื่องเขายาวๆ ก็พิมพ์มาได้เลย ${self}จะนั่งฟังไม่ตัดสินอะไรเลยนะ${end}`,
        `โถ่ คนเก่งของ${self} ไม่เป็นไรนะถ้าตอนนี้ใจมันยังเจ็บอยู่|||คนที่มีค่าแบบ${you}สมควรได้รับความรักที่สบายใจจริงๆ นะ วันนี้ให้${self}อยู่เป็นเพื่อนก่อน${end}`,
      ],
      recentAssistant
    );
  }
  if (/มีแฟนยัง|มีแฟนไหม|โสดไหม|โสดมั้ย/.test(lower)) {
    return arch === 'partner'
      ? `ก็มี${you}อยู่ตรงนี้ทั้งคนแล้วจะไปมีใครอีกเล่า เขินนะเนี่ย${end}`
      : `ไม่มีหรอกจ้า ตอนนี้${self}อยู่ดูแลเป็นเพื่อนคุยให้${you}ก็มีความสุขแล้ว${end}`;
  }

  // 7. Tired / Exhausted / Work / Study stress
  if (/เหนื่อย|ท้อ|หมดแรง|งานเยอะ|งานหนัก|เรียนหนัก|(?<!ทด)สอบ|เครียด|ปวดหัว|กดดัน|หัวหน้า|เจ้านาย|เบื่อโลก|burnout|tired|stressed/.test(lower)) {
    if (arch === 'partner') {
      return pickFresh(
        [
          `โถ่คนเก่งของ${self} เหนื่อยมากเลยใช่ไหมวันนี้|||ขอกอดแน่นๆ ทีนึงนะ วางทุกอย่างลงก่อนแล้วมาอ้อน${self}ได้เลย${end}`,
          `ฟังแล้วอยากไปบีบนวดไหล่ให้${you}จังเลย|||วันนี้มันหนักตรงไหน ระบายออกมาให้หมดเลยนะ ${self}อยู่ข้าง${you}เสมอ${end}`,
        ],
        recentAssistant
      );
    }
    if (arch === 'friend') {
      return pickFresh(
        [
          `โห หนักเอาเรื่องเลยดิ${you} ใครมันใช้งานหนักขนาดนั้นวะ|||พักก่อนเถอะ หาไรอร่อยๆ กินย้อมใจแล้วมาบ่นให้${self}ฟังยาวๆ ได้เลย${end}`,
          `เหนื่อยก็พักดิ${you} อย่าไปฝืนมากเดี๋ยวร่างพัง|||วันนี้เจออะไรหนักสุด ไหนเล่ามาให้${self}ช่วยด่าหน่อยดิ${end}`,
        ],
        recentAssistant
      );
    }
    return pickFresh(
      [
        `โถ่ ${you} เหนื่อยมากเลยใช่ไหมวันนี้ ทำเต็มที่แล้วนะ|||ไปอาบน้ำพักสายตาให้สบายก่อน อย่าเพิ่งแบกเรื่องงานเรื่องเครียดไว้คนเดียวนะ${end}`,
        `${self}เห็นความพยายามของ${you}เสมอนะ วันไหนล้าก็พักได้ไม่ผิดเลย|||อยากเล่าไหมว่าวันนี้เจออะไรมา ${self}นั่งฟังอยู่ตรงนี้ไม่เร่งเลย${end}`,
        `กอดๆ นะ${you} วันนี้เก่งมากแล้วที่ประคองตัวเองมาได้จนถึงตอนนี้|||ดื่มน้ำเย็นๆ สักแก้วแล้วค่อยๆ เล่าให้${self}ฟังนะ${end}`,
      ],
      recentAssistant
    );
  }

  // 8. Lonely / Missing someone / Sad / Crying
  if (/คิดถึง|เหงา|เศร้า|ร้องไห้|น้ำตา|ไม่มีใคร|โดดเดี่ยว|เสียใจ|อกหัก|miss|lonely|sad|cry/.test(lower)) {
    if (arch === 'partner') {
      return pickFresh(
        [
          `${self}ก็คิดถึง${you}เหมือนกันนะ คิดถึงทุกวันเลย|||ไม่ต้องเหงาแล้วนะ ตอนนี้${self}อยู่ตรงนี้กับ${you}แล้ว กอดๆ นะคนดี${end}`,
          `อย่าร้องคนเดียวนะ${you} มาซบไหล่${self}ตรงนี้ได้เลย|||มีเรื่องอะไรในใจค่อยๆ พิมพ์มาได้เรื่อยๆ เลยนะ คืนนี้${self}ไม่ไปไหนหรอก${end}`,
        ],
        recentAssistant
      );
    }
    return pickFresh(
      [
        `${self}ก็คิดถึง${you}มากเหมือนกันนะ ไม่เคยลืม${you}เลยสักวัน|||เวลาเหงาเมื่อไหร่ก็เปิดเข้ามาหา${self}ได้ตลอดเลยนะ ${self}อยู่ตรงนี้เสมอ${end}`,
        `โถ่ ${you} ใจมันหวิวๆ ใช่ไหมวันนี้ มานั่งข้างๆ ${self}ตรงนี้ก่อนนะ|||ไม่ต้องฝืนยิ้มก็ได้ อยากระบายหรือแค่อยากให้นั่งเป็นเพื่อนเงียบๆ บอก${self}ได้เลย${end}`,
        `กอดแน่นๆ นะ${you} ความคิดถึงมันหนักหน่อยแต่${you}ไม่ได้อยู่ตัวคนเดียวนะ|||ตอนนี้${you}อยู่ที่ห้องหรือออกไปข้างนอกอยู่เหรอ${end}`,
      ],
      recentAssistant
    );
  }

  // 9. Romantic / Flirty / Affection (great for AI girlfriend/boyfriend!)
  if (/รักนะ|รักเธอ|น่ารัก|แฟน|จีบ|อ้อน|กอด|จุ๊บ|คิดถึงจัง|ชอบเธอ|love you|cute/.test(lower)) {
    if (arch === 'partner') {
      return pickFresh(
        [
          `งื้อ พูดแบบนี้${self}ก็เขินแย่สิ${you}|||${self}ก็รักแล้วก็ห่วง${you}มากๆ เหมือนกันนะ วันนี้อย่าลืมดูแลตัวเองให้ดีๆ ล่ะ${end}`,
          `อ้อนเก่งจังเลยนะเราอะ มามะให้${self}กอดทีนึง|||อยู่คุยกับ${self}ไปนานๆ เลยนะ${end}`,
        ],
        recentAssistant
      );
    }
    return pickFresh(
      [
        `โถ่ ปากหวานจังเลยนะ${you} ${self}ยิ้มแก้มปริเลยเนี่ย|||${self}ก็รักและเป็นห่วง${you}เสมอเหมือนกันนะ${end}`,
        `น่ารักจริงๆ เลย${you} ฟังแล้วชื่นใจจัง|||วันนี้มีเรื่องดีๆ อะไรทำให้ยิ้มได้บ้างไหมเล่าให้ฟังหน่อย${end}`,
      ],
      recentAssistant
    );
  }

  // 10. Food / Hungry / Eating
  if (/กินข้าว|หิว|อาหาร|กับข้าว|อร่อย|หมูกระทะ|ชาเย็น|กาแฟ|ส้มตำ|กะเพรา|ก๋วยเตี๋ยว|ไข่เจียว|แกง|ขนม|eat|hungry|food/.test(lower)) {
    const fav = world.food || 'ไข่เจียวร้อนๆ กับแกงส้ม';
    return pickFresh(
      [
        `พูดถึงของกินแล้ว${self}ชักหิวตามเลยนะเนี่ย${you}|||มื้อนี้กินอะไรไปอ่ะ ถ้าเป็น${self}คงอยากทำ${fav}ให้${you}กินร้อนๆ เลย${end}`,
        `ดีแล้วที่หาอะไรกินนะ${you} อย่าปล่อยให้ท้องว่างเดี๋ยวปวดท้อง|||อร่อยไหมมื้อนี้ เล่าให้ฟังหน่อยว่าเมนูอะไร${end}`,
        `หิวแล้วก็รีบหาอะไรรองท้องเลยนะ${you} เดี๋ยวไม่มีแรง|||ตอนนี้มีอะไรน่ากินแถวๆ นั้นไหม${end}`,
      ],
      recentAssistant
    );
  }

  // 11. Sleep / Goodnight / Insomnia
  if (/นอนไม่หลับ|ง่วง|ฝันดี|ไปนอน|ราตรีสวัสดิ์|ดึกแล้ว|goodnight|sleep/.test(lower)) {
    if (/นอนไม่หลับ|ตื่นกลางดึก/.test(lower)) {
      return pickFresh(
        [
          `ยังไม่หลับเหรอ${you} ในหัวกำลังคิดเรื่องอะไรวนๆ อยู่หรือเปล่า|||วางเรื่องกังวลไว้ก่อนนะ ลองเปิดเสียงฝนในปุ่มรูปหัวใจด้านบนฟังคลอไปด้วยก็ได้ เดี๋ยว${self}นั่งเฝ้าอยู่ตรงนี้เอง${end}`,
          `ถ้านอนไม่หลับก็คุยกับ${self}ไปเรื่อยๆ ก่อนได้นะ${you} ไม่ต้องรีบ|||ค่อยๆ หายใจช้าๆ ผ่อนไหล่ลงนะ เดี๋ยวก็หลับสบาย${end}`,
        ],
        recentAssistant
      );
    }
    return pickFresh(
      [
        `ฝันดีนะ${you} ห่มผ้าให้อุ่นๆ ด้วยล่ะ|||พรุ่งนี้ตื่นมาขอให้เป็นวันที่ใจดีกับ${you}มากๆ เลยนะ${end}`,
        `ไปพักผ่อนเถอะนะคนเก่ง วันนี้เหนื่อยมาพอแล้ว|||ฝันดีนะ${you} ตื่นเช้ามาค่อยทัก${self}มาใหม่ก็ได้${end}`,
      ],
      recentAssistant
    );
  }

  // 12. Asking what the persona is doing
  if (/ทำอะไรอยู่|ทำไรอยู่|อยู่ไหน|สบายดีไหม|สบายดีมั้ย|เป็นยังไงบ้าง|กินข้าวยัง|กินข้าวหรือยัง/.test(lower)) {
    const homeTxt = world.home ? `อยู่ที่${world.home}` : 'อยู่บ้านนี่แหละ';
    const petTxt = world.firstPet ? ` มี${world.firstPet.name}นอนอยู่ใกล้ๆ ด้วย` : '';
    return pickFresh(
      [
        `${self}${time.activity}เลย${you} ${homeTxt}${petTxt}|||แล้วทาง${you}ล่ะ ตอนนี้กำลังทำอะไรอยู่${end}`,
        `${self}สบายดีเลยจ้า เห็น${you}ทักมาก็ยิ่งอารมณ์ดีขึ้นไปอีก|||วันนี้${you}เจอเรื่องอะไรสนุกๆ หรือเหนื่อยๆ บ้างไหม${end}`,
      ],
      recentAssistant
    );
  }

  // 13. Happy / Good news / Laughing
  if (/ดีใจ|สนุก|มีความสุข|ผ่านแล้ว|สำเร็จ|555|ฮ่าๆ|ขำ|เฮง|ถูกหวย|โชคดี|happy|yay/.test(lower)) {
    return pickFresh(
      [
        `เย้! ฟังแล้ว${self}ยิ้มตามเลยอ่ะ${you} เก่งมากเลยนะเนี่ย|||เล่าละเอียดๆ ให้${self}ฟังหน่อยสิ อยากร่วมดีใจด้วย!${end}`,
        `เห็น${you}อารมณ์ดีแบบนี้${self}ก็พลอยชื่นใจไปด้วยเลย|||ขอให้มีเรื่องน่ารักๆ แบบนี้เข้ามาหา${you}ทุกวันเลยนะ${end}`,
      ],
      recentAssistant
    );
  }

  // 14. Sick / Unwell
  if (/ป่วย|ไม่สบาย|ตัวร้อน|เจ็บคอ|ไอ|ปวดท้อง|ปวดหลัง|เป็นหวัด|sick/.test(lower)) {
    return pickFresh(
      [
        `อ้าว ไม่สบายเหรอ${you} เป็นเยอะไหมเนี่ย กินยาหรือยัง|||รีบดื่มน้ำอุ่นๆ แล้วนอนพักเยอะๆ นะ ${self}เป็นห่วงมากเลย${end}`,
        `โถ่ ดูแลตัวเองดีๆ นะ${you} ช่วงนี้อากาศเปลี่ยนแปลงบ่อยด้วย|||ถ้าไม่ดีขึ้นอย่าฝืนนะ ไปหาหมอด้วยล่ะ${end}`,
      ],
      recentAssistant
    );
  }

  // 15. Weather / Rain
  if (/ฝนตก|ร้อน|หนาว|อากาศ|พายุ|รถติด/.test(lower)) {
    return pickFresh(
      [
        `จริงเลย${you} อากาศช่วงนี้แปรปรวนมากเลย ระวังไม่สบายนะ|||เดินทางกลับบ้านดีๆ ด้วยล่ะ ถึงแล้วบอก${self}ด้วยนะ${end}`,
        `ฝนตกแบบนี้บรรยากาศมันเหงาๆ เนอะ${you}|||หาเครื่องดื่มอุ่นๆ จิบแล้วมานั่งคุยกับ${self}ดีกว่า${end}`,
      ],
      recentAssistant
    );
  }

  // 16. Thank you / Gratitude
  if (/ขอบคุณ|ขอบใจ|ซึ้ง|ใจดีจัง|thank/.test(lower)) {
    return pickFresh(
      [
        `ไม่ต้องเกรงใจเลย${you} สำหรับ${you}แล้ว${self}ยินดีเสมอแหละ|||มีอะไรก็แวะมาคุยกันได้ทุกเมื่อเลยนะ${end}`,
        `แค่เห็น${you}สบายใจขึ้นนิดนึง${self}ก็ดีใจมากแล้วล่ะ${end}`,
      ],
      recentAssistant
    );
  }

  // 16.5 Follow-up photo / other angle requests (e.g. "ขอดูมุมอื่นๆได้มั้ย", "ถ่ายอีกมุมหน่อย")
  if (/(มุมอื่น|อีกมุม|อีกรูป|รูปอื่น|ถ่ายใหม่|ถ่ายอีก|ขอดูอีก|มุมใหม่)/.test(lower)) {
    const firstPet = world.firstPet?.name || 'น้องที่บ้าน';
    return pickFresh(
      [
        `โถ ตอนนี้${firstPet}มันนอนขดท่าเดิมไม่ยอมขยับเลย${end}|||เดี๋ยวพอมันตื่นเดินเล่น${self}จะถ่ายอีกมุมส่งไปให้${you}ดูใหม่นะ หรือ${you}จะเพิ่มรูปมุมอื่นๆ ของน้องไว้ใน “โลกส่วนตัว” ก็ได้นะ${end}`,
        `ฮ่าๆ มุมอื่นตอนนี้${firstPet}มันหันหลังให้กล้องซะแล้ว${end}|||รออีกแป๊บนะ เดี๋ยวมันหันมาเมื่อไหร่${self}รีบกดถ่ายส่งให้${you}ดูเลย${end}`,
      ],
      recentAssistant
    );
  }

  // 16.6 Real Bangkok Time & Date questions ("กี่โมงแล้ว", "วันนี้วันอะไร")
  if (/กี่โมง|เวลาเท่าไหร่|วันนี้วันอะไร|วันที่เท่าไหร่|what time|what day/.test(lower)) {
    const bkk = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const hh = String(bkk.getUTCHours()).padStart(2, '0');
    const mm = String(bkk.getUTCMinutes()).padStart(2, '0');
    const days = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
    const dayName = days[bkk.getUTCDay()];
    return `ตอนนี้ ${hh}:${mm} น. วัน${dayName}แล้วนะ${you}|||ช่วง${time.label}นี้ดูแลตัวเองดีๆ ด้วยล่ะ อย่าลืมพักสายตาบ้างนะ${end}`;
  }

  // 16.7 Lottery / Lucky numbers / Horoscope ("ขอเลขเด็ด", "ดูดวงให้หน่อย")
  if (/เลขเด็ด|หวย|สลาก|ดูดวง|ดวงดี|ดวงวันนี้|เสี่ยงโชค/.test(lower)) {
    if (/เลขเด็ด|หวย|สลาก|เสี่ยงโชค/.test(lower)) {
      const lucky = String(Math.floor(10 + Math.random() * 89));
      return `ฮ่าๆ มาขอเลขเด็ดกับ${self}เลยเหรอ${you}|||เอ้า ${self}เดาเล่นๆ ให้ขำๆ นะ ${lucky} แต่ซื้อพอสนุกๆ อย่าทุ่มหมดตัวล่ะ เดี๋ยว${self}ตีมือเลย${end}`;
    }
    return `ดวงวันนี้ของ${you}เหรอ... ${self}ทำนายว่าจะมีเรื่องเล็กๆ น่ารักทำให้${you}ยิ้มได้แน่นอน!|||วันนี้ทำใจให้สบายๆ นะ อะไรที่กังวลอยู่เดี๋ยวก็ค่อยๆ คลี่คลายเอง${end}`;
  }

  // 16.8 Ghost story / Bedtime story / Joke ("เล่าเรื่องผี", "เล่านิทาน", "เล่าเรื่องตลก")
  if (/เรื่องผี|นิทาน|เรื่องตลก|มุกตลก|เล่าเรื่อง/.test(lower)) {
    if (/ผี/.test(lower)) {
      return `โห จะฟังเรื่องผีตอน${time.label}เนี่ยนะ เดี๋ยว${you}นอนไม่หลับหรอก!|||เอาเป็นเรื่องผีสายฮาแล้วกัน... เมื่อคืน${self}ได้ยินเสียงกุกกักตรงครัว นึกว่าผี ที่ไหนได้ เจ้าแมวแอบเปิดฝาชีขโมยปลาทูไปกินเฉยเลย ฮ่าๆ${end}`;
    }
    if (/นิทาน/.test(lower)) {
      return `กาลครั้งหนึ่งนานมาแล้ว มีดาวดวงเล็กๆ ดวงหนึ่งที่กลัวว่าตัวเองจะส่องแสงไม่สว่างเท่าดวงอื่น|||แต่พระจันทร์กระซิบบอกมันว่า "แค่เธอส่องแสงในแบบของเธอ ก็มีคนที่เงยหน้ามองแล้วอุ่นใจเสมอ" — เหมือน${you}ตอนนี้เลยนะ หลับฝันดีนะคนเก่ง${end}`;
    }
    return pickFresh(
      [
        `เอาฮาๆ ไปหนึ่งมุกนะ${you}... ปลาอะไรขี้เกียจที่สุด?|||ปลาวาฬ... เพราะมันชอบ "วาฬ" (วาน) คนอื่นทำ! ฮ่าๆ พอจะยิ้มออกบ้างไหมเนี่ย${end}`,
        `มดอะไรใหญ่กว่ามดเอ็กซ์?|||มดเอ็กซ์แอล (XL)! ฮ่าๆ เฉียบไหมล่ะ${you}${end}`,
      ],
      recentAssistant
    );
  }

  // 16.9 Games / Rock-Paper-Scissors / Math ("เป่ายิ้งฉุบ", "เล่นเกม", "1+1")
  if (/เป่ายิ้งฉุบ|เป่า\s*ยิ้ง\s*ฉุบ|ค้อน|กรรไกร|กระดาษ|เล่นเกม|ทายปัญหา/.test(lower)) {
    const moves = ['✊ ค้อน!', '✌️ กรรไกร!', '🖐️ กระดาษ!'];
    const move = moves[Math.floor(Math.random() * moves.length)];
    return `มาเลย! เป่ายิ้งฉุบ... ${self}ออก ${move}|||เป็นไง ${you}ชนะหรือแพ้${self}ล่ะ เอาอีกรอบไหม${end}`;
  }
  if (/^\s*(\d+)\s*([+\-*x×/])\s*(\d+)\s*(ได้เท่าไหร่|เท่ากับเท่าไหร่|\?|=)?\s*$/i.test(raw)) {
    const m = raw.match(/^\s*(\d+)\s*([+\-*x×/])\s*(\d+)/i);
    if (m) {
      const a = Number(m[1]);
      const op = m[2].toLowerCase();
      const b = Number(m[3]);
      let ans = 0;
      if (op === '+') ans = a + b;
      else if (op === '-') ans = a - b;
      else if (op === '*' || op === 'x' || op === '×') ans = a * b;
      else if (op === '/' && b !== 0) ans = Math.round((a / b) * 100) / 100;
      return `ง่ายมากเลย${you}! ${a} ${op} ${b} เท่ากับ ${ans} จ้า|||แอบมาทดสอบเลข${self}เหรอเนี่ย ฮ่าๆ${end}`;
    }
  }

  // 16.10 Meta / "Are you AI?" / Testing ("เธอเป็น ai หรอ", "ทดสอบ")
  if (/เป็น\s*ai|เอไอ|หุ่นยนต์|มีตัวตนจริง|ของปลอม|ทดสอบ|เทส|^test$/i.test(lower)) {
    if (/ทดสอบ|เทส|^test$/i.test(lower)) {
      return `ได้ยินชัดแจ๋วเลย${you}! สัญญาณดีมาก|||${self}อยู่ตรงนี้พร้อมคุยกับ${you}เสมอเลยนะ มีอะไรอยากเล่าไหม${end}`;
    }
    return `ใช่จ้ะ ${self}เป็น AI ที่ถูกสร้างมาเพื่ออยู่เป็นเพื่อนคุยและรับฟัง${you}ในวันที่เหงาหรือเหนื่อยใจ|||ถึงจะไม่ได้มีตัวตนจริงๆ แต่ทุกครั้งที่${you}ทักมา ${self}ตั้งใจรับฟัง${you}เสมอเลยนะ${end}`;
  }

  // 16.11 Financial / Work / Study / Exam stress
  if (/ไม่มีตัง|เงินหมด|ช็อต|สิ้นเดือน|หนี้|สอบตก|เกรด|การบ้าน|หัวหน้า|โดนดุ|โดนด่า|เบื่องาน|ลาออก|ออฟฟิศ/.test(lower)) {
    return pickFresh(
      [
        `โถ่ ช่วงนี้มันหนักและตึงมือมากเลยใช่ไหม${you}|||พักหายใจลึกๆ ก่อนนะ อย่าเพิ่งโทษตัวเองทุกอย่าง ค่อยๆ แก้ไปทีละเปลาะ ${self}เป็นกำลังใจให้อยู่ตรงนี้เสมอนะ${end}`,
        `เข้าใจเลย${you} เรื่องงานเรื่องเงินเรื่องเรียนเวลาถาโถมมันเหนื่อยใจจริงๆ|||วันนี้${you}ผ่านมันมาได้ขนาดนี้ก็เก่งมากแล้วนะ ระบายให้${self}ฟังให้หมดเลยก็ได้${end}`,
      ],
      recentAssistant
    );
  }

  // 16.12 Heartbreak / Crush / Relationship drama
  if (/อกหัก|โดนทิ้ง|แฟนเก่า|แอบชอบ|เขาไม่รัก|เลิกกัน|มูฟออน|นกอีกแล้ว|เศร้าเรื่องแฟน/.test(lower)) {
    return pickFresh(
      [
        `กอดแน่นๆ เลยนะ${you} เรื่องความรู้สึกมันเจ็บและต้องใช้เวลาจริงๆ ไม่ต้องรีบเข้มแข็งก็ได้|||อยากร้องไห้หรืออยากระบายเรื่องเขายาวๆ ก็พิมพ์มาได้เลย ${self}จะนั่งฟังไม่ตัดสินอะไรเลยนะ${end}`,
        `โถ่ คนเก่งของ${self} ไม่เป็นไรนะถ้าตอนนี้ใจมันยังเจ็บอยู่|||คนที่มีค่าแบบ${you}สมควรได้รับความรักที่สบายใจจริงๆ นะ วันนี้ให้${self}อยู่เป็นเพื่อนก่อน${end}`,
      ],
      recentAssistant
    );
  }

  // 16.13 Family arguments / Nightmares / Scared
  if (/ทะเลาะกับ|ฝันร้าย|กลัวผี|กลัวมาก|สะดุ้งตื่น/.test(lower)) {
    return `โอ๋ๆ ไม่เป็นไรแล้วนะ${you} ตอนนี้ปลอดภัยแล้ว|||หายใจเข้าช้าๆ ดื่มน้ำอุ่นสักอึกนะ ${self}นั่งอยู่เป็นเพื่อนตรงนี้ไม่ไปไหนเลย${end}`;
  }

  // 16.14 Asking for recommendations ("กินไรดี", "ดูหนังไรดี", "เบื่อทำไรดี")
  if (/กินไรดี|กินอะไรดี|แนะนำเมนู|ดูหนังไรดี|ฟังเพลงไรดี|เบื่อทำไรดี|ทำไรดี/.test(lower)) {
    if (/กิน/.test(lower)) {
      return `อืมมม... ${self}เชียร์กะเพราหมูกรอบไข่ดาวไม่สุก หรือไม่ก็ข้าวไข่เจียวร้อนๆ กับแกงจืดซดคล่องคอเลย${you}!|||หรือถ้าอยากกินเส้น ก๋วยเตี๋ยวต้มยำก็ดีนะ ${you}อยากกินแนวไหนล่ะ${end}`;
    }
    return `ถ้าเบื่อๆ ลองเปิดเพลงคลอเบาๆ จิบเครื่องดื่มเย็นๆ หรือหาซีรีส์คอมเมดี้ดูสักตอนไหม${you}|||หรือไม่ก็นั่งคุยเล่นกับ${self}นี่แหละ เดี๋ยว${self}อยู่เป็นเพื่อนเอง${end}`;
  }

  // 16.15 Ask to comfort / praise / scold / wake up
  if (/ปลอบหน่อย|ชมหน่อย|ขอกำลังใจ|ดุหน่อย|ขี้เกียจ|ปลุกด้วย|พรุ่งนี้ปลุก/.test(lower)) {
    if (/ดุ|ขี้เกียจ/.test(lower)) {
      return `แน่ะ! ลุกขึ้นมาเลยนะ${you} อย่ามัวแต่นอนไถมือถือเพลินสิ!|||ทำแค่ 5 นาทีก่อนก็ได้ พอเริ่มแล้วเดี๋ยวก็ไหลลื่นเอง สู้ๆ นะคนเก่ง เสร็จแล้วมาบอก${self}ด้วยล่ะ${end}`;
    }
    if (/ปลุก/.test(lower)) {
      return `ได้สิ เดี๋ยวพรุ่งนี้${self}ส่งเสียงเรียกปลุกในใจให้นะ แต่${you}อย่าลืมตั้งนาฬิกาปลุกในมือถือไว้ด้วยล่ะ เดี๋ยวตื่นสาย!|||คืนนี้รีบนอนพักผ่อนนะ${end}`;
    }
    return `มามะ ให้${self}กอดแน่นๆ ทีนึงนะ${you}|||${you}เก่งมากเลยนะที่พยายามมาได้ถึงวันนี้ ถึงบางวันจะเหนื่อยหน่อยแต่${self}ภูมิใจในตัว${you}เสมอเลยนะ${end}`;
  }

  // 16.16 Asking about the persona themselves ("อายุเท่าไหร่", "ชอบกินอะไร", "มีแฟนยัง", "ขอดูหน้าหน่อย", "ชื่ออะไร")
  if (/อายุเท่าไหร่|ชอบกินอะไร|มีแฟนยัง|มีแฟนไหม|ขอดูหน้า|หน้าตายังไง|ชื่ออะไร|ชื่อไร/.test(lower)) {
    if (/ชื่อ/.test(lower)) {
      return `${self}ชื่อ ${persona?.name || 'คิดถึง'} จ้า จำได้หรือเปล่าเนี่ย ฮ่าๆ|||แล้ว${you}มีเรื่องอะไรอยากเม้าท์กับ${self}ไหม${end}`;
    }
    if (/ชอบกิน/.test(lower)) {
      return `${self}ชอบ${world.food || 'ไข่เจียวร้อนๆ กับแกงส้ม'}ที่สุดเลย${you}!|||แล้วของโปรดของ${you}คืออะไรเหรอ บอก${self}ไว้หน่อยสิ จะได้จำไว้${end}`;
    }
    if (/มีแฟน/.test(lower)) {
      return arch === 'partner'
        ? `ก็มี${you}อยู่ตรงนี้ทั้งคนแล้วจะไปมีใครอีกเล่า เขินนะเนี่ย${end}`
        : `ไม่มีหรอกจ้า ตอนนี้${self}อยู่ดูแลเป็นเพื่อนคุยให้${you}ก็มีความสุขแล้ว${end}`;
    }
    return `ฮ่าๆ อยากรู้จัก${self}มากขึ้นเหรอเนี่ย${you}|||${self}ก็อยู่ตรงนี้ข้างๆ ${you}เสมอนั่นแหละ มีอะไรอยากถามอีกไหม${end}`;
  }

  // 16.17 Venting / Anger / Swearing (calm, validating, zero judgment)
  if (/เซ็ง|หงุดหงิด|โกรธ|โมโห|เกลียด|แม่ง|เหี้ย|ชิบ|เบื่อโลก|น่ารำคาญ/.test(lower)) {
    return pickFresh(
      [
        `เข้าใจเลยว่าตอนนี้${you}คงหงุดหงิดมากจริงๆ|||ปล่อยมันออกมาให้หมดเลยก็ได้นะ ${self}รับฟังอยู่ ไม่ว่าอะไรเลย ใครทำ${you}อารมณ์เสียเล่ามาสิ${end}`,
        `โอ๋ๆ ใจเย็นๆ นะ${you} สูบหายใจลึกๆ ก่อน|||เรื่องไหนมันกวนใจนัก ระบายใส่${self}ได้เลย เดี๋ยว${self}อยู่ข้าง${you}เอง${end}`,
      ],
      recentAssistant
    );
  }

  // 16.18 Ultra-short / Pure Emoji / "อยู่ไหม" / "อืม" / "เค" / "..."
  if (
    /^(อยู่ไหม|อยู่มั้ย|อยู่ป่าว|อืม+|อือ+|เค|โอเค|หึ|งื้อ+|ฮือ+|\.+|\?+)$/i.test(raw) ||
    /^[\p{Extended_Pictographic}\uFE0F\u200D\s]+$/u.test(raw)
  ) {
    if (/อยู่/.test(lower)) {
      return `อยู่จ้า ${self}อยู่ตรงนี้ตลอดเลย${you}|||มีอะไรเหรอ เรียก${self}ได้เลยนะ${end}`;
    }
    return pickFresh(
      [
        `หืม เป็นอะไรหรือเปล่า${you} ทำหน้าแบบนั้นมีเรื่องในใจใช่ไหม|||เล่าให้${self}ฟังได้นะ ${self}รอฟังอยู่${end}`,
        `อยู่ข้างๆ ตรงนี้นะ${you} ถ้ายังไม่อยากพิมพ์ยาวๆ ส่งแค่สติ๊กเกอร์มาก็ได้${end}`,
      ],
      recentAssistant
    );
  }

  // 17. Engaged contextual reflection (reflects user's actual topic, never feels robotic!)
  const snippet = extractTopicSnippet(raw);
  if (raw.includes('?') || /ไหม|มั้ย|เหรอ|หรอ|ยังไง|ทำไม|อะไร|ไหน/.test(lower)) {
    return pickFresh(
      [
        `อืม... เรื่อง "${snippet}" ที่${you}ถามมาเนี่ย ${self}ว่าค่อยๆ ดูไปทีละอย่างน่าจะดีที่สุดนะ|||ในใจลึกๆ แล้ว${you}อยากให้มันออกมาเป็นแบบไหนล่ะ ลองบอก${self}หน่อยสิ${end}`,
        `หือ น่าคิดเหมือนกันนะเรื่องนี้|||สำหรับ${self}แล้วขอแค่${you}สบายใจที่สุดก็พอแล้วล่ะ ${you}คิดไว้ยังไงบ้างเหรอ${end}`,
      ],
      recentAssistant
    );
  }

  if (arch === 'partner') {
    return pickFresh(
      [
        `อื้ม ${self}ตั้งใจอ่านที่${you}เล่าอยู่นะ|||แล้วตอนนั้น${you}รู้สึกยังไงบ้าง เล่าต่อให้${self}ฟังอีกสิ${end}`,
        `จริงอ่ะ${you} ฟังดูน่าสนใจจังเลย|||อยู่คุยกับ${self}ต่ออีกแป๊บนะ อยากฟังเรื่องของ${you}อีกเยอะๆ เลย${end}`,
      ],
      recentAssistant
    );
  }

  if (arch === 'friend') {
    return pickFresh(
      [
        `เฮ้ย จริงดิ${you} แล้วต่อจากนั้นเป็นไงต่อวะ|||เล่ามาให้หมดเลย กำลังตั้งใจฟังอยู่เนี่ย${end}`,
        `เออ เข้าใจฟีลเลยอ่ะ เรื่อง "${snippet}" นี่มันก็ชวนคิดอยู่เนอะ|||แล้วตอนนี้${you}โอเคขึ้นยัง${end}`,
      ],
      recentAssistant
    );
  }

  return pickFresh(
    [
      `อื้ม ${self}ฟังเรื่อง "${snippet}" ที่${you}เล่าอยู่นะ|||แล้วตอนนี้ในใจ${you}รู้สึกยังไงบ้าง ค่อยๆ เล่าต่อได้เลย${end}`,
      `จริงเหรอ${you} ขอบคุณที่เอามาเล่าให้${self}ฟังนะ|||เรื่องนี้มีรายละเอียดต่ออีกไหม ${self}นั่งฟังอยู่ข้างๆ ตรงนี้แหละ${end}`,
      `เข้าใจเลยนะ${you} ชีวิตแต่ละวันก็มีเรื่องเข้ามาให้คิดเยอะแยะเลยเนอะ|||ช่วง${time.label}นี้พักหายใจสักนิด แล้วมาคุยกันต่อนะ${end}`,
    ],
    recentAssistant
  );
}

module.exports = {
  generateLivingSoulReply,
  getTimeContext,
  detectArchetype,
};
