// Understands one spoken line from the pharmacy counter.
// Pure functions only, so the same file runs in the browser and in Node tests.

export const MEDICINES = [
  // base: brand and generic names a helper might say. variant: the word that tells look-alikes apart.
  { id: 'dolo650', name: 'Dolo 650', hi: 'डोलो 650', base: ['dolo', 'डोलो', 'paracetamol', 'पेरासिटामोल'], variant: ['650'] },
  { id: 'crocin', name: 'Crocin Advance', hi: 'क्रोसिन एडवांस', base: ['crocin', 'क्रोसिन', 'paracetamol', 'पेरासिटामोल'], variant: ['advance', 'एडवांस'] },
  { id: 'combiflam', name: 'Combiflam', hi: 'कॉम्बिफ्लेम', base: ['combiflam', 'कॉम्बिफ्लेम'], variant: [] },
  { id: 'montair10', name: 'Montair 10 mg', hi: 'मोंटेयर 10', base: ['montair', 'मोंटेयर'], variant: ['10', 'das', 'दस', 'ten'] },
  { id: 'montairlc', name: 'Montair LC', hi: 'मोंटेयर एलसी', base: ['montair', 'मोंटेयर'], variant: ['lc', 'एलसी', 'elsi', 'elc'] },
  { id: 'pantocid', name: 'Pantocid 40', hi: 'पैंटोसिड 40', base: ['pantocid', 'पैंटोसिड'], variant: ['40'] },
  { id: 'azithral', name: 'Azithral 500', hi: 'एज़िथ्राल 500', base: ['azithral', 'एज़िथ्राल'], variant: ['500'] },
  { id: 'telma40', name: 'Telma 40', hi: 'टेल्मा 40', base: ['telma', 'टेल्मा'], variant: ['40'] },
  { id: 'ecosprin', name: 'Ecosprin 75', hi: 'इकोस्प्रिन 75', base: ['ecosprin', 'इकोस्प्रिन'], variant: ['75'] },
  { id: 'shelcal', name: 'Shelcal 500', hi: 'शेलकाल 500', base: ['shelcal', 'शेलकाल'], variant: ['500'] },
  { id: 'cetzine', name: 'Cetzine', hi: 'सेटज़ीन', base: ['cetzine', 'सेटज़ीन'], variant: [] },
  { id: 'glycomet', name: 'Glycomet 500', hi: 'ग्लाइकोमेट 500', base: ['glycomet', 'ग्लाइकोमेट'], variant: ['500'] },
];

const UNITS = {
  strip: 'strip', strips: 'strip', patta: 'strip', patte: 'strip', 'स्ट्रिप': 'strip', 'पत्ता': 'strip', 'पत्ते': 'strip',
  bottle: 'bottle', botal: 'bottle', shishi: 'bottle', 'बोतल': 'bottle', 'शीशी': 'bottle',
  box: 'box', dabba: 'box', dibba: 'box', 'बोक्स': 'box', 'डब्बा': 'box', 'डिब्बा': 'box',
};
export const UNIT_HI = { strip: 'स्ट्रिप', bottle: 'बोतल', box: 'डिब्बा' };

const NUM_WORDS = {
  ek: 1, 'एक': 1, do: 2, 'दो': 2, teen: 3, 'तीन': 3, char: 4, chaar: 4, 'चार': 4,
  paanch: 5, panch: 5, 'पांच': 5, 'पाच': 5, chhe: 6, che: 6, 'छह': 6, 'छः': 6, 'छे': 6,
  saat: 7, 'सात': 7, aath: 8, 'आठ': 8, nau: 9, 'नौ': 9, das: 10, dus: 10, 'दस': 10,
  barah: 12, 'बारह': 12, pandrah: 15, 'पंद्रह': 15, bees: 20, 'बीस': 20, pachas: 50, pachaas: 50, 'पचास': 50,
};

// Words are matched against normalised text, so spellings here are normalised too.
const WORDS = {
  yes: ['haan', 'han', 'haa', 'ha', 'हां', 'हा', 'sahi', 'सही', 'theek', 'ठीक', 'yes', 'ok', 'okay', 'ओके'],
  no: ['nahi', 'nahin', 'nai', 'नहीं', 'नही', 'galat', 'गलत', 'no'],
  list: ['list', 'लिस्ट', 'suchi', 'सूची'],
  send: ['bhej', 'भेज'],
  reorder: ['mangwa', 'मंगवा', 'mangva', 'mangana', 'मंगाना', 'order', 'ओर्डर', 'lana', 'लाना', 'ला'],
  out: ['khatam', 'khatm', 'खत्म', 'खतम'],
  missed: ['nahi hai', 'nahin hai', 'नहीं है', 'नही है', 'nahi tha', 'नहीं था', 'maanga', 'manga', 'मांगा'],
  have: ['hai', 'है', 'available', 'milega', 'मिलेगा'],
};

