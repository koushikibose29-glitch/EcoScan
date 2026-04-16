// ─── localStorage keys ───────────────────────────────────────────────────────

const LS_USERS    = 'ecolens_users';    // { [username]: { email, passwordHash } }
const LS_SESSION  = 'ecolens_session';  // currently logged-in username
const LS_KEY      = 'ecolens_scans';    // scan history array (per user)
const LS_GAMES    = 'ecolens_games_progress'; // game progress (per user)
const LS_PROFILE  = 'ecolens_profile';  // derived profile stats (per user)

// ─── Tiny hash (not cryptographic — dev only) ────────────────────────────────

function simpleHash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = (h * 0x01000193) >>> 0;
  }
  return h.toString(16);
}

// ─── User store helpers ───────────────────────────────────────────────────────

function getUsers() {
  try { return JSON.parse(localStorage.getItem(LS_USERS)) || {}; }
  catch { return {}; }
}

function saveUsers(users) {
  localStorage.setItem(LS_USERS, JSON.stringify(users));
}

function currentUser() {
  return localStorage.getItem(LS_SESSION) || null;
}

function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  setTimeout(() => t.classList.add('hidden'), 3000);
}

function starRating(rating) {
  return '⭐'.repeat(rating) + '☆'.repeat(5 - rating);
}

function carbonColor(kg) {
  if (kg < 1) return '#2d9e5f';
  if (kg < 5) return '#f5c842';
  if (kg < 15) return '#f5842d';
  return '#e05252';
}

// ─── Auth ────────────────────────────────────────────────────────────────────

function switchTab(tab) {
  document.getElementById('login-form').classList.toggle('hidden', tab !== 'login');
  document.getElementById('register-form').classList.toggle('hidden', tab !== 'register');
  document.querySelectorAll('.tab').forEach((t, i) => {
    t.classList.toggle('active', (i === 0 && tab === 'login') || (i === 1 && tab === 'register'));
  });
  document.getElementById('auth-error').textContent = '';
}

function handleLogin(e) {
  e.preventDefault();
  const username = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value;
  const users = getUsers();

  if (!users[username]) {
    document.getElementById('auth-error').textContent = 'Username not found.';
    return;
  }
  if (users[username].passwordHash !== simpleHash(password)) {
    document.getElementById('auth-error').textContent = 'Incorrect password.';
    return;
  }

  localStorage.setItem(LS_SESSION, username);
  enterApp();
}

function handleRegister(e) {
  e.preventDefault();
  const username = document.getElementById('reg-username').value.trim();
  const email    = document.getElementById('reg-email').value.trim();
  const password = document.getElementById('reg-password').value;
  const users = getUsers();

  if (!username || !email || !password) {
    document.getElementById('auth-error').textContent = 'All fields are required.';
    return;
  }
  if (users[username]) {
    document.getElementById('auth-error').textContent = 'Username already taken.';
    return;
  }

  users[username] = { email, passwordHash: simpleHash(password) };
  saveUsers(users);
  localStorage.setItem(LS_SESSION, username);
  enterApp();
}

function logout() {
  localStorage.removeItem(LS_SESSION);
  document.getElementById('auth-screen').classList.remove('hidden');
  document.getElementById('auth-screen').classList.add('active');
  document.getElementById('app-screen').classList.add('hidden');
  document.getElementById('login-username').value = '';
  document.getElementById('login-password').value = '';
  document.getElementById('auth-error').textContent = '';
}

function enterApp() {
  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('app-screen').classList.remove('hidden');
  updateProfile(getLocalScans()); // ensure profile is current for this user
  refreshNavPoints();
  loadScanHistory();
}

function refreshNavPoints() {
  const p    = getOrBuildProfile();
  const user = currentUser();
  document.getElementById('nav-points').textContent = `${user} · ${p.points} pts · Lv${p.level}`;
}

// ─── localStorage scan store ──────────────────────────────────────────────────

function scanKey() {
  return `${LS_KEY}_${currentUser() || 'guest'}`;
}

function getLocalScans() {
  try { return JSON.parse(localStorage.getItem(scanKey())) || []; }
  catch { return []; }
}

function saveLocalScan(scan) {
  const scans = getLocalScans();
  scans.unshift({ ...scan, created_at: new Date().toISOString() });
  localStorage.setItem(scanKey(), JSON.stringify(scans.slice(0, 100)));
  updateProfile(scans); // keep profile in sync
}

// ─── Per-user profile store ───────────────────────────────────────────────────

const BADGE_DEFS = [
  { id: 'first_scan',      icon: '🌱', name: 'First Scan',        desc: 'Complete your first scan',                  check: (s, p) => s.length >= 1 },
  { id: 'eco_starter',     icon: '🌿', name: 'Eco Starter',       desc: 'Complete 5 scans',                          check: (s, p) => s.length >= 5 },
  { id: 'green_explorer',  icon: '🌳', name: 'Green Explorer',    desc: 'Complete 20 scans',                         check: (s, p) => s.length >= 20 },
  { id: 'perfect_score',   icon: '⭐', name: 'Perfect Score',     desc: 'Scan 3 items with 5-star rating',           check: (s, p) => s.filter(x => x.eco_rating === 5).length >= 3 },
  { id: 'point_collect',   icon: '💎', name: 'Point Collector',   desc: 'Earn 500 eco points',                       check: (s, p) => p.points >= 500 },
  { id: 'carbon_cutter',   icon: '✂️', name: 'Carbon Cutter',     desc: 'Save 10 kg CO₂',                           check: (s, p) => p.carbon_saved >= 10 },
  // Recyclable streak badges
  { id: 'streak_3',        icon: '🔥', name: 'Streak Starter',    desc: 'Scan a recyclable item 3 days in a row',    check: (s, p) => p.recyclable_streak >= 3 },
  { id: 'streak_7',        icon: '⚡', name: 'Week Warrior',      desc: 'Scan a recyclable item 7 days in a row',    check: (s, p) => p.recyclable_streak >= 7 },
  { id: 'streak_30',       icon: '🏆', name: 'Eco Legend',        desc: 'Scan a recyclable item 30 days in a row',   check: (s, p) => p.recyclable_streak >= 30 },
];

