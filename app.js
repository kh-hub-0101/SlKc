import { firebaseConfig } from './firebase-config.js';

const TIERS = {SSS:'#ff5d73',SS:'#ff8a5c',S:'#ffb84d',A:'#ffe45c',B:'#b6ec6a',C:'#67dfa9',D:'#65d3ee',E:'#93b4ff',F:'#c9b6e8'};
const LOCK_MS = 30000, PAGE = 60;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const toast = m => { $('toast').textContent = m; clearTimeout(toast.t); toast.t = setTimeout(() => $('toast').textContent = '', 2500); };

let base = [], custom = {}, songs = [], byId = {}, placements = {}, locks = {}, limit = PAGE;
let fb, db, uid = 'local', room = '', unsubs = [], offset = 0, drag = null;
const now = () => Date.now() + offset;
const path = p => fb.ref(db, `rooms/${room}/${p}`);
const ytUrl = s => s.youtubeId ? `https://www.youtube.com/watch?v=${encodeURIComponent(s.youtubeId)}`
  : `https://www.youtube.com/results?search_query=${encodeURIComponent(s.artist + ' ' + s.title)}`;
const lockedByOther = id => locks[id] && locks[id].uid !== uid && now() - locks[id].at < LOCK_MS;
const tierList = t => Object.entries(placements).filter(([id, p]) => p.tier === t && byId[id]).sort((a, b) => a[1].order - b[1].order);

const cards = new Map(); // 沒有變化的卡片直接沿用，避免整頁圖片閃爍
function card(s, where) {
  const p = placements[s.id], type = (s.gender === 'female' ? '女' : '男') + (s.groupType === 'group' ? '團' : ' Solo');
  const el = document.createElement('article');
  el.className = 'card' + (lockedByOther(s.id) ? ' locked' : '');
  el.draggable = !lockedByOther(s.id); el.tabIndex = 0; el.dataset.id = s.id;
  if (lockedByOther(s.id)) el.dataset.lock = `${locks[s.id].name} 移動中`;
  el.title = `${s.title}／${s.artist}／${s.album || ''}`;
  el.innerHTML = `${s.cover ? `<img src="${esc(s.cover)}" alt="" loading="lazy">` : '<div class="ph"></div>'}
    <b>${esc(s.title)}</b><span>${esc(s.artist)}</span><span>${type}${s.names ? `，${s.names.length} 首` : ''}${p ? `，${esc(p.tier)}` : ''}</span>
    <div class="acts"><button>播放</button><a href="${esc(ytUrl(s))}" target="_blank" rel="noopener">YouTube</a></div>`;
  const key = where + s.id, old = cards.get(key);
  if (old?.outerHTML === el.outerHTML) return old;
  cards.set(key, el);
  return el;
}

function renderTiers() {
  for (const t in TIERS) $('tier-' + t).replaceChildren(...tierList(t).map(([id]) => card(byId[id], 't')));
}
function renderPool() {
  const q = $('q').value.trim().toLowerCase(), m = +$('month').value, type = $('type').value;
  const list = songs.filter(s =>
    (!q || `${s.title} ${s.artist} ${s.album} ${s.names?.join(' ') || ''}`.toLowerCase().includes(q)) &&
    (!m || s.month === m) &&
    (!$('artist').value || s.artist.trim() === $('artist').value) &&
    (!type || `${s.gender}-${s.groupType}`.startsWith(type + (type.includes('-') ? '' : '-'))) &&
    (!$('unranked').checked || !placements[s.id]));
  $('poolList').replaceChildren(...list.slice(0, limit).map(s => card(s, 'p')));
  if (!list.length) $('poolList').textContent = '沒有符合的歌曲，請調整篩選條件。';
  $('count').textContent = `${list.length} ${mode === 'album' ? '張專輯' : '首'}`;
  $('more').hidden = list.length <= limit;
}
const render = () => { renderTiers(); renderPool(); };