const DEV_DIGITS = '०१२३४५६७८९';

export function normalize(text) {
  let t = (text || '').toLowerCase();
  t = t.replace(/[०-९]/g, (d) => String(DEV_DIGITS.indexOf(d)));
  t = t.replace(/़/g, ''); // nukta: ज़ -> ज
  t = t.replace(/ॉ/g, 'ो').replace(/ॅ/g, 'े').replace(/ँ/g, 'ं');
  t = t.replace(/[.,!?।"'()]/g, ' ');
  return t.replace(/\s+/g, ' ').trim();
}

// Rough Devanagari to Latin, only so a Hindi transcript can be compared with Latin names.
const CONS = { 'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n', 'प': 'p', 'फ': 'f', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h' };
const VOW = { 'अ': 'a', 'आ': 'a', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'u', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऋ': 'ri' };
const MATRA = { 'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ृ': 'ri' };

export function toLatin(word) {
  let out = '';
  const chars = [...word];
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    const next = chars[i + 1];
    if (CONS[c]) {
      out += CONS[c];
      if (next && MATRA[next]) { out += MATRA[next]; i++; }
      else if (next === '्') { i++; }
      else if (next && (CONS[next] || next === 'ं')) { out += 'a'; }
    } else if (VOW[c]) out += VOW[c];
    else if (MATRA[c]) out += MATRA[c];
    else if (c === 'ं') out += 'n';
    else if (c === 'ः') out += 'h';
    else if (/[a-z0-9]/.test(c)) out += c;
  }
  return out;
}

// Consonant skeleton: survives spelling and script differences (montair, monteyar -> mntr).
export function skeleton(latin) {
  let s = latin.toLowerCase().replace(/[^a-z0-9]/g, '');
  s = s.replace(/ph/g, 'f').replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k').replace(/q/g, 'k')
    .replace(/z/g, 'j').replace(/w/g, 'v').replace(/x/g, 'ks');
  s = s.replace(/[aeiouyh]/g, '');
  return s.replace(/(.)\1+/g, '$1');
}

function lev(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}
const sim = (a, b) => (a.length || b.length ? 1 - lev(a, b) / Math.max(a.length, b.length) : 0);

function wordScore(token, baseWord) {
  const tl = /[a-z]/.test(token) ? token : toLatin(token);
  const bl = /[a-z]/.test(baseWord) ? baseWord : toLatin(baseWord);
  const sk = sim(skeleton(tl), skeleton(bl));
  const full = sim(tl, bl);
  return Math.max(0.6 * sk + 0.4 * full, token === baseWord ? 1 : 0);
}

const ACCEPT = 0.72;
const TIE = 0.08;
// At or above this, a match is saved and read back with undo; between ACCEPT and SURE, the app asks first.
export const SURE = 0.9;

// Finds which medicine was said. Returns {status:'one'|'ambiguous'|'none', medicine, candidates, used, guesses}.
export function findMedicine(tokens, pool = MEDICINES) {
  const scored = [];
  for (const m of pool) {
    let best = 0, at = [];
    for (let i = 0; i < tokens.length; i++) {
      for (const span of [1, 2]) {
        if (i + span > tokens.length) continue;
        const joined = tokens.slice(i, i + span).join('');
        for (const b of m.base) {
          const s = wordScore(joined, b);
          if (s > best) { best = s; at = Array.from({ length: span }, (_, k) => i + k); }
        }
      }
    }
    scored.push({ m, score: best, at });
  }
  scored.sort((a, b) => b.score - a.score);
  // Only offer guesses that are at least somewhat close, so a stray word does not suggest a random medicine.
  const guesses = scored.filter((s) => s.score >= 0.5).slice(0, 3).map((s) => s.m);
  const top = scored[0];
  if (!top || top.score < ACCEPT) return { status: 'none', guesses };

  // Two strong matches on different words means two medicines were said ("telma aur dolo dono khatam").
  const strong = scored.filter((s) => s.score >= ACCEPT);
  const sameWord = (s) => s.at.some((i) => top.at.includes(i));
  const others = strong.filter((s) => !sameWord(s));
  if (others.length) {
    const seen = new Set();
    const picks = [];
    for (const s of strong.sort((a, b) => a.at[0] - b.at[0])) {
      const key = s.at.join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      picks.push(s.m);
    }
    return { status: 'many', medicines: picks, guesses };
  }

  // Medicines matched on the same spoken word (Montair 10 vs Montair LC, or "paracetamol") are told apart by their variant word.
  const close = scored.filter((s) => s.score >= ACCEPT && top.score - s.score < TIE && sameWord(s));
  const used = new Set(top.at);
  const withVariant = close.filter((s) => s.m.variant.some((v) => tokens.some((t, i) => {
    const hit = normalize(v) === t || (/[a-z]/.test(v) && toLatin(t) === v);
    if (hit) s.variantAt = i;
    return hit;
  })));
  if (close.length > 1) {
    if (withVariant.length === 1) {
      const pick = withVariant[0];
      used.add(pick.variantAt);
      return { status: 'one', medicine: pick.m, score: pick.score, used, guesses };
    }
    return { status: 'ambiguous', candidates: close.slice(0, 2).map((s) => s.m), used, guesses };
  }
  if (withVariant.length === 1) used.add(withVariant[0].variantAt);
  return { status: 'one', medicine: top.m, score: top.score, used, guesses };
}

const has = (text, list) => list.some((w) => (` ${text} `).includes(` ${w} `) || (w.length > 3 && text.includes(w)));

function findQuantity(tokens, used) {
  for (let i = 0; i < tokens.length; i++) {
    if (used.has(i)) continue;
    const t = tokens[i];
    const n = /^\d+$/.test(t) ? Number(t) : NUM_WORDS[t];
    if (!n) continue;
    const next = tokens[i + 1];
    const unit = next && UNITS[next];
    // A number only counts as a quantity when a unit follows it, so "bhej do" is not "send 2".
    if (unit) return { qty: n, unit };
  }
  return null;
}

// ctx.pending: null | {type:'confirm'} | {type:'choose', candidates} | {type:'qty', medicine} | {type:'send'} | {type:'reply'}
export function interpret(raw, ctx = {}) {
  const text = normalize(raw);
  const tokens = text ? text.split(' ') : [];
  const pending = ctx.pending || null;
  if (!tokens.length) return { action: 'unclear' };

  // Every pending yes/no question: confirm a reorder, confirm a weak match, replace a quantity, send or mark sent.
  if (['confirm', 'send', 'confirmMed', 'replace', 'sent'].includes(pending?.type)) {
    if (has(text, WORDS.no)) return { action: 'no' };
    if (has(text, WORDS.yes) || (pending.type === 'send' && has(text, WORDS.send))) return { action: 'yes' };
    return { action: 'unclear' };
  }
  if (pending?.type === 'reply') {
    if (has(text, WORDS.no)) return { action: 'reply', inStock: false };
    if (has(text, WORDS.have) || has(text, WORDS.yes)) return { action: 'reply', inStock: true };
    return { action: 'unclear' };
  }
  if (pending?.type === 'choose') {
    const r = findMedicine(tokens, pending.candidates);
    const byVariant = pending.candidates.filter((m) => m.variant.some((v) => tokens.includes(normalize(v)) || tokens.some((t) => toLatin(t) === v)));
    if (byVariant.length === 1) return { action: 'chose', medicine: byVariant[0] };
    if (r.status === 'one') return { action: 'chose', medicine: r.medicine };
    return { action: 'unclear' };
  }
  if (pending?.type === 'kind') {
    if (has(text, WORDS.reorder) || has(text, WORDS.out)) return { action: 'kind', kind: 'reorder' };
    if (has(text, WORDS.missed) || has(text, ['miss', 'मिस'])) return { action: 'kind', kind: 'missed' };
    return { action: 'unclear' };
  }
  if (pending?.type === 'qty') {
    const q = findQuantity(tokens, new Set());
    if (q) return { action: 'reorder', medicine: pending.medicine, ...q };
    const n = tokens.map((t) => (/^\d+$/.test(t) ? Number(t) : NUM_WORDS[t])).find(Boolean);
    if (n) return { action: 'reorder', medicine: pending.medicine, qty: n, unit: 'strip' };
    return { action: 'unclear' };
  }

  if (has(text, WORDS.list)) return { action: 'list' };
  if (has(text, WORDS.send)) return { action: 'send' };

  const found = findMedicine(tokens);
  if (found.status === 'none') return { action: 'unclear', guesses: found.guesses };

  const out = has(text, WORDS.out);
  const wantsReorder = has(text, WORDS.reorder) || out;
  const missed = has(text, WORDS.missed);
  const kind = wantsReorder ? 'reorder' : missed ? 'missed' : 'ask_kind';

  if (found.status === 'many') return { action: 'many', medicines: found.medicines, kind, out };
  if (found.status === 'ambiguous') {
    return { action: 'ambiguous', candidates: found.candidates, kind, out, ...(findQuantity(tokens, found.used) || {}) };
  }
  const medicine = found.medicine;
  const sure = found.score >= SURE;
  if (kind === 'missed') return { action: 'missed', medicine, sure };
  if (kind === 'ask_kind') return { action: 'ask_kind', medicine, sure };
  const q = findQuantity(tokens, found.used);
  if (q) return { action: 'reorder', medicine, sure, out, ...q };
  return { action: 'ask_qty', medicine, sure, out };
}