function profileKey() {
  return `${LS_PROFILE}_${currentUser() || 'guest'}`;
}

function getProfile() {
  try { return JSON.parse(localStorage.getItem(profileKey())) || null; }
  catch { return null; }
}

function updateProfile(scans) {
  const points       = scans.reduce((sum, s) => sum + Math.max(1, s.eco_rating * 10), 0);
  const level        = Math.max(1, Math.floor(points / 200));
  const carbon_saved = +scans.reduce((sum, s) => sum + Math.max(0, 5 - s.carbon_kg), 0).toFixed(2);
  const today        = new Date().toISOString().slice(0, 10);

  // General streak — any scan per day
  const allDates = [...new Set(scans.map(s => s.created_at.slice(0, 10)))].sort().reverse();
  let streak = 0;
  for (let i = 0; i < allDates.length; i++) {
    if ((new Date(today) - new Date(allDates[i])) / 86400000 === i) streak++;
    else break;
  }

  // Recyclable streak — only days where at least one recyclable item was scanned
  // A scan counts as recyclable if eco_rating >= 4 (proxy for recyclable/eco-friendly)
  const recyclableDates = [...new Set(
    scans
      .filter(s => s.eco_rating >= 4)
      .map(s => s.created_at.slice(0, 10))
  )].sort().reverse();

  let recyclable_streak = 0;
  for (let i = 0; i < recyclableDates.length; i++) {
    if ((new Date(today) - new Date(recyclableDates[i])) / 86400000 === i) recyclable_streak++;
    else break;
  }

  // Badges — preserve earned_at, detect newly unlocked ones for toasts
  const existing   = getProfile();
  const prevBadges = existing ? existing.badges : {};
  const partial    = { points, level, streak, recyclable_streak, carbon_saved };
  const badges     = {};
  const newlyEarned = [];

  for (const def of BADGE_DEFS) {
    if (prevBadges[def.id]) {
      badges[def.id] = prevBadges[def.id];
    } else if (def.check(scans, partial)) {
      badges[def.id] = { earned_at: new Date().toISOString() };
      newlyEarned.push(def);
    }
  }

  const profile = { username: currentUser(), points, level, streak, recyclable_streak, carbon_saved, badges, updated_at: new Date().toISOString() };
  localStorage.setItem(profileKey(), JSON.stringify(profile));

  // Toast for each newly unlocked badge (staggered so they don't overlap)
  newlyEarned.forEach((def, i) => {
    setTimeout(() => showToast(`${def.icon} Badge unlocked: ${def.name}!`), i * 3200);
  });

  return profile;
}

function getOrBuildProfile() {
  const existing = getProfile();
  if (existing) return existing;
  // First load — build from existing scans
  return updateProfile(getLocalScans());
}

// ─── Navigation ──────────────────────────────────────────────────────────────

function showPage(name) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  document.getElementById(`page-${name}`).classList.add('active');
  event.currentTarget.classList.add('active');

  if (name === 'profile') loadEcoDNA();
  if (name === 'games') loadGames();
  if (name === 'chatbot') initChatbot();
}

// ─── Scanner ─────────────────────────────────────────────────────────────────

function switchScanTab(tab) {
  document.querySelectorAll('.scan-panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.scan-tab').forEach(t => t.classList.remove('active'));
  document.getElementById(`scan-${tab}`).classList.add('active');
  event.currentTarget.classList.add('active');
}

// ─── OCR / Image Scanner ─────────────────────────────────────────────────────

// Keyword scoring table: keyword → { score delta, category tag, label }
const OCR_KEYWORDS = {
  // Positive (eco-friendly signals)
  'organic':          { delta: +2, tag: '🌱 organic',       color: 'green' },
  'recyclable':       { delta: +2, tag: '♻️ recyclable',    color: 'green' },
  'recycled':         { delta: +2, tag: '♻️ recycled',      color: 'green' },
  'biodegradable':    { delta: +2, tag: '🍃 biodegradable', color: 'green' },
  'compostable':      { delta: +2, tag: '🌿 compostable',   color: 'green' },
  'eco':              { delta: +1, tag: '🌍 eco',           color: 'green' },
  'sustainable':      { delta: +1, tag: '🌱 sustainable',   color: 'green' },
  'fairtrade':        { delta: +1, tag: '🤝 fairtrade',     color: 'green' },
  'fair trade':       { delta: +1, tag: '🤝 fair trade',    color: 'green' },
  'natural':          { delta: +1, tag: '🌿 natural',       color: 'green' },
  'plant-based':      { delta: +1, tag: '🥦 plant-based',   color: 'green' },
  'vegan':            { delta: +1, tag: '🥦 vegan',         color: 'green' },
  'refillable':       { delta: +1, tag: '🔄 refillable',    color: 'green' },
  'reusable':         { delta: +1, tag: '🔄 reusable',      color: 'green' },
  'carbon neutral':   { delta: +2, tag: '💚 carbon neutral',color: 'green' },
  'zero waste':       { delta: +2, tag: '💚 zero waste',    color: 'green' },
  'rainforest':       { delta: +1, tag: '🌳 rainforest',    color: 'green' },
  // Negative (harmful signals)
  'plastic':          { delta: -2, tag: '⚠️ plastic',       color: 'red' },
  'single-use':       { delta: -2, tag: '⚠️ single-use',    color: 'red' },
  'non-recyclable':   { delta: -3, tag: '🚫 non-recyclable',color: 'red' },
  'microplastic':     { delta: -3, tag: '☠️ microplastic',  color: 'red' },
  'palm oil':         { delta: -2, tag: '⚠️ palm oil',      color: 'red' },
  'aerosol':          { delta: -1, tag: '⚠️ aerosol',       color: 'red' },
  'bleached':         { delta: -1, tag: '⚠️ bleached',      color: 'red' },
  'artificial':       { delta: -1, tag: '⚠️ artificial',    color: 'red' },
  'preservative':     { delta: -1, tag: '⚠️ preservative',  color: 'red' },
};

