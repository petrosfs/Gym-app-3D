// Ανάλυση τεχνικής από βίντεο ή ζωντανή κάμερα.
// Το μοντέλο στάσης (MediaPipe Pose Landmarker, Apache 2.0) τρέχει τοπικά στη συσκευή· το βίντεο δεν ανεβαίνει πουθενά.
// Οι έλεγχοι είναι κανόνες πάνω σε γωνίες αρθρώσεων (2D, από μία κάμερα), όχι ιατρική αξιολόγηση.

const VENDOR = new URL('vendor/mediapipe/', import.meta.url).href;

// ---------- Ομάδες ασκήσεων και κανόνες ----------
// sig: η γωνία που μετράει τις επαναλήψεις. rest: 'high' = η επανάληψη ξεκινά τεντωμένη (π.χ. καθιστό), 'low' = ξεκινά λυγισμένη (π.χ. πιέσεις ώμων).
export const GROUPS = {
  squat: { ids: ['squat', 'goblet', 'sumosq'], sig: 'knee', rest: 'high', lo: 135, hi: 150,
    setup: 'Στήσε το κινητό στο πλάι, στο ύψος της μέσης, 2–3 μέτρα μακριά, ώστε να φαίνεσαι ολόκληρη/ος, από το κεφάλι ως τα πόδια.' },
  hinge: { ids: ['deadlift', 'rdl', 'goodmorning'], sig: 'trunk', lo: 145, hi: 160,
    setup: 'Στήσε το κινητό στο πλάι, στο ύψος της μέσης, ώστε να φαίνονται ολόκληρο το σώμα και η μπάρα.' },
  ohp: { ids: ['ohp', 'mpress', 'arnold'], sig: 'elbow', rest: 'low', lo: 110, hi: 135,
    setup: 'Στήσε το κινητό ακριβώς μπροστά σου, ώστε να φαίνονται τα χέρια τεντωμένα πάνω και η λεκάνη. Από το πλάι οι δίσκοι κρύβουν τα χέρια.' },
  bench: { ids: ['bench', 'dbbench', 'incline', 'cgbench'], sig: 'elbow', rest: 'high', lo: 110, hi: 135,
    setup: 'Στήσε το κινητό διαγώνια από την πλευρά των ποδιών, στο ύψος του πάγκου, ώστε να φαίνεται ολόκληρο το ένα χέρι. Ακριβώς από το πλάι οι δίσκοι κρύβουν το χέρι.' },
  pushup: { ids: ['pushup'], sig: 'elbow', rest: 'high', lo: 110, hi: 130,
    setup: 'Στήσε το κινητό στο πλάι, χαμηλά (στο ύψος του πατώματος ή λίγο πιο πάνω), να φαίνεσαι από το κεφάλι ως τα πόδια.' },
  pull: { ids: ['pullup', 'chinup'], sig: 'elbow', rest: 'high', lo: 95, hi: 140,
    setup: 'Στήσε το κινητό μπροστά ή στο πλάι, ώστε να φαίνονται η μπάρα, το κεφάλι και τα χέρια τεντωμένα.' }
};
export const groupOf = id => Object.keys(GROUPS).find(k => GROUPS[k].ids.includes(id)) || null;

// Δείκτες MediaPipe Pose (33 σημεία)
const I = { nose: 0, sh: [11, 12], el: [13, 14], wr: [15, 16], hip: [23, 24], kn: [25, 26], an: [27, 28], heel: [29, 30], toe: [31, 32] };
const KEY = ['sh', 'el', 'wr', 'hip', 'kn', 'an'], ARM = ['sh', 'el', 'wr'];
// Ποια σημεία πρέπει να φαίνονται ανά ομάδα
const NEED = { squat: ['sh', 'hip', 'kn', 'an'], hinge: ['sh', 'hip', 'kn', 'an'], ohp: [...ARM, 'hip'], bench: ARM, pushup: [...ARM, 'hip', 'an'], pull: ARM };
const visOf = (P, s, keys) => keys.reduce((a, k) => a + P[I[k][s]].v, 0) / keys.length;

const deg = r => r * 180 / Math.PI;
function ang(a, b, c) { // γωνία στο b
  const v1x = a.x - b.x, v1y = a.y - b.y, v2x = c.x - b.x, v2y = c.y - b.y;
  const d = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y) || 1;
  return deg(Math.acos(Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / d))));
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Από τα σημεία του μοντέλου (κανονικοποιημένα 0–1) σε pixels, για σωστές γωνίες όταν η εικόνα δεν είναι τετράγωνη.
function toPx(lm, W, H) { return lm.map(p => ({ x: p.x * W, y: p.y * H, v: p.visibility ?? 1 })); }

