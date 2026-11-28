import { interpret, MEDICINES, UNIT_HI } from './parser.js';

const $ = (s) => document.querySelector(s);
const KEY = 'dawadar_v1';
// Three separate record types (demand, stock-out, reorder), plus customer requests and an activity log.
// One never creates another automatically, so the demand data stays honest.
const fresh = () => ({ demand: [], stockouts: [], reorder: [], requests: [], log: [] });
function load() {
  try { return { ...fresh(), ...(JSON.parse(localStorage.getItem(KEY)) || {}) }; } catch { return fresh(); }
}
const store = load();
function persist() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { console.warn('save failed', e); } }
function save() { persist(); render(); }

const uid = () => Math.random().toString(36).slice(2, 10);
const med = (id) => MEDICINES.find((m) => m.id === id);
const dayStart = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
const today = (list) => list.filter((x) => x.ts >= dayStart());
const demandToday = (id) => today(store.demand).filter((x) => !id || x.medId === id).length;
const openItems = () => store.reorder.filter((r) => !r.sent);

let ctx = { pending: null };
let queue = [];
let fails = 0;

// ---------- activity log with undo ----------
function logEvent(hi, latin, undo) {
  store.log.push({ id: uid(), ts: Date.now(), hi, latin, undo: undo || null, undone: false });
}
function undoEvent(id) {
  const e = store.log.find((x) => x.id === id);
  if (!e || e.undone || !e.undo) return;
  const u = e.undo;
  if (u.kind === 'remove') store[u.coll] = store[u.coll].filter((x) => x.id !== u.id);
  if (u.kind === 'restore') Object.assign(store[u.coll].find((x) => x.id === u.id) || {}, u.prev);
  if (u.kind === 'unsend') store.reorder.forEach((r) => { if (u.ids.includes(r.id)) r.sent = false; });
  if (u.kind === 'unanswer') {
    const q = store.requests.find((x) => x.id === u.reqId);
    if (q) { q.items[u.idx].status = 'pending'; q.items[u.idx].heard = false; }
    if (u.demandId) store.demand = store.demand.filter((x) => x.id !== u.demandId);
  }
  e.undone = true;
  save();
  say('ठीक है, वापस ले लिया।', 'Theek hai, wapas le liya.');
}

// ---------- speaking back ----------
let hiVoice = null;
function pickVoice() { hiVoice = (speechSynthesis.getVoices() || []).find((v) => v.lang?.toLowerCase().startsWith('hi')) || null; }
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }

function say(hi, latin, buttons = []) {
  $('#reply-hi').textContent = hi;
  $('#reply-latin').textContent = latin;
  renderButtons(buttons);
  speak(hi);
}
function speak(hi) {
  if ('speechSynthesis' in window && hiVoice) {
    const u = new SpeechSynthesisUtterance(hi);
    u.lang = 'hi-IN'; u.voice = hiVoice; u.rate = 0.85;
    speechSynthesis.speak(u);
  } else {
    $('#voice-note').hidden = false;
  }
}
function renderButtons(list) {
  const box = $('#choices'); box.innerHTML = '';
  for (const b of list) {
    const el = document.createElement('button');
    el.className = `choice ${b.cls || ''}`;
    el.innerHTML = `<span>${b.hi}</span><small>${b.latin}</small>`;
    el.onclick = b.do;
    box.appendChild(el);
  }
}
const yesNo = () => [
  { hi: 'हाँ', latin: 'Haan', cls: 'yes', do: () => act({ action: 'yes' }) },
  { hi: 'नहीं', latin: 'Nahi', do: () => act({ action: 'no' }) },
];
const qtyButtons = (m) => [1, 2, 3, 5, 10].map((n) => ({ hi: `${n} ${UNIT_HI.strip}`, latin: `${n} strip`, do: () => act({ action: 'reorder', medicine: m, qty: n, unit: 'strip', sure: true }) }));

// ---------- what each understood line does ----------
function heard(text) {
  $('#heard').textContent = text ? `सुना: "${text}"` : '';
  act(interpret(text, ctx));
}