// Base score starts at 3 (neutral), clamped 1–5
function scoreFromKeywords(text) {
  const lower = text.toLowerCase();
  let score = 3;
  const found = [];

  for (const [kw, meta] of Object.entries(OCR_KEYWORDS)) {
    if (lower.includes(kw)) {
      score += meta.delta;
      found.push(meta);
    }
  }

  return { rating: Math.min(5, Math.max(1, Math.round(score))), found };
}

// Rough carbon estimate from rating (inverse relationship)
function carbonFromRating(rating) {
  return [null, 18.0, 12.0, 6.0, 2.5, 0.8][rating];
}

// Guess product category from text
function categoryFromText(text) {
  const t = text.toLowerCase();
  if (/milk|cheese|yogurt|dairy/.test(t))   return 'dairy';
  if (/beef|chicken|pork|meat|fish/.test(t)) return 'meat';
  if (/shampoo|soap|lotion|cream/.test(t))   return 'personal care';
  if (/coffee|tea|juice|drink|soda/.test(t)) return 'beverages';
  if (/bread|pasta|rice|cereal/.test(t))     return 'grains';
  if (/apple|banana|tomato|fruit|veg/.test(t)) return 'produce';
  if (/chocolate|snack|crisp|biscuit/.test(t)) return 'snacks';
  return 'general';
}

// Guess product name: first non-empty line ≤ 40 chars
function nameFromText(text) {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  return (lines[0] || 'Scanned Product').slice(0, 40);
}

function handleDrop(e) {
  e.preventDefault();
  const file = e.dataTransfer.files[0];
  if (file && file.type.startsWith('image/')) runOCR(file);
}

async function handleImageScan(e) {
  const file = e.target.files[0];
  if (file) runOCR(file);
}

async function runOCR(file) {
  // Show preview
  const preview = document.getElementById('ocr-preview');
  preview.src = URL.createObjectURL(file);
  preview.classList.remove('hidden');
  document.getElementById('upload-icon').textContent = '🔄';
  document.getElementById('upload-label').textContent = 'Processing…';

  // Show progress bar
  const progressWrap = document.getElementById('ocr-progress-wrap');
  const progressFill = document.getElementById('ocr-progress-fill');
  const statusText   = document.getElementById('ocr-status-text');
  progressWrap.classList.remove('hidden');
  progressFill.style.width = '0%';

  document.getElementById('scan-result').classList.add('hidden');
  document.getElementById('ocr-text-box').classList.add('hidden');

  try {
    const result = await Tesseract.recognize(file, 'eng', {
      logger: ({ status, progress }) => {
        const pct = Math.round((progress || 0) * 100);
        progressFill.style.width = pct + '%';
        statusText.textContent = status.charAt(0).toUpperCase() + status.slice(1) + '…';
      }
    });

    const rawText = result.data.text.trim();

    // Show extracted text
    document.getElementById('ocr-raw-text').textContent = rawText || '(no text detected)';
    document.getElementById('ocr-text-box').classList.remove('hidden');

    // Score & display
    const { rating, found } = scoreFromKeywords(rawText);
    const carbon   = carbonFromRating(rating);
    const category = categoryFromText(rawText);
    const name     = nameFromText(rawText);

    showOcrResult({ product_name: name, product_category: category, carbon_kg: carbon, eco_rating: rating, found_keywords: found, raw_text: rawText });

    saveLocalScan({ product_name: name, product_category: category, carbon_kg: carbon, eco_rating: rating, keywords: found.map(f => f.tag) });
    loadScanHistory();
    refreshNavPoints();

  } catch (err) {
    statusText.textContent = 'OCR failed: ' + err.message;
  } finally {
    document.getElementById('upload-icon').textContent = '📸';
    document.getElementById('upload-label').textContent = 'Click or drag another image';
  }
}

function showOcrResult({ product_name, product_category, carbon_kg, eco_rating, found_keywords }) {
  const maxCarbon = 30;
  const pct   = Math.min(100, (carbon_kg / maxCarbon) * 100);
  const color = carbonColor(carbon_kg);

  const tips = {
    1: "Very high impact — consider a greener alternative.",
    2: "High impact — try to reduce frequency of purchase.",
    3: "Moderate impact — look for eco-certified versions.",
    4: "Good choice! Keep it up.",
    5: "Excellent! This is a very eco-friendly product 🌿"
  };

  const greenTags = found_keywords.filter(k => k.color === 'green');
  const redTags   = found_keywords.filter(k => k.color === 'red');

  const tagHTML = (tags, bg, text) => tags.length
    ? tags.map(k => `<span class="kw-tag" style="background:${bg};color:${text}">${k.tag}</span>`).join('')
    : '';

  const el = document.getElementById('scan-result');
  el.innerHTML = `
    <div class="result-header">
      <div>
        <div class="result-product">${product_name}</div>
        <div class="result-category">${product_category}</div>
      </div>
      <div class="eco-rating">${starRating(eco_rating)}</div>
    </div>
    <div class="carbon-bar-wrap">
      <div class="carbon-label">Estimated Carbon Footprint: <strong>${carbon_kg} kg CO₂e</strong></div>
      <div class="carbon-bar">
        <div class="carbon-fill" style="width:${pct}%; background:${color}"></div>
      </div>
    </div>
    ${found_keywords.length ? `
    <div class="kw-section">
      <div class="kw-row">${tagHTML(greenTags, '#e8f5ee', '#1a6e3f')}</div>
      <div class="kw-row">${tagHTML(redTags,   '#fdecea', '#b71c1c')}</div>
    </div>` : '<div class="kw-section" style="color:var(--muted);font-size:.85rem">No eco keywords detected in text.</div>'}
    <div class="result-tip">💡 ${tips[eco_rating]}</div>
  `;
  el.classList.remove('hidden');
}