// 使用者新增的歌曲（雲端資料一律檢查後才使用）
let blocks = [], editing = null;
const undos = [], TYPES = { 'female-group': '女團 Female group', 'female-solo': '女 Solo', 'male-group': '男團 Male group', 'male-solo': '男 Solo' };
const allSongs = () => Object.values(Object.fromEntries([...base, ...Object.values(custom)].map(s => [s.id, s]))).filter(s => !s.hidden);
const typeKey = s => `t:${s.gender}-${s.groupType}`, artistKey = s => 'a:' + s.artist.trim().toLowerCase();
const yearOf = s => String(s.releaseDate).slice(0, 4);
const years = () => [...new Set(allSongs().map(yearOf).filter(Boolean))].sort().reverse();
const defYear = () => { const now = String(new Date().getFullYear()), y = years(); return y.includes(now) ? now : y[0] || now; };
const inBlocks = s => !blocks.length || blocks.some(k => k === artistKey(s) || k === typeKey(s) || k === `${typeKey(s)}:${yearOf(s)}` || k === 'y:' + yearOf(s));
const blockName = k => {
  const [kind, name, year] = k.split(':');
  if (kind === 'y') return name + ' 全部 All';
  if (kind === 't') return TYPES[name] + (year ? ' ' + year : '');
  return allSongs().find(s => artistKey(s) === k)?.artist || k.slice(2);
};
const title = () => document.querySelector('h1').textContent = blocks.length ? blocks.map(blockName).join(' + ') : '2026 K-Pop 分級表';
const typeYear = {};
const isType = (k, t) => k === 't:' + t || k.startsWith(`t:${t}:`);
const typeBlock = t => 't:' + t + (typeYear[t] ? ':' + typeYear[t] : '');
function drawHome() {
  const all = allSongs(), q = $('blockQ').value.trim().toLowerCase();
  const tile = (key, name, list, on, inc) => {
    const newest = [...list].sort((a, b) => String(b.releaseDate).localeCompare(String(a.releaseDate))).find(s => s.cover);
    const b = document.createElement('button');
    b.className = 'block'; b.dataset.key = key; b.setAttribute('aria-pressed', on);
    b.innerHTML = `${newest ? `<img src="${esc(newest.cover)}" alt="" loading="lazy">` : '<div class="ph"></div>'}<b>${esc(name)}</b><small>${list.length} 首${inc ? '・已包含 included' : ''}</small>`;
    return b;
  };
  $('typeBlocks').replaceChildren(...Object.keys(TYPES).map(t => {
    const saved = blocks.find(k => isType(k, t));
    typeYear[t] = saved ? saved.split(':')[2] || '' : typeYear[t] ?? defYear();
    const list = all.filter(s => typeKey(s) === 't:' + t && (!typeYear[t] || yearOf(s) === typeYear[t]));
    const sel = document.createElement('select');
    sel.setAttribute('aria-label', TYPES[t] + ' 年份 year');
    sel.append(new Option('所有年份 All years', ''), ...[...new Set([...years(), defYear()])].sort().reverse().map(y => new Option(y, y)));
    sel.value = typeYear[t];
    sel.onchange = () => {
      typeYear[t] = sel.value;
      blocks = blocks.map(k => isType(k, t) ? typeBlock(t) : k);
      setCustom(custom);
    };
    const wrap = document.createElement('div');
    wrap.className = 'wrap'; wrap.append(tile(typeBlock(t), TYPES[t], list, !!saved), sel);
    wrap.hidden = !TYPES[t].toLowerCase().includes(q);
    return wrap;
  }));
  $('artistBlocks').replaceChildren(...[...new Set(all.map(artistKey))].sort().map(k => {
    const list = all.filter(s => artistKey(s) === k), on = blocks.includes(k);
    const b = tile(k, blockName(k), list, on, !on && blocks.length && list.every(inBlocks));
    b.hidden = !blockName(k).toLowerCase().includes(q);
    return b;
  }));
  $('picked').textContent = `${blocks.length ? blocks.map(blockName).join(' + ') : '尚未選擇 Nothing picked'}（${all.filter(inBlocks).length} 首）`;
}
const showHome = open => {
  $('home').hidden = !open;
  $('create').hidden = $('joinHome').hidden = !!room;
  $('apply').textContent = room ? '套用 Apply' : '單機瀏覽 Browse offline';
};
$('openHome').onclick = () => showHome(true);
$('blockQ').oninput = drawHome;
$('home').addEventListener('click', e => {
  const k = e.target.closest('.block')?.dataset.key; if (!k) return;
  const t = k.startsWith('t:') ? k.split(':')[1] : null;
  const same = x => t ? isType(x, t) : x === k;
  const rest = blocks.filter(x => !x.startsWith('y:'));
  blocks = rest.some(same) ? rest.filter(x => !same(x)) : [...rest, k];
  setCustom(custom);
});

// 深色／淺色
const setTheme = t => { document.documentElement.dataset.theme = t; localStorage.setItem('kpop-theme', t); };
setTheme(localStorage.getItem('kpop-theme') || 'dark');
$('theme').onclick = $('homeTheme').onclick = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');