// A weak match is never saved silently: ask "डोलो 650?" first, then carry on.
function ifSure(r, then) {
  if (r.sure !== false) return then();
  ctx.pending = { type: 'confirmMed', then };
  say(`${r.medicine.hi}?`, `${r.medicine.name}?`, yesNo());
}

function act(r) {
  const p = ctx.pending;
  switch (r.action) {
    case 'missed': ctx.pending = null; return ifSure(r, () => { recordDemand(r.medicine, 'counter'); next(); });
    case 'reorder': ctx.pending = null; return ifSure(r, () => { if (r.out) recordStockout(r.medicine); askReorder(r.medicine, r.qty, r.unit); });
    case 'ask_qty': ctx.pending = null; return ifSure(r, () => { if (r.out) recordStockout(r.medicine); askQty(r.medicine); });
    case 'ask_kind': ctx.pending = null; return ifSure(r, () => askKind(r.medicine));
    case 'kind': { const m = p.medicine; ctx.pending = null; return r.kind === 'missed' ? (recordDemand(m, 'counter'), next()) : askQty(m); }
    case 'many':
      ctx.pending = null;
      queue = r.medicines.map((m) => ({ medicine: m, kind: r.kind, out: r.out }));
      say(`${r.medicines.length} दवाइयाँ सुनीं, एक एक करके लेते हैं।`, `${r.medicines.length} dawaiyan suni, ek ek karke lete hain.`);
      return next();
    case 'ambiguous': {
      const [a, b] = r.candidates;
      ctx.pending = { type: 'choose', candidates: r.candidates, kind: r.kind, out: r.out, qty: r.qty, unit: r.unit };
      return say(`${a.hi} या ${b.hi}?`, `${a.name} ya ${b.name}?`, r.candidates.map((m) => ({ hi: m.hi, latin: m.name, do: () => act({ action: 'chose', medicine: m }) })));
    }
    case 'chose': {
      ctx.pending = null; const m = r.medicine;
      if (p?.kind === 'missed') { recordDemand(m, 'counter'); return next(); }
      if (p?.kind === 'reorder') { if (p.out) recordStockout(m); return p.qty ? askReorder(m, p.qty, p.unit) : askQty(m); }
      return askKind(m);
    }
    case 'yes': return onYes(p);
    case 'no': return onNo(p);
    case 'list': ctx.pending = null; return readList();
    case 'send': ctx.pending = null; return sendList();
    case 'reply': return replyRequest(r.inStock);
    default: return unclear(r);
  }
}

function onYes(p) {
  ctx.pending = null;
  if (!p) return;
  if (p.type === 'confirmMed') return p.then();
  if (p.type === 'confirm') return addReorder(p.item);
  if (p.type === 'replace') return replaceReorder(p.item);
  if (p.type === 'send') return sendList();
  if (p.type === 'sent') return markSent(p.ids);
}
function onNo(p) {
  ctx.pending = null;
  if (p?.type === 'sent') return say('ठीक है, लिस्ट वैसी ही रखी है।', 'Theek hai, list waisi hi rakhi hai.');
  if (p?.type === 'replace') { say('ठीक है, पुरानी मात्रा ही रखी।', 'Theek hai, purani matra hi rakhi.'); return next(); }
  say('ठीक है, हटा दिया। दोबारा बोलिए।', 'Theek hai, hata diya. Dobara boliye.');
  return next();
}

function unclear(r) {
  fails++;
  if (fails >= 2 && r.guesses?.length && !ctx.pending) {
    fails = 0;
    return say('इनमें से कौन सी?', 'Inmein se kaun si?', r.guesses.map((m) => ({ hi: m.hi, latin: m.name, do: () => askKind(m) })));
  }
  if (fails >= 2 && !ctx.pending) {
    fails = 0;
    $('#tap-panel').open = true;
    return say('समझ नहीं आया, नीचे से टैप करके चुनिए।', 'Samajh nahi aaya, neeche se tap karke chuniye.');
  }
  const keep = ['confirm', 'send', 'confirmMed', 'replace', 'sent'].includes(ctx.pending?.type) ? yesNo() : [];
  say('आवाज़ साफ़ नहीं आई, दोबारा बोलिए।', 'Awaaz saaf nahi aayi, dobara boliye.', keep);
}