function toggleOcrText() {
  document.getElementById('ocr-raw-text').classList.toggle('hidden');
}

function handleBarcodeScan() {
  const barcode = document.getElementById('barcode-input').value.trim();
  if (!barcode) return;

  // Mock barcode lookup
  const BARCODES = {
    '012345678901': { product_name: 'Organic Milk 1L',       product_category: 'dairy',     carbon_kg: 3.2,  eco_rating: 3 },
    '098765432109': { product_name: 'Dark Chocolate Bar',    product_category: 'snacks',    carbon_kg: 19.0, eco_rating: 1 },
    '111111111111': { product_name: 'Reusable Water Bottle', product_category: 'beverages', carbon_kg: 0.2,  eco_rating: 5 },
  };
  const scan = BARCODES[barcode] || { product_name: `Product ${barcode}`, product_category: 'general', carbon_kg: 2.0, eco_rating: 3 };

  showScanResult(scan);
  saveLocalScan(scan);
  loadScanHistory();
  refreshNavPoints();
  showToast('Barcode scanned!');
}

function handleTextScan() {
  const text = document.getElementById('text-input').value.trim();
  if (!text) return;

  const { rating, found } = scoreFromKeywords(text);
  const carbon   = carbonFromRating(rating);
  const category = categoryFromText(text);
  const name     = nameFromText(text);
  const scan     = { product_name: name, product_category: category, carbon_kg: carbon, eco_rating: rating };

  showScanResult(scan);
  saveLocalScan(scan);
  loadScanHistory();
  refreshNavPoints();
  showToast('Text analyzed!');
}

function showScanResult(scan) {
  const maxCarbon = 30;
  const pct = Math.min(100, (scan.carbon_kg / maxCarbon) * 100);
  const color = carbonColor(scan.carbon_kg);

  const tips = {
    1: "Consider a greener alternative for this product.",
    2: "High impact — try to reduce frequency of purchase.",
    3: "Moderate impact — look for eco-certified versions.",
    4: "Good choice! Keep it up.",
    5: "Excellent! This is a very eco-friendly product 🌿"
  };

  const el = document.getElementById('scan-result');
  el.innerHTML = `
    <div class="result-header">
      <div>
        <div class="result-product">${scan.product_name}</div>
        <div class="result-category">${scan.product_category}</div>
      </div>
      <div class="eco-rating">${starRating(scan.eco_rating)}</div>
    </div>
    <div class="carbon-bar-wrap">
      <div class="carbon-label">Carbon Footprint: <strong>${scan.carbon_kg} kg CO₂e</strong></div>
      <div class="carbon-bar">
        <div class="carbon-fill" style="width:${pct}%; background:${color}"></div>
      </div>
    </div>
    <div class="result-tip">💡 ${tips[scan.eco_rating]}</div>
  `;
  el.classList.remove('hidden');
}

function loadScanHistory() {
  const scans = getLocalScans();
  const list  = document.getElementById('history-list');
  if (!scans.length) {
    list.innerHTML = '<p style="color:var(--muted)">No scans yet. Start scanning!</p>';
    return;
  }
  list.innerHTML = scans.slice(0, 10).map(s => `
    <div class="history-item">
      <div>
        <div class="product">${s.product_name}</div>
        <div class="meta">${s.product_category} · ${s.carbon_kg} kg CO₂e · ${new Date(s.created_at).toLocaleDateString()}</div>
      </div>
      <div class="rating">${starRating(s.eco_rating)}</div>
    </div>
  `).join('');
}

// ─── Eco-DNA ─────────────────────────────────────────────────────────────────

// Shows mini milestone pips: 3 / 7 / 30 days
function streakProgressHTML(streak) {
  const milestones = [3, 7, 30];
  return milestones.map(m => {
    const reached = streak >= m;
    const pct     = Math.min(100, Math.round((streak / m) * 100));
    return `<div class="streak-milestone ${reached ? 'reached' : ''}">
      <div class="streak-pip-bar"><div class="streak-pip-fill" style="width:${pct}%"></div></div>
      <span>${m}d ${reached ? '✅' : `${streak}/${m}`}</span>
    </div>`;
  }).join('');
}