// 清除排名（只清目前模式與畫面中的項目，歌曲保留）
async function writeMany(patch) {
  if (room) return fb.update(path('placements'), patch);
  for (const [id, v] of Object.entries(patch)) v ? placements[id] = v : delete placements[id];
  saveLocal(); render();
}
$('clear').onclick = async () => {
  const ids = ranked().map(s => s.id);
  if (!ids.length || !confirm(`把 ${ids.length} 個項目移回歌曲池？Move all ranked items back to the pool?`)) return;
  const prev = Object.fromEntries(ids.map(id => [id, placements[id]]));
  try { await writeMany(Object.fromEntries(ids.map(id => [id, null]))); remember(() => writeMany(prev)); }
  catch { toast('清除失敗，可能有人正在移動歌曲 Could not clear'); }
};

// 房間列
$('invite').onclick = () => navigator.clipboard.writeText(location.href).then(() => toast('已複製 Copied'), () => toast(location.href));
$('leave').onclick = () => location.assign(location.pathname);
$('apply').onclick = async () => {
  if (room) try { await fb.set(path('setup'), JSON.stringify(blocks)); } catch { return toast('請發布新的資料庫規則 Publish the new rules'); }
  showHome(false);
};
$('create').onclick = () => { showHome(false); join(newCode(), true); };
$('joinHome').onclick = () => { showHome(false); $('lobby').showModal(); };

// 復原、編輯、刪除
function remember(fn) { undos.push({ room, fn }); $('undo').disabled = false; }
$('undo').onclick = async () => {
  const u = undos.pop(); $('undo').disabled = !undos.length;
  if (u && u.room === room) try { await u.fn(); } catch { toast('無法復原 Could not undo'); }
};
async function writePlace(id, value) {
  if (room) return fb.set(path('placements/' + id), value);
  value ? placements[id] = value : delete placements[id];
  saveLocal(); render();
}
async function writeSong(id, value) {
  if (room) return fb.set(path('songs/' + id), value);
  value ? custom[id] = value : delete custom[id];
  setCustom(custom); saveSongs();
}
async function changeSong(id, value) {
  const prev = custom[id] || null;
  await writeSong(id, value); remember(() => writeSong(id, prev));
}
$('editSong').onclick = () => {
  const s = byId[picking], f = $('addForm').elements;
  editing = s.id; $('picker').close(); $('addMsg').textContent = '編輯中 Editing: ' + s.title;
  f.title.value = s.title; f.artist.value = s.artist; f.album.value = s.album || ''; f.date.value = s.releaseDate;
  f.kind.value = `${s.gender}-${s.groupType}`; f.url.value = s.youtubeId ? ytUrl(s) : ''; $('add').showModal();
};
$('delSong').onclick = async () => {
  const s = byId[picking]; $('picker').close();
  if (confirm(`刪除 Delete「${s.title}」?`)) try { await changeSong(s.id, { ...s, hidden: true }); } catch { toast('刪除失敗 Delete failed'); }
};

// 排名模式：依等級與列內順序編號
const ranked = () => Object.keys(TIERS).flatMap(t => tierList(t).map(([id]) => ({ ...byId[id], tier: t })));
$('openRank').onclick = () => {
  $('rankList').replaceChildren(...ranked().map(s => Object.assign(document.createElement('li'), { textContent: `[${s.tier}] ${s.title}／${s.artist}` })));
  $('rank').showModal();
};
$('copyRank').onclick = () => navigator.clipboard.writeText(ranked().map((s, i) => `${i + 1}. [${s.tier}] ${s.title} - ${s.artist}`).join('\n')).then(() => toast('已複製 Copied'));