function next() {
  fails = 0;
  const item = queue.shift();
  if (!item) return;
  if (item.kind === 'missed') { recordDemand(item.medicine, 'counter'); return next(); }
  if (item.kind === 'reorder') { if (item.out) recordStockout(item.medicine); return askQty(item.medicine); }
  return askKind(item.medicine);
}

// ---------- the three record types ----------
function recordDemand(m, source) {
  const id = uid();
  store.demand.push({ id, medId: m.id, ts: Date.now(), source });
  logEvent(`${m.hi}: ग्राहक को नहीं मिली (मिस)`, `${m.name}: missed sale (${source})`, { kind: 'remove', coll: 'demand', id });
  save();
  if (source === 'counter') say(`${m.hi}, मिस नोट कर लिया। आज ${demandToday(m.id)} बार।`, `${m.name}, miss note kar liya. Aaj ${demandToday(m.id)} baar.`);
  return id;
}
function recordStockout(m) {
  const id = uid();
  store.stockouts.push({ id, medId: m.id, ts: Date.now() });
  logEvent(`${m.hi}: स्टॉक खत्म`, `${m.name}: stock-out`, { kind: 'remove', coll: 'stockouts', id });
  save();
}
function askQty(m) {
  ctx.pending = { type: 'qty', medicine: m };
  say(`${m.hi}, कितने मंगवाने हैं?`, `${m.name}, kitne mangwane hain?`, qtyButtons(m));
}
function askKind(m) {
  ctx.pending = { type: 'kind', medicine: m };
  say(`${m.hi}: मिस हुआ या मंगवाना है?`, `${m.name}: miss hua ya mangwana hai?`, [
    { hi: 'मिस हुआ', latin: 'Missed', do: () => act({ action: 'kind', kind: 'missed' }) },
    { hi: 'मंगवाना है', latin: 'Reorder', cls: 'yes', do: () => act({ action: 'kind', kind: 'reorder' }) },
  ]);
}
function askReorder(m, qty, unit) {
  const existing = openItems().find((r) => r.medId === m.id);
  const item = { medId: m.id, qty, unit };
  if (existing) {
    // Never overwrite an earlier order silently: say old and new, change only on yes.
    ctx.pending = { type: 'replace', item: { ...item, id: existing.id } };
    return say(`${m.hi} पहले ${existing.qty} ${UNIT_HI[existing.unit]}, अब ${qty} ${UNIT_HI[unit]} कर दूं?`, `${m.name} pehle ${existing.qty} ${existing.unit}, ab ${qty} ${unit} kar doon?`, yesNo());
  }
  ctx.pending = { type: 'confirm', item };
  say(`${m.hi}, ${qty} ${UNIT_HI[unit]}, रीऑर्डर लिस्ट में। सही है?`, `${m.name}, ${qty} ${unit}, reorder list mein. Sahi hai?`, yesNo());
}
function addReorder(it) {
  const id = uid(); const m = med(it.medId);
  store.reorder.push({ id, ...it, ts: Date.now(), sent: false });
  logEvent(`${m.hi}: ${it.qty} ${UNIT_HI[it.unit]} रीऑर्डर`, `${m.name}: reorder ${it.qty} ${it.unit}`, { kind: 'remove', coll: 'reorder', id });
  save();
  say('ठीक है, लिस्ट में डाल दिया।', 'Theek hai, list mein daal diya.');
  next();
}
function replaceReorder(it) {
  const r = store.reorder.find((x) => x.id === it.id); const m = med(it.medId);
  if (!r) return addReorder(it);
  const prev = { qty: r.qty, unit: r.unit };
  Object.assign(r, { qty: it.qty, unit: it.unit, ts: Date.now() });
  logEvent(`${m.hi}: मात्रा ${prev.qty} से ${it.qty} ${UNIT_HI[it.unit]}`, `${m.name}: quantity ${prev.qty} to ${it.qty} ${it.unit}`, { kind: 'restore', coll: 'reorder', id: r.id, prev });
  save();
  say('ठीक है, मात्रा बदल दी।', 'Theek hai, matra badal di.');
  next();
}