function loadEcoDNA() {
  const profile = getOrBuildProfile();
  const scans   = getLocalScans();
  const user    = currentUser();

  // ── Summary stats ──────────────────────────────────────────────────────────
  const totalScans   = scans.length;
  const avgEcoScore  = totalScans
    ? +(scans.reduce((s, x) => s + x.eco_rating, 0) / totalScans).toFixed(1)
    : 0;
  const recyclableScans = scans.filter(s => s.eco_rating >= 4).length;

  // ── Monthly carbon stats (last 6 months) ───────────────────────────────────
  const monthly = {};
  scans.forEach(s => {
    const key = s.created_at.slice(0, 7);
    if (!monthly[key]) monthly[key] = { total_carbon: 0, count: 0, ratings: [] };
    monthly[key].total_carbon += s.carbon_kg;
    monthly[key].count++;
    monthly[key].ratings.push(s.eco_rating);
  });
  const monthlyStats = Object.entries(monthly).sort().slice(-6).map(([month, d]) => ({
    month,
    total_carbon: +d.total_carbon.toFixed(2),
    avg_eco_rating: +(d.ratings.reduce((a, b) => a + b, 0) / d.ratings.length).toFixed(1)
  }));

  // ── Top categories ─────────────────────────────────────────────────────────
  const cats = {};
  scans.forEach(s => { cats[s.product_category] = (cats[s.product_category] || 0) + 1; });
  const topCats = Object.entries(cats).sort((a, b) => b[1] - a[1]).slice(0, 5);

  // ── Badges: earned + locked ────────────────────────────────────────────────
  const earnedBadges = BADGE_DEFS.filter(def =>  profile.badges[def.id]);
  const lockedBadges = BADGE_DEFS.filter(def => !profile.badges[def.id]);

  const earnedHTML = earnedBadges.length
    ? earnedBadges.map(b => {
        const earnedDate = new Date(profile.badges[b.id].earned_at).toLocaleDateString();
        return `<div class="badge-card earned">
          <div class="badge-icon">${b.icon}</div>
          <div>
            <div class="badge-name">${b.name}</div>
            <div class="badge-desc">${b.desc}</div>
            <div class="badge-earned-date">Earned ${earnedDate}</div>
          </div>
        </div>`;
      }).join('')
    : '<p class="muted-note">No badges yet — start scanning to earn them!</p>';

  const lockedHTML = lockedBadges.map(b => `
    <div class="badge-card locked">
      <div class="badge-icon locked-icon">${b.icon}</div>
      <div>
        <div class="badge-name">${b.name}</div>
        <div class="badge-desc">${b.desc}</div>
      </div>
    </div>`).join('');

  // ── Monthly carbon bar chart ───────────────────────────────────────────────
  const maxCarbon = Math.max(...monthlyStats.map(m => m.total_carbon), 1);
  const barsHTML  = monthlyStats.map(m => {
    const h = Math.round((m.total_carbon / maxCarbon) * 120);
    return `<div class="bar-col">
      <div class="bar-val">${m.total_carbon}kg</div>
      <div class="bar" style="height:${h}px"></div>
      <div class="bar-label">${m.month.slice(5)}</div>
    </div>`;
  }).join('');

  // ── Avg eco score colour ───────────────────────────────────────────────────
  const scoreColor = avgEcoScore >= 4 ? 'var(--green)' : avgEcoScore >= 3 ? 'var(--yellow)' : 'var(--red)';

  document.getElementById('eco-dna-content').innerHTML = `

    <!-- User identity header -->
    <div class="dna-header">
      <div class="dna-avatar">🧬</div>
      <div>
        <div class="dna-username">${user}</div>
        <div class="dna-subtitle">Eco-DNA Profile · Level ${profile.level}</div>
      </div>
      <div class="dna-level-badge">Lv ${profile.level}</div>
    </div>

    <!-- Key stats row -->
    <div class="dna-grid">
      <div class="stat-card">
        <div class="stat-value">${totalScans}</div>
        <div class="stat-label">Total Scans</div>
      </div>
      <div class="stat-card">
        <div class="stat-value" style="color:${scoreColor}">${avgEcoScore > 0 ? avgEcoScore : '—'}</div>
        <div class="stat-label">Avg Eco Score</div>
        <div class="stat-sub">${avgEcoScore > 0 ? starRating(Math.round(avgEcoScore)) : ''}</div>
      </div>
      <div class="stat-card">
        <div class="stat-value">${profile.recyclable_streak}</div>
        <div class="stat-label">♻️ Recycle Streak</div>
        <div class="streak-progress">${streakProgressHTML(profile.recyclable_streak)}</div>
      </div>
      <div class="stat-card">
        <div class="stat-value">${profile.carbon_saved.toFixed(1)}kg</div>
        <div class="stat-label">CO₂ Saved</div>
      </div>
      <div class="stat-card">
        <div class="stat-value">${recyclableScans}</div>
        <div class="stat-label">Recyclable Scans</div>
      </div>
      <div class="stat-card">
        <div class="stat-value">${profile.points}</div>
        <div class="stat-label">Eco Points</div>
      </div>
    </div>

    <!-- Earned badges -->
    <div class="badges-section">
      <div class="section-title-row">
        <h2>🏅 Badges Earned <span class="badge-count">${earnedBadges.length} / ${BADGE_DEFS.length}</span></h2>
      </div>
      <div class="badges-grid">${earnedHTML}</div>
    </div>

    <!-- Locked badges -->
    ${lockedBadges.length ? `
    <div class="badges-section">
      <h2>🔒 Locked Badges</h2>
      <div class="badges-grid">${lockedHTML}</div>
    </div>` : '<div class="all-badges-msg">🎉 You\'ve earned every badge!</div>'}

    <!-- Monthly carbon chart -->
    <div class="chart-section">
      <h2>📊 Monthly Carbon Footprint</h2>
      ${barsHTML
        ? `<div class="bar-chart">${barsHTML}</div>`
        : '<p class="muted-note">No data yet — scan some products!</p>'}
    </div>

    <!-- Top categories -->
    <div class="chart-section">
      <h2>🗂️ Top Categories</h2>
      <div class="badges-grid">
        ${topCats.map(([cat, count]) => `
          <div class="badge-card">
            <div class="badge-name">${cat}</div>
            <div class="badge-desc">${count} scan${count > 1 ? 's' : ''}</div>
          </div>`).join('') || '<p class="muted-note">No data yet</p>'}
      </div>
    </div>
  `;
}

