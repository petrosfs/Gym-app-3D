// Ανάλυση τεχνικής από βίντεο ή ζωντανή κάμερα.
// Το μοντέλο στάσης (MediaPipe Pose Landmarker, Apache 2.0) τρέχει τοπικά στη συσκευή· το βίντεο δεν ανεβαίνει πουθενά.
// Οι έλεγχοι είναι κανόνες πάνω σε γωνίες αρθρώσεων (2D, από μία κάμερα), όχι ιατρική αξιολόγηση.

// Κείμενα: _t() και EN ορίζονται στο index.html (μεταφράσεις στο en.js).
const VENDOR = new URL('vendor/mediapipe/', import.meta.url).href;
let LITE = false; // το ελαφρύ μοντέλο, μόνο όταν η συσκευή αποδειχθεί αργή

// ---------- Ομάδες ασκήσεων και κανόνες ----------
// sig: η γωνία που μετράει τις επαναλήψεις. rest: 'high' = η επανάληψη ξεκινά τεντωμένη (π.χ. καθιστό), 'low' = ξεκινά λυγισμένη (π.χ. πιέσεις ώμων).
export const GROUPS = {
  squat: { ids: ['squat', 'goblet', 'sumosq'], sig: 'knee', rest: 'high', lo: 135, hi: 150,
    setup: _t('Στήσε το κινητό στο πλάι, στο ύψος της μέσης, 2–3 μέτρα μακριά, ώστε να φαίνεσαι ολόκληρη/ος, από το κεφάλι ως τα πόδια.') },
  hinge: { ids: ['deadlift', 'rdl', 'goodmorning'], sig: 'trunk', lo: 145, hi: 160,
    setup: _t('Στήσε το κινητό στο πλάι, στο ύψος της μέσης, ώστε να φαίνονται ολόκληρο το σώμα και η μπάρα.') },
  ohp: { ids: ['ohp', 'mpress', 'arnold'], sig: 'elbow', rest: 'low', lo: 110, hi: 135,
    setup: _t('Στήσε το κινητό ακριβώς μπροστά σου, ώστε να φαίνονται τα χέρια τεντωμένα πάνω και η λεκάνη. Από το πλάι οι δίσκοι κρύβουν τα χέρια.') },
  bench: { ids: ['bench', 'dbbench', 'incline', 'cgbench'], sig: 'elbow', rest: 'high', lo: 110, hi: 135,
    setup: _t('Στήσε το κινητό διαγώνια από την πλευρά των ποδιών, στο ύψος του πάγκου, ώστε να φαίνεται ολόκληρο το ένα χέρι. Ακριβώς από το πλάι οι δίσκοι κρύβουν το χέρι.') },
  pushup: { ids: ['pushup'], sig: 'elbow', rest: 'high', lo: 110, hi: 130,
    setup: _t('Στήσε το κινητό στο πλάι, χαμηλά (στο ύψος του πατώματος ή λίγο πιο πάνω), να φαίνεσαι από το κεφάλι ως τα πόδια.') },
  pull: { ids: ['pullup', 'chinup'], sig: 'elbow', rest: 'high', lo: 95, hi: 140,
    setup: _t('Στήσε το κινητό ακριβώς μπροστά σου, ώστε να φαίνονται η μπάρα, το κεφάλι και τα χέρια τεντωμένα. Από το πλάι ο στύλος μπορεί να κρύβει τα χέρια.') }
};

// Δείκτες MediaPipe Pose (33 σημεία)
const I = { nose: 0, sh: [11, 12], el: [13, 14], wr: [15, 16], hip: [23, 24], kn: [25, 26], an: [27, 28], heel: [29, 30], toe: [31, 32] };
const KEY = ['sh', 'el', 'wr', 'hip', 'kn', 'an'], ARM = ['sh', 'el', 'wr'], ARMH = [...ARM, 'hip'], LEG = ['sh', 'hip', 'kn', 'an'];
// Ποια σημεία πρέπει να φαίνονται ανά ομάδα
const NEED = { squat: ['sh', 'hip', 'kn', 'an'], hinge: ['sh', 'hip', 'kn', 'an'], ohp: [...ARM, 'hip'], bench: ARM, pushup: [...ARM, 'hip', 'an'], pull: ARM };
const needOf = gk => GROUPS[gk].need || NEED[gk];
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
    hipX: hip.x, shX: sh.x, shY: sh.y,
    arm: ang(hip, sh, el), armL: ang(P[23], P[11], P[13]), armR: ang(P[24], P[12], P[14]),   // άνοιγμα βραχίονα από τον κορμό
    wrUp: (sh.y - wr.y) / torso,                                                              // καρπός πάνω (+) ή κάτω (−) από τον ώμο
    elTilt: Math.abs((P[11].y - P[13].y) - (P[12].y - P[14].y)) / torso,
    elUp: ((P[11].y + P[12].y) - (P[13].y + P[14].y)) / 2 / (Math.abs(P[11].x - P[12].x) || 1), // αγκώνες ως προς τους ώμους, σε πλάτη ώμων
    wspan: Math.abs(P[15].x - P[16].x) / (Math.abs(P[11].x - P[12].x) || 1),                  // απόσταση καρπών σε πλάτη ώμων
    reach: (dist(P[11], P[15]) + dist(P[12], P[16])) / 2 / torso, elbowMx: Math.max(ang(P[11], P[13], P[15]), ang(P[12], P[14], P[16])),
    kspan: Math.abs(P[25].x - P[26].x) / (Math.abs(P[11].x - P[12].x) || 1),
    lat: Math.abs(deg(Math.atan2((P[11].x + P[12].x - P[23].x - P[24].x) / 2, (P[23].y + P[24].y - P[11].y - P[12].y) / 2))), // πλάγια κλίση
    kneeO: ang(P[I.hip[1 - s]], P[I.kn[1 - s]], P[I.an[1 - s]]), armO: ang(P[I.hip[1 - s]], P[I.sh[1 - s]], P[I.el[1 - s]]),
    // Μονοποδικές: πόδι στήριξης είναι αυτό με τον πιο χαμηλό αστράγαλο
    ...(() => { const st = P[27].y > P[28].y ? 0 : 1, fr = 1 - st, a = (i, j, k, x) => ang(P[I[i][x]], P[I[j][x]], P[I[k][x]]); return { kneeSt: a('hip', 'kn', 'an', st), bodyFr: a('sh', 'hip', 'an', fr) }; })(),
    sag: (() => { const u = (hip.x - sh.x) / ((an.x - sh.x) || 1); return (hip.y - (sh.y + (an.y - sh.y) * u)) / torso; })(), // λεκάνη κάτω (+) ή πάνω (−) από τη γραμμή ώμου–αστραγάλου
    elDrop: (Math.max(P[13].y, P[14].y) - sh.y) / torso, elOff: Math.abs((P[13].y > P[14].y ? P[13] : P[14]).x - sh.x) / torso,
    pts: { other: { sh: P[I.sh[1 - s]], el: P[I.el[1 - s]], wr: P[I.wr[1 - s]], hip: P[I.hip[1 - s]], kn: P[I.kn[1 - s]], an: P[I.an[1 - s]] }, sh, el, wr, hip, kn, an, knSt: P[27].y > P[28].y ? P[25] : P[26], heel, toe, nose: P[I.nose], mid }
  };
}

// ---------- Έλεγχοι ανά επανάληψη ----------
// Κάθε έλεγχος: [όνομα, τιμή, ok(τιμή) → 1 / 0.5 / 0, μονάδα, μήνυμα όταν δεν περνάει]
const band = (v, good, bad) => good > bad ? (v >= good ? 1 : v >= bad ? .5 : 0) : (v <= good ? 1 : v <= bad ? .5 : 0);
const r0 = v => Math.round(v);
function checks(gk, id, R) {
  if (GROUPS[gk].chk) return tableChecks(GROUPS[gk], id, R);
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
  const NA = _t('δεν φαίνεται');
  if (gk === 'squat') {
    if (knSeen) add(_t('Βάθος (γωνία γονάτου)'), r0(min('knee', kn)), band(min('knee', kn), 100, 115), '°', _t('Κατέβα πιο χαμηλά: ο μηρός περίπου παράλληλα με το πάτωμα.'));
    else add(_t('Βάθος (γωνία γονάτου)'), NA, null);
    const L = id === 'goblet' ? 40 : 50, l = med('lean', bot);
    add(_t('Κλίση κορμού στο κάτω σημείο'), r0(l), band(l, L, L + 12), '°', _t('Κράτα το στήθος πιο ψηλά· ο κορμός γέρνει πολύ μπροστά.'));
    add(_t('Τέντωμα στο πάνω σημείο'), r0(hi), band(hi, 160, 150), '°', _t('Τέντωσε τελείως γόνατα και ισχία στο πάνω σημείο.'));
    add(_t('Χρόνος καθόδου'), +ecc.toFixed(1), ecc ? band(ecc, .9, .6) : null, '″', _t('Κατέβαινε πιο αργά, ελεγχόμενα.'));
  } else if (gk === 'hinge') {
    const hl = max('hip', up.filter(f => f.knOK).length ? up.filter(f => f.knOK) : up), l = med('lean', up), d = 180 - lo;
    add(_t('Κλείδωμα ισχίων πάνω'), r0(hl), band(hl, 165, 155), '°', _t('Κλείδωσε πλήρως τα ισχία στο πάνω σημείο (σφίξε γλουτούς).'));
    add(_t('Κλίση πίσω στο πάνω σημείο'), r0(Math.max(0, -l)), band(-l, 10, 18), '°', _t('Μη γέρνεις πίσω στο πάνω σημείο· σταμάτα σε όρθια θέση.'));
    if (id !== 'goodmorning') { const w = med('wrOverMid', bot); add(_t('Βάρος κοντά στα πόδια (κάτω)'), +w.toFixed(1), band(w, .45, .65), _t('× κορμού'), _t('Κράτα το βάρος κοντά στα πόδια, πάνω από το μέσο του πέλματος.')); }
    if (id !== 'deadlift') {
      if (knSeen) { const k = med('knee', bot.filter(f => f.knOK)); add(_t('Γόνατα ελαφρά λυγισμένα'), r0(k), band(k, 135, 120), '°', _t('Μη λυγίζεις πολύ τα γόνατα· η κίνηση γίνεται από τα ισχία.')); }
      else add(_t('Γόνατα ελαφρά λυγισμένα'), NA, null);
      add(_t('Κλίση κορμού στο κάτω σημείο'), r0(d), band(d, 55, 45), '°', _t('Σπρώξε τα ισχία πιο πίσω για να κατέβει ο κορμός.'));
    }
    add(_t('Χρόνος καθόδου'), +ecc.toFixed(1), ecc ? band(ecc, .9, .6) : null, '″', _t('Κατέβαζε το βάρος ελεγχόμενα, όχι με πτώση.'));
  } else if (gk === 'ohp') {
    const lk = Math.min(max('elbowL', up), max('elbowR', up)), t = med('tilt', up), hm = (max('hipY') - min('hipY')) / T;
    add(_t('Τέντωμα χεριών πάνω'), r0(lk), band(lk, 160, 150), '°', _t('Τέντωσε τελείως και τα δύο χέρια στο πάνω σημείο.'));
    add(_t('Εύρος κίνησης κάτω'), r0(lo), band(lo, 95, 110), '°', _t('Κατέβαζε ως το ύψος του πηγουνιού ή των ώμων.'));
    add(_t('Συμμετρία χεριών'), +t.toFixed(2), band(t, .12, .2), _t('× κορμού'), _t('Το ένα χέρι ανεβαίνει ψηλότερα· πίεζε ίσα και με τα δύο.'));
    add(_t('Χωρίς ώθηση ποδιών'), +hm.toFixed(2), band(hm, .1, .18), _t('× κορμού'), _t('Η λεκάνη κατεβαίνει και σπρώχνει· η ώθηση έρχεται μόνο από τους ώμους.'));
    add(_t('Χρόνος καθόδου'), +ecc.toFixed(1), ecc ? band(ecc, .9, .6) : null, '″', _t('Κατέβαζε πιο αργά, ελεγχόμενα.'));
  } else if (gk === 'bench') {
    add(_t('Εύρος κίνησης κάτω'), r0(lo), band(lo, 95, 110), '°', _t('Κατέβαζε ως το στήθος.'));
    add(_t('Τέντωμα πάνω'), r0(hi), band(hi, 155, 145), '°', _t('Τέντωσε τα χέρια στο πάνω σημείο.'));
    add(_t('Χρόνος καθόδου'), +ecc.toFixed(1), ecc ? band(ecc, .9, .6) : null, '″', _t('Κατέβαζε πιο αργά, ελεγχόμενα.'));
  } else if (gk === 'pushup') {
    add(_t('Εύρος κίνησης κάτω'), r0(min('elbow')), band(min('elbow'), 100, 115), '°', _t('Κατέβα ως κοντά στο πάτωμα.'));
    add(_t('Τέντωμα πάνω'), r0(hi), band(hi, 155, 145), '°', _t('Τέντωσε τα χέρια στο πάνω σημείο.'));
    add(_t('Ευθεία σώματος'), r0(min('body')), band(min('body'), 160, 150), '°', _t('Κράτα το σώμα ευθεία: χωρίς να πέφτει ή να σηκώνεται η λεκάνη.'));
    add(_t('Χρόνος καθόδου'), +ecc.toFixed(1), ecc ? band(ecc, .9, .6) : null, '″', _t('Κατέβαινε πιο αργά, ελεγχόμενα.'));
  } else if (gk === 'pull') {
    const c = min('chin'); // η μύτη σε σχέση με τους καρπούς· το πηγούνι είναι περίπου 0,12 κορμού πιο κάτω
    add(_t('Πηγούνι πάνω από τη μπάρα'), c <= -.12 ? _t('ναι') : c <= 0 ? _t('οριακά') : _t('όχι'), c <= -.12 ? 1 : c <= 0 ? .5 : 0, '', _t('Ανέβα ώσπου το πηγούνι να περάσει τη μπάρα.'));
    add(_t('Πλήρες τέντωμα κάτω'), r0(hi), band(hi, 155, 145), '°', _t('Κατέβα ως το πλήρες τέντωμα των χεριών.'));
    const sw = (max('hipX') - min('hipX')) / T;
    add(_t('Χωρίς αιώρηση'), +sw.toFixed(2), band(sw, .35, .55), _t('× κορμού'), _t('Χωρίς αιώρηση (kipping): σφίξε κοιλιακούς και γλουτούς.'));
    add(_t('Χρόνος καθόδου'), +ecc.toFixed(1), ecc ? band(ecc, .9, .6) : null, '″', _t('Κατέβαινε πιο αργά, ελεγχόμενα.'));
  }
  return C;
}

