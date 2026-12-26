// Lecture d'un modèle de tricot (PDF -> lignes -> étapes) et calcul du parcours rang par rang.

const clean = s => s.normalize('NFC').replace(/[’‘ʼ]/g, "'").replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/\u00ad/g, '');
const flatText = s => s.replace(/\s+/g, ' ').trim();

// ---------- PDF -> lignes ----------
// Une ligne : { text, x, page, gap } ; gap = précédée d'un espace vertical. Un grand blanc horizontal devient une tabulation.
export async function readLines(pdf) {
  const out = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const items = [];
    const reader = page.streamTextContent().getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      for (const i of value.items) if (i.str?.trim()) items.push({ s: clean(i.str), x: i.transform[4], y: i.transform[5], w: i.width, h: i.height || 10 });
    }
    const rows = [];
    // Les gros textes d'abord : un exposant rejoint ainsi la ligne qui le porte.
    for (const i of [...items].sort((a, b) => b.h - a.h)) {
      const row = rows.find(r => Math.abs(r.y - i.y) < r.h * 0.5);
      if (row) row.items.push(i); else rows.push({ y: i.y, h: i.h, items: [i] });
    }
    rows.sort((a, b) => b.y - a.y);
    const gaps = rows.slice(1).map((r, k) => rows[k].y - r.y).sort((a, b) => a - b);
    const usual = gaps[Math.floor(gaps.length * 0.4)] || 0;
    rows.forEach((r, k) => {
      r.items.sort((a, b) => a.x - b.x);
      let text = '', end = null;
      for (const i of r.items) {
        const space = end === null ? 0 : i.x - end;
        if (space > r.h * 0.7) text += '\t';
        else if (space > r.h * 0.12 && !/\s$/.test(text) && !/^\s/.test(i.s)) text += ' ';
        text += i.s;
        end = i.x + i.w;
      }
      text = text.trim();
      if (/^(page\s*)?\d+(\s*\/\s*\d+)?$/i.test(text) && (k === 0 || k === rows.length - 1)) return; // numéro de page
      out.push({ text, x: r.items[0].x, page: n, gap: k > 0 && rows[k - 1].y - r.y > usual * 1.5 });
    });
  }
  return out;
}

// ---------- Lignes -> modèle ----------
const VAL = String.raw`\d+(?:\s*\(\s*\d+(?:\s*[,;:/-]\s*\d+)*\s*\)(?:\s*\d+(?=\s*\())?)*`; // 22 (27), 84 (88, 92), 84 (88) 92 (96)
const TO = String.raw`(?:à|au|-|–|to)`;
const LIST = String.raw`\d+(?:\s*(?:à|au|to|et|and|-|–|&|,)\s*\d+)*`;
const ROW = String.raw`(?:rangs?|rgs?|tours?|rows?|rounds?|rnds?)`;
const STS = String.raw`(?:mailles?|m|sts?|stitches)(?![\wà-ÿ])`;
const HEAD = new RegExp(String.raw`^(?:${ROW}\.?|r)\s*(${LIST})\s*(?:\(([^)]*)\))?\s*:\s*(.*)$`, 'i');
const HEAD_NTH = new RegExp(String.raw`^(\d+)\s*(?:er|re|nd|e|è|ème|eme|ième)\s*${ROW}\s*(?:\(([^)]*)\))?\s*:\s*(.*)$`, 'i');
const REPEAT_START = new RegExp(String.raw`^(?:travaill|répét|repét|repet|tricot|repren|recommenc|repeat|work)\S*\s.*${ROW}`, 'i');
const RANGE = new RegExp(String.raw`${ROW}\s*(\d+)\s*(?:à|au|et|and|-|–|to)\s*(\d+)`, 'i');
const THESE = new RegExp(String.raw`(?:ces|les|these)\s+(\d+|deux|trois|quatre|six|huit)\s+(?:derniers\s+)?${ROW}`, 'i');
const TIMES = new RegExp(String.raw`(${VAL}|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix)\s*(?:autres\s*)?(?:fois|times)`, 'i');
const MORE = /encore|de plus|supplémentaire|autres|more/i;
const TOTAL = new RegExp(String.raw`(?:(?:vous|on)\s+(?:avez|a|obtenez|devez avoir)|il\s+(?:vous\s+)?reste|you\s+(?:now\s+)?have)[^.\d]{0,30}(${VAL})\s*${STS}[^.]*\.?`, 'i');
const TAIL = new RegExp(String.raw`\s*[=(]\s*(${VAL})\s*${STS}\.?\s*\)?\.?\s*$`, 'i');
const CAST = new RegExp(String.raw`(?:mont(?:ez|er)|cast on)\s+(?:souplement\s+)?(${VAL})\s*${STS}`, 'i');
const LIKE = new RegExp(String.raw`^(?:travaill|tricot|work)?\S*\s*(?:comme|as)\s+(?:au\s+|le\s+|for\s+)?${ROW}\s*(\d+)\s*\.?$`, 'i');
const WORDS = { une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10 };