// ---------- Μετρήσεις ενός καρέ ----------
export function measure(P, sideHint, keys = KEY, dirHint) {
  const vL = visOf(P, 0, keys), vR = visOf(P, 1, keys);
  const s = sideHint != null ? sideHint : (vL >= vR ? 0 : 1);
  const g = k => P[I[k][s]];
  const sh = g('sh'), el = g('el'), wr = g('wr'), hip = g('hip'), kn = g('kn'), an = g('an'), heel = g('heel'), toe = g('toe');
  // Κατεύθυνση που κοιτάει το άτομο (+1 δεξιά στην εικόνα, -1 αριστερά): από τα δάχτυλα σε σχέση με τη φτέρνα, αλλιώς από τη μύτη.
  let dir = Math.sign(toe.x - heel.x);
  if (!dir || toe.v < .4 || heel.v < .4) dir = Math.sign(P[I.nose].x - sh.x) || 1;
  const seen = dir; if (dirHint) dir = dirHint;
  const torso = dist(sh, hip) || 1;
  const fwd = (sh.x - hip.x) * dir, up = hip.y - sh.y;
  const wrM = { x: (P[15].x + P[16].x) / 2, y: (P[15].y + P[16].y) / 2 };
  const mid = { x: (heel.x + toe.x) / 2, y: (heel.y + toe.y) / 2 };
  return {
    side: s, vis: s ? vR : vL, seen, torso,
    thigh: dist(hip, kn), shin: dist(kn, an), knOK: true,
    elbowL: ang(P[11], P[13], P[15]), elbowR: ang(P[12], P[14], P[16]),
    tilt: Math.abs((P[11].y - P[15].y) - (P[12].y - P[16].y)) / torso, // διαφορά ύψους των δύο χεριών ως προς τους ώμους
    hipY: hip.y,
    knee: ang(hip, kn, an), hip: ang(sh, hip, kn), elbow: ang(sh, el, wr), body: ang(sh, hip, an),
    lean: deg(Math.atan2(fwd, up)), trunk: 180 - Math.abs(deg(Math.atan2(fwd, up))),                     // + = κορμός μπροστά, − = πίσω
    wrOverMid: Math.abs(wr.x - mid.x) / torso,          // μπάρα/καρπός σε σχέση με το μέσο του πέλματος
    chin: (P[I.nose].y - wrM.y) / torso,                // < 0 = η μύτη πάνω από τους καρπούς
    hipX: hip.x,
    pts: { other: { sh: P[I.sh[1 - s]], el: P[I.el[1 - s]], wr: P[I.wr[1 - s]] }, sh, el, wr, hip, kn, an, heel, toe, nose: P[I.nose], mid }
  };
}

