'use strict';

(() => {
  const params = new URLSearchParams(location.search);
  const botId = params.get('bot') || '';
  const obsMode = params.get('obs') === '1';
  const theme = params.get('theme') || localStorage.getItem('vortex_theme') || 'cyber';
  document.documentElement.setAttribute('data-theme', theme);

  if (obsMode) {
    document.getElementById('previewBar').style.display = 'none';
  } else {
    let darkBg = false;
    document.getElementById('btnToggleBg').addEventListener('click', () => {
      darkBg = !darkBg;
      document.body.style.background = darkBg
        ? 'radial-gradient(circle at 30% 30%, #1e293b, #050811)'
        : 'transparent';
    });
  }

  const catColors = {
    combat: '#f43f5e',
    survival: '#10b981',
    mining: '#38bdf8',
    farming: '#facc15',
    logistics: '#a855f7',
    utility: '#fb923c'
  };

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60]
      .map((n) => String(n).padStart(2, '0')).join(':');
  }

  function render(globalState) {
    const bot = globalState?.activeBot;
    if (!bot) return;

    document.getElementById('hudBotName').textContent = bot.username;
    document.getElementById('hudVersion').textContent = `MC ${bot.detectedVersion}`;
    document.getElementById('hudTimer').textContent = `⏱ ${fmtTime(bot.rates?.uptimeSec)}`;
    document.getElementById('hudTask').textContent = bot.status === 'online'
      ? `⚡ ${bot.coordinator?.label || 'Готов к фарму'}`
      : `⏸ ${bot.statusMessage || 'Не подключён'}`;

    const v = bot.vitals;
    document.getElementById('hudHp').style.width = `${Math.min(100, (v.health / 20) * 100)}%`;
    document.getElementById('hudHpTxt').textContent = Math.round(v.health);
    document.getElementById('hudFood').style.width = `${Math.min(100, (v.food / 20) * 100)}%`;
    document.getElementById('hudFoodTxt').textContent = Math.round(v.food);
    document.getElementById('hudXp').style.width = `${Math.min(100, (v.xpProgress || 0) * 100)}%`;
    document.getElementById('hudXpTxt').textContent = `L${v.xpLevel}`;

    document.getElementById('hudKills').textContent = (bot.rates?.killsPerHr ?? 0).toLocaleString('ru-RU');
    document.getElementById('hudBlocks').textContent = (bot.rates?.blocksPerHr ?? 0).toLocaleString('ru-RU');
    document.getElementById('hudCrops').textContent = (bot.rates?.cropsPerHr ?? 0).toLocaleString('ru-RU');

    const activeMods = (bot.modules || [])
      .filter((m) => m.enabled)
      .sort((a, b) => b.name.length - a.name.length);

    const listEl = document.getElementById('arrayList');
    listEl.innerHTML = `<div class="hud-watermark">⚡ VORTEX PvE v2.0</div>` +
      activeMods.map((m) => {
        const col = catColors[m.category] || '#38bdf8';
        return `<div class="array-item" style="border-right-color:${col}"><span>${m.icon} ${m.name}</span></div>`;
      }).join('');
  }

  function connect() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const qs = botId ? `?botId=${encodeURIComponent(botId)}` : '';
    const ws = new WebSocket(`${proto}//${location.host}/ws${qs}`);
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'state') render(msg.data);
      } catch {}
    };
    ws.onclose = () => setTimeout(connect, 2000);
  }

  connect();
})();