// Closing list: open reorders, plus medicines asked for today that nobody ordered, most-asked first.
function buildList() {
  const items = openItems().map((r) => ({ ...r }));
  const ids = new Set(items.map((i) => i.medId));
  for (const d of today(store.demand)) {
    if (!ids.has(d.medId)) { ids.add(d.medId); items.push({ medId: d.medId, qty: null, unit: null }); }
  }
  return items.sort((a, b) => demandToday(b.medId) - demandToday(a.medId));
}
function readList() {
  const items = buildList();
  if (!items.length) return say('लिस्ट खाली है।', 'List khali hai.');
  const top = items.slice(0, 5);
  const hi = top.map((i) => `${med(i.medId).hi} ${i.qty ? `${i.qty} ${UNIT_HI[i.unit]}` : 'सुझाव'}`).join(', ');
  const latin = top.map((i) => `${med(i.medId).name} ${i.qty ? `${i.qty} ${i.unit}` : 'suggested'}`).join(', ');
  ctx.pending = { type: 'send' };
  say(`आज की लिस्ट: ${hi}। भेज दूं?`, `Aaj ki list: ${latin}. Bhej doon?`, [
    { hi: 'भेज दो', latin: 'Send', cls: 'yes', do: () => act({ action: 'yes' }) },
    { hi: 'अभी नहीं', latin: 'Not now', do: () => act({ action: 'no' }) },
  ]);
}
function sendList() {
  const items = buildList();
  if (!items.length) return say('लिस्ट खाली है।', 'List khali hai.');
  const date = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const lines = items.map((i, k) => `${k + 1}. ${med(i.medId).name}: ${i.qty ? `${i.qty} ${i.unit}` : 'suggested'} (asked today: ${demandToday(i.medId)})`);
  window.open(`https://wa.me/?text=${encodeURIComponent(`Dawadar reorder list, ${date}\n${lines.join('\n')}`)}`, '_blank');
  // Opening WhatsApp does not mean it was sent: ask when the helper comes back.
  ctx.pending = { type: 'sent', ids: openItems().map((r) => r.id) };
  say('व्हाट्सऐप खोल दिया। भेज दी?', 'WhatsApp khol diya. Bhej di?', yesNo());
}
function markSent(ids) {
  store.reorder.forEach((r) => { if (ids.includes(r.id)) r.sent = true; });
  logEvent('रीऑर्डर लिस्ट भेजी', 'Reorder list sent', { kind: 'unsend', ids });
  save();
  say('ठीक है, लिस्ट भेजी हुई मार्क कर दी।', 'Theek hai, list bheji hui mark kar di.');
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && ctx.pending?.type === 'sent') speak('भेज दी?');
});