// ─── Games ───────────────────────────────────────────────────────────────────

const GAMES_DEF = [
  { id: 1, title: 'Recyclable Treasure Hunt', description: 'Scan 3 recyclable items today and earn bonus points!', game_type: 'treasure_hunt', target_count: 3, points_reward: 150 },
  { id: 2, title: '7-Day Eco Streak',          description: 'Scan at least one item every day for 7 days.',         game_type: 'streak',         target_count: 7, points_reward: 300 },
  { id: 3, title: 'Green Shopper',             description: 'Scan 5 items with an eco-rating of 4 or higher.',      game_type: 'challenge',      target_count: 5, points_reward: 200 },
  { id: 4, title: 'Dairy Detective',           description: 'Scan 3 dairy products and compare their footprints.',  game_type: 'treasure_hunt',  target_count: 3, points_reward: 120 },
];

function gamesKey() {
  return `${LS_GAMES}_${currentUser() || 'guest'}`;
}

function getGamesProgress() {
  try { return JSON.parse(localStorage.getItem(gamesKey())) || {}; }
  catch { return {}; }
}

function saveGamesProgress(data) {
  localStorage.setItem(gamesKey(), JSON.stringify(data));
}

function loadGames() {
  const progress = getGamesProgress();
  const el = document.getElementById('games-content');

  el.innerHTML = `<div class="games-grid">${GAMES_DEF.map(g => {
    const p = progress[g.id] || { current_count: 0, completed: false, joined: false };
    const pct = Math.min(100, (p.current_count / g.target_count) * 100);

    return `
      <div class="game-card">
        <div class="game-title">${g.title}</div>
        <div class="game-desc">${g.description}</div>
        <div class="game-meta">
          <span class="game-type">${g.game_type.replace('_', ' ')}</span>
          <span class="game-points">+${g.points_reward} pts</span>
        </div>
        <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
        <div class="progress-label">${p.current_count} / ${g.target_count} ${p.completed ? '✅ Completed!' : ''}</div>
        ${!p.joined ? `<button class="btn-secondary" style="margin-top:10px;width:100%" onclick="joinGame(${g.id})">Join Challenge</button>` : ''}
        ${p.joined && !p.completed ? `<button class="btn-secondary" style="margin-top:10px;width:100%" onclick="updateGame(${g.id})">Log Progress</button>` : ''}
      </div>`;
  }).join('')}</div>`;
}

function joinGame(id) {
  const progress = getGamesProgress();
  if (!progress[id]) progress[id] = { current_count: 0, completed: false, joined: true };
  else progress[id].joined = true;
  saveGamesProgress(progress);
  showToast('Joined the challenge! 🎮');
  loadGames();
}

function updateGame(id) {
  const progress = getGamesProgress();
  if (!progress[id] || progress[id].completed) return;
  progress[id].current_count++;
  const game = GAMES_DEF.find(g => g.id === id);
  if (progress[id].current_count >= game.target_count) {
    progress[id].completed = true;
    showToast('🎉 Challenge completed! Points awarded!');
    refreshNavPoints();
  } else {
    showToast(`Progress: ${progress[id].current_count} / ${game.target_count}`);
  }
  saveGamesProgress(progress);
  loadGames();
}

// ─── Chatbot (local) ─────────────────────────────────────────────────────────

// ─── Chatbot knowledge base ───────────────────────────────────────────────────

// Material → disposal instructions
const DISPOSAL_TIPS = {
  plastic:      'Rinse plastic bottles (types 1 & 2) before recycling. Black plastic and film plastic usually can\'t be recycled — check local rules.',
  glass:        'Glass is infinitely recyclable! Rinse jars and bottles, remove lids, and place in your glass bin.',
  paper:        'Flatten cardboard boxes. Keep paper dry — wet or greasy paper (like pizza boxes) can\'t be recycled.',
  cardboard:    'Break down boxes flat. Remove tape and staples where possible before recycling.',
  metal:        'Rinse tins and cans. Aluminium foil can be recycled if scrunched into a ball first.',
  aluminium:    'Aluminium is one of the most valuable recyclables — always rinse and recycle cans and foil.',
  food:         'Compost fruit, veg, and coffee grounds. Avoid composting meat, fish, or dairy at home.',
  electronics:  'Never bin e-waste — take it to a certified recycling centre or retailer take-back scheme.',
  batteries:    'Drop batteries at collection points in supermarkets or hardware stores. Never bin them.',
  clothing:     'Donate wearable clothes to charity. Worn-out textiles go to clothing bank drop-offs.',
  styrofoam:    'Styrofoam (EPS) is rarely accepted in kerbside recycling — check for specialist drop-off points.',
  tetra:        'Tetra Pak cartons are recyclable at many supermarket collection points — rinse and flatten first.',
  aerosol:      'Empty aerosols are recyclable as metal. Never puncture or put in fire.',
  oil:          'Never pour cooking oil down the drain. Let it cool, seal in a container, and take to a recycling point.',
};