const nums = s => WORDS[s.toLowerCase()] ? [WORDS[s.toLowerCase()]] : s.match(/\d+/g).map(Number);
function expand(list) {
  const out = [];
  for (const m of list.matchAll(new RegExp(String.raw`(\d+)(?:\s*${TO}\s*(\d+))?`, 'gi'))) {
    const a = +m[1], b = m[2] ? +m[2] : a;
    for (let n = a; n <= b && out.length < 500; n++) out.push(n);
  }
  return out;
}
function titleOf(text) {
  const up = /augment/i.test(text), down = /diminu/i.test(text);
  if (up && !down) return 'Augmentations';
  if (down && !up) return 'Diminutions';
  if (/dernières mailles|finition|rabatt/i.test(text)) return 'Finition';
  const t = flatText(text).replace(/,?\s*comme suit\s*:?$/i, '').replace(/\s*:$/, '');
  return t.length > 48 ? t.slice(0, 46).replace(/\s\S*$/, '') + '…' : t;
}

// Résultat : { sizes: [noms], sections: [...], glossary, outro }. Les nombres y sont des listes, une valeur par taille.
export function parsePattern(lines) {
  let sizeNames = [], glossary = [], sections = [], pending = [], outro = [];
  let cur = null, closed = true, lastPage = 0, cast = null;

  // 1. Regrouper en paragraphes, en mettant les abréviations de côté.
  const paras = [];
  let gloss = null;
  for (const l of lines) {
    const text = flatText(l.text);
    if (/^(abréviations|abreviations|abbreviations)\b.{0,20}$/i.test(text)) { gloss = { page: l.page, x: null }; continue; }
    const size = text.match(/^(?:tailles?|sizes?)\s*:\s*(.+)$/i);
    if (size && !sizeNames.length) sizeNames = size[1].split(/\s*[(),]\s*/).map(flatText).filter(Boolean);
    const starts = HEAD.test(text) || HEAD_NTH.test(text) || CAST.test(text);
    if (gloss && !starts && l.page === gloss.page) {
      const tab = l.text.indexOf('\t');
      const m = tab > 0 ? [0, l.text.slice(0, tab), l.text.slice(tab)] : l.text.match(/^(\S{1,12}(?: \S{1,8})?)\s*[:=]\s*(.+)$/);
      if (gloss.x !== null && l.x > gloss.x + 8 && glossary.length) { glossary.at(-1).text += ' ' + text; continue; }
      if (m) { gloss.x ??= l.x; glossary.push({ term: flatText(m[1]).replace(/\s*[:=]$/, ''), text: flatText(m[2]).replace(/^[:=]\s*/, '') }); continue; }
    }
    gloss = null;
    const prev = paras.at(-1);
    const fresh = !prev || l.gap || starts || REPEAT_START.test(text) || (l.page !== prev.page && /[.:!]$/.test(prev.text));
    if (fresh) paras.push({ text, page: l.page });
    else { prev.text += ' ' + text; prev.page = l.page; }
  }

  const open = (rows = []) => {
    const intro = pending.join(' ');
    cur = { title: titleOf(pending.findLast(t => /augment|diminu|:$/i.test(t)) ?? pending.at(-1) ?? '') || `Étape ${sections.length + 1}`,
      note: sections.length ? intro : pending.at(-1) ?? '', rows, repeat: [1], end: null, cast, unsure: false };
    sections.push(cur);
    pending = []; cast = null; closed = false;
  };

  for (const { text, page } of paras) {
    const head = text.match(HEAD) ?? text.match(HEAD_NTH);
    if (head) {
      const list = expand(head[1]);
      if (closed || list.some(n => cur.rows.some(r => r.n === n))) open();
      let body = head[3], end = null, m;
      if ((m = body.match(TOTAL))) { end = nums(m[1]); body = body.replace(m[0], ''); }
      else if ((m = body.match(TAIL))) { end = nums(m[1]); body = body.slice(0, m.index); }
      const inParens = flatText(head[2] ?? '');
      const side = /^(endroit|envers|end|env|rs|ws)/i.test(inParens) ? (/^(env|ws)/i.test(inParens) ? 'envers' : 'endroit') : '';
      if (inParens && !side) body = `(${inParens}) ${body}`;
      for (const n of list) cur.rows.push({ n, side, text: flatText(body), end });
      lastPage = page;
      continue;
    }

    const total = text.match(TOTAL);
    if (cur && REPEAT_START.test(text)) {
      const times = text.replace(RANGE, ' ').match(TIMES), range = text.match(RANGE), these = text.match(THESE);
      let picked = null;
      if (range) picked = cur.rows.filter(r => r.n >= +range[1] && r.n <= +range[2]);
      else if (these) picked = cur.rows.slice(-nums(these[1])[0]);
      if (picked?.length) {
        const count = times ? nums(times[1]) : [1];
        const whole = picked.length === cur.rows.length && !closed;
        if (whole) cur.repeat = count.map(n => MORE.test(text) ? n + 1 : n);
        else {
          const already = !closed && !MORE.test(text) ? 1 : 0; // « 5 fois en tout » compte le passage déjà écrit
          const base = cur;
          pending.push(text);
          open(picked.map(r => ({ ...r, end: null })));
          cur.title = base.title.replace(/ \(suite\)$/, '') + ' (suite)';
          cur.repeat = count.map(n => Math.max(1, n - already));
        }
        cur.unsure = !times;
        if (!times) cur.note = flatText(cur.note + ' ' + text);
        if (total) cur.end = nums(total[1]);
        closed = true; lastPage = page;
        continue;
      }
    }
    if (cur && total && !pending.length) { cur.end = nums(total[1]); closed = true; continue; }

    const c = text.match(CAST);
    if (c) { cast = nums(c[1]); pending = []; if (cur) closed = true; if (text.length > c[0].length + 60) pending.push(text); continue; }
    if (cur) closed = true;
    pending.push(text);
    if (cur && page === lastPage) outro.push(text);
    if (cur && page !== lastPage) lastPage = -1;
  }

  // 2. Remplacer « comme le Rang 2 » par la vraie consigne.
  sections.forEach((s, k) => {
    s.rows.sort((a, b) => a.n - b.n);
    for (const r of s.rows) {
      for (let hops = 0, m; hops < 20 && (m = r.text.match(LIKE)); hops++) {
        const found = s.rows.find(x => x.n === +m[1] && x !== r) ?? sections.slice(0, k).reverse().flatMap(x => x.rows).find(x => x.n === +m[1]);
        if (!found) break;
        r.text = found.text;
      }
    }
  });
  const width = Math.max(1, ...sections.flatMap(s => [s.repeat, s.end ?? [], s.cast ?? [], ...s.rows.map(r => r.end ?? [])]).map(v => v.length));
  const sizes = width === 1 ? [] : Array.from({ length: width }, (_, i) => sizeNames.length === width ? sizeNames[i] : `Taille ${i + 1}`);
  // Ce qui suit la dernière étape sert de conclusion ; les textes intermédiaires sont déjà dans les remarques.
  const tail = outro.filter(t => pending.includes(t));
  glossary = glossary.filter(g => g.term.length > 1 && !g.text.toLowerCase().startsWith(g.term.toLowerCase()));
  return { sizes, sections, glossary, outro: tail.join(' ').slice(0, 600) };
}