// ---------- Υπόλοιπες ασκήσεις: ένας πίνακας κανόνων ανά ομάδα ----------
// ecc: true = η επανάληψη ξεκινά με το αργό κομμάτι (π.χ. προβολές), αλλιώς με την προσπάθεια (π.χ. κάμψεις δικεφάλων).
// ada: τα όρια προσαρμόζονται στο εύρος του ατόμου (ελάχιστο εύρος κίνησης), όταν η αρχική γωνία διαφέρει πολύ ανά άτομο ή στήσιμο.
// both: μετρά κάθε πλευρά χωριστά (μονόπλευρες και εναλλάξ). front: μέσος όρος των δύο χεριών. x: πειραματική.
const SIDE = _t('Στήσε το κινητό στο πλάι, '), FRONT = _t('Στήσε το κινητό ακριβώς μπροστά σου, '), FULL = _t('ώστε να φαίνεσαι ολόκληρη/ος.');
const NEAR = _t(' Το πόδι ή το χέρι που δουλεύει να είναι προς την κάμερα.');
const SLOW = _t('Κάνε πιο αργά το κομμάτι της επιστροφής, ελεγχόμενα.');
const up2 = (v, a, b) => band(v, a, b); // μεγαλύτερο = καλύτερο όταν a > b, μικρότερο = καλύτερο όταν a < b
const C_ = {
  ecc: h => h.add(_t('Χρόνος αργού κομματιού'), +h.ecc.toFixed(1), h.ecc ? band(h.ecc, .9, .6) : null, '″', SLOW),
  swing: (h, a = 10, b = 18) => { const v = h.range('lean'); h.add(_t('Σταθερός κορμός'), r0(v), band(v, a, b), _t('° κίνηση'), _t('Μην παίρνεις φόρα με τον κορμό· κράτα τον ακίνητο.')); },
  elbow: (h, a = 25, b = 40) => { const v = h.range('arm'); h.add(_t('Σταθερός αγκώνας'), r0(v), band(v, a, b), _t('° κίνηση'), _t('Κράτα τον βραχίονα ακίνητο· κινείται μόνο ο πήχης.')); },
  sym: (h, k = 'tilt') => { const v = h.med(k, h.pk); h.add(_t('Συμμετρία χεριών'), +v.toFixed(2), band(v, .12, .2), _t('× κορμού'), _t('Το ένα χέρι πηγαίνει ψηλότερα· κινήσου ίσα και με τα δύο.')); },
  max: (h, k, name, a, b, msg) => { const v = h.max(k); h.add(name, r0(v), up2(v, a, b), '°', msg); },
  min: (h, k, name, a, b, msg) => { const v = h.min(k); h.add(name, r0(v), up2(v, a, b), '°', msg); },
  at: (h, k, name, a, b, msg, G = h.pk) => { const v = h.med(k, G); h.add(name, r0(v), up2(v, a, b), '°', msg); },
  hold: (h, a = .8, b = .3) => h.add(_t('Κράτημα στο τέλος'), +h.hold.toFixed(1), band(h.hold, a, b), '″', _t('Κράτα λίγο στο τέλος της κίνησης πριν γυρίσεις.'))
};
const legStraight = (h, a = 145, b = 128) => C_.at(h, 'knee', _t('Πόδια σχεδόν τεντωμένα'), a, b, _t('Κράτα τα γόνατα πιο τεντωμένα.'));
Object.assign(GROUPS, {
  // --- Χέρια
  curl: { ids: ['bbcurl', 'hammer', 'cablecurl', 'inccurl', 'preacher'], sig: 'elbow', rest: 'high', ada: 45, need: ARMH, live: ['elbow', 'lean'],
    setup: SIDE + _t('στο ύψος της μέσης, ώστε να φαίνονται ολόκληρο το χέρι και ο κορμός.'),
    chk: (h, id) => { const p = id === 'preacher';
      C_.max(h, 'elbow', _t('Τέντωμα κάτω'), p ? 135 : 150, p ? 122 : 138, _t('Κατέβασε ως το σχεδόν πλήρες τέντωμα του αγκώνα.'));
      C_.min(h, 'elbow', _t('Λύγισμα πάνω'), p ? 85 : 70, p ? 100 : 88, _t('Ανέβασε πιο ψηλά, ως το πλήρες λύγισμα.'));
      C_.elbow(h, p ? 32 : 25, p ? 50 : 40); if (id !== 'inccurl' && !p) C_.swing(h); C_.ecc(h); } },
  pushdown: { ids: ['pushdown'], sig: 'elbow', rest: 'low', lo: 112, hi: 142, need: ARMH, live: ['elbow', 'lean'],
    setup: SIDE + _t('στο ύψος της μέσης, ώστε να φαίνονται ολόκληρο το χέρι και ο κορμός.'),
    chk: h => { C_.max(h, 'elbow', _t('Τέντωμα κάτω'), 158, 146, _t('Τέντωσε τελείως τους αγκώνες στο κάτω σημείο.')); C_.min(h, 'elbow', _t('Επιστροφή πάνω'), 100, 112, _t('Άφησε τα χέρια να ανέβουν ως λίγο πάνω από τις 90°.')); C_.elbow(h, 22, 35); C_.swing(h); C_.ecc(h); } },
  ohext: { ids: ['ohext'], sig: 'reach', show: 'elbow', rest: 'low', ada: .35, need: ARMH, front: 1, live: ['elbow', 'lean'],
    setup: SIDE + _t('ώστε να φαίνονται η λεκάνη και τα χέρια τεντωμένα πάνω.'),
    chk: h => { C_.at(h, 'elbowMx', _t('Τέντωμα στο τέλος'), 155, 143, _t('Τέντωσε τελείως τους αγκώνες.')); const v = h.hi - h.lo; h.add(_t('Εύρος (διάταση πίσω)'), +v.toFixed(2), band(v, .4, .3), _t('× κορμού'), _t('Άφησε τα χέρια να πάνε πιο πίσω από το κεφάλι.')); C_.swing(h); C_.ecc(h); } },
  dips: { ids: ['dips'], sig: 'elbow', rest: 'high', ecc: true, lo: 118, hi: 148, need: ARMH, live: ['elbow', 'lean'],
    setup: SIDE + _t('ώστε να φαίνονται το κεφάλι, τα χέρια και η λεκάνη.'),
    chk: h => { C_.min(h, 'elbow', _t('Βάθος (γωνία αγκώνα)'), 97, 110, _t('Κατέβα ώσπου ο αγκώνας να φτάσει περίπου τις 90°.')); C_.max(h, 'elbow', _t('Τέντωμα πάνω'), 155, 145, _t('Τέντωσε τα χέρια στο πάνω σημείο.'));
      const v = h.range('hipX') / h.T; h.add(_t('Χωρίς αιώρηση'), +v.toFixed(2), band(v, .35, .55), _t('× κορμού'), _t('Μην αιωρείσαι· κράτα το σώμα σταθερό.')); C_.ecc(h); } },
  // --- Ώμοι
  latraise: { ids: ['latraise'], sig: 'armAvg', rest: 'low', lo: 38, hi: 60, need: ARMH, front: 1, live: ['armL', 'armR'],
    setup: FRONT + _t('ώστε να φαίνονται η λεκάνη και τα χέρια ανοιχτά στο πλάι.'),
    chk: h => { C_.max(h, 'armAvg', _t('Ύψος χεριών'), 78, 65, _t('Ανέβασε ως περίπου το ύψος των ώμων.')); C_.max(h, 'armAvg', _t('Όχι πάνω από τους ώμους'), 108, 122, _t('Σταμάτα στο ύψος των ώμων.'));
      C_.at(h, 'elbowAvg', _t('Αγκώνες σχεδόν τεντωμένοι'), 140, 122, _t('Κράτα τους αγκώνες μόνο ελαφρά λυγισμένους.')); C_.sym(h); C_.ecc(h); } },
  cablelat: { ids: ['cablelat'], sig: 'arm', rest: 'low', lo: 38, hi: 60, need: ARMH, both: 1, live: ['arm', 'elbow'],
    setup: FRONT + _t('ώστε να φαίνονται η λεκάνη και το χέρι ανοιχτό στο πλάι.'),
    chk: h => { C_.max(h, 'arm', _t('Ύψος χεριού'), 78, 65, _t('Ανέβασε ως περίπου το ύψος του ώμου.')); C_.max(h, 'arm', _t('Όχι πάνω από τον ώμο'), 108, 122, _t('Σταμάτα στο ύψος του ώμου.'));
      C_.at(h, 'elbow', _t('Αγκώνας σχεδόν τεντωμένος'), 140, 122, _t('Κράτα τον αγκώνα μόνο ελαφρά λυγισμένο.')); C_.swing(h); C_.ecc(h); } },
  frontraise: { ids: ['frontraise'], sig: 'arm', rest: 'low', lo: 38, hi: 60, need: ARMH, both: 1, live: ['arm', 'lean'],
    setup: SIDE + _t('ώστε να φαίνονται η λεκάνη και τα χέρια τεντωμένα μπροστά.'),
    chk: h => { C_.max(h, 'arm', _t('Ύψος χεριών'), 62, 50, _t('Ανέβασε ως περίπου το ύψος των ώμων.')); C_.max(h, 'arm', _t('Όχι πάνω από τους ώμους'), 110, 125, _t('Σταμάτα στο ύψος των ώμων.'));
      C_.at(h, 'elbow', _t('Αγκώνες σχεδόν τεντωμένοι'), 140, 122, _t('Κράτα τους αγκώνες μόνο ελαφρά λυγισμένους.')); C_.swing(h); C_.ecc(h); } },
  // --- Πλάτη
  row: { ids: ['bbrow', 'tbar', 'cablerow'], sig: 'elbow', rest: 'high', ada: 28, need: ARMH, live: ['elbow', 'lean'],
    setup: _t('Στήσε το κινητό διαγώνια μπροστά σου, στο ύψος της μέσης, ώστε να φαίνονται ο κορμός και ολόκληρο το χέρι. Ακριβώς από το πλάι οι δίσκοι κρύβουν τα χέρια.'),
    chk: (h, id) => { C_.max(h, 'elbow', _t('Τέντωμα στην αρχή'), 145, 132, _t('Τέντωσε τα χέρια ανάμεσα στις επαναλήψεις.'));
      C_.min(h, 'elbow', _t('Τράβηγμα ως τον κορμό'), id === 'tbar' ? 122 : 105, id === 'tbar' ? 130 : 118, _t('Τράβα πιο κοντά στον κορμό, με τους αγκώνες προς τα πίσω.'));
      if (id !== 'cablerow') { const v = h.med('lean', h.F); h.add(_t('Κλίση κορμού'), r0(v), band(v, 30, 18), '°', _t('Σκύψε περισσότερο από τα ισχία, με ίσια πλάτη.')); }
      C_.swing(h, id === 'cablerow' ? 15 : 12, id === 'cablerow' ? 26 : 22); C_.ecc(h); } },
  dbrow: { ids: ['dbrow'], sig: 'elbow', rest: 'high', lo: 125, hi: 148, need: ARMH, both: 1, live: ['elbow', 'lean'],
    setup: SIDE + _t('από την πλευρά του χεριού που δουλεύει, ώστε να φαίνονται ο κορμός και ολόκληρο το χέρι.'),
    chk: h => { C_.max(h, 'elbow', _t('Τέντωμα κάτω'), 153, 142, _t('Τέντωσε το χέρι στο κάτω σημείο.')); C_.min(h, 'elbow', _t('Τράβηγμα ως τη λεκάνη'), 100, 115, _t('Τράβα πιο ψηλά, με τον αγκώνα προς τη λεκάνη.')); C_.swing(h, 12, 22); C_.ecc(h); } },
  latpull: { ids: ['latpull'], sig: 'elbowAvg', rest: 'high', lo: 112, hi: 142, need: ARM, front: 1, live: ['elbowL', 'elbowR'],
    setup: FRONT + _t('ή ακριβώς πίσω σου, ώστε να φαίνονται τα χέρια τεντωμένα πάνω και ο κορμός.'),
    chk: h => { C_.max(h, 'elbowAvg', _t('Τέντωμα πάνω'), 152, 140, _t('Άφησε τα χέρια να τεντωθούν πάνω.')); const v = Math.min(...h.ser('wrUpAvg')); h.add(_t('Μπάρα ως το στήθος'), +v.toFixed(2), band(v, .15, .35), _t('× κορμού'), _t('Κατέβασε τη μπάρα ως το πάνω μέρος του στήθους.')); C_.sym(h); C_.ecc(h); } },
  sapd: { ids: ['sapd'], sig: 'arm', rest: 'high', lo: 62, hi: 88, need: ARMH, live: ['arm', 'elbow'],
    setup: SIDE + _t('ώστε να φαίνονται ο κορμός και τα χέρια σε όλη τη διαδρομή.'),
    chk: h => { C_.min(h, 'arm', _t('Χέρια ως τους μηρούς'), 45, 58, _t('Κατέβασε ως τους μηρούς.')); C_.max(h, 'arm', _t('Διάταση πάνω'), 100, 88, _t('Άφησε τα χέρια να ανέβουν ψηλότερα.')); C_.at(h, 'elbow', _t('Χέρια σχεδόν τεντωμένα'), 145, 128, _t('Μη λυγίζεις τους αγκώνες· η κίνηση γίνεται από τους ώμους.'), h.F); C_.swing(h); C_.ecc(h); } },
  // --- Πόδια
  lunge: { ids: ['lunge'], sig: 'knee', rest: 'high', ecc: true, lo: 125, hi: 148, need: LEG, both: 1, prefer: 'hip', live: ['knee', 'lean'],
    setup: SIDE + _t('στο ύψος της μέσης, ') + FULL,
    chk: h => { C_.min(h, 'knee', _t('Βάθος (μπροστινό γόνατο)'), 110, 122, _t('Κατέβα πιο χαμηλά, ως περίπου 90° στο μπροστινό γόνατο.')); C_.at(h, 'lean', _t('Κορμός όρθιος'), 20, 32, _t('Κράτα τον κορμό πιο όρθιο.')); C_.max(h, 'knee', _t('Τέντωμα πάνω'), 155, 145, _t('Τέντωσε το γόνατο στο πάνω σημείο.')); C_.ecc(h); } },
  bulgarian: { ids: ['bulgarian'], sig: 'hipH', show: 'kneeSt', rest: 'high', ecc: true, ada: .22, need: LEG, live: ['kneeSt', 'lean'],
    setup: _t('Στήσε το κινητό διαγώνια μπροστά σου, στο ύψος της μέσης, ') + FULL + _t(' Το μπροστινό πόδι να είναι προς την κάμερα.'),
    chk: h => { C_.min(h, 'kneeSt', _t('Βάθος (μπροστινό γόνατο)'), 117, 128, _t('Κατέβα πιο χαμηλά, ως περίπου 90° στο μπροστινό γόνατο.')); C_.at(h, 'lean', _t('Κλίση κορμού'), 30, 42, _t('Ο κορμός γέρνει πολύ μπροστά.')); C_.max(h, 'kneeSt', _t('Τέντωμα πάνω'), 132, 120, _t('Ανέβα ψηλότερα πριν την επόμενη επανάληψη.')); C_.ecc(h); } },
  stepup: { ids: ['stepup'], sig: 'knee', rest: 'low', lo: 115, hi: 138, need: LEG, both: 1, prefer: 'hip', live: ['knee', 'lean'],
    setup: SIDE + _t('ώστε να φαίνονται ο πάγκος και ολόκληρο το σώμα.') + NEAR,
    chk: h => { C_.max(h, 'knee', _t('Τέντωμα πάνω'), 150, 138, _t('Ανέβα τελείως, με τεντωμένο γόνατο και ισχίο.')); C_.at(h, 'lean', _t('Κορμός όρθιος'), 25, 38, _t('Μη σκύβεις μπροστά για να πάρεις φόρα.'), h.F); C_.ecc(h); } },
  sldl: { ids: ['sldl'], sig: 'trunk', rest: 'high', ecc: true, lo: 142, hi: 160, need: LEG, live: ['lean', 'hip'],
    setup: SIDE + _t('στο ύψος της μέσης, ') + FULL + _t(' Το πόδι στήριξης να είναι προς την κάμερα.'),
    chk: h => { const d = 180 - h.lo; h.add(_t('Κλίση κορμού στο κάτω σημείο'), r0(d), band(d, 58, 45), '°', _t('Σπρώξε τα ισχία πιο πίσω για να κατέβει ο κορμός.'));
      C_.at(h, 'kneeSt', _t('Πόδι στήριξης ελαφρά λυγισμένο'), 135, 118, _t('Μη λυγίζεις πολύ το γόνατο στήριξης.')); C_.at(h, 'bodyFr', _t('Ελεύθερο πόδι στη γραμμή του κορμού'), 152, 135, _t('Κράτα το πίσω πόδι στην ίδια ευθεία με την πλάτη.')); C_.max(h, 'hip', _t('Τέντωμα πάνω'), 158, 146, _t('Τέντωσε τα ισχία στο πάνω σημείο.')); C_.ecc(h); } },
  pullthrough: { ids: ['pullthrough'], sig: 'trunk', rest: 'high', ecc: true, lo: 145, hi: 160, need: [...LEG, 'el'], live: ['lean', 'hip'],
    setup: SIDE + _t('στο ύψος της μέσης, ') + FULL,
    chk: h => { const d = 180 - h.lo; h.add(_t('Κλίση κορμού στο κάτω σημείο'), r0(d), band(d, 48, 38), '°', _t('Σπρώξε τα ισχία πιο πίσω.')); C_.max(h, 'hip', _t('Κλείδωμα ισχίων πάνω'), 163, 152, _t('Κλείδωσε πλήρως τα ισχία (σφίξε γλουτούς).')); const l = Math.max(0, -h.med('lean', h.rs)); h.add(_t('Κλίση πίσω στο πάνω σημείο'), r0(l), band(l, 10, 18), '°', _t('Μη γέρνεις πίσω στο πάνω σημείο.'));
      C_.at(h, 'knee', _t('Γόνατα ελαφρά λυγισμένα'), 130, 115, _t('Μη λυγίζεις πολύ τα γόνατα· η κίνηση γίνεται από τα ισχία.')); C_.ecc(h); } },
  thrust: { ids: ['hipthrust', 'bridge'], xids: ['hipthrust'], sig: 'hip', rest: 'low', ada: 24, need: ['sh', 'hip', 'kn'], live: ['hip', 'knee'],
    setup: SIDE + _t('στο ύψος της λεκάνης, ώστε να φαίνονται οι ώμοι, η λεκάνη και τα πόδια.'),
    chk: (h, id) => { C_.max(h, 'hip', _t('Τέντωμα ισχίων πάνω'), 163, 152, _t('Σήκωσε τα ισχία ως την ευθεία ώμων–ισχίων–γονάτων.')); C_.min(h, 'hip', _t('Κατέβασμα'), id === 'bridge' ? 138 : 155, id === 'bridge' ? 148 : 164, _t('Κατέβασε περισσότερο τη λεκάνη ανάμεσα στις επαναλήψεις.'));
      // Στο hip thrust ο δίσκος κρύβει λεκάνη και γόνατο, οπότε η θέση των ποδιών ελέγχεται μόνο στη γέφυρα
      if (id === 'bridge') { const k = h.med('knee', h.pk), a = 58, b = 105; h.add(_t('Θέση ποδιών (γόνατα πάνω)'), r0(k), k >= a && k <= b ? 1 : k >= a - 12 && k <= b + 12 ? .5 : 0, '°', k < a ? _t('Βάλε τα πέλματα λίγο πιο μακριά από τη λεκάνη.') : _t('Φέρε τα πέλματα λίγο πιο κοντά στη λεκάνη.')); } C_.ecc(h); } },
  // --- Κορμός
  hang: { ids: ['legraise', 'kneeraise'], sig: 'hip', rest: 'high', lo: 132, hi: 152, need: ['sh', 'hip', 'kn'], live: ['hip', 'knee'],
    setup: SIDE + _t('ώστε να φαίνονται η μπάρα και τα πόδια τεντωμένα κάτω.'),
    chk: (h, id) => { C_.min(h, 'hip', _t('Ύψος ποδιών'), 105, 120, id === 'legraise' ? _t('Ανέβασε τα πόδια ως το οριζόντιο.') : _t('Ανέβασε τα γόνατα πιο ψηλά, προς το στήθος.')); if (id === 'legraise') legStraight(h); C_.max(h, 'hip', _t('Πλήρες κατέβασμα'), 158, 147, _t('Κατέβασε τα πόδια ως κάτω ανάμεσα στις επαναλήψεις.')); C_.swing(h, 24, 36); C_.ecc(h); } },
  plank: { ids: ['plank'], hold: 1, sig: 'body', need: ['sh', 'el', 'hip', 'an'], minBody: 130, live: ['body'],
    setup: SIDE + _t('χαμηλά, ώστε να φαίνεσαι από το κεφάλι ως τα πόδια.') },
  sideplank: { ids: ['sideplank'], hold: 1, sig: 'body', need: ['sh', 'hip', 'an'], minBody: 148, live: ['body'],
    setup: FRONT + _t('χαμηλά, ώστε να φαίνεσαι από το κεφάλι ως τα πόδια.') },

  // --- Πειραματικές
  facepull: { ids: ['facepull'], x: 1, sig: 'elbow', rest: 'high', lo: 95, hi: 125, need: ARMH, live: ['elbow', 'lean'],
    setup: SIDE + _t('στο ύψος του στήθους, ώστε να φαίνονται το κεφάλι και τα χέρια.'),
    chk: h => { C_.max(h, 'elbow', _t('Τέντωμα μπροστά'), 125, 112, _t('Τέντωσε τα χέρια μπροστά ανάμεσα στις επαναλήψεις.')); const v = h.med('wrUp', h.pk); h.add(_t('Χέρια στο ύψος του προσώπου'), +v.toFixed(2), band(v, .05, -.12), _t('× κορμού'), _t('Τράβα προς το πρόσωπο, όχι προς το στήθος.')); C_.swing(h); } },
  kickback: { ids: ['kickback'], x: 1, sig: 'elbow', rest: 'low', ada: 32, need: ARMH, both: 1, live: ['elbow', 'lean'],
    setup: SIDE + _t('από την πλευρά του χεριού που δουλεύει, ώστε να φαίνονται ο κορμός και ολόκληρο το χέρι.'),
    chk: h => { C_.max(h, 'elbow', _t('Τέντωμα πίσω'), 157, 145, _t('Τέντωσε τελείως τον αγκώνα πίσω.')); C_.elbow(h, 28, 40); C_.at(h, 'lean', _t('Κλίση κορμού'), 42, 28, _t('Σκύψε περισσότερο από τα ισχία.'), h.F); C_.ecc(h); } },
  skull: { ids: ['skull'], x: 1, sig: 'elbow', rest: 'high', ecc: true, lo: 112, hi: 145, need: ARM, live: ['elbow'],
    setup: SIDE + _t('στο ύψος του πάγκου, ώστε να φαίνονται το κεφάλι και ολόκληρο το χέρι.'),
    chk: h => { C_.min(h, 'elbow', _t('Εύρος κίνησης κάτω'), 95, 108, _t('Κατέβασε πιο χαμηλά, προς το μέτωπο.')); C_.max(h, 'elbow', _t('Τέντωμα πάνω'), 155, 143, _t('Τέντωσε τα χέρια στο πάνω σημείο.')); C_.elbow(h, 22, 35); C_.ecc(h); } },
  open: { ids: ['rdfly', 'revpec'], x: 1, sig: 'wspan', rest: 'low', ada: 1, need: ARM, front: 1, live: ['wspan'],
    setup: FRONT + _t('ώστε να φαίνονται και τα δύο χέρια όταν ανοίγουν. Στο μηχάνημα στήσε το ακριβώς πίσω σου.'),
    chk: h => { const v = h.max('wspan'); h.add(_t('Άνοιγμα χεριών'), +v.toFixed(1), band(v, 3, 2.5), _t('× ώμων'), _t('Άνοιξε περισσότερο, ως τη γραμμή των ώμων.')); C_.sym(h); C_.ecc(h); } },
  fly: { ids: ['fly', 'pecdeck'], x: 1, sig: 'wspan', rest: 'high', ada: 1, need: ARM, front: 1, live: ['wspan'],
    setup: FRONT + _t('ώστε να φαίνονται και τα δύο χέρια όταν ανοίγουν.'),
    chk: h => { const v = h.min('wspan'), o = h.max('wspan'); h.add(_t('Κλείσιμο χεριών'), +v.toFixed(1), band(v, 2.2, 2.7), _t('× ώμων'), _t('Φέρε τα χέρια πιο κοντά μπροστά στο στήθος.')); h.add(_t('Άνοιγμα'), +o.toFixed(1), band(o, 2.9, 2.4), _t('× ώμων'), _t('Άνοιξε περισσότερο, ως τη γραμμή του στήθους.')); C_.sym(h); C_.ecc(h); } },
  legpress: { ids: ['legpress'], x: 1, sig: 'knee', rest: 'high', ecc: true, ada: 35, need: ['hip', 'kn', 'an'], live: ['knee', 'hip'],
    setup: SIDE + _t('στο ύψος του καθίσματος, ώστε να φαίνονται η λεκάνη, τα γόνατα και τα πέλματα.'),
    chk: h => { C_.min(h, 'knee', _t('Βάθος (γωνία γονάτου)'), 100, 113, _t('Κατέβασε πιο χαμηλά, χωρίς να σηκώνεται η λεκάνη.')); C_.max(h, 'knee', _t('Τέντωμα'), 145, 132, _t('Σπρώξε ως το σχεδόν πλήρες τέντωμα.')); C_.ecc(h); } },
  legext: { ids: ['legext'], x: 1, sig: 'knee', rest: 'low', ada: 35, need: ['hip', 'kn', 'an'], live: ['knee'],
    setup: SIDE + _t('στο ύψος του γονάτου, ώστε να φαίνονται η λεκάνη, το γόνατο και το πέλμα.'),
    chk: h => { C_.max(h, 'knee', _t('Τέντωμα πάνω'), 155, 143, _t('Τέντωσε τελείως τα γόνατα στο πάνω σημείο.')); C_.min(h, 'knee', _t('Κατέβασμα'), 108, 120, _t('Κατέβασε ως περίπου τις 90°.')); C_.ecc(h); } },
  legcurl: { ids: ['legcurl', 'lyingcurl'], x: 1, sig: 'knee', rest: 'high', ada: 35, need: ['hip', 'kn', 'an'], live: ['knee'],
    setup: SIDE + _t('στο ύψος του γονάτου, ώστε να φαίνονται η λεκάνη, το γόνατο και το πέλμα.'),
    chk: (h, id) => { C_.min(h, 'knee', _t('Λύγισμα'), 95, 110, _t('Λύγισε περισσότερο τα γόνατα.')); C_.max(h, 'knee', _t('Τέντωμα στην αρχή'), 150, 138, _t('Άφησε τα πόδια να τεντωθούν σχεδόν τελείως.')); if (id === 'lyingcurl') { const v = h.range('hip'); h.add(_t('Λεκάνη κολλημένη στον πάγκο'), r0(v), band(v, 18, 30), _t('° κίνηση'), _t('Μη σηκώνεις τη λεκάνη από τον πάγκο.')); } C_.ecc(h); } },
  abduct: { ids: ['abduction', 'adduction'], x: 1, sig: 'kspan', rest: id => id === 'abduction' ? 'low' : 'high', ada: .6, need: ['hip', 'kn'], front: 1, live: ['kspan'],
    setup: FRONT + _t('στο ύψος των γονάτων, ώστε να φαίνονται οι ώμοι και τα δύο γόνατα.'),
    chk: h => { const o = h.max('kspan'), c = h.min('kspan'); h.add(_t('Άνοιγμα γονάτων'), +o.toFixed(1), band(o, 2.2, 1.8), _t('× ώμων'), _t('Άνοιξε περισσότερο τα γόνατα.')); h.add(_t('Κλείσιμο γονάτων'), +c.toFixed(1), band(c, 1.6, 1.9), _t('× ώμων'), _t('Κλείσε περισσότερο τα γόνατα.')); C_.ecc(h); } },
  glutekick: { ids: ['glutekick'], x: 1, sig: 'hip', rest: 'low', ada: 20, need: LEG, both: 1, live: ['hip', 'lean'],
    setup: SIDE + FULL + NEAR,
    chk: h => { C_.max(h, 'hip', _t('Τέντωμα ισχίου πίσω'), 162, 150, _t('Σπρώξε το πόδι πιο πίσω, σφίγγοντας τον γλουτό.')); legStraight(h, 142, 125); C_.swing(h); C_.ecc(h); } },
  crunch: { ids: ['crunch'], x: 1, sig: 'trunk', rest: 'low', ada: 10, need: ['sh', 'hip', 'kn'], live: ['hip'],
    setup: SIDE + _t('χαμηλά, ώστε να φαίνεσαι από το κεφάλι ως τα πόδια.'),
    chk: h => { const v = h.hi - h.lo; h.add(_t('Σήκωμα ωμοπλατών'), r0(v), band(v, 13, 9), '°', _t('Σήκωσε περισσότερο τις ωμοπλάτες από το πάτωμα.')); h.add(_t('Χωρίς πλήρες ανακάθισμα'), r0(v), band(v, 45, 60), '°', _t('Σταμάτα όταν σηκωθούν οι ωμοπλάτες· η μέση μένει κάτω.')); C_.ecc(h); } },
  cablecrunch: { ids: ['cablecrunch'], x: 1, sig: 'trunk', rest: 'high', ada: 14, need: ['sh', 'hip', 'kn'], live: ['lean', 'hip'],
    setup: SIDE + _t('ώστε να φαίνεσαι ολόκληρη/ος γονατιστή/ός.'),
    chk: h => { const v = h.hi - h.lo, x = h.range('hipX') / h.T; h.add(_t('Τύλιγμα κορμού'), r0(v), band(v, 22, 15), '°', _t('Τύλιξε περισσότερο τον κορμό, αγκώνες προς τους μηρούς.')); h.add(_t('Σταθερά ισχία'), +x.toFixed(2), band(x, .2, .35), _t('× κορμού'), _t('Μην κάθεσαι πίσω στις φτέρνες· τα ισχία μένουν ακίνητα.')); C_.ecc(h); } },
  hyperext: { ids: ['hyperext'], x: 1, sig: 'hip', rest: 'high', ecc: true, lo: 130, hi: 152, need: LEG, live: ['hip'],
    setup: SIDE + _t('ώστε να φαίνονται ο πάγκος και ολόκληρο το σώμα.'),
    chk: h => { C_.max(h, 'hip', _t('Ευθεία πάνω'), 160, 148, _t('Ανέβα ως την ευθεία κορμού–ποδιών.')); C_.min(h, 'hip', _t('Κατέβασμα'), 118, 130, _t('Κατέβα πιο χαμηλά, με ίσια πλάτη.')); C_.ecc(h); } },
  birddog: { ids: ['birddog'], x: 1, sig: 'hip', rest: 'low', ada: 35, need: LEG, both: 1, live: ['hip', 'knee'],
    setup: SIDE + _t('χαμηλά, ') + FULL,
    chk: h => { C_.max(h, 'hip', _t('Πόδι στην ευθεία του κορμού'), 160, 148, _t('Τέντωσε το πόδι ως την ευθεία του κορμού.')); C_.at(h, 'knee', _t('Πόδι τεντωμένο'), 145, 128, _t('Τέντωσε το γόνατο του πίσω ποδιού.')); C_.swing(h, 10, 18); C_.hold(h); } },
  superman: { ids: ['superman'], x: 1, sig: 'trunk', rest: 'low', ada: 7, need: ['sh', 'hip', 'kn'], live: ['body'],
    setup: SIDE + _t('χαμηλά, στο ύψος του πατώματος, ') + FULL,
    chk: h => { const v = h.hi - h.lo, k = h.range('knY') / h.T; h.add(_t('Σήκωμα στήθους'), r0(v), band(v, 8, 5), '°', _t('Σήκωσε λίγο περισσότερο το στήθος.')); h.add(_t('Σήκωμα ποδιών'), +k.toFixed(2), band(k, .07, .03), _t('× κορμού'), _t('Σήκωσε και τους μηρούς από το πάτωμα.')); C_.hold(h); } },
  revhyper: { ids: ['revhyper'], x: 1, sig: 'hip', rest: 'low', ada: 30, need: LEG, live: ['hip', 'knee'],
    setup: SIDE + _t('στο ύψος του πάγκου, ') + FULL,
    chk: h => { C_.max(h, 'hip', _t('Πόδια στην ευθεία του κορμού'), 160, 148, _t('Σήκωσε τα πόδια ως την ευθεία του κορμού.')); legStraight(h); C_.ecc(h); } },
  revcrunch: { ids: ['revcrunch'], x: 1, sig: 'trunk', rest: 'high', ada: 12, need: ['sh', 'hip', 'kn'], live: ['hip'],
    setup: SIDE + _t('χαμηλά, ώστε να φαίνεσαι από το κεφάλι ως τα γόνατα.'),
    chk: h => { const v = h.hi - h.lo; h.add(_t('Σήκωμα λεκάνης'), r0(v), band(v, 16, 11), '°', _t('Τύλιξε τη λεκάνη προς το στήθος, ώστε να σηκωθεί από το πάτωμα.')); C_.ecc(h); } },
  deadbug: { ids: ['deadbug'], x: 1, sig: 'hip', rest: 'low', ecc: true, ada: 35, need: LEG, both: 1, live: ['hip', 'knee'],
    setup: SIDE + _t('χαμηλά, ') + FULL,
    chk: h => { C_.max(h, 'hip', _t('Άπλωμα ποδιού'), 145, 132, _t('Κατέβασε το πόδι πιο χαμηλά, χωρίς να ξεκολλήσει η μέση.')); C_.at(h, 'knee', _t('Πόδι τεντωμένο'), 142, 125, _t('Τέντωσε περισσότερο το γόνατο.')); C_.ecc(h); } },
  lyingleg: { ids: ['lyingleg'], x: 1, sig: 'hip', rest: 'high', lo: 125, hi: 145, need: LEG, live: ['hip', 'knee'],
    setup: SIDE + _t('χαμηλά, ') + FULL,
    chk: h => { C_.min(h, 'hip', _t('Ύψος ποδιών'), 105, 120, _t('Σήκωσε τα πόδια ως σχεδόν κάθετα.')); legStraight(h); C_.max(h, 'hip', _t('Κατέβασμα'), 152, 142, _t('Κατέβασε πιο χαμηλά, αν η μέση μένει στο πάτωμα.')); C_.ecc(h); } },
  sidebend: { ids: ['sidebend'], x: 1, sig: 'lat', rest: 'low', ecc: true, ada: 9, need: ['sh', 'hip'], front: 1, live: ['lat'],
    setup: FRONT + FULL,
    chk: h => { h.add(_t('Πλάγια κλίση'), r0(h.hi), band(h.hi, 12, 8), '°', _t('Γείρε λίγο περισσότερο στο πλάι.')); h.add(_t('Όχι υπερβολικά'), r0(h.hi), band(h.hi, 32, 42), '°', _t('Μη γέρνεις τόσο πολύ· κράτα την κίνηση ελεγχόμενη.')); C_.ecc(h); } },
  bicycle: { ids: ['bicycle'], x: 1, sig: 'knee', rest: 'high', lo: 115, hi: 137, need: LEG, both: 1, live: ['knee', 'hip'],
    setup: SIDE + _t('χαμηλά, ') + FULL,
    chk: h => { C_.min(h, 'hip', _t('Γόνατο προς το στήθος'), 105, 118, _t('Φέρε το γόνατο πιο κοντά στο στήθος.')); C_.at(h, 'kneeO', _t('Το άλλο πόδι τεντωμένο'), 140, 125, _t('Τέντωσε περισσότερο το άλλο πόδι.')); const d = h.R.t1 - h.R.t0; h.add(_t('Ρυθμός'), +d.toFixed(1), band(d, .9, .6), '″', _t('Κάνε την κίνηση πιο αργά.')); } }
});
export const groupOf = id => Object.keys(GROUPS).find(k => GROUPS[k].ids.includes(id)) || null;
export const isExp = id => { const G = GROUPS[groupOf(id)]; return !!G && (!!G.x || (G.xids || []).includes(id)); };
// Θέση κάμερας που χρειάζεται κάθε ομάδα. Γωνία σώματος ως προς την κάμερα: 0° = μπροστά ή πίσω, 90° = πλάι.
const VIEW_F = ['ohp', 'pull', 'latraise', 'cablelat', 'latpull', 'sideplank', 'open', 'fly', 'abduct', 'sidebend'], VIEW_D = ['bench', 'row', 'bulgarian'];
const viewOk = (gk, y, id) => VIEW_F.includes(gk) ? y < 38 : VIEW_D.includes(gk) ? y > 20 && (y < 84 || id === 'cablerow') : y > 42;
// Από τη γραμμή των ώμων στις συντεταγμένες βάθους του μοντέλου
export function bodyYaw(w) { if (!w) return null; const a = w[11], b = w[12], x = a.x - b.x, y = a.y - b.y, z = a.z - b.z, n = Math.hypot(x, y, z); return n ? deg(Math.asin(Math.min(1, Math.abs(z) / n))) : null; }
// Συχνότερα λάθη σε όλο το σετ: [{msg, k πόσες επαναλήψεις}], τα πιο συχνά πρώτα
export function setTips(reps) {
  const m = new Map(); reps.forEach(r => new Set(r.checks.filter(c => c.score != null && c.score < 1).map(c => c.msg)).forEach(x => m.set(x, (m.get(x) || 0) + 1)));
  return [...m].map(([msg, k]) => ({ msg, k })).sort((a, b) => b.k - a.k);
}
const restOf = (G, id) => typeof G.rest === 'function' ? G.rest(id) : G.rest || (id === 'deadlift' ? 'low' : 'high'); // deadlift: η επανάληψη ξεκινά από το πάτωμα
// Γενικός έλεγχος για τις ομάδες του πίνακα
function tableChecks(G, id, R) {
  const F = [...R.pre, ...R.frames, ...R.after], C = [];
  const ser = (k, X = F) => X.map((_, i) => { const w = X.slice(Math.max(0, i - 2), i + 3).map(f => f[k]).sort((x, y) => x - y); return w[w.length >> 1]; });
  const S = ser(G.sig), lo = Math.min(...S), hi = Math.max(...S), rg = hi - lo, high = !R.low;
  const rs = p => i => high ? S[i] >= hi - rg * p : S[i] <= lo + rg * p, pk = p => i => high ? S[i] <= lo + rg * p : S[i] >= hi - rg * p;
  const ix = [...S.keys()], r1 = rs(.1), p1 = pk(.1), pi = ix.filter(pk(.2)), top = S.indexOf(high ? lo : hi);
  // Αργό κομμάτι: από το 10% ως το 90% της τροχιάς (περίπου το 60% του χρόνου), όπως στις παραπάνω ομάδες
  let ecc = 0, a, b;
  if (G.ecc) { b = ix.find(i => p1(i) && ix.some(j => j < i && r1(j))); if (b != null) a = ix.filter(j => j < b && r1(j)).pop(); }
  else { b = ix.find(i => i > top && r1(i)); if (b != null) a = ix.filter(j => j < b && p1(j)).pop(); }
  if (a != null && b != null) ecc = (F[b].t - F[a].t) / .6;
  G.chk({ F, R, lo, hi, ecc, T: ser('torso').sort((x, y) => x - y)[F.length >> 1], pk: F.filter((_, i) => pk(.2)(i)), rs: F.filter((_, i) => r1(i)), hold: F[pi[pi.length - 1]].t - F[pi[0]].t, ser,
    min: k => Math.min(...ser(k)), max: k => Math.max(...ser(k)), range: k => { const v = ser(k); return Math.max(...v) - Math.min(...v); },
    med: (k, X) => { const w = X.map(f => f[k]).sort((x, y) => x - y); return w[w.length >> 1]; },
    add: (name, val, score, unit, msg) => C.push({ name, val, score, unit, msg }) }, id);
  return C;
}
export const repScore = C => { const k = C.filter(c => c.score != null); return Math.round(100 * k.reduce((a, c) => a + c.score, 0) / (k.length || 1)); };
const worst = C => C.filter(c => c.score != null && c.score < 1).sort((a, b) => a.score - b.score)[0];