// ---------- Έλεγχοι ανά επανάληψη ----------
// Κάθε έλεγχος: [όνομα, τιμή, ok(τιμή) → 1 / 0.5 / 0, μονάδα, μήνυμα όταν δεν περνάει]
const band = (v, good, bad) => good > bad ? (v >= good ? 1 : v >= bad ? .5 : 0) : (v <= good ? 1 : v <= bad ? .5 : 0);
const r0 = v => Math.round(v);
function checks(gk, id, R) {
  // F: η κίνηση μαζί με την αρχική θέση ακριβώς πριν και μετά, ώστε να μετριούνται και τα άκρα της τροχιάς
  const F = [...R.pre, ...R.frames, ...R.after], sg = GROUPS[gk].sig;
  // Διάμεσος 5 καρέ: ένα στιγμιαίο λάθος του μοντέλου δεν πρέπει να αλλάζει το ελάχιστο ή το μέγιστο
  const ser = (k, G = F) => G.map((_, i) => { const w = G.slice(Math.max(0, i - 2), i + 3).map(f => f[k]).sort((x, y) => x - y); return w[w.length >> 1]; });
  const min = (k, G) => Math.min(...ser(k, G)), max = (k, G) => Math.max(...ser(k, G));
  const S = ser(sg), lo = Math.min(...S), hi = Math.max(...S), bot = F.filter((_, i) => S[i] <= lo + (hi - lo) * .25), up = F.filter((_, i) => S[i] >= hi - (hi - lo) * .1);
  const med = (k, G) => { const w = G.map(f => f[k]).sort((x, y) => x - y); return w[w.length >> 1]; };
  // Το γόνατο μετριέται μόνο όπου δεν το κρύβουν οι δίσκοι (το μήκος μηρού και κνήμης μένει λογικό)
  const kn = F.filter(f => f.knOK), knSeen = bot.filter(f => f.knOK).length >= bot.length * .5;
  const T = med('torso', F), C = [];
  // Χρόνος καθόδου χωρίς τις παύσεις: από το 90% ως το 10% της τροχιάς. Αυτό είναι περίπου το 60% της πλήρους καθόδου, γι' αυτό διαιρείται με 0,6.
  const rg = hi - lo, hiN = i => S[i] >= hi - rg * .1, loN = i => S[i] <= lo + rg * .1, ix = [...S.keys()];
  const [A, B] = gk === 'pull' ? [loN, hiN] : [hiN, loN]; // στις έλξεις η κάθοδος είναι το τέντωμα του αγκώνα
  const mid = gk === 'pull' ? S.indexOf(lo) : R.low ? S.indexOf(hi) : 0;
  let ecc = 0; const e1 = ix.find(i => i > mid && B(i) && ix.some(j => j < i && j >= mid && A(j)));
  if (e1) { const e0 = ix.filter(j => j < e1 && j >= mid && A(j)).pop(); ecc = (F[e1].t - F[e0].t) / .6; }
  const add = (name, val, score, unit, msg) => C.push({ name, val, score, unit, msg });
  const NA = 'δεν φαίνεται';
  if (gk === 'squat') {
    if (knSeen) add('Βάθος (γωνία γονάτου)', r0(min('knee', kn)), band(min('knee', kn), 100, 115), '°', 'Κατέβα πιο χαμηλά: ο μηρός περίπου παράλληλα με το πάτωμα.');
    else add('Βάθος (γωνία γονάτου)', NA, null);
    const L = id === 'goblet' ? 40 : 50, l = med('lean', bot);
    add('Κλίση κορμού στο κάτω σημείο', r0(l), band(l, L, L + 12), '°', 'Κράτα το στήθος πιο ψηλά· ο κορμός γέρνει πολύ μπροστά.');
    add('Τέντωμα στο πάνω σημείο', r0(hi), band(hi, 160, 150), '°', 'Τέντωσε τελείως γόνατα και ισχία στο πάνω σημείο.');
    add('Χρόνος καθόδου', +ecc.toFixed(1), ecc ? band(ecc, .9, .6) : null, '″', 'Κατέβαινε πιο αργά, ελεγχόμενα.');
  } else if (gk === 'hinge') {
    const hl = max('hip', up.filter(f => f.knOK).length ? up.filter(f => f.knOK) : up), l = med('lean', up), d = 180 - lo;
    add('Κλείδωμα ισχίων πάνω', r0(hl), band(hl, 165, 155), '°', 'Κλείδωσε πλήρως τα ισχία στο πάνω σημείο (σφίξε γλουτούς).');
    add('Κλίση πίσω στο πάνω σημείο', r0(Math.max(0, -l)), band(-l, 10, 18), '°', 'Μη γέρνεις πίσω στο πάνω σημείο· σταμάτα σε όρθια θέση.');
    if (id !== 'goodmorning') { const w = med('wrOverMid', bot); add('Βάρος κοντά στα πόδια (κάτω)', +w.toFixed(1), band(w, .45, .65), '× κορμού', 'Κράτα το βάρος κοντά στα πόδια, πάνω από το μέσο του πέλματος.'); }
    if (id !== 'deadlift') {
      if (knSeen) { const k = med('knee', bot.filter(f => f.knOK)); add('Γόνατα ελαφρά λυγισμένα', r0(k), band(k, 135, 120), '°', 'Μη λυγίζεις πολύ τα γόνατα· η κίνηση γίνεται από τα ισχία.'); }
      else add('Γόνατα ελαφρά λυγισμένα', NA, null);
      add('Κλίση κορμού στο κάτω σημείο', r0(d), band(d, 55, 45), '°', 'Σπρώξε τα ισχία πιο πίσω για να κατέβει ο κορμός.');
    }
    add('Χρόνος καθόδου', +ecc.toFixed(1), ecc ? band(ecc, .9, .6) : null, '″', 'Κατέβαζε το βάρος ελεγχόμενα, όχι με πτώση.');
  } else if (gk === 'ohp') {
    const lk = Math.min(max('elbowL', up), max('elbowR', up)), t = med('tilt', up), hm = (max('hipY') - min('hipY')) / T;
    add('Τέντωμα χεριών πάνω', r0(lk), band(lk, 160, 150), '°', 'Τέντωσε τελείως και τα δύο χέρια στο πάνω σημείο.');
    add('Εύρος κίνησης κάτω', r0(lo), band(lo, 95, 110), '°', 'Κατέβαζε ως το ύψος του πηγουνιού ή των ώμων.');
    add('Συμμετρία χεριών', +t.toFixed(2), band(t, .12, .2), '× κορμού', 'Το ένα χέρι ανεβαίνει ψηλότερα· πίεζε ίσα και με τα δύο.');
    add('Χωρίς ώθηση ποδιών', +hm.toFixed(2), band(hm, .1, .18), '× κορμού', 'Η λεκάνη κατεβαίνει και σπρώχνει· η ώθηση έρχεται μόνο από τους ώμους.');
    add('Χρόνος καθόδου', +ecc.toFixed(1), ecc ? band(ecc, .9, .6) : null, '″', 'Κατέβαζε πιο αργά, ελεγχόμενα.');
  } else if (gk === 'bench') {
    add('Εύρος κίνησης κάτω', r0(lo), band(lo, 95, 110), '°', 'Κατέβαζε ως το στήθος.');
    add('Τέντωμα πάνω', r0(hi), band(hi, 155, 145), '°', 'Τέντωσε τα χέρια στο πάνω σημείο.');
    add('Χρόνος καθόδου', +ecc.toFixed(1), ecc ? band(ecc, .9, .6) : null, '″', 'Κατέβαζε πιο αργά, ελεγχόμενα.');
  } else if (gk === 'pushup') {
    add('Εύρος κίνησης κάτω', r0(min('elbow')), band(min('elbow'), 100, 115), '°', 'Κατέβα ως κοντά στο πάτωμα.');
    add('Τέντωμα πάνω', r0(hi), band(hi, 155, 145), '°', 'Τέντωσε τα χέρια στο πάνω σημείο.');
    add('Ευθεία σώματος', r0(min('body')), band(min('body'), 160, 150), '°', 'Κράτα το σώμα ευθεία: χωρίς να πέφτει ή να σηκώνεται η λεκάνη.');
    add('Χρόνος καθόδου', +ecc.toFixed(1), ecc ? band(ecc, .9, .6) : null, '″', 'Κατέβαινε πιο αργά, ελεγχόμενα.');
  } else if (gk === 'pull') {
    const c = min('chin'); // η μύτη σε σχέση με τους καρπούς· το πηγούνι είναι περίπου 0,12 κορμού πιο κάτω
    add('Πηγούνι πάνω από τη μπάρα', c <= -.12 ? 'ναι' : c <= 0 ? 'οριακά' : 'όχι', c <= -.12 ? 1 : c <= 0 ? .5 : 0, '', 'Ανέβα ώσπου το πηγούνι να περάσει τη μπάρα.');
    add('Πλήρες τέντωμα κάτω', r0(hi), band(hi, 155, 145), '°', 'Κατέβα ως το πλήρες τέντωμα των χεριών.');
    const sw = (max('hipX') - min('hipX')) / T;
    add('Χωρίς αιώρηση', +sw.toFixed(2), band(sw, .35, .55), '× κορμού', 'Χωρίς αιώρηση (kipping): σφίξε κοιλιακούς και γλουτούς.');
    add('Χρόνος καθόδου', +ecc.toFixed(1), ecc ? band(ecc, .9, .6) : null, '″', 'Κατέβαινε πιο αργά, ελεγχόμενα.');
  }
  return C;
}
export const repScore = C => { const k = C.filter(c => c.score != null); return Math.round(100 * k.reduce((a, c) => a + c.score, 0) / (k.length || 1)); };
const worst = C => C.filter(c => c.score != null && c.score < 1).sort((a, b) => a.score - b.score)[0];

