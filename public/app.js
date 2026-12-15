'use strict';

(() => {
  const state = {
    meta: { supportedVersions: [], categories: [], presets: [] },
    global: null,
    activeTab: 'modules',
    selectedCategory: 'all',
    onlyEnabled: false,
    searchQuery: '',
    openSettings: new Set(),
    selectedSlot: null,
    radarZoom: 32,
    radarTrail: [],
    radarHover: null,
    macroDraft: null,
    macroDirty: false,
    clearedLogsBefore: 0,
    renderedBotId: null,
    renderedFilterKey: '',
    theme: localStorage.getItem('vortex_theme') || 'cyber'
  };

  let ws = null;
  let reconnectTimer = null;

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function showToast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove('show'), 2600);
  }

  async function api(url, opts = {}) {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      ...opts,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(`Ошибка: ${data.error || res.statusText}`);
      throw new Error(data.error || res.statusText);
    }
    return data;
  }

  function activeBotId() {
    return state.global?.activeBot?.id || state.global?.activeBotId || 'active';
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatDuration(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const h = String(Math.floor(s / 3600)).padStart(2, '0');
    const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
    const r = String(s % 60).padStart(2, '0');
    return `${h}:${m}:${r}`;
  }

  // ===== Dynamic Theme Engine =====
  function applyTheme(themeName) {
    state.theme = themeName || 'cyber';
    document.documentElement.setAttribute('data-theme', state.theme);
    localStorage.setItem('vortex_theme', state.theme);
    $$('[data-set-theme]').forEach((b) => b.classList.toggle('active', b.dataset.setTheme === state.theme));
    const hudLink = $('#linkObsHud');
    if (hudLink) hudLink.href = `/overlay.html?theme=${encodeURIComponent(state.theme)}`;
  }

  // ===== Custom Pixel-Art SVG Icons for Minecraft Items =====
  function materialColor(name = '') {
    if (name.startsWith('netherite_')) return { main: '#57534e', hi: '#a8a29e', edge: '#292524' };
    if (name.startsWith('diamond_')) return { main: '#22d3ee', hi: '#a5f3fc', edge: '#0891b2' };
    if (name.startsWith('golden_')) return { main: '#facc15', hi: '#fef08a', edge: '#ca8a04' };
    if (name.startsWith('iron_')) return { main: '#e2e8f0', hi: '#ffffff', edge: '#64748b' };
    if (name.startsWith('stone_')) return { main: '#94a3b8', hi: '#cbd5e1', edge: '#475569' };
    return { main: '#b45309', hi: '#f59e0b', edge: '#78350f' };
  }

  function itemSvg(name = '') {
    const n = String(name).toLowerCase();
    const c = materialColor(n);

    if (n.endsWith('_sword')) {
      return `<svg class="inv-svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
        <rect x="11" y="1" width="4" height="4" fill="${c.hi}"/>
        <rect x="9" y="3" width="4" height="4" fill="${c.main}"/>
        <rect x="7" y="5" width="4" height="4" fill="${c.main}"/>
        <rect x="5" y="7" width="4" height="4" fill="${c.edge}"/>
        <rect x="3" y="8" width="2" height="2" fill="#f59e0b"/>
        <rect x="6" y="11" width="2" height="2" fill="#f59e0b"/>
        <rect x="4" y="10" width="2" height="2" fill="#78350f"/>
        <rect x="2" y="12" width="2" height="2" fill="#78350f"/>
      </svg>`;
    }
    if (n.endsWith('_pickaxe')) {
      return `<svg class="inv-svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
        <rect x="4" y="2" width="7" height="2" fill="${c.hi}"/>
        <rect x="9" y="3" width="4" height="2" fill="${c.main}"/>
        <rect x="12" y="5" width="2" height="5" fill="${c.main}"/>
        <rect x="9" y="5" width="2" height="2" fill="#92400e"/>
        <rect x="7" y="7" width="2" height="2" fill="#92400e"/>
        <rect x="5" y="9" width="2" height="2" fill="#78350f"/>
        <rect x="3" y="11" width="2" height="3" fill="#78350f"/>
      </svg>`;
    }
    if (n.endsWith('_axe')) {
      return `<svg class="inv-svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
        <rect x="6" y="2" width="6" height="4" fill="${c.main}"/>
        <rect x="7" y="1" width="4" height="2" fill="${c.hi}"/>
        <rect x="10" y="5" width="3" height="3" fill="${c.edge}"/>
        <rect x="7" y="6" width="2" height="2" fill="#92400e"/>
        <rect x="5" y="8" width="2" height="2" fill="#92400e"/>
        <rect x="3" y="10" width="2" height="4" fill="#78350f"/>
      </svg>`;
    }
    if (n === 'totem_of_undying' || n === 'totem') {
      return `<svg class="inv-svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
        <rect x="5" y="2" width="6" height="5" fill="#facc15"/>
        <rect x="6" y="3" width="1" height="2" fill="#10b981"/>
        <rect x="9" y="3" width="1" height="2" fill="#10b981"/>
        <rect x="2" y="6" width="12" height="3" fill="#eab308"/>
        <rect x="5" y="7" width="6" height="6" fill="#facc15"/>
        <rect x="6" y="12" width="4" height="2" fill="#ca8a04"/>
      </svg>`;
    }
    if (n.endsWith('_helmet')) {
      return `<svg class="inv-svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
        <rect x="3" y="3" width="10" height="4" fill="${c.hi}"/>
        <rect x="2" y="5" width="12" height="6" fill="${c.main}"/>
        <rect x="5" y="8" width="6" height="4" fill="#0f172a"/>
      </svg>`;
    }
    if (n.endsWith('_chestplate')) {
      return `<svg class="inv-svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
        <rect x="2" y="2" width="4" height="5" fill="${c.hi}"/>
        <rect x="10" y="2" width="4" height="5" fill="${c.hi}"/>
        <rect x="4" y="4" width="8" height="10" fill="${c.main}"/>
        <rect x="6" y="2" width="4" height="3" fill="#0f172a"/>
      </svg>`;
    }
    if (n.endsWith('_leggings')) {
      return `<svg class="inv-svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
        <rect x="3" y="2" width="10" height="4" fill="${c.hi}"/>
        <rect x="3" y="5" width="4" height="9" fill="${c.main}"/>
        <rect x="9" y="5" width="4" height="9" fill="${c.main}"/>
      </svg>`;
    }
    if (n.endsWith('_boots')) {
      return `<svg class="inv-svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
        <rect x="2" y="5" width="4" height="7" fill="${c.main}"/>
        <rect x="1" y="10" width="5" height="3" fill="${c.hi}"/>
        <rect x="10" y="5" width="4" height="7" fill="${c.main}"/>
        <rect x="10" y="10" width="5" height="3" fill="${c.hi}"/>
      </svg>`;
    }
    if (n === 'diamond' || n.includes('diamond_ore')) {
      return `<svg class="inv-svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
        <polygon points="8,1 14,7 8,15 2,7" fill="#22d3ee"/>
        <polygon points="8,2 12,7 8,10 4,7" fill="#a5f3fc"/>
      </svg>`;
    }
    if (n.includes('apple')) {
      const gold = n.includes('golden');
      return `<svg class="inv-svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
        <rect x="7" y="2" width="2" height="3" fill="#78350f"/>
        <rect x="9" y="2" width="3" height="2" fill="#22c55e"/>
        <rect x="3" y="5" width="10" height="8" rx="3" fill="${gold ? '#facc15' : '#ef4444'}"/>
        <rect x="5" y="6" width="3" height="3" fill="${gold ? '#fef08a' : '#fca5a5'}"/>
      </svg>`;
    }
    if (n.includes('carrot')) {
      const gold = n.includes('golden');
      return `<svg class="inv-svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
        <rect x="10" y="2" width="4" height="3" fill="#22c55e"/>
        <rect x="7" y="5" width="5" height="4" fill="${gold ? '#facc15' : '#f97316'}"/>
        <rect x="5" y="8" width="4" height="4" fill="${gold ? '#eab308' : '#ea580c'}"/>
        <rect x="3" y="11" width="3" height="3" fill="${gold ? '#ca8a04' : '#c2410c'}"/>
      </svg>`;
    }
    if (n === 'bow' || n === 'crossbow') {
      return `<svg class="inv-svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
        <path d="M4 2 Q13 2 14 12" fill="none" stroke="#b45309" stroke-width="2.3"/>
        <line x1="4" y1="2" x2="14" y2="12" stroke="#e2e8f0" stroke-width="1"/>
      </svg>`;
    }
    if (n === 'torch' || n === 'soul_torch') {
      return `<svg class="inv-svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
        <rect x="6" y="2" width="4" height="4" fill="${n.includes('soul') ? '#22d3ee' : '#facc15'}"/>
        <rect x="7" y="3" width="2" height="2" fill="#fff"/>
        <rect x="7" y="6" width="2" height="8" fill="#92400e"/>
      </svg>`;
    }
    if (n === 'fishing_rod') {
      return `<svg class="inv-svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
        <line x1="3" y1="13" x2="12" y2="3" stroke="#92400e" stroke-width="2"/>
        <line x1="12" y1="3" x2="12" y2="12" stroke="#cbd5e1" stroke-width="1"/>
        <circle cx="12" cy="12" r="2" fill="#f43f5e"/>
      </svg>`;
    }
    if (n === 'water_bucket') {
      return `<svg class="inv-svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
        <polygon points="3,5 13,5 11,14 5,14" fill="#94a3b8"/>
        <rect x="4" y="5" width="8" height="3" fill="#38bdf8"/>
      </svg>`;
    }
    if (n === 'wheat') {
      return `<svg class="inv-svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
        <rect x="6" y="2" width="4" height="10" fill="#facc15"/>
        <rect x="4" y="4" width="3" height="8" fill="#eab308"/>
        <rect x="9" y="5" width="3" height="7" fill="#ca8a04"/>
        <rect x="6" y="12" width="4" height="2" fill="#78350f"/>
      </svg>`;
    }
    if (n === 'shield') {
      return `<svg class="inv-svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
        <rect x="3" y="2" width="10" height="12" fill="#94a3b8"/>
        <rect x="5" y="4" width="6" height="8" fill="#92400e"/>
      </svg>`;
    }
    if (n.includes('gold')) {
      return `<svg class="inv-svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
        <polygon points="3,10 6,5 13,5 10,10" fill="#facc15"/>
        <polygon points="3,10 10,10 13,5 13,8 10,12 3,12" fill="#ca8a04"/>
      </svg>`;
    }
    if (n.includes('iron')) {
      return `<svg class="inv-svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
        <polygon points="3,10 6,5 13,5 10,10" fill="#e2e8f0"/>
        <polygon points="3,10 10,10 13,5 13,8 10,12 3,12" fill="#64748b"/>
      </svg>`;
    }
    if (n.includes('coal')) {
      return `<svg class="inv-svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
        <rect x="4" y="4" width="8" height="8" rx="2" fill="#1e293b"/>
        <rect x="5" y="5" width="3" height="3" fill="#475569"/>
      </svg>`;
    }
    if (n.includes('book')) {
      return `<svg class="inv-svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
        <rect x="3" y="3" width="10" height="11" fill="#7c3aed"/>
        <rect x="5" y="4" width="7" height="9" fill="#f8fafc"/>
        <rect x="3" y="6" width="10" height="2" fill="#facc15"/>
      </svg>`;
    }
    if (n.includes('log')) {
      return `<svg class="inv-svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
        <rect x="3" y="3" width="10" height="10" fill="#78350f"/>
        <rect x="5" y="5" width="6" height="6" fill="#d97706"/>
      </svg>`;
    }
    return `<svg class="inv-svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
      <rect x="3" y="3" width="10" height="10" rx="2" fill="#38bdf8" opacity="0.85"/>
      <rect x="5" y="5" width="6" height="6" fill="#0f172a" opacity="0.45"/>
    </svg>`;
  }

  // ===== Live Animated Minecraft Character Portrait =====
  function armorPalette(item) {
    if (!item?.name) return null;
    if (item.name.startsWith('netherite_')) return { base: '#44403c', hi: '#78716c', trim: '#a855f7' };
    if (item.name.startsWith('diamond_')) return { base: '#06b6d4', hi: '#67e8f9', trim: '#e0f2fe' };
    if (item.name.startsWith('iron_')) return { base: '#94a3b8', hi: '#e2e8f0', trim: '#fff' };
    if (item.name.startsWith('golden_')) return { base: '#eab308', hi: '#fef08a', trim: '#fff' };
    return { base: '#92400e', hi: '#d97706', trim: '#fde68a' };
  }

  function renderAvatarFrame(ts) {
    const canvas = $('#avatarCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    const bot = state.global?.activeBot;
    const inv = bot?.inventory || {};
    const bob = Math.sin(ts / 450) * 2.2;
    const cx = W / 2;

    // Ground glow shadow
    ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.beginPath();
    ctx.ellipse(cx, 93, 24, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Offhand Totem Aura
    if (inv.offhand?.name?.includes('totem')) {
      const pulse = 0.28 + Math.sin(ts / 300) * 0.14;
      ctx.fillStyle = `rgba(250, 204, 21, ${pulse})`;
      ctx.beginPath();
      ctx.arc(cx + 24, 54 + bob, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.fillRect(cx + 20, 49 + bob, 8, 10);
      ctx.fillStyle = '#10b981';
      ctx.fillRect(cx + 21, 51 + bob, 2, 2);
      ctx.fillRect(cx + 25, 51 + bob, 2, 2);
    }

    const headA = armorPalette(inv.armor?.head);
    const chestA = armorPalette(inv.armor?.torso);
    const legA = armorPalette(inv.armor?.legs);
    const bootA = armorPalette(inv.armor?.feet);

    // Legs
    ctx.fillStyle = legA ? legA.base : '#1d4ed8';
    ctx.fillRect(cx - 11, 63 + bob, 10, 18);
    ctx.fillRect(cx + 1, 63 + bob, 10, 18);
    // Boots
    ctx.fillStyle = bootA ? bootA.base : '#334155';
    ctx.fillRect(cx - 11, 79 + bob, 10, 9);
    ctx.fillRect(cx + 1, 79 + bob, 10, 9);
    if (bootA) {
      ctx.fillStyle = bootA.hi;
      ctx.fillRect(cx - 11, 79 + bob, 10, 2);
      ctx.fillRect(cx + 1, 79 + bob, 10, 2);
    }

    // Torso
    ctx.fillStyle = chestA ? chestA.base : '#0284c7';
    ctx.fillRect(cx - 12, 37 + bob, 24, 26);
    if (chestA) {
      ctx.fillStyle = chestA.hi;
      ctx.fillRect(cx - 10, 39 + bob, 20, 4);
      ctx.fillStyle = chestA.trim;
      ctx.fillRect(cx - 3, 45 + bob, 6, 12);
    }

    // Arms
    ctx.fillStyle = chestA ? chestA.base : '#f5cba7';
    ctx.fillRect(cx - 20, 37 + bob, 8, 22);
    ctx.fillRect(cx + 12, 37 + bob, 8, 22);

    // Held Weapon/Tool
    if (inv.held?.name) {
      const mc = materialColor(inv.held.name);
      ctx.save();
      ctx.translate(cx - 21, 56 + bob);
      ctx.rotate(-0.55 + Math.sin(ts / 360) * 0.08);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(-2, -2, 4, 10);
      ctx.fillStyle = mc.main;
      ctx.fillRect(-2.5, -20, 5, 18);
      ctx.fillStyle = mc.hi;
      ctx.fillRect(-1, -20, 2, 16);
      ctx.restore();
    }

    // Head (skin + visor helmet)
    ctx.fillStyle = '#f5cba7';
    ctx.fillRect(cx - 11, 13 + bob, 22, 22);
    // Eyes
    ctx.fillStyle = '#fff';
    ctx.fillRect(cx - 7, 23 + bob, 5, 3);
    ctx.fillRect(cx + 2, 23 + bob, 5, 3);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(cx - 5, 23 + bob, 3, 3);
    ctx.fillRect(cx + 2, 23 + bob, 3, 3);

    // Helmet overlay
    if (headA) {
      ctx.fillStyle = headA.base;
      ctx.fillRect(cx - 12, 11 + bob, 24, 9);
      ctx.fillRect(cx - 12, 18 + bob, 4, 14);
      ctx.fillRect(cx + 8, 18 + bob, 4, 14);
      ctx.fillStyle = headA.hi;
      ctx.fillRect(cx - 10, 12 + bob, 20, 3);
    }
  }

  function renderPixelHeartsAndFood(hp, food) {
    const hRow = $('#heartsRow');
    const fRow = $('#foodRow');
    if (!hRow || !fRow) return;

    let hHtml = '';
    for (let i = 0; i < 10; i++) {
      const val = hp - i * 2;
      const fill = val >= 2 ? '#f43f5e' : (val >= 1 ? '#fb7185' : '#1e293b');
      hHtml += `<svg class="mc-heart" viewBox="0 0 9 9"><path d="M1 2h2v1h2V2h2v1h1v2H7v1H6v1H5v1H4V7H3V6H2V5H1V2z" fill="${fill}" stroke="#090d16" stroke-width="0.7"/></svg>`;
    }
    hRow.innerHTML = hHtml;

    let fHtml = '';
    for (let i = 0; i < 10; i++) {
      const val = food - i * 2;
      const fill = val >= 2 ? '#f59e0b' : (val >= 1 ? '#fbbf24' : '#1e293b');
      fHtml += `<svg class="mc-food" viewBox="0 0 9 9"><circle cx="5.2" cy="3.8" r="2.8" fill="${fill}" stroke="#090d16" stroke-width="0.7"/><line x1="1.5" y1="7.5" x2="3.8" y2="5.5" stroke="#cbd5e1" stroke-width="1.3"/></svg>`;
    }
    fRow.innerHTML = fHtml;
  }

  // ===== Initialization =====
  async function init() {
    applyTheme(state.theme);
    state.meta = await api('/api/meta');
    populateStaticMeta();
    wireControls();
    const initial = await api('/api/state');
    onStateUpdate(initial);
    connectWebSocket();

    // 60 FPS Animation Loop for Avatar & Sci-Fi Sonar Radar
    const animLoop = (ts) => {
      renderAvatarFrame(ts);
      if (state.activeTab === 'radar' && state.global?.activeBot) {
        drawRadar(state.global.activeBot, ts);
      }
      requestAnimationFrame(animLoop);
    };
    requestAnimationFrame(animLoop);
  }

  function populateStaticMeta() {
    $('#selectMcVersion').innerHTML = state.meta.supportedVersions
      .map((v) => `<option value="${v}">${v === 'auto' ? 'auto (авто-определение 1.12–26.1)' : v}</option>`)
      .join('');

    $('#selectStarterPreset').innerHTML = `<option value="">Без пресета (базовая защита)</option>` +
      state.meta.presets.map((p) => `<option value="${p.id}">${p.icon} ${p.name}</option>`).join('');

    $('#presetsRow').innerHTML = state.meta.presets.map((p) => `
      <button class="preset-chip" data-preset="${p.id}" title="${escapeHtml(p.description)}">
        <span style="font-size:19px;">${p.icon}</span>
        <div style="text-align:left;">
          <div class="preset-chip-title">${escapeHtml(p.name)}</div>
          <div class="preset-chip-sub">${p.enabledModules.length} модулей</div>
        </div>
      </button>
    `).join('');

    $('#presetsRow').addEventListener('click', async (ev) => {
      const chip = ev.target.closest('[data-preset]');
      if (!chip) return;
      const presetId = chip.dataset.preset;
      await api(`/api/bots/${activeBotId()}/preset`, { method: 'POST', body: { presetId } });
      showToast(`⚡ Пресет: ${chip.querySelector('.preset-chip-title').textContent}`);
    });

    const cats = [{ id: 'all', name: 'Все (24)', icon: '✨' }, ...state.meta.categories];
    $('#catChips').innerHTML = cats.map((c) => `
      <button class="cat-chip ${c.id === 'all' ? 'active' : ''}" data-cat="${c.id}">
        ${c.icon} ${escapeHtml(c.name)}
      </button>
    `).join('');

    $('#catChips').addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-cat]');
      if (!btn) return;
      state.selectedCategory = btn.dataset.cat;
      $$('.cat-chip').forEach((c) => c.classList.toggle('active', c.dataset.cat === state.selectedCategory));
      state.renderedFilterKey = '';
      if (state.global?.activeBot) renderModules(state.global.activeBot);
    });
  }

  function wireControls() {
    // Theme Switcher
    $$('[data-set-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyTheme(btn.dataset.setTheme);
        showToast(`🎨 Тема: ${btn.title}`);
      });
    });

    // Tabs
    $$('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeTab = btn.dataset.tab;
        $$('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
        $$('.tab-pane').forEach((p) => p.classList.toggle('active', p.id === `tab-${state.activeTab}`));
        if (state.global?.activeBot) {
          if (state.activeTab === 'analytics') drawCharts(state.global.activeBot);
          if (state.activeTab === 'inventory') renderInventory(state.global.activeBot);
          if (state.activeTab === 'radar') renderWaypoints(state.global.activeBot);
        }
      });
    });

    // Only Enabled filter
    $('#btnOnlyEnabled').addEventListener('click', () => {
      state.onlyEnabled = !state.onlyEnabled;
      $('#btnOnlyEnabled').classList.toggle('btn-primary', state.onlyEnabled);
      state.renderedFilterKey = '';
      if (state.global?.activeBot) renderModules(state.global.activeBot);
    });

    $('#moduleSearch').addEventListener('input', (e) => {
      state.searchQuery = e.target.value.trim().toLowerCase();
      state.renderedFilterKey = '';
      if (state.global?.activeBot) renderModules(state.global.activeBot);
    });

    // Connect Modal
    const openModal = () => $('#connectModal').classList.add('open');
    const closeModal = () => $('#connectModal').classList.remove('open');
    $('#btnOpenConnect').addEventListener('click', openModal);
    $('#btnCloseConnect').addEventListener('click', closeModal);
    $('#btnCancelConnect').addEventListener('click', closeModal);
    $('#connectModal').addEventListener('click', (e) => { if (e.target === $('#connectModal')) closeModal(); });

    $('#connectForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = Object.fromEntries(fd.entries());
      payload.port = Number(payload.port) || 25565;
      try {
        await api('/api/bots', { method: 'POST', body: payload });
        closeModal();
        showToast(`🚀 Подключаем ${payload.username} к ${payload.host}:${payload.port}`);
      } catch {}
    });

    $('#btnSpawnDemo').addEventListener('click', async () => {
      const idx = (state.global?.bots?.length || 0) + 1;
      await api('/api/bots', {
        method: 'POST',
        body: { simulator: true, username: `DemoSwarm_0${idx}`, preset: idx % 2 === 0 ? 'mobfarm' : 'diamond_mine' }
      });
      showToast(`🤖 Добавлен Demo-бот #${idx} в отряд!`);
    });

    $('#btnEmergencyStop').addEventListener('click', async () => {
      await api(`/api/bots/${activeBotId()}/stop-all`, { method: 'POST' });
      showToast('⛔ Все задачи фарма остановлены!');
    });

    $('#btnSwarmStop').addEventListener('click', async () => {
      await api('/api/swarm/stop-all', { method: 'POST' });
      showToast('⛔ Весь отряд ботов остановлен!');
    });

    $('#btnSwarmAllInOne').addEventListener('click', async () => {
      await api('/api/swarm/preset', { method: 'POST', body: { presetId: 'all_in_one' } });
      showToast('🚀 Пресет "Полный комбайн" применён ко всему отряду!');
    });

    $('#btnExportProfile').addEventListener('click', async () => {
      const data = await api(`/api/bots/${activeBotId()}/profile`);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `vortex-pve-profile-${activeBotId()}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      showToast('💾 Профиль настроек экспортирован!');
    });

    $('#inputImportProfile').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const json = JSON.parse(await file.text());
        await api(`/api/bots/${activeBotId()}/profile`, { method: 'POST', body: json });
        state.renderedFilterKey = '';
        showToast('📂 Профиль успешно импортирован!');
      } catch {
        showToast('Ошибка чтения JSON профиля');
      } finally {
        e.target.value = '';
      }
    });

    $('#chatForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = $('#chatInput');
      const message = input.value.trim();
      if (!message) return;
      input.value = '';
      await api(`/api/bots/${activeBotId()}/chat`, { method: 'POST', body: { message } });
    });

    $$('[data-cmd]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/api/bots/${activeBotId()}/chat`, { method: 'POST', body: { message: btn.dataset.cmd } });
      });
    });

    $('#btnClearConsole').addEventListener('click', () => {
      state.clearedLogsBefore = Date.now();
      $('#consoleBox').innerHTML = '';
    });

    // Radar Zoom + Hover Coords + Click-to-Move
    $('#radarZoom').addEventListener('change', (e) => {
      state.radarZoom = Number(e.target.value) || 32;
    });

    const rCanvas = $('#radarCanvas');
    rCanvas.addEventListener('mousemove', (e) => {
      const bot = state.global?.activeBot;
      if (!bot?.radar?.bot) return;
      const rect = rCanvas.getBoundingClientRect();
      const scale = (rect.width / 2 - 14) / state.radarZoom;
      const dx = (e.clientX - rect.left - rect.width / 2) / scale;
      const dz = (e.clientY - rect.top - rect.height / 2) / scale;
      const tx = Math.round(bot.radar.bot.x + dx);
      const tz = Math.round(bot.radar.bot.z + dz);
      state.radarHover = { x: (e.clientX - rect.left) * (rCanvas.width / rect.width), y: (e.clientY - rect.top) * (rCanvas.height / rect.height) };
      $('#radarHoverCoords').textContent = `Курсор → X: ${tx}, Z: ${tz} (клик = идти)`;
    });

    rCanvas.addEventListener('mouseleave', () => {
      state.radarHover = null;
      $('#radarHoverCoords').textContent = 'Наведите на карту';
    });

    rCanvas.addEventListener('click', async (e) => {
      const bot = state.global?.activeBot;
      if (!bot?.radar?.bot) return;
      const rect = rCanvas.getBoundingClientRect();
      const scale = (rect.width / 2 - 14) / state.radarZoom;
      const dx = (e.clientX - rect.left - rect.width / 2) / scale;
      const dz = (e.clientY - rect.top - rect.height / 2) / scale;
      const targetX = Math.round(bot.radar.bot.x + dx);
      const targetZ = Math.round(bot.radar.bot.z + dz);
      await api(`/api/bots/${bot.id}/move`, { method: 'POST', body: { x: targetX, y: bot.radar.bot.y, z: targetZ } });
      showToast(`🧭 Бот идёт к (${targetX}, ${Math.round(bot.radar.bot.y)}, ${targetZ})`);
    });

    // Waypoints
    $('#wpForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = $('#wpName').value.trim();
      if (!name) return;
      await api(`/api/bots/${activeBotId()}/waypoints`, {
        method: 'POST',
        body: { name, x: $('#wpX').value, y: $('#wpY').value, z: $('#wpZ').value }
      });
      $('#wpName').value = '';
      showToast(`📍 Точка "${name}" добавлена`);
    });

    $('#btnSaveCurrentWp').addEventListener('click', async () => {
      const name = prompt('Название точки для текущей позиции бота (например: farm, mine, chest):');
      if (!name) return;
      await api(`/api/bots/${activeBotId()}/waypoints`, { method: 'POST', body: { name } });
      showToast(`📍 Сохранена текущая позиция как "${name}"`);
    });

    // Inventory actions
    $('#btnEquipSlot').addEventListener('click', async () => {
      if (state.selectedSlot === null) return;
      await api(`/api/bots/${activeBotId()}/inventory/equip`, { method: 'POST', body: { slot: state.selectedSlot } });
      showToast('✋ Предмет взят в руку');
    });

    $('#btnDropSlot').addEventListener('click', async () => {
      if (state.selectedSlot === null) return;
      await api(`/api/bots/${activeBotId()}/inventory/drop`, { method: 'POST', body: { slot: state.selectedSlot } });
      state.selectedSlot = null;
      showToast('🗑 Предмет выброшен');
    });

    // Rich floating Minecraft Tooltip on inventory hover
    const tooltip = $('#mcTooltip');
    document.addEventListener('mousemove', (e) => {
      const slot = e.target.closest('[data-tip-title]');
      if (!slot) {
        tooltip.style.display = 'none';
        return;
      }
      const ench = slot.dataset.tipEnch || '';
      const meta = slot.dataset.tipMeta || '';
      tooltip.innerHTML = `
        <div class="mc-tooltip-title">${escapeHtml(slot.dataset.tipTitle)}</div>
        ${ench ? `<div class="mc-tooltip-ench">${escapeHtml(ench).replace(/\|/g, '<br>')}</div>` : ''}
        ${meta ? `<div class="mc-tooltip-meta">${escapeHtml(meta)}</div>` : ''}
      `;
      tooltip.style.display = 'block';
      tooltip.style.left = `${Math.min(window.innerWidth - 220, e.clientX + 16)}px`;
      tooltip.style.top = `${Math.min(window.innerHeight - 110, e.clientY + 16)}px`;
    });

    // Macro controls
    $('#btnAddMacroStep').addEventListener('click', () => {
      if (!state.macroDraft) state.macroDraft = [];
      state.macroDraft.push({ id: `step_${Date.now()}`, type: 'wait_seconds', value: 30, label: 'Пауза 30 сек' });
      state.macroDirty = true;
      renderMacroEditor(state.global?.activeBot);
    });

    $('#btnSaveMacro').addEventListener('click', async () => {
      await api(`/api/bots/${activeBotId()}/macro`, {
        method: 'POST',
        body: { action: 'save', steps: state.macroDraft || [], loop: $('#macroLoop').checked }
      });
      state.macroDirty = false;
      showToast('💾 Сценарий макроса сохранён');
    });

    $('#btnMacroStart').addEventListener('click', async () => {
      await api(`/api/bots/${activeBotId()}/macro`, {
        method: 'POST',
        body: { action: 'start', steps: state.macroDraft || undefined, loop: $('#macroLoop').checked }
      });
      state.macroDirty = false;
      showToast('▶ Сценарий макроса запущен!');
    });

    $('#btnMacroStop').addEventListener('click', async () => {
      await api(`/api/bots/${activeBotId()}/macro`, { method: 'POST', body: { action: 'stop' } });
      showToast('⏹ Макрос остановлен');
    });
  }

  // ===== WebSocket Real-Time Stream =====
  function connectWebSocket() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(`${proto}//${location.host}/ws`);
    ws.onopen = () => clearTimeout(reconnectTimer);
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'state' && msg.data) onStateUpdate(msg.data);
      } catch {}
    };
    ws.onclose = () => {
      $('#connPill').innerHTML = '<span class="pulse-dot"></span> Переподключение...';
      $('#connPill').className = 'pill offline';
      reconnectTimer = setTimeout(connectWebSocket, 2000);
    };
  }

  // ===== Renderers =====
  function onStateUpdate(globalState) {
    state.global = globalState;
    const bot = globalState.activeBot;

    renderBotList(globalState.bots, globalState.activeBotId);
    if (!bot) return;

    // Track bot movement breadcrumb trail for radar
    if (bot.radar?.bot) {
      const p = bot.radar.bot;
      const last = state.radarTrail[state.radarTrail.length - 1];
      if (!last || Math.hypot(last.x - p.x, last.z - p.z) > 0.35) {
        state.radarTrail.push({ x: p.x, z: p.z });
        if (state.radarTrail.length > 40) state.radarTrail.shift();
      }
    }

    const pill = $('#connPill');
    if (bot.isSimulator && bot.status === 'online') {
      pill.innerHTML = `<span class="pulse-dot"></span> DEMO · ${escapeHtml(bot.username)}`;
      pill.className = 'pill demo';
    } else if (bot.status === 'online') {
      pill.innerHTML = `<span class="pulse-dot"></span> ONLINE · ${escapeHtml(bot.config.host)}:${bot.config.port}`;
      pill.className = 'pill online';
    } else if (bot.status === 'connecting') {
      pill.innerHTML = '<span class="pulse-dot"></span> Подключение...';
      pill.className = 'pill';
    } else if (bot.status === 'error') {
      pill.innerHTML = `Ошибка: ${escapeHtml(bot.statusMessage)}`;
      pill.className = 'pill error';
    } else {
      pill.textContent = 'Отключён';
      pill.className = 'pill offline';
    }

    renderVitals(bot);
    renderPresetsHighlight(bot);
    renderModules(bot);
    renderConsole(bot);

    if (state.activeTab === 'radar') renderWaypoints(bot);
    else if (state.activeTab === 'inventory') renderInventory(bot);
    else if (state.activeTab === 'macros') {
      if (!state.macroDirty || state.renderedBotId !== bot.id) {
        state.macroDraft = JSON.parse(JSON.stringify(bot.macro.steps || []));
        $('#macroLoop').checked = Boolean(bot.macro.loop);
      }
      renderMacroEditor(bot);
    } else if (state.activeTab === 'analytics') {
      renderAnalytics(bot);
    }

    state.renderedBotId = bot.id;
  }

  function renderBotList(bots = [], activeId) {
    const el = $('#botList');
    el.innerHTML = bots.map((b) => `
      <div class="bot-card ${b.id === activeId ? 'active' : ''}" data-select-bot="${b.id}">
        <div class="bot-card-top">
          <div class="bot-name">
            <span class="status-dot ${b.status}"></span>
            <span>${escapeHtml(b.username)}</span>
            ${b.isSimulator ? '<span class="pill demo" style="padding:1px 6px; font-size:9.5px;">DEMO</span>' : ''}
          </div>
          <div style="display:flex; gap:4px;">
            <button class="btn btn-sm" data-bot-toggle="${b.id}" data-bot-status="${b.status}" title="${b.status === 'online' ? 'Отключить' : 'Подключить'}">
              ${b.status === 'online' ? '⏸' : '▶'}
            </button>
            <button class="btn btn-sm btn-danger" data-bot-del="${b.id}" title="Удалить">✕</button>
          </div>
        </div>
        <div class="bot-meta">
          <span>${escapeHtml(b.version || 'auto')} · Модулей: ${b.enabledModulesCount}</span>
          <span>❤ ${Math.round(b.health || 0)}</span>
        </div>
      </div>
    `).join('');

    el.onclick = async (ev) => {
      const del = ev.target.closest('[data-bot-del]');
      if (del) {
        ev.stopPropagation();
        await api(`/api/bots/${del.dataset.botDel}`, { method: 'DELETE' });
        showToast('Бот удалён из отряда');
        return;
      }
      const tog = ev.target.closest('[data-bot-toggle]');
      if (tog) {
        ev.stopPropagation();
        const act = tog.dataset.botStatus === 'online' ? 'disconnect' : 'connect';
        await api(`/api/bots/${tog.dataset.botToggle}/${act}`, { method: 'POST' });
        return;
      }
      const card = ev.target.closest('[data-select-bot]');
      if (card) {
        state.renderedFilterKey = '';
        state.radarTrail = [];
        state.macroDirty = false;
        await api(`/api/bots/${card.dataset.selectBot}/select`, { method: 'POST' });
      }
    };
  }

  function renderVitals(bot) {
    const v = bot.vitals;
    $('#avatarBotName').textContent = bot.username;
    $('#xpHeroBadge').textContent = `✨ XP LVL ${v.xpLevel}`;
    renderPixelHeartsAndFood(v.health, v.food);

    $('#verBadge').textContent = `MC ${bot.detectedVersion || 'auto'}`;
    $('#activeTaskBanner').textContent = `⚡ ${bot.coordinator?.label || 'Ожидание'}`;

    $('#hpText').textContent = `${v.health} / 20`;
    $('#hpBar').style.width = `${Math.min(100, Math.max(0, (v.health / 20) * 100))}%`;

    $('#foodText').textContent = `${v.food} / 20`;
    $('#foodBar').style.width = `${Math.min(100, Math.max(0, (v.food / 20) * 100))}%`;

    $('#xpText').textContent = `LVL ${v.xpLevel}`;
    $('#xpBar').style.width = `${Math.min(100, Math.max(0, (v.xpProgress || 0) * 100))}%`;

    $('#coordsText').textContent = v.position ? `${v.position.x}, ${v.position.y}, ${v.position.z}` : '—';
    $('#dimText').textContent = v.dimension || 'overworld';
    $('#invFillText').textContent = `${bot.inventory?.fillPct ?? 0}%`;

    $('#kpiKillsHr').textContent = (bot.rates?.killsPerHr ?? 0).toLocaleString('ru-RU');
    $('#kpiBlocksHr').textContent = (bot.rates?.blocksPerHr ?? 0).toLocaleString('ru-RU');
    $('#kpiCropsHr').textContent = (bot.rates?.cropsPerHr ?? 0).toLocaleString('ru-RU');
    $('#kpiStored').textContent = (bot.metrics?.itemsStored ?? 0).toLocaleString('ru-RU');

    const enabledCount = bot.modules.filter((m) => m.enabled).length;
    $('#activeModulesCount').textContent = `Активно: ${enabledCount} / ${bot.modules.length}`;
  }

  function renderPresetsHighlight(bot) {
    $$('.preset-chip').forEach((c) => c.classList.toggle('active', c.dataset.preset === bot.activePreset));
  }

  function renderModules(bot) {
    const grid = $('#modulesGrid');
    const filterKey = `${bot.id}|${state.selectedCategory}|${state.onlyEnabled}|${state.searchQuery}`;

    const filtered = bot.modules.filter((m) => {
      if (state.selectedCategory !== 'all' && m.category !== state.selectedCategory) return false;
      if (state.onlyEnabled && !m.enabled) return false;
      if (state.searchQuery) {
        const hay = `${m.name} ${m.id} ${m.description}`.toLowerCase();
        if (!hay.includes(state.searchQuery)) return false;
      }
      return true;
    });

    if (state.renderedFilterKey !== filterKey) {
      state.renderedFilterKey = filterKey;
      grid.innerHTML = filtered.length
        ? filtered.map((m) => buildModuleCardHtml(m)).join('')
        : '<div style="color:var(--text-muted); padding:20px;">Ничего не найдено по текущему фильтру.</div>';
      attachModuleListeners(grid, bot.id);
      return;
    }

    for (const m of filtered) {
      const card = grid.querySelector(`[data-mod-card="${m.id}"]`);
      if (!card) continue;
      card.classList.toggle('enabled', m.enabled);
      const toggle = card.querySelector(`[data-mod-toggle="${m.id}"]`);
      if (toggle && toggle.checked !== m.enabled) toggle.checked = m.enabled;
      const st = card.querySelector(`[data-mod-status="${m.id}"]`);
      if (st) st.textContent = m.statusText || (m.enabled ? 'Активен' : 'Выключен');
      const statsEl = card.querySelector(`[data-mod-stats="${m.id}"]`);
      if (statsEl) statsEl.textContent = formatModStats(m.stats);
    }
  }

  function formatModStats(stats = {}) {
    const entries = Object.entries(stats).filter(([, v]) => v > 0);
    return entries.map(([k, v]) => `${k}:${v}`).join(' · ');
  }

  function buildModuleCardHtml(m) {
    const isOpen = state.openSettings.has(m.id);
    const settingsHtml = (m.schema || []).map((field) => {
      const val = m.settings?.[field.key];
      if (field.type === 'boolean') {
        return `
          <label class="setting-row setting-row-inline">
            <span class="setting-label">${escapeHtml(field.label)}</span>
            <input type="checkbox" data-setting="${field.key}" data-stype="boolean" ${val ? 'checked' : ''} />
          </label>`;
      }
      if (field.type === 'select') {
        const opts = (field.options || []).map((o) => {
          const ov = typeof o === 'string' ? o : o.value;
          const ol = typeof o === 'string' ? o : o.label;
          return `<option value="${escapeHtml(ov)}" ${ov === val ? 'selected' : ''}>${escapeHtml(ol)}</option>`;
        }).join('');
        return `
          <div class="setting-row">
            <span class="setting-label">${escapeHtml(field.label)}</span>
            <select data-setting="${field.key}" data-stype="select">${opts}</select>
          </div>`;
      }
      if (field.type === 'number') {
        const useSlider = typeof field.min === 'number' && typeof field.max === 'number' && (field.max - field.min) <= 1000;
        if (useSlider) {
          return `
            <div class="setting-row">
              <span class="setting-label">
                <span>${escapeHtml(field.label)}</span>
                <span class="range-badge" data-range-val="${field.key}">${val ?? field.default}</span>
              </span>
              <input type="range" data-setting="${field.key}" data-stype="number"
                value="${val ?? field.default}" min="${field.min}" max="${field.max}" step="${field.step ?? 1}" />
            </div>`;
        }
        return `
          <div class="setting-row">
            <span class="setting-label">${escapeHtml(field.label)}</span>
            <input class="input" type="number" data-setting="${field.key}" data-stype="number"
              value="${val ?? field.default}" min="${field.min ?? ''}" max="${field.max ?? ''}" step="${field.step ?? 1}" />
          </div>`;
      }
      const strVal = Array.isArray(val) ? val.join(', ') : (val ?? '');
      return `
        <div class="setting-row">
          <span class="setting-label">${escapeHtml(field.label)}</span>
          <input class="input" type="text" data-setting="${field.key}" data-stype="${field.type}" value="${escapeHtml(strVal)}" />
        </div>`;
    }).join('');

    return `
      <div class="module-card ${m.enabled ? 'enabled' : ''}" data-mod-card="${m.id}" data-cat="${m.category}">
        <div class="module-head">
          <div class="module-title-wrap">
            <div class="module-icon">${m.icon}</div>
            <div>
              <div class="module-name">${escapeHtml(m.name)}</div>
              <div class="module-cat">${escapeHtml(m.category)} · P${m.priority}</div>
            </div>
          </div>
          <label class="switch">
            <input type="checkbox" data-mod-toggle="${m.id}" ${m.enabled ? 'checked' : ''} />
            <span class="slider"></span>
          </label>
        </div>

        <div class="module-desc">${escapeHtml(m.description)}</div>

        <div class="module-status-row">
          <span class="module-status-text" data-mod-status="${m.id}">${escapeHtml(m.statusText)}</span>
          <span style="color:var(--emerald); font-size:10.5px;" data-mod-stats="${m.id}">${escapeHtml(formatModStats(m.stats))}</span>
        </div>

        <div style="display:flex; justify-content:flex-end;">
          <button class="btn btn-sm" data-mod-cfg="${m.id}">⚙ Настройки (${m.schema.length})</button>
        </div>

        <div class="module-settings ${isOpen ? 'open' : ''}" data-mod-drawer="${m.id}">
          ${settingsHtml}
          <button class="btn btn-sm btn-primary" data-mod-save="${m.id}">✓ Применить настройки</button>
        </div>
      </div>`;
  }

  function attachModuleListeners(grid, botId) {
    grid.oninput = (ev) => {
      if (ev.target.type === 'range') {
        const key = ev.target.dataset.setting;
        const badge = ev.target.closest('.setting-row')?.querySelector(`[data-range-val="${key}"]`);
        if (badge) badge.textContent = ev.target.value;
      }
    };

    grid.onchange = async (ev) => {
      const tog = ev.target.closest('[data-mod-toggle]');
      if (!tog) return;
      await api(`/api/bots/${botId}/modules/${tog.dataset.modToggle}`, {
        method: 'POST',
        body: { enabled: tog.checked }
      });
    };

    grid.onclick = async (ev) => {
      const cfgBtn = ev.target.closest('[data-mod-cfg]');
      if (cfgBtn) {
        const modId = cfgBtn.dataset.modCfg;
        const drawer = grid.querySelector(`[data-mod-drawer="${modId}"]`);
        if (drawer) {
          const open = drawer.classList.toggle('open');
          if (open) state.openSettings.add(modId);
          else state.openSettings.delete(modId);
        }
        return;
      }

      const saveBtn = ev.target.closest('[data-mod-save]');
      if (saveBtn) {
        const modId = saveBtn.dataset.modSave;
        const drawer = grid.querySelector(`[data-mod-drawer="${modId}"]`);
        const settings = {};
        drawer.querySelectorAll('[data-setting]').forEach((input) => {
          const key = input.dataset.setting;
          const stype = input.dataset.stype;
          if (stype === 'boolean') settings[key] = input.checked;
          else if (stype === 'number') settings[key] = Number(input.value);
          else if (stype === 'list') settings[key] = input.value.split(',').map((s) => s.trim()).filter(Boolean);
          else settings[key] = input.value;
        });
        await api(`/api/bots/${botId}/modules/${modId}`, { method: 'POST', body: { settings } });
        showToast('✓ Настройки модуля применены');
      }
    };
  }

  // ===== 60 FPS Sci-Fi Rotating Sonar Radar =====
  function drawRadar(bot, ts = performance.now()) {
    const canvas = $('#radarCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const cx = W / 2;
    const cy = H / 2;
    const maxR = W / 2 - 14;
    const scale = maxR / state.radarZoom;

    ctx.clearRect(0, 0, W, H);

    // Rotating glowing sonar sweep
    const sweepAngle = (ts / 1800) % (Math.PI * 2);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(sweepAngle);
    const sweepGrad = ctx.createRadialGradient(0, 0, 8, 0, 0, maxR);
    sweepGrad.addColorStop(0, 'rgba(56, 189, 248, 0.24)');
    sweepGrad.addColorStop(1, 'rgba(56, 189, 248, 0.02)');
    ctx.fillStyle = sweepGrad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, maxR, -0.55, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(maxR, 0);
    ctx.stroke();
    ctx.restore();

    // Concentric range rings & labels
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    ctx.fillStyle = 'rgba(148, 163, 184, 0.5)';
    ctx.font = '10px monospace';
    for (let r = 1; r <= 4; r++) {
      const rad = (maxR * r) / 4;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillText(`${Math.round((state.radarZoom * r) / 4)}м`, cx + 4, cy - rad + 11);
    }

    // Crosshairs & Compass
    ctx.beginPath();
    ctx.moveTo(cx, 12); ctx.lineTo(cx, H - 12);
    ctx.moveTo(12, cy); ctx.lineTo(W - 12, cy);
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 11px monospace';
    ctx.fillText('N', cx - 4, 15);
    ctx.fillText('S', cx - 4, H - 5);
    ctx.fillText('W', 6, cy - 5);
    ctx.fillText('E', W - 15, cy - 5);

    const radar = bot.radar;
    if (!radar?.bot) return;

    // Bot breadcrumb trail
    if (state.radarTrail.length > 1) {
      for (let i = 1; i < state.radarTrail.length; i++) {
        const a = state.radarTrail[i - 1];
        const b = state.radarTrail[i];
        const alpha = (i / state.radarTrail.length) * 0.6;
        ctx.strokeStyle = `rgba(56, 189, 248, ${alpha})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx + (a.x - radar.bot.x) * scale, cy + (a.z - radar.bot.z) * scale);
        ctx.lineTo(cx + (b.x - radar.bot.x) * scale, cy + (b.z - radar.bot.z) * scale);
        ctx.stroke();
      }
    }

    // Active goal vector
    if (radar.goal) {
      const gx = cx + radar.goal.dx * scale;
      const gz = cy + radar.goal.dz * scale;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(gx, gz);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(gx, gz, 6 + Math.sin(ts / 220) * 2, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Waypoints
    for (const wp of radar.waypoints || []) {
      const wx = cx + (wp.x - radar.bot.x) * scale;
      const wz = cy + (wp.z - radar.bot.z) * scale;
      if (wx < 8 || wx > W - 8 || wz < 8 || wz > H - 8) continue;
      ctx.fillStyle = '#c084fc';
      ctx.beginPath();
      ctx.arc(wx, wz, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f3e8ff';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText(wp.name, wx + 8, wz + 3);
    }

    // POIs (Chests & Diamond Ores)
    for (const poi of radar.pois || []) {
      const px = cx + poi.dx * scale;
      const pz = cy + poi.dz * scale;
      if (px < 8 || px > W - 8 || pz < 8 || pz > H - 8) continue;
      if (poi.kind === 'chest') {
        ctx.fillStyle = '#f97316';
        ctx.fillRect(px - 4.5, pz - 4.5, 9, 9);
        ctx.strokeStyle = '#fed7aa';
        ctx.strokeRect(px - 4.5, pz - 4.5, 9, 9);
      } else {
        ctx.fillStyle = poi.label.includes('debris') ? '#f43f5e' : '#22d3ee';
        ctx.beginPath();
        ctx.moveTo(px, pz - 6);
        ctx.lineTo(px + 6, pz);
        ctx.lineTo(px, pz + 6);
        ctx.lineTo(px - 6, pz);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Entities with pulsing rings on hostile threats
    const colorMap = { boss: '#e879f9', hostile: '#f43f5e', passive: '#22c55e', player: '#38bdf8', item: '#facc15', xp: '#a3e635', other: '#94a3b8' };
    const pulse = (ts % 1200) / 1200;

    for (const e of radar.entities || []) {
      const ex = cx + e.dx * scale;
      const ez = cy + e.dz * scale;
      if (ex < 8 || ex > W - 8 || ez < 8 || ez > H - 8) continue;
      const col = colorMap[e.type] || '#94a3b8';

      if (e.type === 'hostile' || e.type === 'boss') {
        ctx.strokeStyle = `rgba(244, 63, 94, ${(1 - pulse) * 0.65})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(ex, ez, 5 + pulse * 10, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = col;
      const r = e.type === 'boss' ? 7 : (e.type === 'hostile' || e.type === 'player' ? 5 : 3.5);
      ctx.beginPath();
      ctx.arc(ex, ez, r, 0, Math.PI * 2);
      ctx.fill();

      if (e.type === 'hostile' || e.type === 'boss' || e.type === 'player') {
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 10px monospace';
        ctx.fillText(e.name, ex + 7, ez + 3);
      }
    }

    // Hover target crosshair
    if (state.radarHover) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(state.radarHover.x, state.radarHover.y, 7, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Bot center icon + FOV
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-(radar.bot.yaw || 0) + Math.PI);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 62, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#38bdf8';
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(8, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function renderWaypoints(bot) {
    const list = $('#wpList');
    const wps = bot.waypoints || [];
    if (!wps.length) {
      list.innerHTML = '<div style="color:var(--text-muted); font-size:12px;">Нет сохранённых точек.</div>';
      return;
    }
    list.innerHTML = wps.map((wp) => `
      <div class="wp-item">
        <div>
          <div style="font-weight:800;">📍 ${escapeHtml(wp.name)}</div>
          <div style="font-size:11px; font-family:var(--mono); color:var(--text-muted);">${wp.x}, ${wp.y}, ${wp.z}</div>
        </div>
        <div style="display:flex; gap:5px;">
          <button class="btn btn-sm btn-emerald" data-wp-go="${escapeHtml(wp.name)}">Идти</button>
          <button class="btn btn-sm btn-danger" data-wp-del="${escapeHtml(wp.name)}">✕</button>
        </div>
      </div>
    `).join('');

    list.onclick = async (ev) => {
      const go = ev.target.closest('[data-wp-go]');
      if (go) {
        await api(`/api/bots/${bot.id}/waypoints/${encodeURIComponent(go.dataset.wpGo)}/goto`, { method: 'POST' });
        showToast(`🧭 Бот идёт на "${go.dataset.wpGo}"`);
      }
      const del = ev.target.closest('[data-wp-del]');
      if (del) {
        await api(`/api/bots/${bot.id}/waypoints/${encodeURIComponent(del.dataset.wpDel)}`, { method: 'DELETE' });
        showToast(`Точка "${del.dataset.wpDel}" удалена`);
      }
    };
  }

  // ===== Inventory with Pixel-Art SVGs & Enchant Glint =====
  function renderSlotCard(item, slotIdx, isHotbar = false, labelFallback = '') {
    const isSel = state.selectedSlot === slotIdx;
    if (!item) {
      return `<div class="inv-slot ${isHotbar ? 'hotbar' : ''}">
        <span style="font-size:10px; color:#334155;">${labelFallback || ''}</span>
      </div>`;
    }
    const enchEntries = item.enchants ? Object.entries(item.enchants) : [];
    const hasEnch = enchEntries.length > 0;
    const roman = (n) => ({ 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V' }[n] || n);
    const enchStr = enchEntries.map(([k, v]) => `✨ ${k.replace(/_/g, ' ')} ${roman(v)}`).join('|');
    const metaStr = item.maxDurability && item.remainingDurability !== null
      ? `Прочность: ${item.remainingDurability} / ${item.maxDurability}`
      : `ID: minecraft:${item.name} · x${item.count}`;

    let durHtml = '';
    if (item.maxDurability && item.remainingDurability !== null) {
      const pct = Math.max(0, Math.min(100, (item.remainingDurability / item.maxDurability) * 100));
      const col = pct > 50 ? '#22c55e' : (pct > 20 ? '#facc15' : '#f43f5e');
      durHtml = `<div class="inv-dur"><span style="width:${pct}%; background:${col}"></span></div>`;
    }

    return `
      <div class="inv-slot ${isHotbar ? 'hotbar' : ''} ${hasEnch ? 'enchanted' : ''} ${isSel ? 'selected' : ''}"
           data-inv-slot="${slotIdx}"
           data-inv-label="${escapeHtml(item.displayName)} x${item.count}"
           data-tip-title="${escapeHtml(item.displayName)}"
           data-tip-ench="${escapeHtml(enchStr)}"
           data-tip-meta="${escapeHtml(metaStr)}">
        ${itemSvg(item.name)}
        <div class="inv-name">${escapeHtml(item.displayName)}</div>
        ${item.count > 1 ? `<div class="inv-count">${item.count}</div>` : ''}
        ${durHtml}
      </div>`;
  }

  function renderInventory(bot) {
    const inv = bot.inventory || {};
    $('#equipGrid').innerHTML = [
      renderSlotCard(inv.armor?.head, 5, false, 'Шлем'),
      renderSlotCard(inv.armor?.torso, 6, false, 'Грудь'),
      renderSlotCard(inv.armor?.legs, 7, false, 'Ноги'),
      renderSlotCard(inv.armor?.feet, 8, false, 'Боты'),
      renderSlotCard(inv.held, inv.held?.slot ?? -1, true, 'Рука'),
      renderSlotCard(inv.offhand, 45, true, 'Лев.')
    ].join('');

    const grid = $('#invGrid');
    const slots = inv.slots || new Array(36).fill(null);
    grid.innerHTML = slots.map((item, idx) => renderSlotCard(item, idx + 9, idx >= 27)).join('');

    grid.onclick = (ev) => {
      const card = ev.target.closest('[data-inv-slot]');
      if (!card) return;
      state.selectedSlot = Number(card.dataset.invSlot);
      $('#selectedSlotLabel').textContent = card.dataset.invLabel;
      $('#btnEquipSlot').disabled = false;
      $('#btnDropSlot').disabled = false;
      renderInventory(bot);
    };
  }

  // ===== Macro Editor =====
  function renderMacroEditor(bot) {
    const m = bot.macro || {};
    $('#macroStatusBar').textContent = m.running
      ? `▶ Шаг #${m.currentStepIndex + 1}: ${m.currentStep?.label || ''} ${m.remainingSec ? `(${m.remainingSec}с)` : ''} · Циклов: ${m.cyclesCompleted}`
      : `⏹ Статус макроса: Остановлен (завершено циклов: ${m.cyclesCompleted || 0})`;

    const list = $('#macroStepsList');
    const steps = state.macroDraft || [];
    list.innerHTML = steps.map((s, idx) => `
      <div class="macro-step ${m.running && m.currentStepIndex === idx ? 'running' : ''}" data-step-idx="${idx}">
        <strong style="color:var(--accent);">#${idx + 1}</strong>
        <select data-step-field="type">
          <option value="apply_preset" ${s.type === 'apply_preset' ? 'selected' : ''}>Пресет фарма</option>
          <option value="wait_seconds" ${s.type === 'wait_seconds' ? 'selected' : ''}>Ждать (сек)</option>
          <option value="goto_waypoint" ${s.type === 'goto_waypoint' ? 'selected' : ''}>Идти на точку (WP)</option>
          <option value="enable_module" ${s.type === 'enable_module' ? 'selected' : ''}>Включить модуль</option>
          <option value="disable_module" ${s.type === 'disable_module' ? 'selected' : ''}>Выключить модуль</option>
          <option value="chat" ${s.type === 'chat' ? 'selected' : ''}>Чат / Команда</option>
        </select>
        <input class="input" data-step-field="value" value="${escapeHtml(s.value)}" placeholder="Значение" />
        <button class="btn btn-sm btn-danger" data-step-del="${idx}">✕</button>
      </div>
    `).join('');

    list.oninput = list.onchange = (ev) => {
      const row = ev.target.closest('[data-step-idx]');
      if (!row) return;
      const idx = Number(row.dataset.stepIdx);
      const field = ev.target.dataset.stepField;
      if (!field || !state.macroDraft[idx]) return;
      state.macroDraft[idx][field] = ev.target.value;
      state.macroDraft[idx].label = `${state.macroDraft[idx].type}: ${state.macroDraft[idx].value}`;
      state.macroDirty = true;
    };

    list.onclick = (ev) => {
      const del = ev.target.closest('[data-step-del]');
      if (!del) return;
      state.macroDraft.splice(Number(del.dataset.stepDel), 1);
      state.macroDirty = true;
      renderMacroEditor(bot);
    };
  }

  // ===== Gradient Area Charts =====
  function renderAnalytics(bot) {
    $('#uptimeBadge').textContent = `Время: ${formatDuration(bot.rates?.uptimeSec)}`;
    $('#statTotalKills').textContent = bot.metrics?.kills ?? 0;
    $('#statTotalBlocks').textContent = bot.metrics?.blocksMined ?? 0;
    $('#statTotalOres').textContent = bot.metrics?.oresMined ?? 0;
    $('#statTotalCrops').textContent = bot.metrics?.cropsHarvested ?? 0;
    $('#statTotalFish').textContent = bot.metrics?.fishCaught ?? 0;
    $('#statTotalXp').textContent = bot.metrics?.xpGained ?? 0;
    drawCharts(bot);
  }

  function drawAreaChart(canvasId, seriesList) {
    const canvas = $(canvasId);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 3; i++) {
      const y = (H / 4) * i;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }

    const allVals = seriesList.flatMap((s) => s.values);
    const maxVal = Math.max(4, ...allVals);

    for (const s of seriesList) {
      const vals = s.values;
      if (!vals.length) continue;

      const pts = vals.map((v, i) => ({
        x: vals.length === 1 ? W - 8 : (i / (vals.length - 1)) * (W - 16) + 8,
        y: H - 14 - (v / maxVal) * (H - 28)
      }));

      // Area fill
      const grad = ctx.createLinearGradient(0, 8, 0, H);
      grad.addColorStop(0, s.fill);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, H - 10);
      pts.forEach((p) => ctx.lineTo(p.x, p.y));
      ctx.lineTo(pts[pts.length - 1].x, H - 10);
      ctx.closePath();
      ctx.fill();

      // Line
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();

      // Last point glow
      const last = pts[pts.length - 1];
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(last.x, last.y, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawCharts(bot) {
    const hist = bot.rateHistory || [];
    drawAreaChart('#chartBlocks', [
      { color: '#38bdf8', fill: 'rgba(56, 189, 248, 0.28)', values: hist.map((h) => h.blocks) }
    ]);
    drawAreaChart('#chartFarm', [
      { color: '#f43f5e', fill: 'rgba(244, 63, 94, 0.24)', values: hist.map((h) => h.kills) },
      { color: '#facc15', fill: 'rgba(250, 204, 21, 0.22)', values: hist.map((h) => h.crops) }
    ]);
  }

  // ===== Live Console =====
  function renderConsole(bot) {
    const box = $('#consoleBox');
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
    const visible = (bot.logs || []).filter((l) => l.ts >= state.clearedLogsBefore);
    box.innerHTML = visible.map((l) => {
      const d = new Date(l.ts);
      const ts = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
      return `<div class="log-line log-${escapeHtml(l.level)}"><span class="log-ts">[${ts}]</span>${escapeHtml(l.text)}</div>`;
    }).join('');
    if (atBottom) box.scrollTop = box.scrollHeight;
  }

  init().catch((err) => console.error('VortexPvE init error:', err));
})();