// Material / product → greener swap
const GREENER_ALTS = {
  plastic:      'Switch to beeswax wraps, glass containers, or stainless steel alternatives to cut plastic use.',
  beef:         'Try lentils, chickpeas, or mushroom-based burgers — up to 20× lower carbon footprint.',
  pork:         'Chicken or plant-based proteins have a significantly lower carbon footprint than pork.',
  chicken:      'Plant-based proteins like tofu or legumes have an even lower footprint than chicken.',
  coffee:       'Choose shade-grown or Rainforest Alliance certified coffee to protect biodiversity.',
  chocolate:    'Look for Fairtrade dark chocolate — better for farmers, forests, and lower sugar.',
  shampoo:      'Try shampoo bars — 80% less packaging than bottled shampoo and they last longer.',
  detergent:    'Use concentrated or refillable detergent to cut packaging waste significantly.',
  milk:         'Oat milk produces around 80% less greenhouse gas than dairy milk.',
  cheese:       'Cheese has a high carbon footprint — try nutritional yeast or cashew-based alternatives.',
  palm_oil:     'Look for RSPO-certified palm oil, or choose products that use sunflower or rapeseed oil instead.',
  single_use:   'Swap single-use items for reusable versions — bottles, bags, cups, and cutlery.',
  styrofoam:    'Choose products packaged in cardboard or paper instead of polystyrene.',
  aerosol:      'Switch to solid deodorant bars or pump-spray bottles to avoid aerosol propellants.',
};

// Category → tailored advice
const CATEGORY_ADVICE = {
  meat:         { disposal: 'Wrap meat packaging tightly before binning to prevent odours. Rinse trays if recyclable.', alt: 'Reducing meat consumption even one day a week can cut your food carbon footprint by 15%.' },
  dairy:        { disposal: 'Rinse dairy cartons and bottles before recycling. Yogurt pots are often recyclable.', alt: 'Plant-based milks (oat, almond, soy) produce significantly less CO₂ than dairy.' },
  produce:      { disposal: 'Compost fruit and veg scraps — they break down quickly and enrich soil.', alt: 'Buy loose produce instead of pre-packaged to cut plastic waste.' },
  beverages:    { disposal: 'Rinse bottles and cans. Crush cans to save space in your recycling bin.', alt: 'A reusable bottle saves ~150 plastic bottles per year.' },
  snacks:       { disposal: 'Most crisp packets and sweet wrappers aren\'t kerbside recyclable — use TerraCycle drop-offs.', alt: 'Choose snacks in paper or cardboard packaging, or buy in bulk to reduce packaging.' },
  grains:       { disposal: 'Paper and cardboard cereal boxes are fully recyclable. Remove plastic liners first.', alt: 'Buy grains in bulk using your own containers to eliminate packaging entirely.' },
  'personal care': { disposal: 'Empty pump bottles and tubes are recyclable. Check for "rinse and recycle" labels.', alt: 'Solid bars (shampoo, conditioner, soap) eliminate plastic bottles entirely.' },
  household:    { disposal: 'Many cleaning product bottles are recyclable — rinse thoroughly first.', alt: 'Concentrated refill pouches use up to 75% less plastic than full-size bottles.' },
  general:      { disposal: 'Check the recycling symbol on packaging. When in doubt, check your local council\'s guide.', alt: 'Look for products with minimal packaging or certified eco labels.' },
};

const ECO_TIPS = [
  'Bring reusable bags when shopping to cut plastic waste.',
  'Choose products with minimal packaging to reduce landfill.',
  'Buy local produce — it travels less and has a smaller carbon footprint.',
  'Opt for plant-based meals a few times a week to lower your food emissions.',
  'Recycle cardboard, glass, and metals — check your local rules!',
  'Compost food scraps instead of sending them to landfill.',
  'Avoid single-use plastics — carry a reusable bottle and cup.',
  'Choose products with recycled content when possible.',
  'Repair before replacing — extending a product\'s life is the greenest option.',
];

const ECO_STORIES = [
  '🌊 Switching from beef to chicken for one meal saves as much CO₂ as driving 10 miles.',
  '🌳 A single tree absorbs about 22kg of CO₂ per year. Your eco choices plant virtual forests!',
  '♻️ Recycling one aluminium can saves enough energy to run a TV for 3 hours.',
  '🌱 Organic farming can store up to 30% more carbon in the soil than conventional methods.',
  '🐝 Buying local honey supports pollinators and cuts transport emissions.',
  '💧 It takes 2,700 litres of water to make one cotton T-shirt — choose second-hand when you can.',
];

// ─── Chatbot reply engine ─────────────────────────────────────────────────────

