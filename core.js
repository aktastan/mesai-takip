// Mesai Takip – ortak çekirdek: kurallar, hesap, kayıt (IndexedDB) ve bildirim içeriği.
// Hem sayfa (index.html) hem servis çalışanı (sw.js) bu dosyayı kullanır.
(function (G) {
  const HOUR = 3600e3, MIN = 60e3;
  const LATE_H = 8, LATE_M = 30;
  const DAYS = ['Pazar','Pazartesi','Salı','Çarşamba','Perşembe','Cuma','Cumartesi'];
  const MONTHS = ['Oca','Şub','Mar','Nis','May','Haz','Tem','Ağu','Eyl','Eki','Kas','Ara'];

  const pad = n => String(n).padStart(2,'0');
  const dayKey = (d = new Date()) => d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
  const parts = key => key.split('-').map(Number);
  const at = (key,h,m=0,s=0) => { const [y,mo,d] = parts(key); return new Date(y,mo-1,d,h,m,s).getTime(); };
  const dayEnd = key => { const [y,mo,d] = parts(key); return new Date(y,mo-1,d+1).getTime(); };
  const hm = t => { const d = new Date(t); return pad(d.getHours())+':'+pad(d.getMinutes()); };
  const hms = t => { const d = new Date(t); return hm(t)+':'+pad(d.getSeconds()); };
  const dur = (ms, sec = true) => {
    ms = Math.max(0, ms); const s = Math.floor(ms/1000);
    const h = Math.floor(s/3600), m = Math.floor(s%3600/60), x = s%60;
    return sec ? `${h}:${pad(m)}:${pad(x)}` : `${h}:${pad(m)}`;
  };
  const durTxt = ms => { const m = Math.floor(Math.max(0,ms)/60000); const h = Math.floor(m/60);
    return h ? `${h} sa ${m%60} dk` : `${m} dk`; };
  const niceDate = key => { const [y,mo,d] = parts(key); const dt = new Date(y,mo-1,d);
    return `${d} ${MONTHS[mo-1]} ${DAYS[dt.getDay()]}`; };
  const pct = (a,b) => Math.round(a / b * 100);

  function rules(key){
    const [y,m,d] = parts(key); const dow = new Date(y,m-1,d).getDay();
    if (dow === 0) return { name:'Pazar · tatil', off:true, req:0, endH:0, allow:0 };
    if (dow === 6) return { name:'Cumartesi', req: 5*HOUR, endH:14, allow: 1*HOUR };
    return { name:'Hafta içi', req: 8*HOUR + 45*MIN, endH:18, allow: HOUR + 15*MIN };
  }

  function calc(day, now = Date.now()){
    const R = rules(day.date);
    const cap = Math.min(now, dayEnd(day.date));
    const ev = day.events; let work = 0, brk = 0; const breaks = [], segs = [];
    for (let i=0;i<ev.length;i++){
      const e = ev[i], n = ev[i+1];
      if (e.type === 'in'){
        const end = n ? n.t : cap; work += Math.max(0, end - e.t);
        segs.push({ k:'w', s:e.t, e:end, live:!n });
      } else if (n){
        breaks.push({ s:e.t, e:n.t }); brk += n.t - e.t; segs.push({ k:'b', s:e.t, e:n.t });
      } else if (!day.ended){
        breaks.push({ s:e.t, e:null, live:true }); brk += Math.max(0, cap - e.t);
        segs.push({ k:'b', s:e.t, e:cap, live:true });
      }
    }
    const first = ev.length ? ev[0].t : null;
    const last = ev.length ? ev[ev.length-1] : null;
    const floor = at(day.date, R.endH);
    const earliest = first && !R.off ? Math.max(floor, first + R.req + brk) : null;
    // tam mola hakkı kullanılırsa çıkış: erken girenin payı 18:00'e kadar genişler
    const base = first && !R.off ? Math.max(floor - first - R.req, R.allow) : R.allow;
    const fullExit = first && !R.off ? first + R.req + Math.max(brk, base) : null;
    const target = !R.off && day.target ? day.target : null;
    const planT = R.off ? null : (target || floor);
    const budget = first && planT ? planT - first - R.req : null;
    let status = 'none';
    if (day.ended) status = 'end';
    else if (last) status = last.type === 'in' ? 'in' : 'out';
    const late = !R.off && first && first > at(day.date, LATE_H, LATE_M, 59);
    const exitT = day.ended && last ? last.t : null;
    const longest = breaks.reduce((m,b) => Math.max(m, (b.e || cap) - b.s), 0);
    return { R, work, brk, breaks, segs, first, last, earliest, base, fullExit, target, planT, budget, floor, status, late, exitT, cap, longest,
             remaining: Math.max(0, R.req - work) };
  }

  // ---- Durum işlemleri (saf: S nesnesini değiştirir) ----
  function normalize(S){
    S = S && typeof S === 'object' ? S : {};
    if (!S.today) S.today = null;
    if (!Array.isArray(S.history)) S.history = [];
    if (!S.updatedAt) S.updatedAt = 0;
    return S;
  }
  // Gün değiştiyse dünü geçmişe at; değişiklik olduysa true döner
  function rollover(S, now = Date.now()){
    const k = dayKey(new Date(now)); let changed = false;
    if (S.today && S.today.date !== k){
      if (S.today.events.length){
        S.history = S.history.filter(d => d.date !== S.today.date);
        S.history.push(S.today);
        S.history.sort((a,b) => b.date.localeCompare(a.date));
      }
      S.today = null; changed = true;
    }
    if (!S.today){ S.today = { date:k, events:[], ended:false }; changed = true; }
    return changed;
  }
  const afterEnd = (S, now = Date.now()) => now >= at(S.today.date, rules(S.today.date).endH);

  // action: 'in' | 'out' | 'end'. Geçersizse null, başarılıysa açıklama döner.
  function applyAction(S, action, now = Date.now()){
    rollover(S, now);
    const d = S.today, c = calc(d, now);
    if (action === 'in'){
      if (c.status === 'in') return null;
      d.events.push({ type:'in', t: now }); d.ended = false; d.endPushed = false; return 'in';
    }
    if (action === 'out'){
      if (c.status !== 'in') return null;
      d.events.push({ type:'out', t: now }); return 'out';
    }
    if (action === 'end'){
      if (c.status !== 'in' && c.status !== 'out') return null;
      d.endPushed = c.status === 'in';
      if (d.endPushed) d.events.push({ type:'out', t: now });
      d.ended = true; return 'end';
    }
    return null;
  }

  // ---- Kayıt: IndexedDB (servis çalışanı localStorage'a erişemediği için) ----
  const DB = 'mesaiTakip', STORE = 'kv';
  function idb(){
    return new Promise((res, rej) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  }
  async function idbGet(key){
    const db = await idb();
    return new Promise((res, rej) => {
      const q = db.transaction(STORE).objectStore(STORE).get(key);
      q.onsuccess = () => { res(q.result); db.close(); }; q.onerror = () => { rej(q.error); db.close(); };
    });
  }
  async function idbSet(key, val){
    const db = await idb();
    return new Promise((res, rej) => {
      const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put(val, key);
      tx.oncomplete = () => { res(); db.close(); }; tx.onerror = () => { rej(tx.error); db.close(); };
    });
  }

  // ---- Bildirim içeriği (emojisiz) ----
  function notifContent(S, now = Date.now()){
    const d = S.today, c = calc(d, now), R = c.R;
    const six = afterEnd(S, now);
    let title, body, actions = [], ts = now;
    if (c.status === 'none'){
      title = 'Mesai Takip'; body = 'Henüz giriş yapılmadı';
      actions = [{ action:'in', title:'Ofise girdim' }];
    } else if (c.status === 'in'){
      const lastIn = d.events.filter(e => e.type === 'in').at(-1); ts = lastIn.t;
      if (R.off){
        title = 'Ofistesin · Pazar'; body = `Giriş ${hm(c.first)} · Mola ${durTxt(c.brk)}`;
      } else {
        title = `Ofistesin · Çıkış ${hm(c.fullExit)}`;
        const left = c.base - c.brk;
        body = `Giriş ${hm(c.first)} · ` + (left >= 0 ? `Kalan mola hakkı ${durTxt(left)}` : `Mola hakkı ${durTxt(-left)} aşıldı`);
        if (c.target){ const l2 = c.budget - c.brk; body += ` · Hedef ${hm(c.target)}: ` + (l2 >= 0 ? `${durTxt(l2)} pay` : 'yetişmiyor'); }
      }
      actions = [{ action:'out', title:'Molaya çık' }, { action:'end', title:'Günü bitir' }];
    } else if (c.status === 'out'){
      const outE = d.events.at(-1); ts = outE.t;
      if (R.off){
        title = 'Moladasın · Pazar'; body = `Mola başlangıcı ${hm(outE.t)}`;
      } else {
        const before = c.brk - Math.max(0, c.cap - outE.t);        // bu moladan önceki molalar
        const backBy = outE.t + Math.max(0, c.base - before);        // tam mola hakkı biterken
        title = `Moladasın · Başlangıç ${hm(outE.t)}`;
        body = (backBy > outE.t ? `En geç dönüş ${hm(backBy)} · Çıkış ${hm(Math.max(c.fullExit, c.floor))}`
                                : `Mola hakkı dolmuştu · Çıkış her dakika ileri kayar`);
      }
      actions = [{ action:'in', title:'Ofise girdim' }, { action:'end', title:'Günü bitir' }];
    } else {
      title = `Gün bitti · Çıkış ${hm(c.exitT)}`;
      body = `Çalışma ${dur(c.work,false)} · Mola ${dur(c.brk,false)}`;
      ts = c.exitT;
    }
    return { title, body, actions, ts, c, six };
  }

  // ---- Bildirim için sitedeki kart tasarımında görsel (deneysel) ----
  async function cardImage(S, now = Date.now()){
    if (typeof OffscreenCanvas === 'undefined') return null;
    const W = 1024, H = 512, cv = new OffscreenCanvas(W, H), g = cv.getContext('2d');
    const d = S.today, c = calc(d, now), R = c.R;
    const C = { bg:'#0b1118', card:'#18212c', line:'#2a3542', text:'#e8eef5', muted:'#8d9cad', green:'#34c77b', orange:'#f5a524', blue:'#4c9aff' };
    const rr = (x,y,w,h,r,fill) => { g.beginPath(); g.roundRect(x,y,w,h,r); g.fillStyle = fill; g.fill(); };
    const font = (w,s) => `${w} ${s}px system-ui, Roboto, "Segoe UI", sans-serif`;
    g.fillStyle = C.bg; g.fillRect(0,0,W,H);
    rr(32,32,W-64,H-64,36,C.card);
    // durum rozeti
    const st = { none:['Giriş yok',C.muted], in:['Ofistesin',C.green], out:['Moladasın',C.orange], end:['Gün bitti',C.blue] }[c.status];
    g.font = font(600,30); const tw = g.measureText(st[0]).width;
    rr(72,68,tw+76,56,28,'#232e3b'); g.beginPath(); g.arc(102,96,10,0,7); g.fillStyle = st[1]; g.fill();
    g.fillStyle = C.text; g.fillText(st[0],124,107);
    g.font = font(500,28); g.fillStyle = C.muted; g.textAlign = 'right'; g.fillText(R.name, W-72, 106); g.textAlign = 'left';
    // büyük saat
    let label = 'Tam mola ile çıkış', big = c.fullExit ? hm(c.fullExit) : '--:--';
    if (R.off){ label = 'Çıkış'; big = 'Serbest'; }
    if (c.status === 'end'){ label = 'Çıkış'; big = hm(c.exitT); }
    g.font = font(500,30); g.fillStyle = C.muted; g.fillText(label, 72, 190);
    g.font = font(800,150); g.fillStyle = C.green; g.fillText(big, 66, 330);
    // sağ sütun
    const col = (y, k, v, color) => { g.textAlign='right'; g.font = font(500,28); g.fillStyle = C.muted; g.fillText(k, W-72, y);
      g.font = font(700,44); g.fillStyle = color || C.text; g.fillText(v, W-72, y+50); g.textAlign='left'; };
    col(190, 'Giriş', c.first ? hm(c.first) : '--:--');
    if (!R.off && c.status !== 'end'){
      const left = c.base - c.brk;
      col(300, 'Kalan mola hakkı', left >= 0 ? durTxt(left) : `${durTxt(-left)} aşıldı`, left >= 0 ? C.text : C.orange);
    } else col(300, 'Toplam mola', durTxt(c.brk));
    // mola çubuğu
    const bx = 72, by = 400, bw = W-144, bh = 18;
    rr(bx,by,bw,bh,9,'#283442');
    if (!R.off){
      const allowP = Math.min(1, c.brk / Math.max(c.base, 1));
      rr(bx,by,Math.max(bh, bw*allowP),bh,9, c.brk > c.base ? '#ef5b5b' : C.orange);
      g.font = font(500,24); g.fillStyle = C.muted;
      g.fillText(`Mola ${dur(c.brk,false)} / ${dur(c.base,false)}`, bx, by+56);
    }
    const blob = await cv.convertToBlob({ type:'image/png' });
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = ''; for (let i=0;i<buf.length;i+=0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i,i+0x8000));
    return 'data:image/png;base64,' + btoa(bin);
  }

  // Bildirimi göster/güncelle (sayfadan da servis çalışanından da çağrılır)
  async function showStatus(reg, S, opts = {}){
    const n = notifContent(S);
    const base = {
      body: n.body, tag:'mesai-status', renotify:false, silent:true, timestamp:n.ts,
      icon:'icon-192.png', badge:'badge-96.png', actions:n.actions, data:{ kind:'status' }
    };
    let image = null;
    try { image = await cardImage(S); } catch(e){}
    try { await reg.showNotification(n.title, image ? Object.assign({ image }, base) : base); }
    catch(e){ await reg.showNotification(n.title, base); }
    if (opts.flash){
      await reg.showNotification(opts.flash, { body:'', tag:'mesai-flash', silent:true, icon:'icon-192.png', badge:'badge-96.png' });
      setTimeout(async () => { (await reg.getNotifications({ tag:'mesai-flash' })).forEach(x => x.close()); }, 4000);
    }
  }

  G.MT = { HOUR, MIN, DAYS, MONTHS, pad, dayKey, parts, at, dayEnd, hm, hms, dur, durTxt, niceDate, pct,
           rules, calc, normalize, rollover, afterEnd, applyAction, idbGet, idbSet, notifContent, cardImage, showStatus };
})(self);