// ---------- Ανιχνευτής επαναλήψεων ----------
export function createAnalyzer(id) {
  const gk = groupOf(id), G = GROUPS[gk];
  // Για το deadlift η επανάληψη ξεκινά από το πάτωμα· για RDL/good morning από όρθια θέση.
  const rest = G.rest || (id === 'deadlift' ? 'low' : 'high');
  const keys = NEED[gk], A = { id, gk, rest, reps: [], state: 'idle', cur: null, sv: [0, 0], ema: null, lowVis: 0, pre: [], dir: 0, len: { thigh: [], shin: [] } };
  const inRest = v => rest === 'high' ? v > G.hi : v < G.lo;
  const inWork = v => rest === 'high' ? v < G.lo : v > G.hi;
  const score = R => { R.checks = checks(gk, id, R); R.score = repScore(R.checks); };
  A.view = (lm, W, H) => measure(toPx(lm, W, H), A.sv[0] >= A.sv[1] ? 0 : 1, keys, Math.sign(A.dir));
  A.push = (lm, t, W, H) => {
    const P = toPx(lm, W, H);
    // Σταθερή πλευρά για όλο το σετ: αυτή που φαίνεται καλύτερα κατά μέσο όρο
    [0, 1].forEach(s => { A.sv[s] = A.sv[s] * .95 + visOf(P, s, keys) * .05; });
    const side = A.sv[0] >= A.sv[1] ? 0 : 1;
    A.dir = A.dir * .95 + measure(P, side, keys).seen * .05; // σταθερή κατεύθυνση, χωρίς να αλλάζει πρόσημο από στιγμιαίο λάθος
    const m = measure(P, side, keys, Math.sign(A.dir));
    m.t = t; if (gk === 'ohp') m.elbow = (m.elbowL + m.elbowR) / 2;
    if (m.vis < .5) { A.lowVis++; return m; } else A.lowVis = 0;
    if (A.ema && t - A.ema.t < .5) ['knee', 'hip', 'elbow', 'elbowL', 'elbowR', 'body', 'lean', 'trunk'].forEach(k => { m[k] = A.ema[k] * .45 + m[k] * .55; });
    A.ema = m;
    // Τα μήκη των οστών δεν αλλάζουν σε πλάγια λήψη: αν ο μηρός ή η κνήμη «μίκρυνε» πολύ, το γόνατο είναι κρυμμένο
    for (const k of ['thigh', 'shin']) { const L = A.len[k]; L.push(m[k]); if (L.length > 240) L.shift(); if (L.length > 10) { const r = m[k] / [...L].sort((a, b) => a - b)[Math.floor(L.length * .7)]; if (r < .72 || r > 1.35) m.knOK = false; } }
    const v = m[G.sig];
    if (A.state === 'idle') { if (inRest(v)) A.state = 'rest'; else return m; }
    if (A.state === 'rest') {
      if (inRest(v)) {
        A.pre.push(m); while (A.pre.length && t - A.pre[0].t > .8) A.pre.shift();
        const pr = A.reps[A.reps.length - 1];
        if (pr && t - pr.t1 < .8) { pr.after.push(m); score(pr); }
        return m;
      }
      A.cur = { t0: t, pre: A.pre, frames: [m], work: false }; A.pre = []; A.state = 'move'; return m;
    }
    const c = A.cur; c.frames.push(m);
    if (inWork(v)) c.work = true;
    if (inRest(v)) {
      if (c.work && t - c.t0 >= .4) {
        const R = { n: A.reps.length + 1, t0: c.t0, t1: t, pre: c.pre, frames: c.frames, after: [m], low: rest === 'low' };
        score(R); A.reps.push(R); A.onRep && A.onRep(R);
      }
      A.cur = null; A.pre = [m]; A.state = 'rest';
    } else if (t - c.t0 > 20) { A.cur = null; A.state = 'idle'; } // πολύ μεγάλη κίνηση: όχι επανάληψη
    return m;
  };
  return A;
}