// Garde une seule taille : tous les nombres deviennent simples.
export function chooseSize(parsed, index = 0) {
  const pick = v => v ? v[Math.min(index, v.length - 1)] : null;
  const inText = t => parsed.sizes.length < 2 ? t : t.replace(new RegExp(VAL, 'g'), m => { const v = nums(m); return v.length === parsed.sizes.length ? v[index] : m; });
  return {
    size: parsed.sizes[index] ?? '',
    glossary: parsed.glossary, outro: inText(parsed.outro),
    sections: parsed.sections.map(s => ({ title: s.title, note: inText(s.note), from: s.rows[0]?.n ?? 1, repeat: pick(s.repeat), cast: pick(s.cast), end: pick(s.end), unsure: s.unsure,
      rows: s.rows.map(r => ({ side: r.side, text: inText(r.text), end: pick(r.end) })) })),
  };
}

// ---------- Calcul des mailles ----------
const SHAPES = [
  [-2, /(?:(\d+)\s*)?(?:\bSjD\b|surjets? doubles?|\bk3tog\b|\b3\s*m(?:ailles)?\s*(?:end\s*|env\s*)?ens(?:emble)?\b)/gi],
  [-1, /(?:(\d+)\s*)?(?:\bSjS\b|surjets? simples?|\bSSK\b|\b[kp]2tog\b|\bdim(?:inuez|inutions?|inuer)?\b)|()\b2\s*m(?:ailles)?\s*(?:end\s*|env\s*)?ens(?:emble)?\b/gi],
  [1, /(?:(\d+)\s*)?(?:\bA1[DGLR]?\b|\baug(?:mentez|mentations?|menter)?\b|\bjet[ée]s?(?![\wà-ÿ])|\bM1[LR]?\b|\bkfb\b|\byo\b)/gi],
];
// Mailles gagnées ou perdues dans un rang ; null quand le texte ne permet pas d'en être sûr.
export function change(text) {
  if (/rabatt|bind off|cast off|en attente|diagramme|grille|\bchart|(?:comme|as)\s+(?:au\s+|le\s+)?rang/i.test(text)) return null;
  let sum = 0, found = false;
  for (const [by, re] of SHAPES) for (const m of text.matchAll(re)) { found = true; sum += by * (+m[1] || 1); }
  return found && /\*|répét|repeat|chaque|\bfois\b|times|\bou\b/i.test(text) ? null : sum;
}