// ---------- customer refill requests ----------
// Each request is split into one item per medicine, so the helper answers each one separately.
function addRequest(transcript, audio) {
  const r = transcript ? interpret(transcript) : {};
  const meds = r.action === 'many' ? r.medicines : r.medicine ? [r.medicine] : [];
  const items = meds.length ? meds.map((m) => ({ medId: m.id, status: 'pending', heard: false })) : [{ medId: null, status: 'pending', heard: false }];
  const id = uid();
  store.requests.push({ id, ts: Date.now(), transcript: transcript || '', audio: audio || null, items });
  logEvent(`ग्राहक का सवाल: ${meds.length ? meds.map((m) => m.hi).join(', ') : (transcript || 'आवाज़ संदेश')}`, `Customer request: ${meds.length ? meds.map((m) => m.name).join(', ') : (transcript || 'voice note')}`, { kind: 'remove', coll: 'requests', id });
  save();
}
function nextPendingItem() {
  for (const q of store.requests) {
    const idx = q.items.findIndex((i) => i.status === 'pending');
    if (idx >= 0) return { q, idx };
  }
  return null;
}
function readNextRequest() {
  const n = nextPendingItem();
  if (!n) return say('कोई नया सवाल नहीं।', 'Koi naya sawaal nahi.');
  const { q, idx } = n; const item = q.items[idx]; const m = item.medId && med(item.medId);
  ctx.pending = { type: 'reply', reqId: q.id, idx };
  const buttons = [
    { hi: 'है', latin: 'Hai', cls: 'yes', do: () => act({ action: 'reply', inStock: true }) },
    { hi: 'नहीं', latin: 'Nahi', do: () => act({ action: 'reply', inStock: false }) },
  ];
  if (q.audio) buttons.push({ hi: 'सुनें', latin: 'Listen', do: () => new Audio(q.audio).play() });
  if (m) return say(`ग्राहक पूछ रहे हैं: ${m.hi}। है या नहीं?`, `Customer pooch rahe hain: ${m.name}. Hai ya nahi?`, buttons);
  if (q.transcript) return say(`ग्राहक ने पूछा: "${q.transcript}"। है या नहीं?`, `Customer ne poocha: "${q.transcript}". Hai ya nahi?`, buttons);
  return say('ग्राहक का संदेश सुनकर जवाब दें। है या नहीं?', 'Customer ka sandesh sunkar jawab dein. Hai ya nahi?', buttons);
}
function replyRequest(inStock) {
  const p = ctx.pending; ctx.pending = null;
  const q = store.requests.find((x) => x.id === p?.reqId);
  if (!q) return;
  const item = q.items[p.idx];
  item.status = inStock ? 'hai' : 'nahi';
  const m = item.medId && med(item.medId);
  let demandId = null;
  // A "नहीं" is a demand record: someone asked and the shop did not have it.
  if (!inStock && m) { demandId = uid(); store.demand.push({ id: demandId, medId: m.id, ts: Date.now(), source: 'customer' }); }
  const name = m ? m.hi : 'ग्राहक की दवाई';
  logEvent(`ग्राहक को जवाब: ${name} ${inStock ? 'है' : 'नहीं है'}`, `Customer answered: ${m ? m.name : 'request'} ${inStock ? 'in stock' : 'not in stock'}`, { kind: 'unanswer', reqId: q.id, idx: p.idx, demandId });
  save();
  say(inStock ? 'ठीक है, ग्राहक को बता दिया: है।' : 'ठीक है, ग्राहक को बता दिया: नहीं है।', inStock ? 'Customer ko bata diya: hai.' : 'Customer ko bata diya: nahi hai.');
  if (nextPendingItem()) setTimeout(readNextRequest, 1500);
}

// ---------- microphone ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
function listen(onText, onDone) {
  if (!SR) return null;
  const rec = new SR();
  rec.lang = 'hi-IN'; rec.interimResults = true; rec.continuous = true;
  let finalText = ''; let err = null;
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const t = e.results[i][0].transcript;
      if (e.results[i].isFinal) finalText += `${t} `; else interim += t;
    }
    onText?.(finalText + interim);
  };
  rec.onerror = (e) => { err = e.error; };
  rec.onend = () => onDone(finalText.trim(), err);
  try { rec.start(); } catch { return null; }
  return rec;
}
function holdToTalk(button, { start, stop }) {
  let active = null;
  button.addEventListener('contextmenu', (e) => e.preventDefault());
  button.addEventListener('pointerdown', (e) => { e.preventDefault(); button.setPointerCapture(e.pointerId); button.classList.add('live'); active = start() || {}; });
  const end = () => { if (!active) return; button.classList.remove('live'); stop(active); active = null; };
  ['pointerup', 'pointercancel'].forEach((t) => button.addEventListener(t, end));
}
function openTapList(hi, latin) { $('#tap-panel').open = true; say(hi, latin); }

