// Mesai Takip – günlük kelime oyunu + ortak sıralama
(function (G) {
  const EPOCH = '2026-12-15';                // 1 numaralı kelimenin günü
  const GKEY = 'mesaiOyun_v1', PKEY = 'mesaiOyun_oyuncu';
  const LETTERS = 'abcçdefgğhıijklmnoöprsştuüvyz';
  const ROWS = [['e','r','t','y','u','ı','o','p','ğ','ü'],
                ['a','s','d','f','g','h','j','k','l','ş','i'],
                ['enter','z','c','v','b','n','m','ö','ç','del']];
  const up = s => s.toLocaleUpperCase('tr');
  const pad = n => String(n).padStart(2,'0');
  const dayKey = (d = new Date()) => d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
  const dateOf = key => { const [y,m,d] = key.split('-').map(Number); return new Date(y,m-1,d); };
  const dayNo = key => Math.round((dateOf(key) - dateOf(EPOCH)) / 864e5);
  const mmss = s => `${Math.floor(s/60)}:${pad(s%60)}`;
  const weekStart = key => { const d = dateOf(key); const dow = (d.getDay() + 6) % 7; d.setDate(d.getDate() - dow); return dayKey(d); };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  let VALID = null;
  const valid = w => { if (!VALID) VALID = new Set(G.MT_VALID.split(' ')); return VALID.has(w); };
  function answerFor(key){ const A = G.MT_ANSWERS, n = A.length, i = dayNo(key); return A[((i % n) + n) % n]; }

  // harf renkleri: 2 = doğru yer, 1 = kelimede var, 0 = yok (tekrarlı harfler doğru sayılır)
  function score(guess, ans){
    const res = [0,0,0,0,0], left = {};
    for (let i=0;i<5;i++){ if (guess[i] === ans[i]) res[i] = 2; else left[ans[i]] = (left[ans[i]]||0) + 1; }
    for (let i=0;i<5;i++){ if (res[i] === 0 && left[guess[i]]){ res[i] = 1; left[guess[i]]--; } }
    return res;
  }

  // ---- kayıt ----
  const loadJ = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch(e){ return d; } };
  const saveJ = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  function player(){
    let p = loadJ(PKEY, null);
    if (!p || !p.pid){ p = { pid: 'p' + Math.random().toString(36).slice(2,10) + Date.now().toString(36), name: '' }; saveJ(PKEY, p); }
    return p;
  }
  function game(){
    const k = dayKey(); let g = loadJ(GKEY, null);
    if (!g || g.date !== k) { g = { date:k, guesses:[], startedAt:null, finishedAt:null, solved:false, submitted:false }; saveJ(GKEY, g); }
    return g;
  }

  // ---- sıralama sunucusu ----
  const url = () => (G.MT_SCORE_URL || '').trim();
  async function submit(g, p){
    if (!url() || g.submitted || !g.finishedAt) return;
    const body = { action:'submit', date:g.date, pid:p.pid, name:p.name,
                   tries: g.solved ? g.guesses.length : 7, secs: Math.round((g.finishedAt - g.startedAt)/1000), solved: g.solved };
    try {
      const r = await fetch(url(), { method:'POST', body: JSON.stringify(body) });
      const j = await r.json();
      if (j.ok){ g.submitted = true; saveJ(GKEY, g); }
    } catch(e){}
  }
  async function fetchBoard(key){
    const r = await fetch(`${url()}?action=board&date=${key}&week=${weekStart(key)}`);
    const j = await r.json(); if (!j.ok) throw new Error(j.error || 'hata'); return j;
  }

  // ---- arayüz ----
  const CSS = `
  .gm{padding-bottom:10px}
  .gm .ghead{display:flex;justify-content:space-between;align-items:center;margin:14px 4px 10px}
  .gm .ghead b{font-size:18px}.gm .ghead span{font-size:13px;color:var(--muted)}
  .gm .gtime{font-size:15px;font-weight:650;font-variant-numeric:tabular-nums}
  .gm .board{display:grid;grid-template-rows:repeat(6,1fr);gap:6px;max-width:330px;margin:0 auto}
  .gm .grow{display:grid;grid-template-columns:repeat(5,1fr);gap:6px}
  .gm .cell{aspect-ratio:1;border-radius:12px;border:2px solid var(--line);background:var(--card);display:grid;place-items:center;
    font-size:28px;font-weight:800;text-transform:none;transition:transform .15s}
  .gm .cell.f{border-color:var(--muted)} .gm .cell.pop{transform:scale(1.07)}
  .gm .c2{background:var(--green);border-color:var(--green);color:#05210f}
  .gm .c1{background:var(--orange);border-color:var(--orange);color:#2b1a00}
  .gm .c0{background:#3a4654;border-color:#3a4654;color:#e8eef5}
  [data-theme=light] .gm .c0{background:#9aa6b3;border-color:#9aa6b3;color:#fff}
  .gm .shake{animation:gshake .35s}
  @keyframes gshake{20%,60%{transform:translateX(-6px)}40%,80%{transform:translateX(6px)}}
  .gm .gmsg{text-align:center;min-height:22px;font-size:14px;font-weight:600;margin:10px 0 6px}
  .gm .kb{display:flex;flex-direction:column;gap:6px;margin-top:4px}
  .gm .kr{display:flex;gap:4px;justify-content:center}
  .gm .key{flex:1;max-width:40px;height:50px;border:none;border-radius:9px;background:var(--card2);color:var(--text);
    font-size:16px;font-weight:700;font-family:inherit;padding:0;cursor:pointer}
  .gm .key.wide{max-width:64px;flex:1.6;font-size:12.5px}
  .gm .key.k2{background:var(--green);color:#05210f}.gm .key.k1{background:var(--orange);color:#2b1a00}.gm .key.k0{opacity:.35}
  .gm .gres{padding:16px;text-align:center;margin-top:12px}
  .gm .gres .big{font-size:24px;font-weight:800;margin-bottom:4px}
  .gm .gres .sub{font-size:14px;color:var(--muted)}
  .gm .gbtns{display:flex;gap:10px;margin-top:14px}
  .gm .gbtns .btn{padding:14px;font-size:15px}
  .gm .lb{padding:6px 0}
  .gm .lbtabs{display:flex;gap:8px;margin:0 0 10px}
  .gm .lbtabs button{flex:1;padding:10px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--muted);font-weight:650;font-family:inherit}
  .gm .lbtabs button.on{background:var(--blue);border-color:var(--blue);color:#04162e}
  .gm .lrow{display:flex;align-items:center;gap:12px;padding:11px 16px;border-bottom:1px solid var(--line);font-size:15px}
  .gm .lrow:last-child{border-bottom:none}
  .gm .lrow .rk{width:24px;font-weight:800;color:var(--muted)} .gm .lrow .nm{flex:1;font-weight:600}
  .gm .lrow .vl{font-variant-numeric:tabular-nums;color:var(--muted);font-size:14px}
  .gm .lrow.me{background:color-mix(in srgb,var(--green) 12%,transparent)}
  .gm .lrow.r1 .rk{color:#f5c542}.gm .lrow.r2 .rk{color:#c0c8d2}.gm .lrow.r3 .rk{color:#d08a4e}
  .gm .namef{padding:18px;margin-top:14px}
  .gm .namef input{width:100%;margin:12px 0;padding:14px;border-radius:12px;border:1px solid var(--line);background:var(--bg);color:var(--text);font-size:17px;font-family:inherit}
  .gm .lnk{background:none;border:none;color:var(--muted);text-decoration:underline;font-size:13px;padding:6px;font-family:inherit}
  .gm .note{font-size:13px;color:var(--muted);text-align:center;padding:14px}
  `;

  let root, P, Gm, cur = '', busy = false, lbTab = 'daily', timer = null, msgTimer = null;

  function mount(el){
    root = el;
    if (!document.getElementById('gmcss')){ const st = document.createElement('style'); st.id = 'gmcss'; st.textContent = CSS; document.head.appendChild(st); }
    document.addEventListener('keydown', onKey);
    draw();
  }
  function visible(){ return root && root.offsetParent !== null; }

  function draw(){
    P = player(); Gm = game();
    if (!P.name) return drawName();
    const no = dayNo(Gm.date) + 1;
    const done = !!Gm.finishedAt;
    root.innerHTML = `<div class="gm">
      <div class="ghead"><div><b>Kelime #${no}</b><br><span>Her gün yeni kelime · 6 hak</span></div>
        <div style="text-align:right"><div class="gtime" id="gTime">0:00</div><span>${esc(P.name)}</span></div></div>
      <div class="board" id="gBoard"></div>
      <div class="gmsg" id="gMsg"></div>
      ${done ? '' : '<div class="kb" id="gKb"></div>'}
      ${done ? '<div class="card gres" id="gRes"></div>' : ''}
      <h3>Sıralama</h3>
      <div class="lbtabs"><button data-lb="daily" class="${lbTab==='daily'?'on':''}">Bugün</button><button data-lb="weekly" class="${lbTab==='weekly'?'on':''}">Bu hafta</button></div>
      <div class="card lb" id="gLb"><div class="note">Yükleniyor…</div></div>
      <div style="text-align:center"><button class="lnk" data-g="rename">İsmi değiştir</button></div>
    </div>`;
    drawBoard(); if (!done) drawKb(); else drawResult();
    root.querySelectorAll('[data-lb]').forEach(b => b.onclick = () => { lbTab = b.dataset.lb; draw(); });
    root.querySelector('[data-g=rename]').onclick = rename;
    tickTime(); clearInterval(timer); timer = setInterval(tickTime, 1000);
    loadBoard();
    if (done && !Gm.submitted) submit(Gm, P).then(loadBoard);
  }

  function drawName(){
    root.innerHTML = `<div class="gm"><div class="card namef">
      <b style="font-size:18px">Kelime oyununa hoş geldin</b>
      <div class="sub" style="color:var(--muted);font-size:14px;margin-top:6px">Sıralamada görünecek ismini yaz. Bir kez sorulur, sonra hep hatırlanır.</div>
      <input id="gName" maxlength="20" placeholder="İsmin veya takma adın" autocomplete="off">
      <button class="btn green" id="gNameOk" style="width:100%">Başla</button></div></div>`;
    const inp = root.querySelector('#gName');
    const ok = () => { const v = inp.value.trim().slice(0,20); if (!v) return inp.focus(); P.name = v; saveJ(PKEY, P); draw(); };
    root.querySelector('#gNameOk').onclick = ok;
    inp.onkeydown = e => { if (e.key === 'Enter') ok(); };
  }
  function rename(){
    const v = prompt('Sıralamada görünecek ismin:', P.name);
    if (v && v.trim()){ P.name = v.trim().slice(0,20); saveJ(PKEY, P); draw(); }
  }

  function drawBoard(){
    const ans = answerFor(Gm.date); let h = '';
    for (let r=0;r<6;r++){
      h += '<div class="grow">';
      const g = Gm.guesses[r];
      if (g){ const sc = score(g, ans); for (let i=0;i<5;i++) h += `<div class="cell c${sc[i]}">${up(g[i])}</div>`; }
      else if (r === Gm.guesses.length && !Gm.finishedAt){
        for (let i=0;i<5;i++) h += `<div class="cell ${cur[i]?'f':''}">${cur[i] ? up(cur[i]) : ''}</div>`;
      } else for (let i=0;i<5;i++) h += '<div class="cell"></div>';
      h += '</div>';
    }
    root.querySelector('#gBoard').innerHTML = h;
  }
  function keyStates(){
    const ans = answerFor(Gm.date), st = {};
    Gm.guesses.forEach(g => score(g, ans).forEach((v,i) => { st[g[i]] = Math.max(st[g[i]] ?? -1, v); }));
    return st;
  }
  function drawKb(){
    const st = keyStates();
    root.querySelector('#gKb').innerHTML = ROWS.map(r => '<div class="kr">' + r.map(k => {
      if (k === 'enter') return '<button class="key wide" data-k="enter">GİR</button>';
      if (k === 'del') return '<button class="key wide" data-k="del">SİL</button>';
      return `<button class="key ${st[k] !== undefined ? 'k'+st[k] : ''}" data-k="${k}">${up(k)}</button>`;
    }).join('') + '</div>').join('');
    root.querySelectorAll('[data-k]').forEach(b => b.onclick = () => press(b.dataset.k));
  }
  function msg(t, ms = 1800){
    const el = root.querySelector('#gMsg'); if (!el) return;
    el.textContent = t; clearTimeout(msgTimer); if (ms) msgTimer = setTimeout(() => { el.textContent = ''; }, ms);
  }
  function tickTime(){
    const el = root && root.querySelector('#gTime'); if (!el) return;
    if (Gm.date !== dayKey()) { clearInterval(timer); return draw(); }   // gece yarısı: yeni kelime
    const s = Gm.startedAt ? Math.round(((Gm.finishedAt || Date.now()) - Gm.startedAt)/1000) : 0;
    el.textContent = mmss(s);
  }

  function onKey(e){
    if (!visible() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (e.key === 'Enter') return press('enter');
    if (e.key === 'Backspace') return press('del');
    const k = e.key.toLocaleLowerCase('tr');
    if (k.length === 1 && LETTERS.includes(k)) press(k);
  }

  function press(k){
    if (busy || Gm.finishedAt || !P.name) return;
    if (k === 'del'){ cur = cur.slice(0,-1); return drawBoard(); }
    if (k === 'enter') return enter();
    if (cur.length >= 5) return;
    if (!Gm.startedAt){ Gm.startedAt = Date.now(); saveJ(GKEY, Gm); }
    cur += k; drawBoard();
    const row = root.querySelectorAll('#gBoard .grow')[Gm.guesses.length];
    const cell = row && row.children[cur.length-1]; if (cell){ cell.classList.add('pop'); setTimeout(() => cell.classList.remove('pop'), 120); }
  }
  function shake(){ const row = root.querySelectorAll('#gBoard .grow')[Gm.guesses.length]; if (row){ row.classList.add('shake'); setTimeout(() => row.classList.remove('shake'), 400); } }

  function enter(){
    if (cur.length < 5){ shake(); return msg('5 harf olmalı'); }
    if (!valid(cur)){ shake(); return msg('Sözlükte yok'); }
    const ans = answerFor(Gm.date);
    Gm.guesses.push(cur); cur = '';
    if (Gm.guesses.at(-1) === ans){ Gm.solved = true; Gm.finishedAt = Date.now(); }
    else if (Gm.guesses.length >= 6){ Gm.finishedAt = Date.now(); }
    saveJ(GKEY, Gm);
    if (Gm.finishedAt){ draw(); submit(Gm, P).then(loadBoard); }
    else { drawBoard(); drawKb(); }
  }

  function shareText(){
    const ans = answerFor(Gm.date), sq = ['⬜','🟨','🟩'];
    const t = Gm.solved ? `${Gm.guesses.length}/6` : 'X/6';
    const secs = Math.round((Gm.finishedAt - Gm.startedAt)/1000);
    return `Mesai Takip · Kelime #${dayNo(Gm.date)+1} · ${t} · ${mmss(secs)}\n` + Gm.guesses.map(g => score(g, ans).map(v => sq[v]).join('')).join('\n');
  }
  function drawResult(){
    const ans = answerFor(Gm.date), secs = Math.round((Gm.finishedAt - Gm.startedAt)/1000);
    const now = new Date(), next = new Date(now.getFullYear(), now.getMonth(), now.getDate()+1);
    const left = Math.max(0, next - now), h = Math.floor(left/36e5), m = Math.floor(left%36e5/6e4);
    root.querySelector('#gRes').innerHTML = `
      <div class="big">${Gm.solved ? `Bildin · ${Gm.guesses.length}/6` : 'Bu sefer olmadı'}</div>
      <div class="sub">${Gm.solved ? `Süre ${mmss(secs)} · ${7 - Gm.guesses.length} puan` : `Kelime: <b style="color:var(--text)">${up(ans)}</b> · 0 puan`}</div>
      <div class="sub" style="margin-top:6px">Yeni kelime ${h} sa ${m} dk sonra</div>
      <div class="gbtns"><button class="btn ghost" id="gShare">Sonucu paylaş</button></div>`;
    root.querySelector('#gShare').onclick = async () => {
      const t = shareText();
      try { if (navigator.share) await navigator.share({ text: t }); else { await navigator.clipboard.writeText(t); msg('Kopyalandı'); } }
      catch(e){ try { await navigator.clipboard.writeText(t); msg('Kopyalandı'); } catch(_){} }
    };
  }

  async function loadBoard(){
    const el = root && root.querySelector('#gLb'); if (!el) return;
    if (!url()){ el.innerHTML = '<div class="note">Ortak sıralama henüz kurulmadı.</div>'; return; }
    try {
      const j = await fetchBoard(dayKey());
      const me = P.pid;
      let rows;
      if (lbTab === 'daily'){
        const L = (j.daily || []).slice().sort((a,b) => (a.tries - b.tries) || (a.secs - b.secs));
        if (!L.length){ el.innerHTML = '<div class="note">Bugün henüz kimse bitirmedi.</div>'; return; }
        rows = L.map((r,i) => `<div class="lrow r${i+1} ${r.pid===me?'me':''}"><span class="rk">${i+1}</span><span class="nm">${esc(r.name)}</span>
          <span class="vl">${r.solved ? r.tries+'/6' : 'X/6'} · ${mmss(r.secs)}</span></div>`);
      } else {
        const L = (j.weekly || []).slice().sort((a,b) => (b.points - a.points) || (a.secs - b.secs));
        if (!L.length){ el.innerHTML = '<div class="note">Bu hafta henüz oyun yok.</div>'; return; }
        rows = L.map((r,i) => `<div class="lrow r${i+1} ${r.pid===me?'me':''}"><span class="rk">${i+1}</span><span class="nm">${esc(r.name)}</span>
          <span class="vl">${r.points} puan · ${r.games} oyun</span></div>`);
      }
      el.innerHTML = rows.join('') + (lbTab === 'weekly' ? '<div class="note">Puan: 1 tahminde 6 … 6 tahminde 1, bilemezsen 0. Hafta pazartesi başlar.</div>' : '');
    } catch(e){
      el.innerHTML = '<div class="note">Sıralama yüklenemedi. İnternet bağlantını kontrol et.</div>';
    }
  }

  G.MTGame = { mount, refresh: () => root && draw(), _test: { score, answerFor, dayNo, weekStart, valid } };
})(self);