// ---------- Διεπαφή ----------
let TQ = null;
const css = `
#tq{position:fixed;inset:0;z-index:40;background:#0d0d12;color:#f1f0f5;overflow:auto;font:14px var(--text);padding:env(safe-area-inset-top,0) 0 env(safe-area-inset-bottom,0)}
#tq .bar{position:sticky;top:0;z-index:2;display:flex;gap:8px;align-items:center;padding:10px 12px;background:#0d0d12ee;border-bottom:1px solid #26252f}
#tq .bar b{flex:1;font:700 17px var(--display);letter-spacing:.2px}
#tq .tb{font:600 13px var(--text);padding:8px 12px;border-radius:10px;border:1px solid #34323f;background:#1b1a23;color:#f1f0f5;cursor:pointer}
#tq .tb.on{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}
#tq .body{max-width:980px;margin:0 auto;padding:12px;display:grid;gap:12px}
@media (min-width:820px){#tq .body{grid-template-columns:minmax(0,1.25fr) minmax(300px,1fr);align-items:start}}
#tq [hidden]{display:none!important}
#tq p{margin:0}
#tq .tb:focus-visible,#tq .rp:focus-visible,#tq label.tb:focus-within{outline:2px solid #fff;outline-offset:2px}
#tq video{max-height:72vh;object-fit:contain}
#tq .stage{position:relative;background:#000;border-radius:14px;overflow:hidden;min-height:200px;display:grid;place-items:center}
#tq video,#tq canvas{width:100%;height:auto;display:block;object-fit:contain}
#tq canvas{position:absolute;inset:0;height:100%;pointer-events:none}
#tq .msg{position:absolute;left:10px;right:10px;top:10px;margin:0;background:#000c;border-radius:10px;padding:8px 10px;font-size:13px}
#tq .pan{background:#16151d;border:1px solid #26252f;border-radius:14px;padding:12px;display:grid;gap:10px}
#tq .big{display:flex;align-items:baseline;gap:10px}
#tq .big .sc{font:800 44px var(--display);line-height:1}
#tq .mut{color:#a7a4b5;font-size:12.5px}
#tq .reps{display:flex;gap:6px;flex-wrap:wrap}
#tq .rp{min-width:58px;text-align:left;padding:6px 8px;border-radius:9px;border:1px solid #34323f;background:#1b1a23;color:#f1f0f5;cursor:pointer;font:600 12px var(--text)}
#tq .rp b{display:block;font:800 20px var(--display)}
#tq .rp.sel{border-color:var(--accent2)}
#tq table{width:100%;border-collapse:collapse;font-size:13px}
#tq td{padding:5px 0;border-bottom:1px solid #25242e;vertical-align:top}
#tq td.v{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
#tq .ok{color:#56d39a}#tq .mid{color:#f2c14e}#tq .bad{color:#ff6b7d}
#tq .tip{background:#f2c14e;color:#1a1400;border-radius:9px;padding:8px 10px;font-weight:600}
#tq .live{display:grid;grid-template-columns:1fr auto;gap:2px 10px;font-size:13px}
#tq .live span:nth-child(even){text-align:right;font-variant-numeric:tabular-nums;font-weight:700}
#tq label.tb input{position:absolute;opacity:0;width:1px;height:1px}
`;
const el = (h) => { const d = document.createElement('div'); d.innerHTML = h.trim(); return d.firstChild; };
const SIGN = { knee: 'Γόνατο', hip: 'Ισχίο', elbow: 'Αγκώνας', body: 'Ευθεία σώματος', lean: 'Κλίση κορμού', elbowL: 'Αριστερός αγκώνας', elbowR: 'Δεξιός αγκώνας' };