// Parcours complet : un élément par rang à tricoter.
export function plan(guide) {
  const steps = [], checks = [];
  let st = null;
  guide.sections.forEach((s, k) => {
    if (s.cast !== null) st = s.cast;
    const start = st, first = steps.length;
    const firstRep = []; // un total écrit dans un rang vaut pour le premier passage, puis on garde l'écart
    let exact = st !== null;
    for (let rep = 1; rep <= s.repeat; rep++) s.rows.forEach((r, i) => {
      const before = st, by = change(r.text) ?? firstRep[i] ?? null;
      if (r.end !== null && rep === 1) { st = r.end; if (before !== null) firstRep[i] = st - before; }
      else st = st === null || by === null ? null : st + by;
      if (st !== null && st < 0) st = null;
      if (st === null) exact = false;
      steps.push({ section: k, rep, i, row: r, before, after: st });
    });
    const computed = st;
    if (s.end !== null) {
      if (exact && computed !== s.end) for (const x of steps.slice(first)) { if (x !== steps[first]) x.before = null; if (x !== steps.at(-1)) x.after = null; }
      st = s.end;
      if (steps.length > first) steps.at(-1).after = s.end;
    }
    const status = s.end === null ? (exact ? 'computed' : 'unknown') : !exact ? 'partial' : computed === s.end ? 'ok' : 'mismatch';
    checks.push({ status, start, end: st, computed, rows: steps.length - first });
  });
  return { steps, checks };
}

export function termsIn(text, glossary) {
  const found = [];
  let rest = text;
  for (const g of [...glossary].sort((a, b) => b.term.length - a.term.length)) {
    const re = new RegExp(`(?<![\\wà-ÿ])${g.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\wà-ÿ])`, 'g');
    if (re.test(rest)) { found.push(g); rest = rest.replace(re, ' '); }
  }
  return found;
}

// ---------- Édition : une ligne de texte par rang ----------
export const rowsToText = rows => rows.map(r => `${r.side ? `(${r.side}) ` : ''}${r.text}${r.end !== null ? ` = ${r.end} m` : ''}`).join('\n');
export const textToRows = text => text.split('\n').map(flatText).filter(Boolean).map(line => {
  let side = '', end = null, m;
  if ((m = line.match(/^\((endroit|envers)\)\s*/i))) { side = m[1].toLowerCase(); line = line.slice(m[0].length); }
  if ((m = line.match(/\s*=\s*(\d+)\s*m(?:ailles?)?\.?$/i))) { end = +m[1]; line = line.slice(0, m.index); }
  return { side, text: line, end };
});