// ---------- Ανιχνευτής επαναλήψεων ----------
export function createAnalyzer(id) {
  const G = GROUPS[groupOf(id)];
  const A = G.hold ? holdAnalyzer(id) : G.both ? bothSides(id) : repAnalyzer(id), push = A.push, f = steady();
  A.push = (lm, t, W, H) => push(f(lm, t), t, W, H);
  return A;
}
// Διάμεσος τριών καρέ σε κάθε σημείο: ένα μεμονωμένο λάθος καρέ (άλμα του σκελετού) δεν γίνεται επανάληψη
function steady() {
  const H = [], mid = (a, b, c) => Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
  return (lm, t) => {
    if (H.length && (t - H[H.length - 1].t > .5 || t < H[H.length - 1].t)) H.length = 0;
    H.push({ t, lm }); if (H.length > 3) H.shift(); if (H.length < 3) return lm;
    const [a, b, c] = H.map(h => h.lm);
    return c.map((p, i) => ({ ...p, x: mid(a[i].x, b[i].x, p.x), y: mid(a[i].y, b[i].y, p.y) }));
  };
}
const SMOOTH = ['knee', 'hip', 'elbow', 'elbowL', 'elbowR', 'body', 'lean', 'trunk', 'arm', 'armL', 'armR', 'wspan', 'kspan', 'reach', 'lat', 'elbowAvg', 'armAvg', 'wrUpAvg', 'kneeO', 'kneeSt', 'bodyFr'];
function repAnalyzer(id, fix) { // fix: σταθερή πλευρά (0 αριστερά, 1 δεξιά), αλλιώς αυτή που φαίνεται καλύτερα
  const gk = groupOf(id), G = GROUPS[gk];
  const rest = restOf(G, id);
  const keys = needOf(gk), A = { id, gk, rest, reps: [], state: 'idle', cur: null, sv: [0, 0], jit: [[], []], jb: [0, 0], ema: null, lowVis: 0, part: 0, st: [], pre: [], dir: 0, len: { thigh: [], shin: [] } };
  // Προσαρμοζόμενα όρια: από το εύρος των τελευταίων 12″, με αφετηρία την ακραία θέση ηρεμίας
  const W12 = []; let lim = G;
  const adapt = (v, t) => { W12.push([t, v]); while (t - W12[0][0] > 12) W12.shift(); const w = W12.map(x => x[1]).sort((a, b) => a - b), q = p => w[Math.round((w.length - 1) * p)], a = q(.03), b = q(.97), r = Math.max(b - a, G.ada);
    lim = rest === 'high' ? { hi: b - r * .3, lo: b - r * .62 } : { lo: a + r * .3, hi: a + r * .62 }; };
  const inRest = v => rest === 'high' ? v > lim.hi : v < lim.lo;
  const inWork = v => rest === 'high' ? v < lim.lo : v > lim.hi;
  const score = R => { R.checks = checks(gk, id, R);
    if (R.rel < .85) R.checks.unshift({ name: _t('Εύρος σε σχέση με το σετ'), val: Math.round(R.rel * 100), unit: '%', score: R.rel < .72 ? 0 : .5, msg: _t('Η κίνηση βγήκε μικρότερη από τις προηγούμενες. Κράτα ίδιο εύρος ως το τέλος, ακόμη κι αν χρειαστεί λιγότερο βάρος.') });
    R.score = repScore(R.checks); };
  let keep = null; // στον πίνακα η πλευρά αλλάζει μόνο με καθαρή διαφορά, ώστε να μη γίνεται ψεύτικη κίνηση από την εναλλαγή
  const sideNow = () => { if (fix != null) return fix; const b = A.sv[0] >= A.sv[1] ? 0 : 1; if (!G.chk) return b; if (keep == null || (b !== keep && A.sv[b] - A.sv[keep] > .1)) keep = b; return keep; };
  A.view = (lm, W, H) => measure(toPx(lm, W, H), sideNow(), keys, Math.sign(A.dir));
  A.push = (lm, t, W, H) => {
    const P = toPx(lm, W, H);
    // Σταθερή πλευρά για όλο το σετ: αυτή που φαίνεται καλύτερα κατά μέσο όρο
    [0, 1].forEach(s => {
      let q = visOf(P, s, keys);
      // Στις ομάδες του πίνακα μετράει και πόσο «τρέμει» η γωνία: ένα κρυμμένο μέλος συχνά βγαίνει ορατό αλλά με άλματα
      if (G.chk) { const v = measure(P, s, keys)[G.sig], j = A.jit[s]; if (j.length > 1 && v != null && !G.front) A.jb[s] = Math.max(A.jb[s] * .985, Math.min(.6, Math.abs(v - 2 * j[1] + j[0]) / 80)); q -= A.jb[s]; j.push(v); if (j.length > 2) j.shift(); }
      A.sv[s] = A.sv[s] * .95 + q * .05; });
    const side = sideNow();
    A.dir = A.dir * .95 + measure(P, side, keys).seen * .05; // σταθερή κατεύθυνση, χωρίς να αλλάζει πρόσημο από στιγμιαίο λάθος
    const m = measure(P, side, keys, Math.sign(A.dir));
    m.t = t; if (gk === 'ohp') m.elbow = (m.elbowL + m.elbowR) / 2;
    m.elbowAvg = (m.elbowL + m.elbowR) / 2; m.armAvg = (m.armL + m.armR) / 2; m.wrUpAvg = ((P[11].y + P[12].y) - (P[15].y + P[16].y)) / 2 / m.torso; m.knY = m.pts.kn.y;
    A.tor = A.tor ? A.tor * .97 + m.torso * .03 : m.torso; m.hipH = -(P[23].y + P[24].y) / 2 / A.tor; // ύψος λεκάνης σε μήκη κορμού
    if (m.vis < .5) { A.lowVis++; return m; } else A.lowVis = 0;
    // Sumo: τα γόνατα ανοίγουν προς την κάμερα και η γωνία τους δεν φαίνεται από το πλάι. Το βάθος βγαίνει από το πόσο κατέβηκε η λεκάνη σε σχέση με την όρθια θέση.
    if (id === 'sumosq') {
      const h = (P[27].y + P[28].y - P[23].y - P[24].y) / 2; A.st.push([t, h]); while (t - A.st[0][0] > 25) A.st.shift();
      const up = A.st.map(x => x[1]).sort((x, y) => x - y)[Math.floor((A.st.length - 1) * .95)]; if (up > 0 && h > 0) m.knee = 2 * deg(Math.asin(Math.min(1, h / up) * .99));
    }
    // Κανένας αγκώνας δεν ανοίγει πάνω από 400° το δευτερόλεπτο σε πίεση πάγκου: πιο απότομη αλλαγή είναι λάθος του σκελετού
    if (gk === 'bench' && A.ema && t - A.ema.t < .5) { const x = 400 * (t - A.ema.t); m.elbow = Math.max(A.ema.elbow - x, Math.min(A.ema.elbow + x, m.elbow)); }
    if (A.ema && t - A.ema.t < .5) SMOOTH.forEach(k => { m[k] = A.ema[k] * .45 + m[k] * .55; });
    A.ema = m;
    // Τα μήκη των οστών δεν αλλάζουν σε πλάγια λήψη: αν ο μηρός ή η κνήμη «μίκρυνε» πολύ, το γόνατο είναι κρυμμένο
    for (const k of ['thigh', 'shin']) { const L = A.len[k]; L.push(m[k]); if (L.length > 240) L.shift(); if (L.length > 10) { const r = m[k] / [...L].sort((a, b) => a - b)[Math.floor(L.length * .7)]; if (id !== 'sumosq' && (r < .72 || r > 1.35)) m.knOK = false; } }
    const v = m[G.sig]; if (G.ada) adapt(v, t);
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
    // d: πόσο μακριά είναι από την αρχική θέση (0) προς το τέλος της κίνησης (1), με βάση τα όρια
    const d = (rest === 'high' ? lim.hi - v : v - lim.lo) / (lim.hi - lim.lo);
    if (d > (c.far ?? -9)) c.far = d;
    if (inWork(v)) c.work = true;
    // Γύρισε τουλάχιστον ως τη μέση και ξαναμπαίνει στην κίνηση χωρίς να έχει τεντώσει: είναι νέα επανάληψη, όχι συνέχεια της ίδιας
    if (c.work && id !== 'hipthrust') { // εκεί ο δίσκος κρύβει τη λεκάνη και το σήμα τρέμει
      const s = rest === 'high' ? -1 : 1, top = A.reps.length ? mid(A.reps.map(r => r.span.top)) : c.frames[0][G.sig];
      if (c.end == null || (v - c.end) * s > 0) { if (!c.back) c.end = v; }
      const p = (v - top) / ((c.end - top) || 1);
      if (p < .5 && (!c.back || p < c.back.p)) c.back = { p, t, m };
      if (c.back && p > .8 && c.back.t - c.t0 >= .6 && t - c.back.t >= .25) {
        const k = c.frames.indexOf(c.back.m), next = c.frames.slice(k), t1 = c.back.t;
        c.frames = c.frames.slice(0, k + 1); done(c, t1, []);
        A.cur = { t0: t1, pre: [], frames: next, work: true, far: d, end: v }; return m;
      }
    }
    if (inRest(v)) {
      if (c.work && t - c.t0 >= .4) done(c, t, [m]);
      else if (!c.work && t - c.t0 >= .6 && (A.reps.length > 1 ? rel(span([...c.pre, ...c.frames])) > .35 : c.far > .5)) A.part++;
      A.cur = null; A.pre = [m]; A.state = 'rest';
    } else if (t - c.t0 > 20) { A.cur = null; A.state = 'idle'; } // πολύ μεγάλη κίνηση: όχι επανάληψη
    return m;
  };
  // Βάθος της κίνησης σε σχέση με τις προηγούμενες επαναλήψεις του σετ (1 = το συνηθισμένο)
  const mid = a => [...a].sort((x, y) => x - y)[a.length >> 1];
  const span = fr => { const V = fr.map(f => f[G.sig]), a = Math.min(...V), b = Math.max(...V); return rest === 'high' ? { top: b, end: a } : { top: a, end: b }; };
  function rel(sp) {
    if (A.reps.length < 2) return 1;
    const top = mid(A.reps.map(r => r.span.top)), end = mid(A.reps.map(r => r.span.end)); return (sp.end - top) / ((end - top) || 1);
  }
  function done(c, t, after) {
    const sp = span([...c.pre, ...c.frames]);
    const q = rel(sp); if (q < .6) { A.part++; return; } // μισή κίνηση: αναφέρεται στο τέλος, δεν μετράει
    const R = { n: A.reps.length + 1, t0: c.t0, t1: t, pre: c.pre, frames: c.frames, after, low: rest === 'low', side: c.frames[0].side, span: sp, rel: q };
    score(R); A.reps.push(R); A.onRep && A.onRep(R);
  }
  // Τέλος βίντεο ή σετ: αν η προσπάθεια είχε ολοκληρωθεί αλλά δεν φάνηκε η επιστροφή, η τελευταία επανάληψη μετράει
  A.end = () => { const c = A.cur; if (c && c.work && G.chk && !G.ecc) done(c, c.frames[c.frames.length - 1].t, []); A.cur = null; A.state = 'idle'; };
  return A;
}
// Μονόπλευρες και εναλλάξ ασκήσεις: ένας ανιχνευτής ανά πλευρά. Όταν κινούνται και οι δύο μαζί, κρατιέται μία επανάληψη.
function bothSides(id) {
  const gk = groupOf(id), G = GROUPS[gk], cs = [0, 1].map(s => repAnalyzer(id, s)), A = { id, gk, reps: [], state: 'idle', lowVis: 0 };
  const vis = R => R.frames.reduce((a, f) => a + f.vis, 0) / R.frames.length;
  const rank = R => G.prefer ? -Math.min(...R.frames.map(f => f[G.prefer])) : vis(R);
  const num = () => A.reps.sort((a, b) => a.t1 - b.t1).forEach((r, i) => { r.n = i + 1; });
  cs.forEach(c => { c.onRep = R => {
    const o = A.reps.find(r => r.side !== R.side && Math.min(r.t1, R.t1) - Math.max(r.t0, R.t0) > .5 * Math.min(r.t1 - r.t0, R.t1 - R.t0));
    if (o) { if (rank(R) > rank(o)) { A.reps[A.reps.indexOf(o)] = R; num(); } return; }
    A.reps.push(R); num(); A.onRep && A.onRep(R);
  }; });
  const pick = () => { const m = cs.map(c => c.state === 'move'); return m[0] !== m[1] ? cs[m[0] ? 0 : 1] : cs[cs[0].sv[0] >= cs[0].sv[1] ? 0 : 1]; };
  A.view = (...a) => pick().view(...a);
  A.push = (...a) => { const ms = cs.map(c => c.push(...a)), c = pick(); A.state = c.state; A.lowVis = Math.min(cs[0].lowVis, cs[1].lowVis); A.part = Math.min(cs[0].part, cs[1].part); return ms[cs.indexOf(c)]; };
  A.end = () => cs.forEach(c => c.end());
  return A;
}
// Σανίδες: μετράει χρόνο κράτησης αντί για επαναλήψεις
function holdAnalyzer(id) {
  const gk = groupOf(id), G = GROUPS[gk], keys = G.need, A = { id, gk, reps: [], state: 'idle', lowVis: 0, sv: [0, 0], ema: null }; let cur = null;
  const side = () => A.sv[0] >= A.sv[1] ? 0 : 1;
  const score = R => {
    const q = (k, p) => { const w = R.frames.map(f => f[k]).sort((a, b) => a - b); return w[Math.floor((w.length - 1) * p)]; }, b = q('body', .5), w = q('body', .08), sag = q('sag', .5), C = [];
    const bad = R.frames.slice().sort((x, y) => x.body - y.body)[Math.floor(R.frames.length * .08)];
    const tip = v => v > 0 ? _t('Σήκωσε λίγο τη λεκάνη· έχει πέσει κάτω από την ευθεία.') : id === 'plank' ? _t('Χαμήλωσε λίγο τη λεκάνη· είναι πάνω από την ευθεία.') : _t('Φέρε τη λεκάνη στην ευθεία ώμων–αστραγάλων.');
    C.push({ name: _t('Χρόνος κράτησης'), val: Math.round(R.t1 - R.t0), score: null, unit: '″' });
    C.push({ name: _t('Ευθεία σώματος'), val: r0(b), score: band(b, 163, 152), unit: '°', msg: tip(sag) });
    C.push({ name: _t('Ευθεία στην πιο δύσκολη στιγμή'), val: r0(w), score: band(w, 155, 145), unit: '°', msg: tip(bad.sag) });
    if (id === 'plank') { const e = q('elOff', .5); C.push({ name: _t('Αγκώνες κάτω από τους ώμους'), val: +e.toFixed(2), score: band(e, .25, .4), unit: _t('× κορμού'), msg: _t('Φέρε τους αγκώνες ακριβώς κάτω από τους ώμους.') }); }
    R.checks = C; R.score = repScore(C); };
  const close = () => { if (cur && cur.in) A.onRep && A.onRep(cur); cur = null; A.state = 'idle'; };
  A.view = (lm, W, H) => measure(toPx(lm, W, H), side(), keys);
  A.push = (lm, t, W, H) => {
    const P = toPx(lm, W, H); [0, 1].forEach(s => { A.sv[s] = A.sv[s] * .95 + visOf(P, s, keys) * .05; });
    const m = measure(P, side(), keys); m.t = t;
    if (m.vis < .5) A.lowVis++; else A.lowVis = 0;
    if (A.ema && t - A.ema.t < .5) ['body', 'lean', 'sag', 'elOff', 'elDrop'].forEach(k => { m[k] = A.ema[k] * .6 + m[k] * .4; });
    A.ema = m;
    const inPos = m.vis >= .5 && Math.abs(m.lean) > 50 && Math.abs(m.lean) < 130 && m.body > G.minBody && m.elDrop > .3 && m.knee > 135;
    if (inPos) { if (!cur) cur = { t0: t, frames: [], hold: true }; cur.frames.push(m); cur.t1 = t; A.state = 'hold';
      if (t - cur.t0 >= 2) { if (!cur.in) { cur.in = true; cur.n = A.reps.length + 1; score(cur); cur.st = t; A.reps.push(cur); } else if (t - cur.st >= .5) { cur.st = t; score(cur); } } }
    else if (cur && t - cur.t1 > 1) close(); // μικρή διακοπή κάτω από 1″ δεν σπάει το κράτημα
    return m;
  };
  A.end = () => { if (cur && cur.in) score(cur); close(); };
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
#tq .exp{border:1px solid #f2c14e;color:#f2c14e;border-radius:10px;padding:8px 10px;font-size:13px}
#tq .live{display:grid;grid-template-columns:1fr auto;gap:2px 10px;font-size:13px}
#tq .live span:nth-child(even){text-align:right;font-variant-numeric:tabular-nums;font-weight:700}
#tq label.tb input{position:absolute;opacity:0;width:1px;height:1px}
`;
const el = (h) => { const d = document.createElement('div'); d.innerHTML = h.trim(); return d.firstChild; };
const SIGN = { knee: _t('Γόνατο'), hip: _t('Ισχίο'), elbow: _t('Αγκώνας'), body: _t('Ευθεία σώματος'), lean: _t('Κλίση κορμού'), elbowL: _t('Αριστερός αγκώνας'), elbowR: _t('Δεξιός αγκώνας'), arm: _t('Βραχίονας'), armL: _t('Αριστερό χέρι'), armR: _t('Δεξί χέρι'), wspan: _t('Άνοιγμα χεριών'), kspan: _t('Άνοιγμα γονάτων'), lat: _t('Πλάγια κλίση') };
SIGN.kneeSt = _t('Μπροστινό γόνατο');
const SPAN = ['wspan', 'kspan'], fmtSig = (k, v) => SPAN.includes(k) ? v.toFixed(1) + _t('× ώμων') : Math.round(v) + '°';

// onSave(αποτέλεσμα): καλείται μία φορά στο τέλος κάθε σετ· επιστρέφει συνάρτηση που το αναιρεί
export function open(id, name, onClose, onSave) {
  if (!groupOf(id)) return;
  if (!document.getElementById('tq-css')) { const s = document.createElement('style'); s.id = 'tq-css'; s.textContent = css; document.head.appendChild(s); }
  close();
  const G = GROUPS[groupOf(id)];
  const root = el(`<div id="tq" role="dialog" aria-modal="true" aria-label="${_t('Ανάλυση τεχνικής:')} ${name}">
   <div class="bar">${_t('<b>Ανάλυση τεχνικής · {0}</b>',name)}<button class="tb" data-q="close" aria-label="${_t('Κλείσιμο')}">✕</button></div>
   <div class="body">
    <div style="display:grid;gap:10px">
     <div style="display:flex;gap:8px;flex-wrap:wrap">
      <label class="tb">${_t('Βίντεο από τη συσκευή')}<input type="file" accept="video/*" data-q="file"></label>
      <button class="tb" data-q="cam">${_t('Ζωντανά με κάμερα')}</button>
      <button class="tb" data-q="flip" hidden>${_t('Αλλαγή κάμερας')}</button>
      <button class="tb" data-q="voice" aria-pressed="false">${_t('Φωνή: όχι')}</button>
     </div>
     ${isExp(id) ? ('<p class="exp">'+_t('<b>Πειραματική.</b> Σε αυτή την άσκηση η κάμερα χάνει πιο εύκολα αρθρώσεις (μηχάνημα, πάγκος ή κίνηση στο πάτωμα). Οι επαναλήψεις και ο βαθμός μπορεί να βγουν λάθος.')+'</p>') : ''}
     <div class="stage"><video playsinline muted></video><canvas></canvas><p class="msg" data-q="msg">${G.setup}</p></div>
     <p class="mut">${_t('Η ανάλυση γίνεται μόνο σε αυτή τη συσκευή· το βίντεο δεν αποθηκεύεται ούτε ανεβαίνει. Οι μετρήσεις είναι εκτίμηση από μία κάμερα (2D): η καμπύλη της πλάτης δεν μετριέται, και ό,τι κρύβεται πίσω από δίσκους ή όργανα μπορεί να βγει λάθος.')}</p>
    </div>
    <div class="pan" data-q="pan">
     <div class="big"><span class="sc" data-q="score">—</span><span class="mut" data-q="sub">${G.hold ? _t('Βαθμός κράτησης (0–100)') : _t('Βαθμός τελευταίας επανάληψης (0–100)')}</span></div>
     <div><span class="mut">${G.hold ? _t('Κρατήματα') : _t('Επαναλήψεις')}</span><div class="reps" data-q="reps"></div></div>
     <div><span class="mut">${_t('Τώρα')}</span><div class="live" data-q="live"></div></div>
     <div data-q="det"></div>
     <p class="mut" data-q="saved" role="status" hidden></p>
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
    else if (k === 'undo') { T.undo && T.undo(); T.undo = null; q('saved').textContent = _t('Δεν κρατήθηκε στα Στατιστικά.'); }
    else if (k === 'cam') T.src === 'cam' ? endCam() : startCam();
    else if (k === 'flip') { T.facing = T.facing === 'environment' ? 'user' : 'environment'; startCam(); }
    else if (k === 'voice') { T.voice = !T.voice; b.textContent = _t('Φωνή: ') + (T.voice ? _t('ναι') : _t('όχι')); b.setAttribute('aria-pressed', T.voice); b.classList.toggle('on', T.voice); }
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

  // Κανονικά φορτώνει το ακριβές μοντέλο (full). Σε συσκευή που δεν το προλαβαίνει γυρίζει στο ελαφρύ (lite).
  async function ensureModel() {
    if (T.lm && T.lite === LITE) return;
    if (T.lm) { T.lm.close(); T.lm = null; }
    const lite = LITE;
    msg(_t('Φόρτωση μοντέλου στάσης (περίπου 25 MB, μόνο την πρώτη φορά)…'));
    const { FilesetResolver, PoseLandmarker } = await import(VENDOR + 'vision_bundle.mjs');
    const fs = await FilesetResolver.forVisionTasks(VENDOR + 'wasm');
    const opt = d => ({ baseOptions: { modelAssetPath: VENDOR + (lite ? 'pose_landmarker_lite.task' : 'pose_landmarker_full.task'), delegate: d }, runningMode: 'VIDEO', numPoses: 1,
      minPoseDetectionConfidence: .5, minPosePresenceConfidence: .5, minTrackingConfidence: .5 });
    let lm; try { lm = await PoseLandmarker.createFromOptions(fs, opt('GPU')); }
    catch (e) { lm = await PoseLandmarker.createFromOptions(fs, opt('CPU')); }
    if (dead() || T.lm) lm.close(); else { T.lm = lm; T.lite = lite; T.ts = 0; }
  }
  function reset() {
    T.A = createAnalyzer(id); T.sel = null; T.mode = 'an'; T.stopAt = null; T.cost = 0; T.yaw = null; T.vw = [0, 0]; T.off = 0; T.fr = 0; lastMT = -1; T.saved = false; T.undo = null; q('saved').hidden = true;
    T.A.onRep = R => { T.sel = null; if (T.src === 'cam') setTimeout(() => { if (!dead()) say(R); }, 500); };
    cx.clearRect(0, 0, cv.width, cv.height); q('live').innerHTML = ''; paint();
  }
  // Τέλος σετ: κλείνει η τελευταία επανάληψη και το αποτέλεσμα πηγαίνει μία φορά στα Στατιστικά
  function endSet() {
    if (T.saved) return; T.A.end && T.A.end(); const R = T.A.reps; if (!R.length) return;
    T.saved = true; if (!onSave) return;
    const o = { n: R.length, s: Math.round(R.reduce((a, r) => a + r.score, 0) / R.length) };
    if (G.hold) o.h = Math.round(Math.max(...R.map(r => r.t1 - r.t0)));
    if (T.fkey) o.k = T.fkey;
    T.undo = onSave(o); q('saved').innerHTML = (_t('Αποθηκεύτηκε στα Στατιστικά.')+' <button class="tb" data-q="undo">'+_t('Αναίρεση')+'</button>'); q('saved').hidden = false;
  }
  T.endSet = endSet;
  function stopSrc() {
    cancelAnimationFrame(T.raf); T.raf = 0; T.src = null;
    if (T.stream) { T.stream.getTracks().forEach(t => t.stop()); T.stream = null; }
    if (T.wake) { T.wake.release().catch(() => { }); T.wake = null; }
    video.onended = video.onerror = null; video.pause(); video.srcObject = null; video.removeAttribute('src'); video.load(); video.controls = false; video.playbackRate = 1;
    if (T.url) { URL.revokeObjectURL(T.url); T.url = null; }
    q('flip').hidden = true; q('cam').textContent = _t('Ζωντανά με κάμερα'); q('cam').classList.remove('on');
  }
  T.stopSrc = stopSrc;
  // Κάθε νέα πηγή ακυρώνει όποια φόρτωση ήταν σε εξέλιξη
  async function prep() {
    if (T.src === 'cam') endSet(); stopSrc(); reset(); T.fkey = null; const j = ++T.job;
    try { await ensureModel(); } catch (e) { if (!dead()) msg(_t('Δεν φόρτωσε το μοντέλο στάσης. Έλεγξε τη σύνδεση και δοκίμασε ξανά.')); return false; }
    return !dead() && j === T.job && j;
  }
  async function startFile(f) {
    const j = await prep(); if (!j) return;
    T.fkey = [f.size, f.lastModified].join('-'); T.src = 'file'; T.url = URL.createObjectURL(f); msg(_t('Ετοιμασία…'));
    video.onended = () => { if (T.mode === 'an') finish(); };
    video.onerror = () => msg(_t('Ο browser δεν μπορεί να ανοίξει αυτό το βίντεο. Δοκίμασε MP4 (H.264).'));
    // Πρώτα «ζέσταμα» του μοντέλου στο πρώτο καρέ, αλλιώς το βίντεο προχωράει και χάνεται η πρώτη επανάληψη
    await new Promise(r => { video.onloadeddata = r; video.src = T.url; video.load(); setTimeout(r, 4000); });
    if (dead() || j !== T.job) return;
    if (video.error) return;
    try { for (let i = 0; i < 3; i++) { const c0 = performance.now(); T.lm.detectForVideo(video, T.ts += 33); T.cost = performance.now() - c0; } } catch (e) { }
    if (!LITE && T.cost > 350) { LITE = true; try { await ensureModel(); } catch (e) { LITE = false; try { await ensureModel(); } catch (e2) { return msg(_t('Δεν φόρτωσε το μοντέλο στάσης. Έλεγξε τη σύνδεση και δοκίμασε ξανά.')); } } if (dead() || j !== T.job) return; T.cost = 100; }
    msg(''); setRate(); loop();
    await video.play().catch(() => { if (!dead() && !video.error) { video.controls = true; msg(_t('Πάτα αναπαραγωγή για να ξεκινήσει η ανάλυση.')); } });
  }
  async function startCam() {
    if (!navigator.mediaDevices?.getUserMedia) return msg(_t('Η κάμερα δεν είναι διαθέσιμη σε αυτόν τον browser.'));
    const j = await prep(); if (!j) return;
    let st; try { st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: T.facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }); }
    catch (e) { if (!dead()) msg(_t('Δεν δόθηκε πρόσβαση στην κάμερα. Επίτρεψέ την από τις ρυθμίσεις του browser.')); return; }
    if (dead() || j !== T.job) return st.getTracks().forEach(t => t.stop());
    T.stream = st; T.src = 'cam'; video.srcObject = st; q('flip').hidden = false; q('cam').textContent = _t('Τέλος σετ'); q('cam').classList.add('on');
    navigator.wakeLock?.request('screen').then(w => { if (dead() || T.src !== 'cam') w.release(); else T.wake = w; }).catch(() => { });
    msg(G.setup + _t(' Ξεκίνα όταν δεις τον σκελετό πάνω σου.'));
    setTimeout(() => { if (!dead() && T.src === 'cam' && q('msg').textContent.startsWith(G.setup)) msg(''); }, 8000);
    loop(); await video.play().catch(() => { });
  }
  function endCam() { endSet(); stopSrc(); cx.clearRect(0, 0, cv.width, cv.height); q('live').innerHTML = ''; paint(true); msg(T.A.reps.length ? '' : (G.hold ? _t('Δεν μετρήθηκε κράτημα. ') : _t('Δεν μετρήθηκε καμία επανάληψη. ')) + G.setup); }
  // Αργή συσκευή: το βίντεο παίζει πιο αργά, ώστε να αναλύονται περίπου 15 καρέ ανά δευτερόλεπτο βίντεο
  function setRate() { const r = Math.max(.1, Math.min(1, Math.round(500 / (T.cost + 15)) / 10)); if (Math.abs(r - video.playbackRate) > .05) video.playbackRate = r; }
  let lastMT = -1;
  function loop() {
    T.raf = requestAnimationFrame(loop);
    if (!T.lm || !video.videoWidth || video.readyState < 2) return;
    const mt = T.src === 'cam' ? performance.now() / 1000 : video.currentTime;
    if (mt === lastMT) return;
    if (T.stopAt != null && mt >= T.stopAt) { video.pause(); T.stopAt = null; }
    const W = video.videoWidth, H = video.videoHeight;
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    // Ο tracker θέλει χρόνους που αυξάνονται πάντα, ακόμη κι όταν το βίντεο γυρίζει πίσω
    T.ts += lastMT >= 0 && mt > lastMT ? Math.max(1, Math.round((mt - lastMT) * 1000)) : 33; lastMT = mt;
    const c0 = performance.now(); let res; try { res = T.lm.detectForVideo(video, T.ts); } catch (e) { return; }
    if (T.src === 'file' && T.mode === 'an') { T.cost = T.cost * .9 + (performance.now() - c0) * .1; setRate(); }
    // Ζωντανά: τα πρώτα καρέ είναι ζέσταμα. Αν μετά βγαίνουν κάτω από 9 καρέ το δευτερόλεπτο και δεν έχει αρχίσει το σετ, αλλάζει μοντέλο.
    if (T.src === 'cam' && !LITE && !T.A.reps.length) {
      T.fr = (T.fr || 0) + 1; if (T.fr > 8) T.cost = T.fr === 9 ? performance.now() - c0 : T.cost * .85 + (performance.now() - c0) * .15;
      if (T.fr === 24 && T.cost > 110) { LITE = true; const s0 = q('msg').textContent; ensureModel().then(() => { if (!dead() && T.src === 'cam') msg(s0); }, () => { LITE = false; ensureModel().catch(() => msg(_t('Δεν φόρτωσε το μοντέλο στάσης. Έλεγξε τη σύνδεση και δοκίμασε ξανά.'))); }); return; }
    }
    cx.clearRect(0, 0, W, H);
    const lm = res.landmarks && res.landmarks[0];
    if (!lm) { q('live').innerHTML = ('<span>'+_t('Δεν φαίνεται άτομο')+'</span><span></span>'); return; }
    const m = T.mode === 'an' ? T.A.push(lm, mt, W, H) : T.A.view(lm, W, H);
    if (m.vis >= .5) { draw(m, W, H); live(m); }
    if (T.mode !== 'an') return;
    const y = m.vis >= .5 ? bodyYaw(res.worldLandmarks && res.worldLandmarks[0]) : null, wrong = _t('Η κάμερα δεν είναι στη σωστή θέση. ');
    if (y != null) { T.yaw = T.yaw == null ? y : T.yaw * .93 + y * .07; T.vw[1]++; if (!viewOk(T.A.gk, T.yaw, id)) T.vw[0]++; }
    // Προειδοποίηση μόνο όταν η λάθος θέση κρατάει, όχι σε μια στιγμιαία στροφή
    T.off = y != null && !viewOk(T.A.gk, T.yaw, id) ? (T.off || 0) + 1 : 0;
    if (T.off > 20) msg(wrong + G.setup); else if (!T.off && q('msg').textContent.startsWith(wrong)) msg('');
    const key = T.A.reps.map(r => r.score + (r.hold ? ':' + Math.round(r.t1 - r.t0) : '')).join();
    if (key !== T.key) { T.key = key; paint(); }
    if (T.A.lowVis > 20) msg(_t('Δεν φαίνεται καλά το σώμα. ') + G.setup); else if (q('msg').textContent.startsWith(_t('Δεν φαίνεται'))) msg('');
  }
  function finish() {
    endSet(); T.mode = 'rev'; video.controls = true; video.playbackRate = 1; paint(true);
    msg(T.A.reps.length ? '' : (G.hold ? _t('Δεν μετρήθηκε κράτημα. ') : _t('Δεν μετρήθηκε καμία επανάληψη. ')) + G.setup);
  }

  function draw(m, W, H) {
    const p = m.pts, s = Math.max(W, H) / 640, G2 = GROUPS[T.A.gk], nd = needOf(T.A.gk), legs = nd.includes('kn') || nd.includes('an');
    const line = (a, b, c) => { cx.strokeStyle = c; cx.lineWidth = 5 * s; cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(a.x, a.y); cx.lineTo(b.x, b.y); cx.stroke(); };
    // Κάθετη γραμμή από το μέσο του πέλματος (αναφορά για τη διαδρομή του βάρους)
    if (['hinge', 'squat'].includes(T.A.gk)) { cx.setLineDash([8 * s, 8 * s]); line({ x: p.mid.x, y: 0 }, { x: p.mid.x, y: H }, '#ffffff66'); cx.setLineDash([]); }
    const lastR = T.A.reps[T.A.reps.length - 1];
    const bad = lastR ? lastR.score < 70 : false;
    const acc = '#c7f45a', arm = bad ? '#ff6b7d' : '#ff5c8a';
    line(p.sh, p.hip, acc);
    if (legs) { line(p.hip, p.kn, acc); line(p.kn, p.an, acc); line(p.an, p.heel, acc); line(p.heel, p.toe, acc); }
    if (T.A.gk === 'ohp' || (G2.front && !G2.show)) { const o = p.other; line(o.sh, o.el, arm); line(o.el, o.wr, arm); if (legs) { line(o.sh, o.hip, acc); line(o.hip, o.kn, acc); } }
    line(p.sh, p.el, arm); line(p.el, p.wr, arm);
    const jt = { knee: p.kn, kneeSt: p.knSt, trunk: p.hip, hip: p.hip, body: p.hip, lat: p.hip, elbow: p.el, elbowAvg: p.el, arm: p.sh, armAvg: p.sh, wspan: p.wr, kspan: p.kn }[G2.show || G2.sig];
    [p.sh, p.el, p.wr, p.hip, ...(legs ? [p.kn, p.an] : [])].forEach(j => { cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(j.x, j.y, (j === jt ? 9 : 5) * s, 0, 7); cx.fill(); });
    cx.font = `700 ${22 * s}px Inter,system-ui,sans-serif`; cx.fillStyle = '#fff'; cx.strokeStyle = '#000'; cx.lineWidth = 4 * s;
    const v = G2.sig === 'trunk' ? Math.abs(m.lean) : m[G2.show || { elbowAvg: 'elbow', armAvg: 'arm' }[G2.sig] || G2.sig], t = fmtSig(G2.sig, v); cx.strokeText(t, jt.x + 14 * s, jt.y - 10 * s); cx.fillText(t, jt.x + 14 * s, jt.y - 10 * s);
  }
  function live(m) {
    const keys = { squat: ['knee', 'hip', 'lean'], hinge: ['lean', 'hip', 'knee'], ohp: ['elbowL', 'elbowR'], bench: ['elbow'], pushup: ['elbow', 'body'], pull: ['elbow'] }[T.A.gk] || G.live;
    q('live').innerHTML = keys.map(k => `<span>${SIGN[k]}</span><span>${fmtSig(k, m[k])}</span>`).join('') +
      `<span>${_t('Φάση')}</span><span>${T.A.state === 'hold' ? _t('κράτημα') : T.A.state === 'move' ? _t('κίνηση') : T.A.state === 'rest' ? _t('αρχική θέση') : _t('αναμονή')}</span>`;
  }
  function paint(end) {
    const A = T.A, R = A.reps, r = T.sel != null ? R[T.sel - 1] : R[R.length - 1];
    q('score').textContent = r ? r.score : '—';
    q('score').className = 'sc ' + (r ? (r.score >= 85 ? 'ok' : r.score >= 60 ? 'mid' : 'bad') : '');
    q('sub').textContent = r ? `${G.hold ? _t('Κράτημα') : _t('Επανάληψη')} ${r.n} ${_t('από')} ${R.length}` + (end && R.length ? ` ${_t('· μέσος όρος')} ${Math.round(R.reduce((a, x) => a + x.score, 0) / R.length)}` : '') : G.hold ? _t('Βαθμός κράτησης (0–100)') : _t('Βαθμός τελευταίας επανάληψης (0–100)');
    q('reps').innerHTML = R.length ? R.map(x => `<button class="rp${r === x ? ' sel' : ''}" data-q="rep" data-n="${x.n}">${x.hold ? Math.round(x.t1 - x.t0) + '″' : x.n + _t('η')}<b class="${x.score >= 85 ? 'ok' : x.score >= 60 ? 'mid' : 'bad'}">${x.score}</b></button>`).join('') : `<span class="mut">${G.hold ? _t('Κανένα ακόμη.') : _t('Καμία ακόμη.')}</span>`;
    if (!r) { q('det').innerHTML = ''; return; }
    const w = worst(r.checks);
    const tips = end && R.length > 1 ? setTips(R).slice(0, 2) : [], badView = end && T.vw[1] > 20 && T.vw[0] / T.vw[1] > .4;
    q('det').innerHTML = `${end && A.part ? `<p class="mut" style="margin-bottom:8px">${_t('Μισές κινήσεις που δεν μετρήθηκαν: {0}', A.part)}</p>` : ''}${badView ? `<p class="exp" style="margin-bottom:8px">${_t('Η λήψη δεν ήταν από τη θέση που χρειάζεται η άσκηση, οπότε οι γωνίες μπορεί να είναι λάθος.')} ${G.setup}</p>` : ''}${tips.length ? `<div style="margin-bottom:10px"><span class="mut">${_t('Τι να προσέξεις στο επόμενο σετ')}</span>${tips.map(t => `<p style="margin-top:4px">${t.msg} <span class="mut">${_t('({0} από {1} επαναλήψεις)', t.k, R.length)}</span></p>`).join('')}</div>` : ''}<span class="mut">${G.hold ? _t('Έλεγχοι κρατήματος') : _t('Έλεγχοι επανάληψης')} ${r.n}</span><table>${r.checks.map(c => `<tr><td><span class="${c.score == null ? 'mut' : c.score === 1 ? 'ok' : c.score ? 'mid' : 'bad'}">${c.score == null ? '–' : c.score === 1 ? '✓' : c.score ? '~' : '✗'}</span> ${c.name}</td><td class="v">${c.val}${/^[°″]/.test(c.unit) ? c.unit : c.unit ? ' ' + c.unit : ''}</td></tr>`).join('')}</table>
      ${w ? `<p class="tip" style="margin-top:8px">${w.msg}</p>` : `<p class="ok" style="margin-top:8px">${G.hold ? _t('Καλό κράτημα.') : _t('Καλή επανάληψη.')}</p>`}`;
  }
  function say(R) {
    if (!T.voice || !window.speechSynthesis) return;
    const w = worst(R.checks);
    const u = new SpeechSynthesisUtterance(`${R.n}. ${w ? w.msg.split(/[.:·]/)[0] : R.hold ? _t('Καλό') : _t('Καλή')}`);
    u.lang = EN ? 'en-GB' : 'el-GR'; u.rate = 1.05; speechSynthesis.cancel(); speechSynthesis.speak(u);
  }
  paint(); root.querySelector('[data-q="close"]').focus();
}

export function close() {
  if (!TQ) return;
  const T = TQ; if (T.src === 'cam') T.endSet(); T.stopSrc(); TQ = null; window.removeEventListener('keydown', T.onKey, true);
  if (window.speechSynthesis) speechSynthesis.cancel();
  if (T.lm) try { T.lm.close(); } catch (e) { }
  T.root.remove(); T.onClose && T.onClose();
}