export function open(id, name, onClose) {
  if (!groupOf(id)) return;
  if (!document.getElementById('tq-css')) { const s = document.createElement('style'); s.id = 'tq-css'; s.textContent = css; document.head.appendChild(s); }
  close();
  const G = GROUPS[groupOf(id)];
  const root = el(`<div id="tq" role="dialog" aria-modal="true" aria-label="Ανάλυση τεχνικής: ${name}">
   <div class="bar"><b>Ανάλυση τεχνικής · ${name}</b><button class="tb" data-q="close" aria-label="Κλείσιμο">✕</button></div>
   <div class="body">
    <div style="display:grid;gap:10px">
     <div style="display:flex;gap:8px;flex-wrap:wrap">
      <label class="tb">Βίντεο από τη συσκευή<input type="file" accept="video/*" data-q="file"></label>
      <button class="tb" data-q="cam">Ζωντανά με κάμερα</button>
      <button class="tb" data-q="flip" hidden>Αλλαγή κάμερας</button>
      <button class="tb" data-q="voice" aria-pressed="false">Φωνή: όχι</button>
     </div>
     <div class="stage"><video playsinline muted></video><canvas></canvas><p class="msg" data-q="msg">${G.setup}</p></div>
     <p class="mut">Η ανάλυση γίνεται μόνο σε αυτή τη συσκευή· το βίντεο δεν αποθηκεύεται ούτε ανεβαίνει. Οι μετρήσεις είναι εκτίμηση από μία κάμερα (2D): η καμπύλη της πλάτης δεν μετριέται, και ό,τι κρύβεται πίσω από δίσκους ή όργανα μπορεί να βγει λάθος.</p>
    </div>
    <div class="pan" data-q="pan">
     <div class="big"><span class="sc" data-q="score">—</span><span class="mut" data-q="sub">Βαθμός τελευταίας επανάληψης (0–100)</span></div>
     <div><span class="mut">Επαναλήψεις</span><div class="reps" data-q="reps"></div></div>
     <div><span class="mut">Τώρα</span><div class="live" data-q="live"></div></div>
     <div data-q="det"></div>
    </div>
   </div></div>`);
  document.body.appendChild(root);
  const q = k => root.querySelector(`[data-q="${k}"]`);
  const video = root.querySelector('video'), cv = root.querySelector('canvas'), cx = cv.getContext('2d');
  // mode: 'an' = ανάλυση, 'rev' = επανάληψη προβολής μετά την ανάλυση (δεν αλλάζει τους βαθμούς)
  const T = TQ = { root, video, onClose, stream: null, raf: 0, facing: 'environment', voice: false, sel: null, A: createAnalyzer(id), lm: null, ts: 0, src: null, mode: 'an', stopAt: null, job: 0 };
  const dead = () => TQ !== T;
  const msg = t => { q('msg').textContent = t; q('msg').hidden = !t; };

  root.addEventListener('click', e => {
    const b = e.target.closest('[data-q]'); if (!b) return;
    const k = b.dataset.q;
    if (k === 'close') close();
    else if (k === 'cam') T.src === 'cam' ? endCam() : startCam();
    else if (k === 'flip') { T.facing = T.facing === 'environment' ? 'user' : 'environment'; startCam(); }
    else if (k === 'voice') { T.voice = !T.voice; b.textContent = 'Φωνή: ' + (T.voice ? 'ναι' : 'όχι'); b.setAttribute('aria-pressed', T.voice); b.classList.toggle('on', T.voice); }
    else if (k === 'rep') {
      T.sel = +b.dataset.n; paint();
      const r = T.A.reps[T.sel - 1];
      if (T.src === 'file' && T.mode === 'rev' && r) { T.stopAt = r.t1 + .3; video.currentTime = Math.max(0, r.t0 - .3); video.play().catch(() => { }); }
    }
  });
  q('file').addEventListener('change', e => { const f = e.target.files[0]; if (f) startFile(f); e.target.value = ''; });
  T.onKey = e => { if (e.key === 'Escape') { e.stopImmediatePropagation(); close(); } };
  window.addEventListener('keydown', T.onKey, true);
  root.addEventListener('keydown', e => e.stopPropagation());

  async function ensureModel() {
    if (T.lm) return;
    msg('Φόρτωση μοντέλου στάσης (περίπου 20 MB, μόνο την πρώτη φορά)…');
    const { FilesetResolver, PoseLandmarker } = await import(VENDOR + 'vision_bundle.mjs');
    const fs = await FilesetResolver.forVisionTasks(VENDOR + 'wasm');
    const opt = d => ({ baseOptions: { modelAssetPath: VENDOR + 'pose_landmarker_lite.task', delegate: d }, runningMode: 'VIDEO', numPoses: 1,
      minPoseDetectionConfidence: .5, minPosePresenceConfidence: .5, minTrackingConfidence: .5 });
    let lm; try { lm = await PoseLandmarker.createFromOptions(fs, opt('GPU')); }
    catch (e) { lm = await PoseLandmarker.createFromOptions(fs, opt('CPU')); }
    if (dead() || T.lm) lm.close(); else T.lm = lm;
  }
  function reset() {
    T.A = createAnalyzer(id); T.sel = null; T.mode = 'an'; T.stopAt = null; T.cost = 0; lastMT = -1;
    T.A.onRep = R => { T.sel = null; if (T.src === 'cam') setTimeout(() => { if (!dead()) say(R); }, 500); };
    cx.clearRect(0, 0, cv.width, cv.height); q('live').innerHTML = ''; paint();
  }
  function stopSrc() {
    cancelAnimationFrame(T.raf); T.raf = 0; T.src = null;
    if (T.stream) { T.stream.getTracks().forEach(t => t.stop()); T.stream = null; }
    if (T.wake) { T.wake.release().catch(() => { }); T.wake = null; }
    video.onended = video.onerror = null; video.pause(); video.srcObject = null; video.removeAttribute('src'); video.load(); video.controls = false; video.playbackRate = 1;
    if (T.url) { URL.revokeObjectURL(T.url); T.url = null; }
    q('flip').hidden = true; q('cam').textContent = 'Ζωντανά με κάμερα'; q('cam').classList.remove('on');
  }
  T.stopSrc = stopSrc;
  // Κάθε νέα πηγή ακυρώνει όποια φόρτωση ήταν σε εξέλιξη
  async function prep() {
    stopSrc(); reset(); const j = ++T.job;
    try { await ensureModel(); } catch (e) { if (!dead()) msg('Δεν φόρτωσε το μοντέλο στάσης. Έλεγξε τη σύνδεση και δοκίμασε ξανά.'); return false; }
    return !dead() && j === T.job && j;
  }
  async function startFile(f) {
    const j = await prep(); if (!j) return;
    T.src = 'file'; T.url = URL.createObjectURL(f); msg('Ετοιμασία…');
    video.onended = () => { if (T.mode === 'an') finish(); };
    video.onerror = () => msg('Ο browser δεν μπορεί να ανοίξει αυτό το βίντεο. Δοκίμασε MP4 (H.264).');
    // Πρώτα «ζέσταμα» του μοντέλου στο πρώτο καρέ, αλλιώς το βίντεο προχωράει και χάνεται η πρώτη επανάληψη
    await new Promise(r => { video.onloadeddata = r; video.src = T.url; video.load(); setTimeout(r, 4000); });
    if (dead() || j !== T.job) return;
    if (video.error) return;
    try { for (let i = 0; i < 3; i++) { const c0 = performance.now(); T.lm.detectForVideo(video, T.ts += 33); T.cost = performance.now() - c0; } } catch (e) { }
    msg(''); setRate(); loop();
    await video.play().catch(() => { if (!dead() && !video.error) { video.controls = true; msg('Πάτα αναπαραγωγή για να ξεκινήσει η ανάλυση.'); } });
  }
  async function startCam() {
    if (!navigator.mediaDevices?.getUserMedia) return msg('Η κάμερα δεν είναι διαθέσιμη σε αυτόν τον browser.');
    const j = await prep(); if (!j) return;
    let st; try { st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: T.facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }); }
    catch (e) { if (!dead()) msg('Δεν δόθηκε πρόσβαση στην κάμερα. Επίτρεψέ την από τις ρυθμίσεις του browser.'); return; }
    if (dead() || j !== T.job) return st.getTracks().forEach(t => t.stop());
    T.stream = st; T.src = 'cam'; video.srcObject = st; q('flip').hidden = false; q('cam').textContent = 'Τέλος σετ'; q('cam').classList.add('on');
    navigator.wakeLock?.request('screen').then(w => { if (dead() || T.src !== 'cam') w.release(); else T.wake = w; }).catch(() => { });
    msg(G.setup + ' Ξεκίνα όταν δεις τον σκελετό πάνω σου.');
    setTimeout(() => { if (!dead() && T.src === 'cam' && q('msg').textContent.startsWith(G.setup)) msg(''); }, 8000);
    loop(); await video.play().catch(() => { });
  }
  function endCam() { stopSrc(); cx.clearRect(0, 0, cv.width, cv.height); q('live').innerHTML = ''; paint(true); msg(T.A.reps.length ? '' : 'Δεν μετρήθηκε καμία επανάληψη. ' + G.setup); }
  // Αργή συσκευή: το βίντεο παίζει πιο αργά, ώστε να αναλύονται περίπου 15 καρέ ανά δευτερόλεπτο βίντεο
  function setRate() { const r = Math.max(.1, Math.min(1, Math.round(500 / (T.cost + 15)) / 10)); if (Math.abs(r - video.playbackRate) > .05) video.playbackRate = r; }
  let lastMT = -1;
  function loop() {
    T.raf = requestAnimationFrame(loop);
    if (!video.videoWidth || video.readyState < 2) return;
    const mt = T.src === 'cam' ? performance.now() / 1000 : video.currentTime;
    if (mt === lastMT) return;
    if (T.stopAt != null && mt >= T.stopAt) { video.pause(); T.stopAt = null; }
    const W = video.videoWidth, H = video.videoHeight;
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    // Ο tracker θέλει χρόνους που αυξάνονται πάντα, ακόμη κι όταν το βίντεο γυρίζει πίσω
    T.ts += lastMT >= 0 && mt > lastMT ? Math.max(1, Math.round((mt - lastMT) * 1000)) : 33; lastMT = mt;
    const c0 = performance.now(); let res; try { res = T.lm.detectForVideo(video, T.ts); } catch (e) { return; }
    if (T.src === 'file' && T.mode === 'an') { T.cost = T.cost * .9 + (performance.now() - c0) * .1; setRate(); }
    cx.clearRect(0, 0, W, H);
    const lm = res.landmarks && res.landmarks[0];
    if (!lm) { q('live').innerHTML = '<span>Δεν φαίνεται άτομο</span><span></span>'; return; }
    const m = T.mode === 'an' ? T.A.push(lm, mt, W, H) : T.A.view(lm, W, H);
    if (m.vis >= .5) { draw(m, W, H); live(m); }
    if (T.mode !== 'an') return;
    const key = T.A.reps.map(r => r.score).join();
    if (key !== T.key) { T.key = key; paint(); }
    if (T.A.lowVis > 20) msg('Δεν φαίνεται καλά το σώμα. ' + G.setup); else if (q('msg').textContent.startsWith('Δεν φαίνεται')) msg('');
  }
  function finish() {
    T.mode = 'rev'; video.controls = true; video.playbackRate = 1; paint(true);
    msg(T.A.reps.length ? '' : 'Δεν μετρήθηκε καμία επανάληψη. ' + G.setup);
  }

  function draw(m, W, H) {
    const p = m.pts, s = Math.max(W, H) / 640, G2 = GROUPS[T.A.gk];
    const line = (a, b, c) => { cx.strokeStyle = c; cx.lineWidth = 5 * s; cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(a.x, a.y); cx.lineTo(b.x, b.y); cx.stroke(); };
    // Κάθετη γραμμή από το μέσο του πέλματος (αναφορά για τη διαδρομή του βάρους)
    if (['hinge', 'squat'].includes(T.A.gk)) { cx.setLineDash([8 * s, 8 * s]); line({ x: p.mid.x, y: 0 }, { x: p.mid.x, y: H }, '#ffffff66'); cx.setLineDash([]); }
    const lastR = T.A.reps[T.A.reps.length - 1];
    const bad = lastR ? lastR.score < 70 : false;
    const acc = '#c7f45a', arm = bad ? '#ff6b7d' : '#ff5c8a';
    line(p.sh, p.hip, acc);
    if (NEED[T.A.gk].includes('kn') || T.A.gk === 'pushup') { line(p.hip, p.kn, acc); line(p.kn, p.an, acc); line(p.an, p.heel, acc); line(p.heel, p.toe, acc); }
    if (T.A.gk === 'ohp') { const o = p.other; line(o.sh, o.el, arm); line(o.el, o.wr, arm); }
    line(p.sh, p.el, arm); line(p.el, p.wr, arm);
    const jt = { knee: p.kn, trunk: p.hip, elbow: p.el }[G2.sig];
    [p.sh, p.el, p.wr, p.hip, ...(NEED[T.A.gk].includes('kn') ? [p.kn, p.an] : [])].forEach(j => { cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(j.x, j.y, (j === jt ? 9 : 5) * s, 0, 7); cx.fill(); });
    cx.font = `700 ${22 * s}px Inter,system-ui,sans-serif`; cx.fillStyle = '#fff'; cx.strokeStyle = '#000'; cx.lineWidth = 4 * s;
    const t = Math.round(G2.sig === 'trunk' ? m.lean : m[G2.sig]) + '°'; cx.strokeText(t, jt.x + 14 * s, jt.y - 10 * s); cx.fillText(t, jt.x + 14 * s, jt.y - 10 * s);
  }
  function live(m) {
    const keys = { squat: ['knee', 'hip', 'lean'], hinge: ['lean', 'hip', 'knee'], ohp: ['elbowL', 'elbowR'], bench: ['elbow'], pushup: ['elbow', 'body'], pull: ['elbow'] }[T.A.gk];
    q('live').innerHTML = keys.map(k => `<span>${SIGN[k]}</span><span>${Math.round(m[k])}°</span>`).join('') +
      `<span>Φάση</span><span>${T.A.state === 'move' ? 'κίνηση' : T.A.state === 'rest' ? 'αρχική θέση' : 'αναμονή'}</span>`;
  }
  function paint(end) {
    const A = T.A, R = A.reps, r = T.sel != null ? R[T.sel - 1] : R[R.length - 1];
    q('score').textContent = r ? r.score : '—';
    q('score').className = 'sc ' + (r ? (r.score >= 85 ? 'ok' : r.score >= 60 ? 'mid' : 'bad') : '');
    q('sub').textContent = r ? `Επανάληψη ${r.n} από ${R.length}` + (end && R.length ? ` · μέσος όρος ${Math.round(R.reduce((a, x) => a + x.score, 0) / R.length)}` : '') : 'Βαθμός τελευταίας επανάληψης (0–100)';
    q('reps').innerHTML = R.length ? R.map(x => `<button class="rp${r === x ? ' sel' : ''}" data-q="rep" data-n="${x.n}">${x.n}η<b class="${x.score >= 85 ? 'ok' : x.score >= 60 ? 'mid' : 'bad'}">${x.score}</b></button>`).join('') : '<span class="mut">Καμία ακόμη.</span>';
    if (!r) { q('det').innerHTML = ''; return; }
    const w = worst(r.checks);
    q('det').innerHTML = `<span class="mut">Έλεγχοι επανάληψης ${r.n}</span><table>${r.checks.map(c => `<tr><td><span class="${c.score == null ? 'mut' : c.score === 1 ? 'ok' : c.score ? 'mid' : 'bad'}">${c.score == null ? '–' : c.score === 1 ? '✓' : c.score ? '~' : '✗'}</span> ${c.name}</td><td class="v">${c.val}${c.unit === '°' || c.unit === '″' ? c.unit : c.unit ? ' ' + c.unit : ''}</td></tr>`).join('')}</table>
      ${w ? `<p class="tip" style="margin-top:8px">${w.msg}</p>` : '<p class="ok" style="margin-top:8px">Καλή επανάληψη.</p>'}`;
  }
  function say(R) {
    if (!T.voice || !window.speechSynthesis) return;
    const w = worst(R.checks);
    const u = new SpeechSynthesisUtterance(`${R.n}. ${w ? w.msg.split(/[.:·]/)[0] : 'Καλή'}`);
    u.lang = 'el-GR'; u.rate = 1.05; speechSynthesis.cancel(); speechSynthesis.speak(u);
  }
  paint(); root.querySelector('[data-q="close"]').focus();
}

export function close() {
  if (!TQ) return;
  const T = TQ; T.stopSrc(); TQ = null; window.removeEventListener('keydown', T.onKey, true);
  if (window.speechSynthesis) speechSynthesis.cancel();
  if (T.lm) try { T.lm.close(); } catch (e) { }
  T.root.remove(); T.onClose && T.onClose();
}