// 儲存分級表圖片（封面載入失敗時用色塊代替）
const loadImg = src => new Promise(ok => { if (!src) return ok(null); const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
$('image').onclick = async () => {
  const rows = Object.keys(TIERS).map(t => [t, tierList(t).map(([id]) => byId[id])]);
  const c = document.createElement('canvas'), x = c.getContext('2d'), H = l => Math.max(1, Math.ceil(l.length / 6)) * 130;
  c.width = 1100; c.height = 60 + rows.reduce((n, [, l]) => n + H(l) + 4, 0);
  x.fillStyle = '#0e0a1f'; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = '#fff'; x.font = 'bold 28px sans-serif'; x.fillText(document.querySelector('h1').textContent, 12, 40, 1070);
  let y = 60;
  for (const [t, list] of rows) {
    x.fillStyle = TIERS[t]; x.fillRect(0, y, 100, H(list));
    x.fillStyle = '#111'; x.font = 'bold 32px sans-serif'; x.fillText(t, 20, y + H(list) / 2 + 10);
    const imgs = await Promise.all(list.map(s => loadImg(s.cover)));
    list.forEach((s, i) => {
      const px = 108 + (i % 6) * 165, py = y + Math.floor(i / 6) * 130 + 6;
      if (imgs[i]) x.drawImage(imgs[i], 0, 45, 480, 270, px, py, 156, 88); else { x.fillStyle = '#8f7bff'; x.fillRect(px, py, 156, 88); }
      x.fillStyle = '#fff'; x.font = '14px sans-serif'; x.fillText(s.title, px, py + 104, 156); x.fillText(s.artist, px, py + 120, 156);
    });
    y += H(list) + 4;
  }
  c.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'tier-list.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); });
};

function setCustom(data) {
  custom = {};
  for (const [id, s] of Object.entries(data || {})) {
    const vid = String(s?.youtubeId || '');
    if (!/^[\w-]+$/.test(id) || !/^([\w-]{11})?$/.test(vid) || !s?.title || !s.artist) continue;
    custom[id] = { id, title: String(s.title), artist: String(s.artist), album: String(s.album || ''), hidden: !!s.hidden,
      gender: s.gender === 'male' ? 'male' : 'female', groupType: s.groupType === 'solo' ? 'solo' : 'group',
      releaseDate: String(s.releaseDate || ''), month: Number(s.month) || 0, youtubeId: vid,
      cover: vid ? `https://i.ytimg.com/vi/${vid}/hqdefault.jpg` : '' };
  }
  songs = allSongs().filter(inBlocks);
  if (mode === 'album') songs = toAlbums(songs);
  byId = Object.fromEntries(songs.map(s => [s.id, s]));
  fillArtists(); render(); drawHome(); title();
  if (!room) localStorage.setItem('kpop-blocks', JSON.stringify(blocks));
}
// 團體／歌手選單（依目前類型篩選產生）
function fillArtists() {
  const sel = $('artist'), keep = sel.value, type = $('type').value;
  const names = [...new Set(songs.filter(s => !type || `${s.gender}-${s.groupType}`.startsWith(type + (type.includes('-') ? '' : '-')))
    .map(s => s.artist.trim()))].sort((a, b) => a.localeCompare(b));
  sel.replaceChildren(new Option('全部團體／歌手 All', ''), ...names.map(n => new Option(n, n)));
  sel.value = names.includes(keep) ? keep : '';
}
// 可調整的側欄寬度
function setWidth(w) {
  w = Math.round(Math.max(290, Math.min(w, Math.max(290, innerWidth * 0.7))));
  document.documentElement.style.setProperty('--pw', w + 'px');
  localStorage.setItem('kpop-width', w);
}
setWidth(+localStorage.getItem('kpop-width') || 310);
$('resize').onpointerdown = e => { e.preventDefault(); $('resize').setPointerCapture(e.pointerId); };
$('resize').onpointermove = e => { if ($('resize').hasPointerCapture(e.pointerId)) setWidth(document.documentElement.clientWidth - e.clientX); };
$('resize').onkeydown = e => {
  const step = { ArrowLeft: 30, ArrowRight: -30 }[e.key];
  if (step) { e.preventDefault(); setWidth($('pool').offsetWidth + step); }
};
document.querySelectorAll('[data-w]').forEach(b => b.onclick = () => setWidth(+b.dataset.w));
// 排名模式：歌曲或專輯（各自獨立的排名）
let mode = localStorage.getItem('kpop-mode') === 'album' ? 'album' : 'song';
const hash = text => [...text].reduce((n, c) => Math.imul(n ^ c.codePointAt(0), 16777619) >>> 0, 2166136261).toString(16);
function toAlbums(list) {
  const groups = new Map();
  for (const s of [...list].sort((a, b) => String(a.releaseDate).localeCompare(String(b.releaseDate)))) {
    const name = (s.album || '').trim() || s.title;
    const key = `${s.artist.trim()}|${name}`.toLowerCase();
    if (!groups.has(key)) groups.set(key, { ...s, id: 'al-' + hash(key), title: name, album: name, names: [] });
    groups.get(key).names.push(s.title);
  }
  return [...groups.values()];
}
function setMode(m) {
  mode = m; limit = PAGE; localStorage.setItem('kpop-mode', m);
  $('modeSong').setAttribute('aria-pressed', m === 'song');
  $('modeAlbum').setAttribute('aria-pressed', m === 'album');
  setCustom(custom);
}
$('modeSong').onclick = () => setMode('song');
$('modeAlbum').onclick = () => setMode('album');
const saveSongs = () => localStorage.setItem('kpop-songs', JSON.stringify(custom));
const showPool = open => { document.body.classList.toggle('poolOpen', open); $('togglePool').setAttribute('aria-expanded', open); };
$('togglePool').onclick = () => showPool(!document.body.classList.contains('poolOpen'));
$('hidePool').onclick = () => showPool(false);
showPool(innerWidth > 700);
$('openAdd').onclick = () => { editing = null; $('addForm').reset(); $('addMsg').textContent = ''; $('add').showModal(); };
$('cancelAdd').onclick = () => $('add').close();
$('addForm').onsubmit = async e => {
  e.preventDefault();
  const v = Object.fromEntries(new FormData(e.target));
  const vid = v.url.match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/)?.[1];
  if (!vid) return $('addMsg').textContent = '無法辨識 YouTube 連結 Not a YouTube video link.';
  if (allSongs().some(s => s.youtubeId === vid && s.id !== editing)) return $('addMsg').textContent = '這首歌已經在清單中 Already added.';
  const [gender, groupType] = v.kind.split('-');
  const id = editing || 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  try {
    await changeSong(id, { id, title: v.title.trim(), artist: v.artist.trim(), album: v.album.trim(), gender, groupType,
      releaseDate: v.date, month: Number(v.date.slice(5, 7)), youtubeId: vid });
    e.target.reset(); $('add').close(); toast('已儲存 Saved');
  } catch { $('addMsg').textContent = '儲存失敗 Save failed. Check the database rules.'; }
};

// 鎖定：用 transaction 搶鎖，逾時 30 秒視為失效
async function lock(id) {
  if (!room) return true;
  const r = path('locks/' + id);
  try {
    const res = await fb.runTransaction(r, cur =>
      cur && cur.uid !== uid && now() - cur.at < LOCK_MS ? undefined : { uid, name: $('nick').value || '匿名', at: now() });
    if (res.committed) fb.onDisconnect(r).remove();
    return res.committed;
  } catch { return false; }
}
const unlock = id => room && fb.remove(path('locks/' + id)).catch(() => {});

async function place(id, tier, beforeId) {
  let value = null;
  if (tier) {
    const list = tierList(tier).filter(([k]) => k !== id);
    let i = list.findIndex(([k]) => k === beforeId); if (i < 0) i = list.length;
    const a = list[i - 1]?.[1].order, b = list[i]?.[1].order;
    const order = a == null ? (b == null ? 1000 : b - 1000) : (b == null ? a + 1000 : (a + b) / 2);
    value = { tier, order, updatedBy: $('nick').value || '匿名' };
  }
  const prev = placements[id] || null;
  try { await writePlace(id, value); remember(() => writePlace(id, prev)); }
  catch { toast('寫入失敗，這首歌可能正被別人移動'); }
}
const saveLocal = () => localStorage.setItem('kpop-placements', JSON.stringify(placements));

document.addEventListener('dragstart', e => {
  const c = e.target.closest?.('.card'); if (!c) return;
  if (lockedByOther(c.dataset.id)) return e.preventDefault();
  e.dataTransfer.setData('text/plain', c.dataset.id);
  drag = { id: c.dataset.id, lock: lock(c.dataset.id), dropped: false };
});
document.addEventListener('dragover', e => {
  const z = e.target.closest('[data-tier]'); if (!z || !drag) return;
  e.preventDefault(); z.classList.add('over');
});
document.addEventListener('dragleave', e => {
  const z = e.target.closest?.('[data-tier]'); if (z && !z.contains(e.relatedTarget)) z.classList.remove('over');
});
document.addEventListener('drop', async e => {
  const z = e.target.closest('[data-tier]'); if (!z || !drag) return;
  e.preventDefault(); z.classList.remove('over');
  const d = drag, before = e.target.closest('.card')?.dataset.id; d.dropped = true;
  if (before !== d.id) {
    if (lockedByOther(d.id)) toast('別人正在移動這首歌'); else await place(d.id, z.dataset.tier, before);
  }
  if (await d.lock) unlock(d.id);
});
document.addEventListener('dragend', async () => {
  const d = drag; drag = null;
  document.querySelectorAll('.over').forEach(x => x.classList.remove('over'));
  if (d && !d.dropped && await d.lock) unlock(d.id);
});

// 點擊卡片選等級（觸控／鍵盤）
let picking;
function openPicker(id) {
  if (lockedByOther(id)) return toast('別人正在移動這首歌');
  picking = id; $('pickTitle').textContent = `把「${byId[id].title}」放到${byId[id].names ? `（收錄：${byId[id].names.join('、')}）` : ''}`; const x = byId[id];
  $('pickInfo').textContent = [x.artist, x.album, x.releaseDate].filter(Boolean).join('・');
  $('pickEdit').hidden = mode === 'album';
  $('picker').showModal();
}
document.addEventListener('click', e => {
  const c = e.target.closest('.card'); if (!c || e.target.closest('a')) return;
  e.target.closest('button') ? play(byId[c.dataset.id]) : openPicker(c.dataset.id);
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.card')) { e.preventDefault(); openPicker(e.target.dataset.id); } });
$('pickBtns').onclick = async e => {
  const b = e.target.closest('button'); if (!b) return;
  $('picker').close();
  if (b.dataset.t === undefined) return;
  if (lockedByOther(picking)) return toast('別人正在移動這首歌');
  await place(picking, b.dataset.t);
};

// 播放器
let player, apiReady;
const loadApi = () => apiReady ||= new Promise(ok => {
  window.onYouTubeIframeAPIReady = ok;
  document.head.append(Object.assign(document.createElement('script'), { src: 'https://www.youtube.com/iframe_api' }));
});
let current;
async function play(s) {
  current = s;
  $('player').hidden = false; document.body.classList.add('playing');
  $('now').textContent = `${s.title}／${s.artist}`; $('ytLink').href = ytUrl(s);
  $('ytError').hidden = !!s.youtubeId;
  if (!s.youtubeId) return player?.stopVideo?.();
  await loadApi();
  if (!player) player = new YT.Player('yt', {
    width: '100%', height: 200, playerVars: { playsinline: 1 },
    events: { onReady: () => current.youtubeId && player.loadVideoById(current.youtubeId), onError: () => $('ytError').hidden = false }
  });
  else player.loadVideoById?.(s.youtubeId);
}
$('close').onclick = () => { current = {}; player?.stopVideo?.(); $('player').hidden = true; document.body.classList.remove('playing'); };

// 手機鎖屏或切到背景後連線常會停住，回到畫面時立即重新連線
let hiddenAt = 0;
const reconnect = () => { if (!room) return; fb.goOffline(db); fb.goOnline(db); };
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (hiddenAt && Date.now() - hiddenAt > 5000) reconnect();
});
addEventListener('online', reconnect);

// 房間同步
async function initFirebase() {
  if (fb) return;
  const base = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-';
  const [app, auth, rtdb] = await Promise.all(['app', 'auth', 'database'].map(n => import(`${base}${n}.js`)));
  const a = app.getApps()[0] || app.initializeApp(firebaseConfig);
  uid = (await auth.signInAnonymously(auth.getAuth(a))).user.uid;
  fb = rtdb; db = rtdb.getDatabase(a);
  fb.onValue(fb.ref(db, '.info/serverTimeOffset'), s => offset = s.val() || 0);
}
const step = (id, state) => $('s-' + id).className = state;
const say = m => $('lobbyMsg').textContent = m;
const within = p => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 20000))]);
const myName = () => $('nick').value.trim() || '匿名';
const me = (code = room) => ({ name: myName(), host: localStorage.getItem('kpop-host-' + code) === '1' });
function newCode() {
  const pick = set => set[crypto.getRandomValues(new Uint32Array(1))[0] % set.length];
  const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', D = '0123456789';
  return [L, L, L, D, L, D].map(pick).join('');
}
const HELP = {
  'auth/operation-not-allowed': 'Enable Anonymous sign-in: Firebase console → Authentication → Sign-in method.',
  'auth/configuration-not-found': 'Open Authentication in the Firebase console, press Get started, then enable Anonymous.',
  'auth/api-key-not-valid': 'The apiKey is wrong. Copy the config again from Project settings.',
  'PERMISSION_DENIED': 'Database rules block access. Publish database.rules.json in Realtime Database → Rules.',
  'timeout': 'No response. Check that databaseURL matches the URL shown on your Realtime Database page, and your network.'
};
const explain = e => {
  const text = `${e.code || ''} ${e.message || e}`;
  const hit = Object.keys(HELP).find(k => text.toLowerCase().includes(k.toLowerCase()));
  return hit ? HELP[hit] : text;
};
function bubbles(people) {
  const all = Object.values(people);
  $('hostCount').textContent = `目前 ${all.length} 人在線 online`;
  $('hostList').replaceChildren(...all.map(p => Object.assign(document.createElement('li'), { textContent: p.name + (p.host ? '（主持人 host）' : '') })));
  $('bubbles').replaceChildren(...Object.entries(people).map(([id, p]) => {
    const el = document.createElement('span');
    el.textContent = p.name + (id === uid ? '（你 you）' : '');
    el.style.background = `hsl(${[...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7)} 75% 80%)`;
    return el;
  }));
}
let busy = false;
async function join(code, creating) {
  code = code.trim().toUpperCase();
  if (busy) return;
  if (!$('lobby').open) $('lobby').showModal();
  ['config', 'auth', 'room'].forEach(x => step(x, ''));
  $('share').hidden = true;
  if (!/^[A-Z0-9_-]{4,20}$/.test(code)) return say('房間碼需為 4～20 個英數字 Use 4–20 letters or numbers.');
  if (!firebaseConfig.apiKey || /YOUR_PROJECT/.test(firebaseConfig.databaseURL)) {
    step('config', 'bad'); return say('Fill in apiKey and databaseURL in firebase-config.js, then publish again.');
  }
  step('config', 'ok'); say('連線中 Connecting…'); busy = true;
  let at = 'auth';
  try {
    await within(initFirebase()); step('auth', 'ok'); at = 'room';
    if (creating) localStorage.setItem('kpop-host-' + code, '1');
    await within(fb.set(fb.ref(db, `rooms/${code}/presence/${uid}`), me(code)));
    await within(fb.get(fb.ref(db, `rooms/${code}/placements`)));
    const carried = creating && carry ? { songs: custom, placements } : null;
    if (creating && !blocks.length && !carried) blocks = ['y:' + defYear()];
    if (creating) await within(fb.set(fb.ref(db, `rooms/${code}/setup`), JSON.stringify(blocks)));
    step('room', 'ok');
    unsubs.forEach(f => f()); unsubs = [];
    if (room && room !== code) fb.remove(path('presence/' + uid));
    room = code; $('roomId').value = code; placements = {}; locks = {}; undos.length = 0; $('undo').disabled = true; if (!creating) blocks = []; setCustom({});
    carry = false;
    if (carried) try {
      await within(fb.update(path('songs'), carried.songs));
      await within(fb.update(path('placements'), carried.placements));
    } catch { toast('備份未能放入房間，請在房間內再匯入一次 Import again inside the room'); }
    history.replaceState(null, '', '#' + code); localStorage.setItem('kpop-nick', $('nick').value);
    const watch = (p, fn) => unsubs.push(fb.onValue(path(p), s => fn(s.val() || {}), e => { say(explain(e)); toast('同步失敗 Sync failed: ' + explain(e)); }));
    watch('setup', v => { try { blocks = typeof v === 'string' ? JSON.parse(v) : []; } catch { blocks = []; } setCustom(custom); });
    watch('songs', setCustom);
    watch('placements', v => { placements = v; render(); });
    watch('locks', v => { locks = v; render(); });
    watch('presence', bubbles);
    unsubs.push(fb.onValue(fb.ref(db, '.info/connected'), s => {
      $('dot').className = s.val() ? 'on' : 'off';
      $('status').textContent = s.val() ? `房間 Room ${room}` : '重新連線中 Reconnecting…';
      if (s.val()) { const p = path('presence/' + uid); fb.onDisconnect(p).remove().then(() => fb.set(p, me())); }
    }));
    say(`${creating ? '已建立 Created' : '已加入 Joined'}：${room}`);
    $('code').textContent = room; $('link').value = location.href; $('share').hidden = false;
    $('host').hidden = !me().host;
    $('clear').hidden = !me().host;
    $('roomBar').hidden = false; $('roomBar').querySelector('b').textContent = room;
    showHome(false); $('lobby').close();
  } catch (e) { step(at, 'bad'); say(explain(e)); }
  finally { busy = false; }
}
$('openLobby').onclick = () => {
  $('newRoom').hidden = !!room; document.querySelector('.joinRow').hidden = !!room;
  $('lobby').showModal();
};
$('join').onclick = () => join($('roomId').value);
$('newRoom').onclick = () => join(newCode(), true);
const copy = text => navigator.clipboard.writeText(text).then(() => say('已複製 Copied'), () => say(text));
$('copy').onclick = () => copy($('link').value);
$('copyCode').onclick = () => copy($('code').textContent);
$('nick').onchange = () => { localStorage.setItem('kpop-nick', $('nick').value); if (room) fb.set(path('presence/' + uid), me()); };