holdToTalk($('#mic'), {
  start() {
    if (!navigator.onLine) { openTapList('इंटरनेट नहीं है, नीचे टैप से लिखें।', 'Internet nahi hai, neeche tap se likhein.'); return null; }
    if (!SR) { openTapList('इस ब्राउज़र में आवाज़ पहचान नहीं है, टैप से लिखें।', 'Is browser mein awaaz pehchaan nahi hai, tap se likhein.'); return null; }
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    $('#heard').textContent = 'सुन रहा है...';
    return listen((t) => { $('#heard').textContent = t; }, (text, err) => {
      if (err === 'not-allowed' || err === 'service-not-allowed') return say('माइक की इजाज़त दीजिए।', 'Mic ki ijazat dijiye.');
      if (err === 'network') return openTapList('इंटरनेट नहीं है, टैप से लिखें।', 'Internet nahi hai, tap se likhein.');
      heard(text);
    });
  },
  stop(rec) { rec?.stop?.(); },
});

// Recording and transcription are separate: the audio is always kept, the transcript is a bonus.
holdToTalk($('#rec'), {
  start() {
    const s = { transcript: '', chunks: [], recorder: null, timer: null, rec: null, textDone: false, audioDone: false, saved: false };
    const finish = () => {
      if (!s.textDone || !s.audioDone || s.saved) return;
      s.saved = true;
      if (!s.transcript && !s.audio) { $('#rec-heard').textContent = 'कुछ रिकॉर्ड नहीं हुआ, दोबारा कोशिश कीजिए।'; return; }
      addRequest(s.transcript, s.audio || null);
      $('#rec-heard').textContent = s.transcript ? 'भेज दिया, जवाब का इंतज़ार कीजिए।' : 'आवाज़ भेज दी, दुकान सुनकर जवाब देगी।';
    };
    s.rec = listen((t) => { s.transcript = t; $('#rec-heard').textContent = t; }, (text) => { s.transcript = text || s.transcript; s.textDone = true; finish(); });
    if (!s.rec) s.textDone = true;
    if (navigator.mediaDevices?.getUserMedia && window.MediaRecorder) {
      navigator.mediaDevices.getUserMedia({ audio: true }).then((stream) => {
        const mr = new MediaRecorder(stream);
        mr.ondataavailable = (e) => s.chunks.push(e.data);
        mr.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          const fr = new FileReader();
          fr.onload = () => { s.audio = fr.result; s.audioDone = true; finish(); };
          fr.readAsDataURL(new Blob(s.chunks));
        };
        mr.start(); s.recorder = mr;
        if (s.stopped) mr.stop();
      }).catch(() => { s.audioDone = true; finish(); });
    } else { s.audioDone = true; }
    s.timer = setTimeout(() => { s.rec?.stop(); s.recorder?.stop(); $('#rec').classList.remove('live'); }, 20000);
    return s;
  },
  stop(s) { s.stopped = true; clearTimeout(s.timer); s.rec?.stop(); if (s.recorder?.state === 'recording') s.recorder.stop(); },
});