function rand(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

// Extract plain material names from stored keyword tags like "♻️ recyclable"
function materialsFromScan(scan) {
  if (!scan) return [];
  const raw = [
    scan.product_category,
    ...(scan.keywords || []).map(k => k.replace(/[^\w\s-]/g, '').trim().toLowerCase()),
  ];
  return raw.filter(Boolean);
}

function localChatReply(msg, contextScan) {
  const m = msg.toLowerCase();

  // ── Intent: last scan ────────────────────────────────────────────────────
  if (/last scan|recent scan|that product|what i scanned/.test(m)) {
    if (!contextScan) return { reply: "You haven't scanned anything yet — head to the Scanner tab and try one!", eco_tip: null };
    const materials = materialsFromScan(contextScan);
    return buildScanContextReply(contextScan, materials);
  }

  // ── Intent: disposal ────────────────────────────────────────────────────
  if (/dispos|recycle|bin|throw|waste|rubbish|trash/.test(m)) {
    // Check if message mentions a known material
    for (const [kw, tip] of Object.entries(DISPOSAL_TIPS)) {
      if (m.includes(kw.replace('_', ' '))) {
        return { reply: `♻️ <strong>Disposal — ${kw}:</strong> ${tip}`, eco_tip: rand(ECO_TIPS) };
      }
    }
    // Fall back to last scan's category
    if (contextScan) {
      const advice = CATEGORY_ADVICE[contextScan.product_category];
      if (advice) return { reply: `♻️ <strong>For your ${contextScan.product_name}:</strong> ${advice.disposal}`, eco_tip: rand(ECO_TIPS) };
    }
    return { reply: `♻️ ${rand(ECO_TIPS)}`, eco_tip: rand(ECO_STORIES) };
  }

  // ── Intent: alternatives ────────────────────────────────────────────────
  if (/alternative|instead|swap|replace|greener|better option/.test(m)) {
    for (const [kw, alt] of Object.entries(GREENER_ALTS)) {
      if (m.includes(kw.replace('_', ' '))) {
        return { reply: `🌿 <strong>Greener swap for ${kw}:</strong> ${alt}`, eco_tip: rand(ECO_STORIES) };
      }
    }
    if (contextScan) {
      const advice = CATEGORY_ADVICE[contextScan.product_category];
      if (advice) return { reply: `🌿 <strong>For ${contextScan.product_name}:</strong> ${advice.alt}`, eco_tip: rand(ECO_STORIES) };
    }
    return { reply: `🌿 ${rand(Object.values(GREENER_ALTS))}`, eco_tip: rand(ECO_STORIES) };
  }

  // ── Intent: material-specific lookup ────────────────────────────────────
  for (const [kw, tip] of Object.entries(DISPOSAL_TIPS)) {
    if (m.includes(kw.replace('_', ' '))) {
      return { reply: `♻️ <strong>${kw}:</strong> ${tip}`, eco_tip: rand(ECO_TIPS) };
    }
  }
  for (const [kw, alt] of Object.entries(GREENER_ALTS)) {
    if (m.includes(kw.replace('_', ' '))) {
      return { reply: `🌿 <strong>Greener swap:</strong> ${alt}`, eco_tip: rand(ECO_STORIES) };
    }
  }

  // ── Intent: greetings / stories / tips ──────────────────────────────────
  if (/hello|hi|hey/.test(m))             return { reply: 'Hey there, eco-warrior! 🌍 Ask me about recycling, disposal, or greener alternatives — or ask about your last scan!', eco_tip: null };
  if (/story|fact|did you know/.test(m))  return { reply: rand(ECO_STORIES), eco_tip: null };
  if (/tip|advice|help|how/.test(m))      return { reply: rand(ECO_TIPS), eco_tip: rand(ECO_STORIES) };
  if (/score|rating|impact/.test(m) && contextScan) {
    return { reply: `Your last scan — <strong>${contextScan.product_name}</strong> — scored ${starRating(contextScan.eco_rating)} with ${contextScan.carbon_kg}kg CO₂e.`, eco_tip: rand(ECO_TIPS) };
  }

  return { reply: "I'm your Eco Companion 🌱 Ask me about recycling, disposal, greener alternatives, or type <em>last scan</em> for tips on your most recent product!", eco_tip: rand(ECO_TIPS) };
}

function buildScanContextReply(scan, materials) {
  const advice  = CATEGORY_ADVICE[scan.product_category] || CATEGORY_ADVICE.general;
  const altKw   = Object.keys(GREENER_ALTS).find(k => materials.some(m => m.includes(k.replace('_', ' '))));
  const altText = altKw ? GREENER_ALTS[altKw] : advice.alt;
  return {
    reply: `Here's what I know about <strong>${scan.product_name}</strong> (${scan.product_category}, ${starRating(scan.eco_rating)}):<br><br>
      ♻️ <strong>Disposal:</strong> ${advice.disposal}<br><br>
      🌿 <strong>Greener swap:</strong> ${altText}`,
    eco_tip: rand(ECO_TIPS),
  };
}

// ─── Chatbot UI ───────────────────────────────────────────────────────────────

function initChatbot() {
  const scans = getLocalScans();
  const last  = scans[0] || null;
  const panel = document.getElementById('chat-context-panel');

  if (last) {
    panel.innerHTML = `
      <div class="ctx-label">💬 Ask about your last scan</div>
      <div class="ctx-product">
        <span class="ctx-name">${last.product_name}</span>
        <span class="ctx-rating">${starRating(last.eco_rating)}</span>
      </div>
      <div class="ctx-chips">
        <button class="chip" onclick="sendChip('How do I dispose of my last scan?')">♻️ Disposal tip</button>
        <button class="chip" onclick="sendChip('What is a greener alternative to my last scan?')">🌿 Greener swap</button>
        <button class="chip" onclick="sendChip('Tell me about my last scan')">🔍 Full analysis</button>
      </div>`;
    panel.classList.remove('hidden');
  } else {
    panel.classList.add('hidden');
  }
}

function sendChip(text) {
  document.getElementById('chat-input').value = text;
  sendChat();
}

function appendBotMsg(html, eco_tip) {
  const messages = document.getElementById('chat-messages');
  messages.innerHTML += `
    <div class="chat-msg bot">
      <span class="avatar">🌿</span>
      <div>
        <div class="bubble">${html}</div>
        ${eco_tip ? `<div class="eco-tip-bubble">💡 ${eco_tip}</div>` : ''}
      </div>
    </div>`;
  messages.scrollTop = messages.scrollHeight;
}

function sendChat() {
  const input = document.getElementById('chat-input');
  const msg   = input.value.trim();
  if (!msg) return;
  input.value = '';

  const messages = document.getElementById('chat-messages');
  messages.innerHTML += `
    <div class="chat-msg user">
      <span class="avatar">👤</span>
      <div class="bubble">${msg}</div>
    </div>`;
  messages.scrollTop = messages.scrollHeight;

  const contextScan = getLocalScans()[0] || null;
  const res = localChatReply(msg, contextScan);
  appendBotMsg(res.reply, res.eco_tip);
}

// ─── Init ────────────────────────────────────────────────────────────────────

if (currentUser()) {
  enterApp();
}