// 備份
const getView = () => ({ q: $('q').value, type: $('type').value, artist: $('artist').value, month: $('month').value, unranked: $('unranked').checked });
function setView(v) {
  if (!v) return;
  $('q').value = String(v.q || ''); $('type').value = String(v.type || ''); fillArtists();
  $('artist').value = String(v.artist || ''); $('month').value = String(v.month || '');
  $('unranked').checked = v.unranked !== false; limit = PAGE; renderPool();
}
$('export').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ version: 2, room, mode, blocks, view: getView(), songs: custom, placements }, null, 2)], { type: 'application/json' }));
  a.download = `kpop-tier-${room || 'local'}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
let carry = false; // 從備份匯入後建立房間時，一併帶入
async function importBackup(e) {
  try {
    const picked = e.target.files[0]; if (!picked) return;
    const file = JSON.parse(await picked.text());
    const clean = Object.fromEntries(Object.entries(file.placements).filter(([id, p]) => /^[\w-]+$/.test(id) && p.tier in TIERS && Number.isFinite(p.order))
      .map(([id, p]) => [id, { tier: p.tier, order: p.order, updatedBy: String(p.updatedBy || '匯入').slice(0, 16) }]));
    if ((room || Object.keys(placements).length) && !confirm('匯入會取代目前的排榜，要繼續嗎？Replace the current ranking?')) return;
    const songData = file.songs || {}, ids = Object.keys(clean);
    // 舊備份沒有記錄區塊與模式：顯示全部歌曲，並由項目代號判斷模式
    const saved = Array.isArray(file.blocks) ? file.blocks.filter(k => typeof k === 'string' && /^[aty]:/.test(k)) : [];
    const savedMode = file.mode || (ids.length && ids.every(id => id.startsWith('al-')) ? 'album' : 'song');
    if (room) {
      if (Object.keys(songData).length) await fb.update(path('songs'), songData);
      await fb.update(path('placements'), { ...Object.fromEntries(Object.keys(placements).map(k => [k, null])), ...clean });
      await fb.set(path('setup'), JSON.stringify(saved));
      blocks = saved; setMode(savedMode);
    } else {
      blocks = saved; setCustom({ ...custom, ...songData }); saveSongs();
      placements = clean; saveLocal(); setMode(savedMode); carry = true;
    }
    setView(file.view);
    showHome(false); scrollTo(0, 0); toast(`匯入完成 Imported ${ids.length}`);
  } catch { toast('匯入失敗：檔案格式錯誤，或有歌曲正被移動 Import failed'); }
  finally { e.target.value = ''; }
}
$('import').onchange = $('importHome').onchange = importBackup;

// 啟動
for (const [t, c] of Object.entries(TIERS)) {
  $('tiers').insertAdjacentHTML('beforeend', `<div class="row"><div class="tag" style="--c:${c}">${t}</div><div class="list" id="tier-${t}" data-tier="${t}"></div></div>`);
  $('pickBtns').insertAdjacentHTML('beforeend', `<button data-t="${t}" style="--c:${c}">${t}</button>`);
}
$('pickBtns').insertAdjacentHTML('beforeend', '<button data-t="">移回歌曲池</button><button>取消</button>');
for (let m = 1; m <= 12; m++) $('month').add(new Option(`${m} 月`, m));
['q', 'artist', 'month', 'type', 'unranked'].forEach(id => $(id).oninput = () => { if (id === 'type') fillArtists(); limit = PAGE; renderPool(); });
$('more').onclick = () => { limit += PAGE; renderPool(); };
$('nick').value = localStorage.getItem('kpop-nick') || '';
setInterval(() => Object.keys(locks).length && !drag && render(), 10000);
try {
  base = await (await fetch('songs.json')).json();
  try { placements = JSON.parse(localStorage.getItem('kpop-placements')) || {}; } catch {}
  let saved = {}; try { saved = JSON.parse(localStorage.getItem('kpop-songs')) || {}; } catch {}
  custom = saved;
  try { blocks = JSON.parse(localStorage.getItem('kpop-blocks')) || []; } catch {}
  setMode(mode);
  if (location.hash) showHome(false);
  if (location.hash) {
    const enter = () => join(location.hash.slice(1));
    if ($('nick').value) enter();
    else {
      $('ask').addEventListener('close', () => { $('nick').value = $('askName').value.trim(); localStorage.setItem('kpop-nick', $('nick').value); enter(); }, { once: true });
      $('ask').showModal();
    }
  }
  else showHome(true);
} catch { toast('讀不到 songs.json，請用本機伺服器開啟（見 README）'); }