// ---------- screens ----------
const statusText = (i) => (i.status === 'pending' ? 'इंतज़ार...' : i.status === 'hai' ? 'है, आ जाइए' : 'अभी नहीं है');
function render() {
  $('#c-missed').textContent = demandToday();
  $('#c-reorder').textContent = openItems().length;
  const pending = store.requests.reduce((n, q) => n + q.items.filter((i) => i.status === 'pending').length, 0);
  $('#req-badge').textContent = pending ? `(${pending})` : '';

  $('#reorder-list').innerHTML = buildList().map((i) => `<li><span>${med(i.medId).hi}<br><span class="tag">${med(i.medId).name}</span></span><span>${i.qty ? `${i.qty} ${UNIT_HI[i.unit]}` : '<span class="tag">सुझाव</span>'}<br><span class="tag">आज माँगी: ${demandToday(i.medId)}</span></span></li>`).join('') || '<li>लिस्ट खाली है</li>';

  $('#log-list').innerHTML = today(store.log).slice().reverse().map((e) => `<li class="${e.undone ? 'undone' : ''}"><span>${e.hi}<br><span class="tag">${new Date(e.ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} · ${e.latin}</span></span>${e.undo && !e.undone ? `<button class="small-btn" data-undo="${e.id}">वापस लें</button>` : e.undone ? '<span class="tag">वापस लिया</span>' : ''}</li>`).join('') || '<li>आज अभी कुछ नहीं हुआ</li>';

  const reqRow = (q, withAudio) => `<li><span>"${q.transcript || (q.audio ? 'आवाज़ संदेश' : '...')}"<br><span class="tag">${q.items.map((i) => `${i.medId ? med(i.medId).hi : 'दवाई'}: ${statusText(i)}`).join(' · ')}</span></span>${withAudio && q.audio ? `<button class="small-btn" data-play="${q.id}">▶</button>` : ''}</li>`;
  $('#req-list').innerHTML = store.requests.slice().reverse().map((q) => reqRow(q, true)).join('') || '<li>कोई सवाल नहीं</li>';
  $('#my-reqs').innerHTML = store.requests.slice().reverse().map((q) => reqRow(q, false)).join('') || '<li>अभी कोई सवाल नहीं</li>';

  // When the customer screen is open, speak each new answer once.
  if (!$('#customer').hidden) {
    let changed = false;
    for (const q of store.requests) {
      for (const i of q.items) {
        if (i.status !== 'pending' && !i.heard) {
          i.heard = true; changed = true;
          const name = i.medId ? med(i.medId).hi : 'आपकी दवाई';
          speak(i.status === 'hai' ? `${name} है, आ जाइए।` : `${name} अभी नहीं है।`);
        }
      }
    }
    if (changed) persist();
  }
}

function renderTapGrids() {
  $('#tapgrid').innerHTML = MEDICINES.map((m) => `<span>${m.hi}</span><button class="small-btn" data-miss="${m.id}">मिस</button><button class="small-btn" data-out="${m.id}">खत्म</button><button class="small-btn" data-order="${m.id}">मंगवाना</button>`).join('');
  $('#cust-pick').innerHTML = MEDICINES.map((m) => `<option value="${m.id}">${m.hi} · ${m.name}</option>`).join('');
}

document.addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.miss) { ctx.pending = null; recordDemand(med(t.dataset.miss), 'counter'); }
  if (t.dataset.out) { ctx.pending = null; const m = med(t.dataset.out); recordStockout(m); askQty(m); }
  if (t.dataset.order) { ctx.pending = null; askQty(med(t.dataset.order)); }
  if (t.dataset.undo) undoEvent(t.dataset.undo);
  if (t.dataset.play) { const q = store.requests.find((x) => x.id === t.dataset.play); if (q?.audio) new Audio(q.audio).play(); }
  if (t.dataset.tab) {
    document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b === t));
    document.querySelectorAll('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== t.dataset.tab; });
    if (t.dataset.tab === 'requests') readNextRequest();
  }
});
$('#read-list').onclick = () => readList();
$('#send-list').onclick = () => sendList();
$('#test-send').onclick = () => { heard($('#test-input').value); $('#test-input').value = ''; };
$('#cust-ask').onclick = () => { const m = med($('#cust-pick').value); addRequest(m.hi, null); $('#rec-heard').textContent = 'भेज दिया, जवाब का इंतज़ार कीजिए।'; };
$('#test-cust-send').onclick = () => { addRequest($('#test-cust').value, null); $('#test-cust').value = ''; };
$('#role-helper').onclick = () => setRole('helper');
$('#role-customer').onclick = () => setRole('customer');
function setRole(role) {
  $('#helper').hidden = role !== 'helper'; $('#customer').hidden = role !== 'customer';
  $('#role-helper').classList.toggle('on', role === 'helper'); $('#role-customer').classList.toggle('on', role === 'customer');
  render();
}
window.addEventListener('storage', () => { Object.assign(store, load()); render(); });
const online = () => { $('#offline').hidden = navigator.onLine; };
window.addEventListener('online', online); window.addEventListener('offline', online);

online(); renderTapGrids(); render();
window.__ms = { heard, act, store, ctx: () => ctx, undoEvent, addRequest }; // test hook
