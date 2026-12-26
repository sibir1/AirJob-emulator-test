'use strict';
/* AirJob — appointments, clients, AC units & periodic service for HVAC technicians. Denis Air Tech.
   Vanilla JS, offline-first (IndexedDB via data.js), runs in the Android WebView or iOS WKWebView wrapper (bridge window.AMB) or any browser. */
const APP_VERSION = '0.6.32';
const IS_TEST_BUILD = String(APP_VERSION).includes('-test');
const QS = new URLSearchParams(location.search);
const NATIVE = window.AMB || null;
(function markTestBuild() {
  if (!IS_TEST_BUILD) return;
  document.documentElement.setAttribute('data-test-build', '1');
  const el = document.getElementById('spTest');
  if (el) el.hidden = false;
})();
const testChip = () => IS_TEST_BUILD ? '<span class="test-chip" title="test build">TEST</span>' : '';
const DEMO = QS.get('demo') === '1';
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const ds = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const dayStr = s => { const m = String(s || '').match(/^(\d{4}-\d{2}-\d{2})/); return m ? m[1] : ''; };   // YYYY-MM-DD from a date or an ISO timestamp (never use toISOString().slice for local calendar days)
const pd = s => { const [y, m, d] = (dayStr(s) || String(s || '')).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const today = () => ds(new Date());
const visitDay = j => dayStr((j && j.done && j.doneAt) ? j.doneAt : (j && j.date)) || (j && j.date) || '';   // completed → real completion day; else scheduled day
const addDays = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return ds(d); };
const addMonths = (s, n) => { const d = pd(s), day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); d.setDate(Math.min(day, last)); return ds(d); };
const dow = s => pd(s).getDay();
const toMin = s => { if (!s) return 0; const [h, m] = String(s).split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const fromMin = m => pad(Math.floor(m / 60) % 24) + ':' + pad(m % 60);
const durHours = min => { const h = num(min) / 60; return isFinite(h) && h > 0 ? Math.round(h * 100) / 100 : 1; };
const fmtDurHours = min => String(durHours(min));
const hoursToMin = h => { const n = num(h); return !n || n <= 0 ? 60 : Math.max(60, Math.round(n * 60)); };
const stepDurHours = (h, dir) => { const x = num(h); const next = dir > 0 ? Math.ceil((x + 1e-6) * 2) / 2 : Math.floor((x - 1e-6) * 2) / 2; return Math.max(1, next); };
function syncJobEnd() { const end = $('#jEnd'); if (end && typeof F !== 'undefined' && F) end.textContent = t('until') + ' ' + fromMin(toMin(F.start) + num(F.duration)); }
function syncEvEnd() { const end = $('#eEnd'); if (end && typeof EF !== 'undefined' && EF) end.textContent = t('until') + ' ' + fromMin(toMin(EF.start) + evDur(EF)); }
const daysBetween = (a, b) => Math.round((pd(b) - pd(a)) / 864e5);
const num = v => { const n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : 0; };
const LS = { get: k => { try { return localStorage.getItem('am_' + k); } catch (e) { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem('am_' + k) : localStorage.setItem('am_' + k, v); } catch (e) {} } };

/* ---------- language & currency ---------- */
const LANGS = ['ru', 'uk', 'en', 'he'];
const LANG_NAME = { ru: 'Русский', uk: 'Українська', en: 'English', he: 'עברית' };
const LOCALE = { ru: 'ru-RU', uk: 'uk-UA', en: 'en-GB', he: 'he-IL' };
const CURRENCIES = [['RUB', '₽'], ['USD', '$'], ['EUR', '€'], ['ILS', '₪'], ['UAH', '₴']];
const CUR_FACTOR = { ILS: 1, USD: 0.27, EUR: 0.25, RUB: 22, UAH: 11 };   // demo/preset price scaling from ILS
function sysLang() {
  let l = '';
  try { if (NATIVE && NATIVE.sysLang) l = NATIVE.sysLang(); } catch (e) {}
  if (!l) l = (navigator.languages && navigator.languages[0]) || navigator.language || 'en';
  l = String(l).toLowerCase().slice(0, 2);
  if (l === 'iw') l = 'he';
  return LANGS.includes(l) ? l : 'en';
}
const defCurrency = l => ({ ru: 'RUB', uk: 'UAH', he: 'ILS', en: 'USD' }[l] || 'USD');
const defWeekStart = l => l === 'he' ? 0 : 1;   // Sunday in Israel / Hebrew UI; Monday elsewhere
function weekStart() {
  const w = S() && S().weekStart;
  return (w === 0 || w === 1 || w === 6) ? w : defWeekStart(lang);
}
const DEF_CC = '';   // last resort only when device and locale have no country (never assume +972)
/** ISO 3166-1 alpha-2 → calling-code digits (no '+'). Used when the native SIM/network code is missing. */
const CC_BY_ISO = { IL:'972', PS:'970', JO:'962', LB:'961', EG:'20', TR:'90', SA:'966', AE:'971', QA:'974', KW:'965', BH:'973', OM:'968', IQ:'964', IR:'98',
  UA:'380', RU:'7', BY:'375', MD:'373', KZ:'7', UZ:'998', GE:'995', AM:'374', AZ:'994',
  US:'1', CA:'1', GB:'44', IE:'353', DE:'49', FR:'33', ES:'34', IT:'39', PT:'351', NL:'31', BE:'32', CH:'41', AT:'43', PL:'48', CZ:'420', SK:'421', HU:'36', RO:'40', BG:'359', GR:'30', SE:'46', NO:'47', DK:'45', FI:'358', LT:'370', LV:'371', EE:'372', RS:'381', HR:'385', SI:'386', BA:'387', MK:'389', AL:'355',
  AU:'61', NZ:'64', IN:'91', PK:'92', BD:'880', LK:'94', CN:'86', JP:'81', KR:'82', TW:'886', HK:'852', SG:'65', MY:'60', TH:'66', VN:'84', ID:'62', PH:'63',
  BR:'55', MX:'52', AR:'54', CL:'56', CO:'57', PE:'51', ZA:'27', NG:'234', KE:'254', MA:'212' };
function localeCc() {
  const langs = [];
  try { if (NATIVE && NATIVE.sysLang) langs.push(NATIVE.sysLang()); } catch (e) {}
  try { (navigator.languages || []).forEach(x => langs.push(x)); if (navigator.language) langs.push(navigator.language); } catch (e) {}
  for (const raw of langs) {
    const s = String(raw || '');
    const m = s.match(/[-_]([A-Za-z]{2})$/);
    if (m && CC_BY_ISO[m[1].toUpperCase()]) return CC_BY_ISO[m[1].toUpperCase()];
    const lang = s.toLowerCase().replace('iw', 'he').slice(0, 2);
    if (lang === 'he') return '972';
    if (lang === 'uk') return '380';
    if (lang === 'ru') return '7';
  }
  return '';
}
/** Calling code from the native bridge (SIM → network → locale), then the UI/device locale. Empty if unknown — user can set it in Settings. */
function deviceCc() {
  try {
    if (window.AMB && typeof window.AMB.dialCc === 'function') {
      const v = String(window.AMB.dialCc() || '').replace(/\D/g, '');
      if (v) return v;
    }
  } catch (e) {}
  return localeCc() || DEF_CC;
}
const defCC = () => deviceCc();
const OLD_DEF_CC = { ru: '7', uk: '380' };   // auto-defaults before 0.3.9 (never typed by the user)

/* ---------- monetization: in-app 14-day trial + Play Billing Pro (sub airjob_pro monthly/yearly, inapp airjob_pro_lifetime) ---------- */
const FREE_CLIENT_LIMIT = 15, TRIAL_DAYS = 14, DAY_MS = 86400000, TRIAL_MS = TRIAL_DAYS * DAY_MS;
const PRO_PRIVACY = 'https://denisairtech.com/airjob/privacy/', PRO_TERMS = 'https://denisairtech.com/airjob/terms/';
const PRO_SKU_SUB = 'airjob_pro', PRO_SKU_LIFE = 'airjob_pro_lifetime';
let _proProducts = null;
const BR = () => window.AMB || null;   // read at call time (tests mock window.AMB)
/** True only inside the iOS WKWebView wrapper (AMB.platform === 'ios'). Play in-app updates are hidden there. */
function isIosNative() {
  try {
    const a = BR() || NATIVE;
    if (!a) return false;
    if (a.platform === 'ios') return true;
    if (typeof a.platform === 'function' && a.platform() === 'ios') return true;
  } catch (e) {}
  return false;
}
function trialStart() { return num(S() && S().firstLaunch) || 0; }
function isTrialActive() { const t0 = trialStart(); return !t0 || Date.now() < t0 + TRIAL_MS; }
function trialDaysLeft() { const t0 = trialStart(); return t0 ? Math.max(0, Math.ceil((t0 + TRIAL_MS - Date.now()) / DAY_MS)) : TRIAL_DAYS; }
function isPro() { const s = S(); return !!(s && (s.proLifetime || s.proSub)); }
function canAddClient() { return isPro() || isTrialActive() || clients().length < FREE_CLIENT_LIMIT; }
// entitlement from Play (or the cached copy): Pro = active subscription OR lifetime owned. Cached in settings so it works offline.
// 0.6.19: proPlan is only what the bridge reports; Play does not tell the period after a reinstall / restore, so unknown stays '' (never a guessed «monthly»)
function applyEntitlement(o) {
  const s = S(); if (!s || !o || typeof o !== 'object') return false;
  const before = s.firstLaunch;
  if (o.firstLaunch && num(o.firstLaunch) > 0 && (!s.firstLaunch || num(o.firstLaunch) < num(s.firstLaunch))) s.firstLaunch = num(o.firstLaunch);
  if (o.ready === false) return before !== s.firstLaunch;   // billing not connected: keep the cached state (offline)
  const plan = o.sub && ['monthly','yearly'].includes(o.plan) ? o.plan : '';
  const ch = before !== s.firstLaunch || !!s.proSub !== !!o.sub || !!s.proLifetime !== !!o.lifetime ||
    (s.proPlan || '') !== plan || !!s.proPending !== !!o.pending;
  if (!ch) return false;
  s.proSub = !!o.sub; s.proLifetime = !!o.lifetime; s.proPlan = plan; s.proPending = !!o.pending; s.proChecked = Date.now();
  return ch;
}
async function ensureFirstLaunch() {
  const s = S(); let nat = 0;
  try { const b = BR(); if (b && b.getFirstLaunchMs) nat = Math.round(num(b.getFirstLaunchMs())); } catch (e) {}
  const loc = num(s.firstLaunch);
  const t0 = nat && loc ? Math.min(nat, loc) : (nat || loc || Date.now());
  if (t0 !== loc) { s.firstLaunch = t0; await Repo.saveSettings(s); }
  try { const b = BR(); if (b && b.setFirstLaunchMs && t0 !== nat) b.setFirstLaunchMs(t0); } catch (e) {}
}
async function pullBilling() {
  const b = BR(); if (!b) return;
  try { if (b.billingProducts) { const a = JSON.parse(b.billingProducts() || '[]'); if (Array.isArray(a) && a.length) _proProducts = a; } } catch (e) {}
  try { if (b.billingEntitlement) { if (applyEntitlement(JSON.parse(b.billingEntitlement() || '{}'))) await Repo.saveSettings(S()); } } catch (e) {}
}
function priceOf(plan) {
  const L = _proProducts || [];
  const x = plan === 'lifetime' ? L.find(p => p.id === PRO_SKU_LIFE) : L.find(p => p.id === PRO_SKU_SUB && p.plan === plan);
  return (x && x.price) || t(plan === 'lifetime' ? 'proFallbackLife' : plan === 'yearly' ? 'proFallbackYear' : 'proFallbackMonth');
}
function openPaywall(reason) { pushScreen({ type: 'paywall', reason: reason || '' }); }
function buyPro(plan) {
  if (S().proPending) { toast(t('proPending')); return; }
  const b = BR();
  if (!b || !b.billingPurchase) { toast(t('proErr')); return; }
  let ok = false; try { ok = b.billingPurchase(plan === 'lifetime' ? PRO_SKU_LIFE : PRO_SKU_SUB, plan === 'lifetime' ? '' : plan); } catch (e) {}
  if (!ok) toast(t('proErr'));
}
window.amOnPurchaseFail = () => toast(t('proErr'));   // 0.6.16 audit 4: native could not open the Play checkout
// 0.6.9 audit 4.1: «Restore purchases» no longer says «done» right away. It shows «checking…», then the real answer from
// Google Play (native result marked src=purchases): Pro restored / payment pending / no purchases / Play unavailable or error.
let _restoreWait = 0;
function restorePro() {
  const b = BR(); let started = false;
  try { if (b && b.billingRestore) started = b.billingRestore() !== false; } catch (e) {}
  if (!started) { _restoreWait = 0; toast(t('proUnavail')); return; }
  const my = _restoreWait = Date.now(); toast(t('proChecking'));
  setTimeout(() => { if (_restoreWait === my) { _restoreWait = 0; toast(t('proUnavail')); } }, 20000);
}
window.amOnBilling = async json => {
  let o = json; try { if (typeof o === 'string') o = JSON.parse(o); } catch (e) { return; }
  const answer = !!(_restoreWait && o && typeof o === 'object' && (o.src === 'purchases' || o.ready === false)); if (answer) _restoreWait = 0;
  const was = isPro(); if (applyEntitlement(o)) await Repo.saveSettings(S());
  if (answer) toast(t(o.ready === false || o.query === 'err' || (o.query === 'partial' && !isPro()) ? 'proUnavail' : isPro() ? 'proRestored' : o.pending ? 'proPending' : 'proNone'));
  else if (o && o.pending) toast(t('proPending')); else if (!was && isPro()) toast(t('proThanks'));
  const top = stack[stack.length - 1];
  if (top && top.type === 'paywall') renderScreen(); else if (!stack.length && tab === 'more') render();
};
let lang = 'en';
const t = (k, vars) => { let s = (I18N[lang] && I18N[lang][k]) || I18N.en[k] || k; if (vars) for (const v in vars) s = s.split('{' + v + '}').join(vars[v]); return s; };
const S = () => Repo.settings;
const cur = () => (S() && S().currency) || defCurrency(lang);
const curSym = c => (CURRENCIES.find(x => x[0] === (c || cur())) || ['', ''])[1];
let _nf = {};
function money(v) {
  const key = lang + cur();
  if (!_nf[key]) { try { _nf[key] = new Intl.NumberFormat(LOCALE[lang], { style: 'currency', currency: cur(), currencyDisplay: 'narrowSymbol', minimumFractionDigits: 0, maximumFractionDigits: 2 }); } catch (e) { _nf[key] = { format: n => n + ' ' + curSym() }; } }
  return _nf[key].format(Math.round(num(v) * 100) / 100);
}
const roundPrice = (ils, c) => { const v = ils * (CUR_FACTOR[c] || 1); const step = v >= 1000 ? 50 : v >= 100 ? 10 : v >= 20 ? 5 : 1; return Math.max(1, Math.round(v / step) * step); };
const fmtDate = (s, o) => { try { return pd(s).toLocaleDateString(LOCALE[lang], o || { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return s; } };
const fmtLongDate = s => { const d = pd(s), L = lang === 'en' ? 'en-GB' : LOCALE[lang]; let x = d.toLocaleDateString(L, { day: 'numeric', month: 'long', year: 'numeric' }); if (lang === 'ru') x = x.replace(/\s*г\.?$/, ' года'); else if (lang === 'uk') x = x.replace(/\s*р\.?$/, ' року'); return x; };   // 5 ноября 2026 года / 5 листопада 2026 року / 5 November 2026 / 5 בנובמבר 2026
const fmtDay = s => fmtDate(s, { weekday: 'short', day: 'numeric', month: 'short' });
const wdShort = i => new Date(2024, 0, 7 + i).toLocaleDateString(LOCALE[lang], { weekday: 'short' });   // 2024-01-07 = Sunday
const wdLong = i => new Date(2024, 0, 7 + i).toLocaleDateString(LOCALE[lang], { weekday: 'long' });
const monthTitle = s => cap(pd(s).toLocaleDateString(LOCALE[lang], { month: 'long', year: 'numeric' }).replace(/\s*(г|р)\.$/, ''));
const fmtDur = m => { m = Math.round(num(m)); const h = Math.floor(m / 60), mm = m % 60; return (h ? h + ' ' + t('hShort') : '') + (h && mm ? ' ' : '') + (mm || !h ? mm + ' ' + t('mShort') : ''); };

/* ---------- domain constants ---------- */
// v0.2.2: simplified workflow for self-employed techs. Disabled modules stay in code and can be re-enabled here.
const FEAT = { statuses: false, payments: false, services: false, matPrices: false, schedule: false, money: false };
// v0.2.3: no money anywhere (prices, finance, currency) and no work schedule — flip a flag to bring a module back
// v0.3.9: interface blocks (as in the NailBook constructor) — each AC-related block can be switched off;
// a switched-off block is hidden from every screen and the share text, its data stays in the database.
const BLOCK_DEFS = [{ k: 'addresses', icon: 'pin' }, { k: 'city', icon: 'pin' }, { k: 'units', icon: 'ac' }, { k: 'warranty', icon: 'shield' }, { k: 'photos', icon: 'cam' },
  { k: 'materials', icon: 'box' }, { k: 'remarks', icon: 'info' }, { k: 'workDone', icon: 'check' }, { k: 'notes', icon: 'edit' }, { k: 'tags', icon: 'tag' },
  { k: 'history', icon: 'clock' }, { k: 'jobReminders', icon: 'bell' }, { k: 'dueTab', icon: 'wrench' }, { k: 'events', icon: 'cal' }];
function defaultBlocks() { const o = {}; for (const d of BLOCK_DEFS) o[d.k] = true; return o; }
function blockOn(k) { const b = (Repo.settings && Repo.settings.blocks) || {}; return b[k] !== false; }
function ensureBlocks(s) { if (!s.blocks || typeof s.blocks !== 'object') s.blocks = defaultBlocks(); else for (const d of BLOCK_DEFS) if (s.blocks[d.k] === undefined) s.blocks[d.k] = true; }
const showDueTab = () => blockOn('dueTab') && blockOn('units');
const gridStep = () => { const v = num(Repo.settings && Repo.settings.slot); return GRID_STEPS.includes(v) ? v : 30; };
// calendar display (v0.3.9): grid step, visible hours, row-height presets
const GRID_STEPS = [15, 30, 60], ROW_PRESETS = { day: [52, 75, 110], week: [34, 48, 72], month: [0, 170, 300] };
const mny = v => FEAT.money ? money(v) : '';
const msep = v => FEAT.money ? ' · ' + money(v) : '';
const JOB_TYPES = ['installation', 'repair'];   // presets; anything else is a custom type (type: 'custom', customType: '…')
const LEGACY_TYPES = ['service', 'diagnostics', 'gasrefill', 'dismantling', 'other'];   // older data: still displayed by name
// v0.2.6: type colours from the AirJob blue palette (no purple): installation = brand blue, repair = orange, custom types get a stable colour by name
const JT_COLOR = { installation: '#1A3EF0', service: '#0B7A8A', repair: '#D24600', diagnostics: '#B45309', gasrefill: '#0D7377', dismantling: '#334155', other: '#0E7490' };
const INSTALL_GROUP = ['installation', 'dismantling'];
const CUSTOM_COLOR = '#0B7A8A';
// custom-type palette: all pass WCAG AA (>=4.5) against white text
const CT_COLORS = ['#0B7A8A', '#BE185D', '#B45309', '#4D7C0F', '#0E7490', '#9A3412'];
const ctColor = name => { const k = String(name || '').trim().toLowerCase(); if (!k) return CUSTOM_COLOR; let h = 0; for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return CT_COLORS[h % CT_COLORS.length]; };
const EV_COLOR = '#334155';   // personal events: slate accent; solid soft fill + stripe in CSS
const CANC_COLOR = '#64748B';
const jtn = j => !j ? '' : j.type === 'custom' ? ((j.customType || '').trim() || t('jt_other')) : jt(j.type);   // display name of a job's type
const EVENT_TINTS = [
  { id: 'slate',  light: '#E2E8F0', dark: '#3A4A60', inkL: '#0F172A', inkD: '#F1F5F9' },
  { id: 'blue',   light: '#DBEAFE', dark: '#1E3A5F', inkL: '#0F172A', inkD: '#EFF6FF' },
  { id: 'orange', light: '#FFEDD5', dark: '#7C2D12', inkL: '#0F172A', inkD: '#FFF7ED' },
  { id: 'teal',   light: '#CCFBF1', dark: '#115E59', inkL: '#0F172A', inkD: '#F0FDFA' },
  { id: 'rose',   light: '#FCE7F3', dark: '#6B2D4A', inkL: '#0F172A', inkD: '#FDF2F8' },
  { id: 'green',  light: '#DCFCE7', dark: '#14532D', inkL: '#0F172A', inkD: '#F0FDF4' },
  { id: 'sand',   light: '#FEF3C7', dark: '#78350F', inkL: '#0F172A', inkD: '#FFFBEB' },
  { id: 'violet', light: '#EDE9FE', dark: '#3B2A6E', inkL: '#0F172A', inkD: '#F5F3FF' }
];
const eventTint = id => EVENT_TINTS.find(x => x.id === id) || null;
function eventColors() {
  const e = S() && S().eventColors;
  return (e && typeof e === 'object' && !Array.isArray(e)) ? e : {};
}
function eventColorId(key, customName) {
  const e = eventColors();
  if (key === 'custom') {
    const c = e.custom && typeof e.custom === 'object' ? e.custom : {};
    const id = c[String(customName || '').trim()];
    return eventTint(id) ? id : '';
  }
  return eventTint(e[key]) ? e[key] : '';
}
function isDarkTheme() { return document.documentElement.getAttribute('data-theme') === 'dark'; }
function paintFromId(id, fallbackBg, fallbackInk) {
  const tn = eventTint(id);
  if (!tn) return { bg: fallbackBg, ink: fallbackInk || '#fff', tint: '' };
  const dark = isDarkTheme();
  return { bg: dark ? tn.dark : tn.light, ink: dark ? tn.inkD : tn.inkL, tint: tn.id };
}
function personalPaint() {
  return paintFromId(eventColorId('personal') || 'slate', isDarkTheme() ? '#3A4A60' : '#E2E8F0', isDarkTheme() ? '#F1F5F9' : '#0F172A');
}
function typePaint(k) { return paintFromId(eventColorId(k), JT_COLOR[k] || CUSTOM_COLOR, '#fff'); }
function customPaint(name) { return paintFromId(eventColorId('custom', name), ctColor(name), '#fff'); }
function jobPaint(j) {
  if (!j) return { bg: CUSTOM_COLOR, ink: '#fff', tint: '' };
  if (typeof isCancelled === 'function' && isCancelled(j)) return { bg: CANC_COLOR, ink: '#fff', tint: '' };
  if (j.type === 'custom') return customPaint(j.customType);
  return typePaint(j.type);
}
const jtColor = j => jobPaint(j).bg;
function tintCls(p) { return p && p.tint ? ' tint-' + p.tint : ''; }
function paintStyle(p) { return (p && p.tint) ? '' : `--c:${p.bg};--ink:${p.ink}`; }
async function setEventColor(key, id, customName) {
  const s = S();
  if (!s.eventColors || typeof s.eventColors !== 'object' || Array.isArray(s.eventColors)) s.eventColors = {};
  const valid = id && eventTint(id) ? id : '';
  if (key === 'custom') {
    if (!s.eventColors.custom || typeof s.eventColors.custom !== 'object') s.eventColors.custom = {};
    const name = String(customName || '').trim();
    if (!name) return;
    if (valid) s.eventColors.custom[name] = valid; else delete s.eventColors.custom[name];
  } else {
    if (valid) s.eventColors[key] = valid; else delete s.eventColors[key];
  }
  await Repo.saveSettings(s);
}
const isCancelled = j => !!(j && j.cancelled);   // simple "job cancelled" flag + date + optional reason (like the done flag)
const isLive = j => !isCancelled(j) && !['cancelled', 'noshow'].includes(j.status);
const isShown = j => isLive(j) || isCancelled(j);   // calendar shows cancelled jobs (greyed, struck through)
const isOpen = j => !isDone(j) && !isCancelled(j);
const isDone = j => !!(j && j.done);   // simple "work finished" flag + service report (not the old status system)
const COND = ['good', 'attn', 'faulty'], COND_COLOR = { good: '#059669', attn: '#D97706', faulty: '#DC2626' };
const CHECKS = ['filters', 'indoor', 'outdoor', 'gas', 'drain', 'elec'];
// AC condition (OK / needs attention / faulty) + checklist were removed by Denis: legacy values stay in IndexedDB but are never rendered
const condChip = () => '';
const doneIc = j => isCancelled(j) ? `<span class="cx">✕</span>` : isDone(j) ? `<span class="dn">${ic('check')}</span>` : '';
const jstCls = j => isCancelled(j) ? 'iscanc' : isDone(j) ? 'isdone' : '';   // legacy statuses: cancelled / no-show jobs stay hidden from totals
const matQty = m => [m.qty, m.unit].filter(x => x != null && String(x).trim() !== '').join(' ');
function customTypes() { const out = [...(S().customTypes || [])]; for (const j of jobs()) if (j.type === 'custom' && j.customType && !out.includes(j.customType)) out.push(j.customType); return out.slice(0, 8); }
const STATUSES = ['scheduled', 'onway', 'inprogress', 'done', 'cancelled', 'noshow'];
const ST_COLOR = { scheduled: '#2563EB', onway: '#D97706', inprogress: '#0E7490', done: '#059669', cancelled: '#94A3B8', noshow: '#DC2626' };
const UNIT_TYPES = ['split', 'multisplit', 'minicentral', 'vrf', 'portable', 'other'];   // 'window' removed (Denis); old 'window' records keep their stored type and are shown as 'other'
const CAP_UNITS = ['BTU', 'HP', 'kW'];
const jt = k => t('jt_' + k), st = k => t('st_' + k), ut = k => t('ut_' + (UNIT_TYPES.includes(k) ? k : 'other'));
const utSel = k => UNIT_TYPES.includes(k) ? k : 'other';

// New-user default: Hebrew — Sunday–Friday, Saturday off; other languages — Monday–Friday, Sunday off. Whole day open, no breaks. Existing schedules are not migrated.
function defaultSchedule(l) { const off = (l || lang) === 'he' ? 6 : 0; return Array.from({ length: 7 }, (_, i) => ({ on: i !== off, hours: false, start: '', end: '', breaks: [] })); }
// Pre-0.2.2 factory schedule (per language) — used only to detect untouched installs for migration.
function oldFactorySchedule(he) {
  const sch = []; for (let i = 0; i < 7; i++) sch.push({ on: true, start: '08:00', end: '18:00', bStart: '13:00', bEnd: '14:00' });
  if (he) { sch[6].on = false; Object.assign(sch[5], { end: '14:00', bStart: '', bEnd: '' }); }
  else { sch[0].on = false; Object.assign(sch[6], { start: '09:00', end: '15:00', bStart: '', bEnd: '' }); }
  return sch;
}
function normSchedDay(d) {
  d = d || {};
  const o = { on: d.on !== false, hours: d.hours != null ? !!d.hours : !!(d.start && d.end), start: d.start || '', end: d.end || '', breaks: Array.isArray(d.breaks) ? d.breaks.filter(b => b && b.s && b.e) : [] };
  if (!Array.isArray(d.breaks) && d.bStart && d.bEnd) o.breaks = [{ s: d.bStart, e: d.bEnd }];
  return o;
}
function migrateSchedule(s) {
  if ((s.schedV || 0) >= 2) { s.schedule = (s.schedule || defaultSchedule()).map(normSchedDay); return false; }
  const key = a => JSON.stringify((a || []).map(d => [!!d.on, d.start || '', d.end || '', d.bStart || '', d.bEnd || '']));
  const cur = key(s.schedule), he = cur === key(oldFactorySchedule(true)), other = cur === key(oldFactorySchedule(false));
  if (!s.schedule || he || other) {
    s.schedule = defaultSchedule();
    const oldWs = he || s.lang === 'he' || s.lang === 'en' ? 0 : 1;
    if (s.weekStart == null || s.weekStart === oldWs) s.weekStart = 0;
  } else s.schedule = s.schedule.map(normSchedDay);   // user-edited: keep it, only convert format
  s.schedV = 2; return true;
}
function defaultSettings(l) {
  const c = defCurrency(l);
  return { lang: l, currency: c, cc: defCC(), businessName: '', ownerName: '', phone: '', weekStart: defWeekStart(l), schedV: 2,
    schedule: defaultSchedule(l), daysOff: [], slot: 30, remindBefore: 60, notify: true, serviceInterval: 12, templates: {}, materials: [], customTypes: [], seeded: false,
    expCats: defCats(DEF_EXP_CATS), incCats: defCats(DEF_INC_CATS), recurring: [], lastMethod: 'cash',
    blocks: defaultBlocks(), onboarded: false, dayStart: 7, dayEnd: 21, startView: 'month', firstLaunch: 0, proSub: false, proLifetime: false, proPlan: '', theme: 'system', clientSort: 'name', gcal: { on: false, calendarIds: [] } };
}
function presetMaterials(l, c) {
  const L = k => (I18N[l] && I18N[l][k]) || I18N.en[k];
  return [['mat_pipe1', 'mUnitM', 60], ['mat_pipe2', 'mUnitM', 75], ['mat_r32', 'mUnitKg', 120], ['mat_r410', 'mUnitKg', 140], ['mat_drain', 'mUnitM', 10],
    ['mat_bracket', 'mUnitPcs', 120], ['mat_cable', 'mUnitM', 12], ['mat_cap', 'mUnitPcs', 80], ['mat_duct', 'mUnitM', 25]]
    .map(([n, u, p]) => ({ id: uuid(), name: L(n), unit: L(u), price: roundPrice(p, c), cost: roundPrice(p * 0.55, c) }));
}
function presetServices(l, c) {
  const L = k => (I18N[l] && I18N[l][k]) || I18N.en[k];
  return [['svc_inst12', 'installation', 1200, 180], ['svc_inst24', 'installation', 1700, 240], ['svc_instMini', 'installation', 4500, 480],
    ['svc_clean', 'service', 250, 60], ['svc_deep', 'service', 450, 120], ['svc_miniSvc', 'service', 650, 120],
    ['svc_gas', 'gasrefill', 450, 60], ['svc_diag', 'diagnostics', 200, 45], ['svc_repair', 'repair', 350, 90],
    ['svc_board', 'repair', 650, 90], ['svc_dism', 'dismantling', 350, 90], ['svc_move', 'installation', 1500, 240]]
    .map(([n, type, p, d]) => ({ id: uuid(), name: L(n), type, price: roundPrice(p, c), duration: d, active: true }));
}

/* ---------- app state ---------- */
let tab = 'cal';                 // cal | clients | due | stats | more
const cal = { view: 'month', date: today() };   // the app always opens on Month; the view chosen later stays for this session only
const stack = [];                // overlay screens
const ui = { clientQ: '', statP: 'month', statDate: today(), dueFilter: 'soon', finSeg: 'fin', finP: 'month', finDate: today(), finFrom: '', finTo: '', finFilter: 'all', finQ: '' };
function fmtAddr(a, full) {   // full: always with the city (stored address string, navigation)
  if (!a) return '';
  if (typeof a === 'string') return a.trim();
  const c = full || blockOn('city') ? (a.city || '').trim() : '', st = (a.street || '').trim(), h = (a.house || '').trim(), ap = (a.apt || '').trim();
  if (c || st || h || ap) {
    const sh = st && h ? `${st} ${h}` : (st || h);
    const apStr = ap ? `${t('aptShort')} ${ap}` : '';
    return [c, sh, apStr].filter(Boolean).join(', ');
  }
  return (a.address || '').trim();
}
function normAddr(a) {
  if (typeof a === 'string') a = { street: a };
  const o = Object.assign({ id: uuid(), label: '', city: '', street: '', house: '', apt: '', address: '', notes: '' }, a || {});
  if (!o.city && !o.street && !o.house && !o.apt && o.address) o.street = o.address;
  o.address = fmtAddr(o, true);
  return o;
}
function clientName(c) {
  if (!c) return t('noClient');
  const n = (c.name || '').trim(); if (n) return n;
  const p = (c.phone || '').trim(); if (p) return p;
  const a0 = (c.addresses || [])[0]; const fa = fmtAddr(a0); if (fa) return fa;
  return t('unnamedClient');
}
// 0.6.16 audit 7: one cached Intl.Collator (same order as localeCompare(…, locale)) and id / client / date indexes from Repo.index —
// the client list, calendar and job lookups no longer scan every job for every client (10 000 clients / 50 000 jobs)
const _coll = {}; const collator = () => _coll[lang] || (_coll[lang] = new Intl.Collator(LOCALE[lang]));
const clients = () => { const c = collator(); return Repo.list('clients').map(r => [clientName(r), r]).sort((a, b) => c.compare(a[0], b[0])).map(x => x[1]); };
const services = () => Repo.list('services');
const jobs = () => Repo.list('jobs');
const units = () => Repo.list('units');
const clientById = id => Repo.get('clients', id);
const jobsOn = d => (Repo.index('jobs', 'date').get(d) || []).slice().sort((a, b) => toMin(a.start) - toMin(b.start));
const clientJobs = id => (Repo.index('jobs', 'clientId').get(id) || []).slice().sort((a, b) => (String(b.date || '') + String(b.start || '')).localeCompare(String(a.date || '') + String(a.start || '')));   // 0.6.20 audit 5: an imported row without date / time does not break the client card
const clientUnits = id => (Repo.index('units', 'clientId').get(id) || []).slice();
const addrOf = (c, aid) => !c ? null : (hasId(aid) ? (c.addresses || []).find(a => a && a.id === aid) : (c.addresses || [])[0]) || null;
// Never infer a stored visit's location from the current order of the address book.
const visitAddr = (j,c=clientById(j.clientId)) => hasId(j.addressId) ? addrOf(c,j.addressId) : null;
const missingAddress = j => !visitAddr(j) && (hasId(j.addressId) || !!j.address);
const frozenAddr = j => !!j.address && (isDone(j) || j.addressPinned === true || !hasId(j.addressId));
const historicMismatch = j => frozenAddr(j) && j.address !== fmtAddr(visitAddr(j),true);
function jobLocation(j) {
  if (frozenAddr(j)) return j.address;
  const a = visitAddr(j);
  return a ? fmtAddr(a, true) : (j.address || '');
}
async function saveClientAddresses(c) {
  const old = clientById(c.id);
  const detached = old ? clientJobs(c.id).filter(j => {
    if (hasId(j.addressId)) return visitAddr(j,old) && !visitAddr(j,c);
    if (!j.address) return false;
    const matches = x => (x.addresses || []).filter(a => fmtAddr(a,true) === j.address).length;
    return matches(old) > matches(c);
  }) : [];
  if (detached.length && !await confirmBox(t('address'), t('linkedAddress', { n: detached.length }), t('save'))) return null;
  let saved;
  if (detached.length) {
    const jobs = detached.map(j => ({ ...j, address: jobLocation(j) }));
    saved = (await Repo.commit({save: {clients:[c], jobs}}))[0];
  } else saved = await Repo.save('clients',c);
  syncReminders();
  return saved;
}
// month chips: city + street/house (no apartment) so it fits a narrow day cell
const shortAddr = j => { if (frozenAddr(j)) return j.address.split(',').slice(0,2).join(','); const a = visitAddr(j); if (a && typeof a === 'object') { const st = [(a.street || '').trim(), (a.house || '').trim()].filter(Boolean).join(' '); return [blockOn('city') ? (a.city || '').trim() : '', st].filter(Boolean).join(', '); } return (jobAddr(j) || '').split(',').slice(0, 2).join(',').trim(); };
const jobAddr = j => { if (frozenAddr(j)) return j.address; const c = clientById(j.clientId); const a = visitAddr(j,c); return a ? fmtAddr(a) : (j.address || ''); };

/* ---------- icons (24x24 stroke paths) ---------- */
const P = {
  plus: 'M12 5v14M5 12h14', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5', back: 'M15 5l-7 7 7 7', fwd: 'M9 5l7 7-7 7', close: 'M6 6l12 12M18 6L6 18',
  cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7.5M18 14a6 6 0 0 1 4 7',
  star: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z',
  wrench: 'M14.7 6.3a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3l7.7-7.7a4 4 0 0 1-2-2zM14.7 6.3L17 4l3 3-2.3 2.3', chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  more: 'M4 6h16M4 12h16M4 18h16',
  sun: 'M12 4v2M12 18v2M4 12H2M22 12h-2M6.3 6.3 4.9 4.9M19.1 19.1l-1.4-1.4M6.3 17.7 4.9 19.1M19.1 4.9l-1.4 1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  moon: 'M21 14.3A8 8 0 1 1 9.7 3 7 7 0 0 0 21 14.3z',
  theme: 'M12 3a9 9 0 1 0 0 18zM12 3v18', phone: 'M5 4h4l2 5-3 2a11 11 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 6a2 2 0 0 1 2-2z',
  wa: 'M3 21l1.6-4.6A8.5 8.5 0 1 1 7.8 19.6zM9 8.5c0 3.5 3 6.5 6.5 6.5l1.2-1.6-2.2-1-1 1a5 5 0 0 1-2.6-2.6l1-1-1-2.2z',
  sms: 'M4 5h16v11H8l-4 4zM8 10h.01M12 10h.01M16 10h.01', nav: 'M3 11l18-8-8 18-2-8z', map: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', check: 'M5 12l5 5 9-10', clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  pin: 'M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12zM12 6.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z', ac: 'M3 5h18v8H3zM6 10h12M7 16c0 2-1 3-2 4M12 16v4M17 16c0 2 1 3 2 4',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4', globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  coin: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15 9h-4a2 2 0 0 0 0 4h2a2 2 0 0 1 0 4H9M12 6v2M12 16v2', save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6',
  upload: 'M12 16V4M7 9l5-5 5 5M4 20h16', download: 'M12 4v12M7 11l5 5 5-5M4 20h16', doc: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h6',
  share: 'M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4',
  shield: 'M12 3l8 3v6c0 5-3.5 8.2-8 9-4.5-.8-8-4-8-9V6z', grid: 'M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18',
  cam: 'M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z', img: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01',
  tag: 'M3 12V3h9l9 9-9 9zM7.5 7.5h.01', box: 'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10', list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0', contact: 'M4 4h16v16H4zM12 11a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM7.5 17a4.5 4.5 0 0 1 9 0',
  car: 'M5 16h14M3 16v-4l2-5h14l2 5v4h-2M5 16v2M19 16v2M7 13h.01M17 13h.01', play: 'M7 4l12 8-12 8z', x: 'M15 9l-6 6M9 9l6 6M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  snow: 'M12 2v20M4 7l16 10M20 7L4 17M9 3l3 3 3-3M9 21l3-3 3 3', info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v6M12 7.5h.01', copy: 'M8 8h12v12H8zM4 16V4h12', sort: 'M8 5v14M5 8l3-3 3 3M16 19V5M13 16l3 3 3-3'
};
const ic = (n, cls) => `<svg class="ic ${cls || ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${P[n]}"/></svg>`;
const initials = n => (String(n || '?').replace(/[^\p{L}\p{N}\s]/gu, '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('') || '?').toUpperCase();
const cap = s => { s = String(s || ''); return s.charAt(0).toLocaleUpperCase() + s.slice(1); };
const rng = (a, b) => `<bdi dir="ltr">${a}–${b}</bdi>`;
const avColor = s => { let h = 0; for (const ch of String(s || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return ['#2563EB', '#0891B2', '#0E7490', '#DB2777', '#059669', '#EA580C', '#1D4ED8', '#0D9488'][h % 8]; };
const avatar = (n, big) => `<span class="av ${big ? 'big' : ''}" style="background:${avColor(n)}">${esc(initials(n))}</span>`;

/* ---------- toast / modal ---------- */
function toast(msg, ms) { const el = $('#toast'); el.textContent = msg; el.classList.remove('snack'); el.classList.add('show'); clearTimeout(toast._t); clearTimeout(window._snackT); toast._t = setTimeout(() => el.classList.remove('show', 'snack'), ms || 2400); }
function modal(html, cls) { const m = $('#modal'); m.innerHTML = `<div class="sheet ${cls || ''}"><div class="grab"></div>${html}</div>`; m.classList.add('show'); m.onclick = e => { if (e.target === m) closeModal(); }; bindPicks(m); bindSuggests(m); }
function closeModal() {
  closeSuggest();
  closePickLayer();
  $('#modal').classList.remove('show'); $('#modal').innerHTML = '';
  if (window._onModalClose) { const fn = window._onModalClose; window._onModalClose = null; try { fn(); } catch (e) {} }
}

/* ---------- local autocomplete (IndexedDB values; custom dropdown, not <datalist>) ---------- */
const AC_BRANDS = ['Daikin', 'Mitsubishi Electric', 'LG', 'Samsung', 'Gree', 'Midea', 'Toshiba', 'Haier', 'Fujitsu', 'Carrier', 'Panasonic', 'Hitachi', 'Electra', 'Tadiran', 'Tornado'];
function userBrands() { return [...new Set(units().map(u => (u.brand || '').trim()).filter(Boolean))]; }
function brandChipList() {
  const out = [], seen = new Set();
  for (const b of userBrands().concat(AC_BRANDS)) {
    const k = b.toLowerCase(); if (seen.has(k)) continue; seen.add(k); out.push(b); if (out.length >= 18) break;
  }
  return out;
}
function suggestCorpus(kind) {
  if (kind === 'name') return clients().map(c => c.name);
  if (kind === 'city') return clients().flatMap(c => (c.addresses || []).map(a => a.city));
  if (kind === 'street') return clients().flatMap(c => (c.addresses || []).map(a => a.street));
  if (kind === 'addrLabel') return clients().flatMap(c => (c.addresses || []).map(a => a.label));
  if (kind === 'brand') return userBrands().concat(AC_BRANDS);
  if (kind === 'model') return units().map(u => u.model);
  if (kind === 'room') return units().map(u => u.room);
  if (kind === 'customType') return customTypes();
  if (kind === 'matName') return jobs().flatMap(j => materialRows(j.materials).map(m => m.name)).concat(((S() && S().materials) || []).map(m => m.name || m));
  return [];
}
function rankSuggest(kind, q, current) {
  q = String(q || '').trim().toLowerCase();
  const cur = String(current || '').trim().toLowerCase();
  const seen = new Map();
  suggestCorpus(kind).forEach((raw, i) => {
    const v = String(raw || '').trim(); if (!v) return;
    const k = v.toLowerCase();
    if (cur && k === cur && (!q || k === q)) return;
    const rec = seen.get(k) || { value: v, freq: 0, last: -1 };
    rec.freq++; rec.last = i; seen.set(k, rec);
  });
  const cmp = (a, b) => b.freq - a.freq || b.last - a.last || a.value.localeCompare(b.value, LOCALE[lang]);
  let items = [...seen.values()];
  if (q) {
    const pref = items.filter(x => x.value.toLowerCase().startsWith(q));
    const mid = items.filter(x => !x.value.toLowerCase().startsWith(q) && x.value.toLowerCase().includes(q));
    items = pref.sort(cmp).concat(mid.sort(cmp));
  } else items.sort(cmp);
  return items.slice(0, 5);
}
let _sugEl = null, _sugKind = '', _sugCloseT = 0;
function isSuggestOpen() { const b = $('#sugBox'); return !!(b && b.classList.contains('show') && !b.hidden); }
function closeSuggest() {
  clearTimeout(_sugCloseT);
  const b = $('#sugBox'); const open = isSuggestOpen();
  if (b) { b.hidden = true; b.classList.remove('show'); b.innerHTML = ''; }
  _sugEl = null; _sugKind = '';
  return open;
}
function placeSuggest(el) {
  const box = $('#sugBox'); if (!box || !el) return;
  const r = el.getBoundingClientRect();
  const vv = window.visualViewport;
  const viewBottom = vv ? (vv.height + vv.offsetTop) : window.innerHeight;
  const viewTop = vv ? vv.offsetTop : 0;
  const spaceBelow = viewBottom - r.bottom, spaceAbove = r.top - viewTop;
  const maxH = 196;
  const placeAbove = spaceBelow < 132 && spaceAbove > spaceBelow;
  const width = Math.max(r.width, 140);
  let left = r.left;
  if (left + width > window.innerWidth - 8) left = Math.max(8, window.innerWidth - width - 8);
  if (left < 8) left = 8;
  box.style.width = width + 'px';
  box.style.left = left + 'px';
  box.style.maxHeight = Math.min(maxH, placeAbove ? spaceAbove - 6 : spaceBelow - 6) + 'px';
  if (placeAbove) { box.style.bottom = (window.innerHeight - r.top + 4) + 'px'; box.style.top = 'auto'; }
  else { box.style.top = (r.bottom + 4) + 'px'; box.style.bottom = 'auto'; }
}
function openSuggest(el, kind) {
  const box = $('#sugBox'); if (!box || !el) return;
  clearTimeout(_sugCloseT);
  const items = rankSuggest(kind, el.value, el.value);
  if (!items.length) { closeSuggest(); return; }
  _sugEl = el; _sugKind = kind;
  box.innerHTML = items.map((it, i) => `<button type="button" role="option" data-si="${i}">${esc(it.value)}</button>`).join('');
  box.hidden = false; box.classList.add('show');
  placeSuggest(el);
  try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {}
  box.querySelectorAll('[data-si]').forEach(b => {
    b.onpointerdown = ev => ev.preventDefault();
    b.onclick = () => {
      const v = items[+b.dataset.si].value;
      el.value = v;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      closeSuggest();
    };
  });
}
function bindSuggest(el, kind) {
  if (!el || el._sugKind === kind) return;
  el._sugKind = kind;
  el.setAttribute('autocomplete', 'off');
  el.setAttribute('autocorrect', 'off');
  el.setAttribute('spellcheck', 'false');
  const show = () => openSuggest(el, kind);
  el.addEventListener('input', show);
  el.addEventListener('focus', show);
  el.addEventListener('keydown', e => { if (e.key === 'Escape' && isSuggestOpen()) { e.preventDefault(); closeSuggest(); } });
  el.addEventListener('blur', () => { _sugCloseT = setTimeout(() => { if (_sugEl === el) closeSuggest(); }, 160); });
}
function bindSuggests(root) {
  root = root || document;
  const map = [['#cfName', 'name'], ['#adC', 'city'], ['#adS', 'street'], ['#adL', 'addrLabel'], ['#jCType', 'customType'],
    ['[data-ac]', 'city'], ['[data-as]', 'street'], ['[data-al]', 'addrLabel'],
    ['[data-u=brand]', 'brand'], ['[data-u=model]', 'model'], ['[data-u=room]', 'room'],
    ['[data-mn]', 'matName'], ['[data-rmn]', 'matName']];
  for (const [sel, kind] of map) Array.from(root.querySelectorAll(sel)).forEach(el => bindSuggest(el, kind));
}
document.addEventListener('pointerdown', e => {
  if (!isSuggestOpen()) return;
  const box = $('#sugBox');
  if (box && box.contains(e.target)) return;
  if (_sugEl && _sugEl.contains(e.target)) return;
  closeSuggest();
}, true);
addEventListener('resize', () => { if (isSuggestOpen() && _sugEl) placeSuggest(_sugEl); });
addEventListener('scroll', () => { if (isSuggestOpen()) closeSuggest(); }, true);

function confirmBox(title, text, okLabel, danger) {
  return new Promise(res => {
    modal(`<h3>${esc(title)}</h3>${text ? `<p class="mtext">${esc(text)}</p>` : ''}<div class="acts"><button class="btn" id="mNo">${t('cancel')}</button><button class="btn ${danger ? 'dan' : 'pri'}" id="mOk">${esc(okLabel || t('ok'))}</button></div>`);
    $('#mNo').onclick = () => { closeModal(); res(false); }; $('#mOk').onclick = () => { closeModal(); res(true); };
  });
}
function menu(title, items) {   // items: [{icon, label, sub, fn, cls}]
  modal(`${title ? `<h3>${esc(title)}</h3>` : ''}<div class="mlist">${items.map((it, i) => `<button class="mitem ${it.cls || ''}" data-mi="${i}">${it.icon ? `<span class="mi-ic" ${it.color ? `style="color:${it.color};background:${it.color}1a"` : ''}>${ic(it.icon)}</span>` : (it.dot ? `<span class="dot" style="background:${it.dot}"></span>` : '')}<span class="mi-t">${esc(it.label)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span>${it.on ? ic('check', 'mi-ck') : ''}</button>`).join('')}</div>`);
  $$('[data-mi]').forEach(b => b.onclick = () => { closeModal(); const it = items[+b.dataset.mi]; it.fn && it.fn(); });
}

/* ---------- external actions (call / WhatsApp / SMS / navigation) ---------- */
function openUrl(u) { if (NATIVE && NATIVE.openUrl) { try { if (NATIVE.openUrl(u)) return; } catch (e) {} } window.open(u, '_blank'); }
function intlPhone(p) {
  let d = String(p || '').replace(/[^\d+]/g, '');
  if (d.startsWith('+')) return d.slice(1);
  if (d.startsWith('00')) return d.slice(2);
  const cc = String((S() && S().cc) || '').replace(/\D/g, '') || defCC();
  if (d.startsWith('0') && cc) return cc + d.replace(/^0+/, '');
  if (cc === '7' && d.startsWith('8') && d.length === 11) return '7' + d.slice(1);
  return d;
}
const call = p => openUrl('tel:' + String(p).replace(/[^\d+]/g, ''));
const whatsapp = (p, text) => openUrl('https://wa.me/' + intlPhone(p) + (text ? '?text=' + encodeURIComponent(text) : ''));
const sms = (p, text) => openUrl('smsto:' + String(p).replace(/[^\d+]/g, '') + (text ? '?body=' + encodeURIComponent(text) : ''));
const waze = a => openUrl('https://waze.com/ul?q=' + encodeURIComponent(a) + '&navigate=yes');
const gmaps = a => openUrl('https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(a));
function shareText(text) {
  if (NATIVE && NATIVE.share) { NATIVE.share(JSON.stringify({ text })); return; }
  if (navigator.share) navigator.share({ text }).catch(() => {}); else { navigator.clipboard && navigator.clipboard.writeText(text); toast(t('copied')); }
}
function sendMenu(phone, text, title) {
  if (!phone) { shareText(text); return; }
  menu(title || t('send'), [
    { icon: 'wa', color: '#16A34A', label: 'WhatsApp', fn: () => whatsapp(phone, text) },
    { icon: 'sms', color: '#2563EB', label: 'SMS', fn: () => sms(phone, text) },
    { icon: 'share', label: t('otherApp'), fn: () => shareText(text) }
  ]);
}
function fillTpl(s, vars) {   // lines whose placeholders are all empty (e.g. "Address: {address}" / "כאן {business}.") are dropped
  return s.split('\n').map(line => {
    let had = 0, got = 0;
    const out = line.replace(/\{(\w+)\}/g, (m, k) => { had++; const v = vars[k] != null ? String(vars[k]) : ''; if (v) got++; return v; });
    return had && !got ? null : out;   // drop the whole line when every placeholder on it was empty
  }).filter(l => l != null).join('\n').replace(/[ \t]+([,.!?])/g, '$1').replace(/,([!?.])/g, '$1').replace(/ {2,}/g, ' ').replace(/[ \t]+$/gm, '').trim();
}
function tpl(key, vars) { return fillTpl((S().templates || {})[key] || t('tpl_' + key), vars); }
/* client reminder: own language (Hebrew / Russian), independent of the UI language */
const REM_LANGS = ['he', 'ru'];
const remLangOf = c => REM_LANGS.includes(c && c.remLang) ? c.remLang : 'he';   // remembered per client, new clients: Hebrew
const MSG_KINDS = ['reminder', 'due'];   // client messages with their own language (job reminder, planned-service offer)
const msgTplDefault = (kind, L) => I18N[L]['tpl_' + kind];
const msgTpl = (kind, L) => ((S().templates || {})[kind + '_' + L]) || msgTplDefault(kind, L);
const remTplDefault = L => msgTplDefault('reminder', L);
const remTpl = L => msgTpl('reminder', L);
function withLang(L, fn) { const keep = lang; lang = L; _nf = {}; try { return fn(); } finally { lang = keep; _nf = {}; } }
async function withLangAsync(L, fn) { const keep = lang; lang = L; _nf = {}; try { return await fn(); } finally { lang = keep; _nf = {}; } }
const pdfLangOf = () => { const s = S(), L = s.pdfLang; return LANGS.includes(L) ? L : (lang === 'he' ? 'he' : lang); };   // last PDF language, else Hebrew if UI is he, else UI lang
function pickPdfLang() {   // 0.5.2 (Denis): language of the PDF, independent of the UI
  return new Promise(resolve => {
    let L = pdfLangOf();
    const draw = () => {
      modal(`<h3>${ic('doc')} ${esc(t('pdfLangTitle'))}</h3><p class="mtext">${esc(t('pdfLangHint'))}</p>
        <div class="seg wide lang" id="pdfLangSeg">${LANGS.map(k => `<button type="button" class="${L === k ? 'on' : ''}" data-pdfl="${k}">${LANG_NAME[k]}</button>`).join('')}</div>
        <div class="acts"><button class="btn" id="pdfLangNo">${t('cancel')}</button><button class="btn pri" id="pdfLangOk">${t('sharePdf')}</button></div>`);
      $$('[data-pdfl]').forEach(b => b.onclick = () => { L = b.dataset.pdfl; draw(); });
      $('#pdfLangNo').onclick = () => { closeModal(); resolve(null); };
      $('#pdfLangOk').onclick = async () => { closeModal(); if (S().pdfLang !== L) { S().pdfLang = L; await Repo.saveSettings(S()); } resolve(L); };
    };
    draw();
  });
}
function reminderText(j, L) {
  return withLang(L, () => { const v = jobVars(j); if (!blockOn('addresses')) v.address = ''; return fillTpl(remTpl(L), v); });
}
function openReminder(j) { openMsgSheet(clientById(j.clientId), 'bell', t('sendReminder'), L => reminderText(j, L)); }
function openDueMsg(u) { openMsgSheet(clientById(u.clientId), 'wrench', t('offerService'), L => dueText(u, L), 'duesheet'); }
function openMsgSheet(c, icon, title, textOf, cls) {   // language switch (he / ru, remembered per client) + live preview + send
  let L = remLangOf(c);
  const draw = () => {
    modal(`<h3>${ic(icon)} ${esc(title)}</h3>
      <div class="fld"><label>${t('remLang')}</label><div class="seg wide" id="rlSeg">${REM_LANGS.map(k => `<button class="${L === k ? 'on' : ''}" data-rl="${k}">${k === 'he' ? 'עברית' : 'Русский'}</button>`).join('')}</div></div>
      <div class="rem-prev" id="rlPrev" dir="${L === 'he' ? 'rtl' : 'ltr'}" lang="${L}">${esc(textOf(L))}</div>
      <div class="mlist">${c && c.phone ? `<button class="mitem" data-rs="wa"><span class="mi-ic" style="color:#16A34A;background:#16A34A1a">${ic('wa')}</span><span class="mi-t">WhatsApp</span></button>
        <button class="mitem" data-rs="sms"><span class="mi-ic" style="color:#2563EB;background:#2563EB1a">${ic('sms')}</span><span class="mi-t">SMS</span></button>` : ''}
        <button class="mitem" data-rs="share"><span class="mi-ic">${ic('share')}</span><span class="mi-t">${t('otherApp')}</span></button></div>`, 'remsheet' + (cls ? ' ' + cls : ''));
    $$('[data-rl]').forEach(b => b.onclick = () => { L = b.dataset.rl; draw(); });
    $$('[data-rs]').forEach(b => b.onclick = async () => {
      const text = textOf(L), how = b.dataset.rs; closeModal();
      if (c && c.remLang !== L) { c.remLang = L; await Repo.save('clients', c); }
      if (how === 'wa') whatsapp(c.phone, text); else if (how === 'sms') sms(c.phone, text); else shareText(text);
    });
  };
  draw();
}
const bizName = () => S().businessName || t('appName');   // PDFs / summaries / finance header
const msgBizName = () => S().businessName || S().ownerName || '';   // client WhatsApp/SMS: firm name, else owner; never fall back to "AirJob"
function jobVars(j) {
  const c = clientById(j.clientId) || {};
  return { name: clientName(c).split(' ')[0], fullname: clientName(c), date: fmtDate(j.date, { weekday: 'long', day: 'numeric', month: 'long' }), time: j.start, address: jobAddr(j),
    job: jtn(j), services: (j.services || []).map(s => s.name).join(', '), price: mny(j.price), business: msgBizName(), phone: S().phone || '' };
}

/* ---------- shell: header + tabs ---------- */
const TABS = [['cal', 'cal', 'tabCal'], ['clients', 'users', 'tabClients'], ['due', 'wrench', 'tabDue'], FEAT.money ? ['fin', 'wallet', 'tabFin'] : ['fin', 'chart', 'tabStats'], ['more', 'more', 'tabMore']];
function applyLang() {
  document.documentElement.lang = lang; document.documentElement.dir = lang === 'he' ? 'rtl' : 'ltr'; document.title = t('appName'); _nf = {};
  if (NATIVE && NATIVE.setLang) try { NATIVE.setLang(lang); } catch (e) {}
}
const THEMES = ['light', 'dark', 'system'];
const THEME_LS = 'airjob-theme';
function themePref() {
  const v = (Repo.settings && Repo.settings.theme) || (typeof localStorage !== 'undefined' && localStorage.getItem(THEME_LS)) || 'system';
  return THEMES.includes(v) ? v : 'system';
}
function themeResolved(pref) {
  const p = pref || themePref();
  if (p === 'dark' || p === 'light') return p;
  return (window.sysDark && window.sysDark()) ? 'dark' : 'light';
}
function applyTheme(pref) {
  const p = THEMES.includes(pref) ? pref : themePref();
  try { localStorage.setItem(THEME_LS, p); } catch (e) {}
  const resolved = themeResolved(p);
  const root = document.documentElement;
  root.setAttribute('data-theme', resolved);
  root.setAttribute('data-theme-pref', p);
  root.style.background = resolved === 'dark' ? '#0B1220' : '#F3F6FA';
  const color = resolved === 'dark' ? '#0A3A66' : '#0B4F8A';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', color);
  try {
    if (window.AMB && typeof window.AMB.setChrome === 'function') window.AMB.setChrome(JSON.stringify({ dark: resolved === 'dark', color }));
  } catch (e) {}
}
function watchSystemTheme() {
  if (watchSystemTheme._on) return;
  const mq = window.matchMedia && matchMedia('(prefers-color-scheme: dark)');
  if (!mq) return;
  const fn = () => { if (themePref() === 'system') { applyTheme(); if (!stack.length) render(); else renderScreen(); } };
  if (mq.addEventListener) mq.addEventListener('change', fn); else if (mq.addListener) mq.addListener(fn);
  // WebView < 76 has no media event: re-check when the app returns to the screen
  if (!matchMedia('(prefers-color-scheme: dark)').matches && !matchMedia('(prefers-color-scheme: light)').matches) document.addEventListener('visibilitychange', () => { if (!document.hidden && themePref() === 'system' && document.documentElement.getAttribute('data-theme') !== themeResolved()) fn(); });
  watchSystemTheme._on = true;
}
function render() {
  const app = $('#app');
  if (tab === 'due' && !showDueTab()) tab = 'cal';
  const dueN = showDueTab() ? dueList().filter(d => d.state === 'overdue' || d.state === 'soon').length : 0;
  let main = '', head = '', fab = '';
  if (tab === 'cal') { head = calHead(); main = calBody(); }
  else if (tab === 'clients') { head = simpleHead(t('tabClients'), NATIVE && NATIVE.pickContact ? `<button class="hbtn" id="impC" aria-label="${t('importContact')}">${ic('contact')}</button>` : ''); main = clientsBody(); fab = `<button class="fab" id="fab">${ic('plus')}<span>${t('newClient')}</span></button>`; }
  else if (tab === 'due') { head = simpleHead(t('dueTitle')); main = dueBody(); }
  else if (tab === 'fin') { if (!FEAT.money) ui.finSeg = 'stats'; head = simpleHead(ui.finSeg === 'stats' ? t('tabStats') : t('finance')); main = FEAT.money ? finBody() : statsBody(); }
  else { head = simpleHead(t('tabMore')); main = moreBody(); }
  const keepScroll = render._tab === tab && $('#main') ? $('#main').scrollTop : null;
  app.innerHTML = `${head}<main class="main ${tab}${tab === 'cal' ? ' cv-' + cal.view : ''}" id="main">${main}</main>${fab}
    <nav class="tabs">${TABS.filter(([k]) => k !== 'due' || showDueTab()).map(([k, i, l]) => `<button class="tab ${tab === k ? 'act' : ''}" data-tab="${k}"><span class="tic">${ic(i)}${k === 'due' && dueN ? `<b class="badge">${dueN}</b>` : ''}${k === 'more' && updOn() ? '<i class="upd-dot"></i>' : ''}</span><span>${t(l)}</span></button>`).join('')}</nav>`;
  $$('[data-tab]').forEach(b => b.onclick = () => { if (calPick) return; if (tab === b.dataset.tab && tab === 'cal') { cal.date = today(); } tab = b.dataset.tab; render(); });
  if ($('#fab')) $('#fab').onclick = () => openClientForm();
  if ($('#impC')) $('#impC').onclick = importContact;
  if (tab === 'cal') bindCal(); else if (tab === 'clients') bindClients(); else if (tab === 'due') bindDue(); else if (tab === 'fin') { if (FEAT.money) bindFin(); else bindStats(); } else bindMore();
  if (keepScroll != null) $('#main').scrollTop = keepScroll;
  else if (tab === 'cal') scrollCalToNow();
  if (tab === 'cal') armNowLine(); else { clearTimeout(_nowT); _nowT = 0; }
  render._tab = tab;
  bindPicks();
  bindSuggests();
}
const simpleHead = (title, extra) => `<header class="hdr"><h1>${esc(title)}</h1>${testChip()}${extra || ''}</header>`;

/* ---------- overlay screens (stack) ---------- */
const SCREENS = {};
function pushScreen(s) { closePickLayer(); const cur = stack[stack.length - 1], sb = $('#scrBody'); if (cur && sb) cur._sc = sb.scrollTop; stack.push(s); renderScreen(); }
function popScreen(n) {
  closePickLayer();
  for (let i = 0; i < (n || 1); i++) { const s = stack.pop(); if (s && s.onClose) s.onClose(); }
  if (!stack.length) { $('#screen').classList.remove('show'); $('#screen').innerHTML = ''; render(); } else renderScreen();
}
function renderScreen() {
  const s = stack[stack.length - 1]; if (!s) return;
  const el = $('#screen'); const sameScr = el.dataset.key === s.key; const sc = sameScr && $('#scrBody') ? $('#scrBody').scrollTop : 0;
  el.classList.add('show'); el.dataset.key = s.key = s.key || Math.random().toString(36).slice(2);
  SCREENS[s.type](el, s);
  if (sameScr && $('#scrBody')) $('#scrBody').scrollTop = sc;
  else if (s._sc != null && $('#scrBody')) { $('#scrBody').scrollTop = s._sc; delete s._sc; }   // back from a pushed screen: same scroll position
  bindPicks(el);
  bindSuggests(el);
}
function scrHead(title, right) { return `<header class="hdr"><button class="hbtn flip" id="scrBack" aria-label="${t('back')}">${ic('back')}</button><h1>${esc(title)}</h1>${testChip()}${right || ''}</header>`; }
function bindBack() { const b = $('#scrBack'); if (b) b.onclick = () => window.amBack(); }
// the zoom ceiling depends on the screen: re-measure after each render and on resize / rotation, re-clamp the live zoom
function syncZoomMax() {
  ZOOM.vh = 0; const pg = $('#pager'); if (!pg) return;
  if (cal.view === 'month') { MZ.vh = 0; MZ.min = 0; const z = mRow(); if (z !== (pg._mrow || 0)) setMonthRow(z); else fitMonth(); return; }
  const col = $('.pane.cur .dcol'); if (!col) return;
  measureFit(col);
  const hp = hourPx(); if (Math.abs(hp / 60 - parseFloat(pg.style.getPropertyValue('--pm'))) > 1e-4) zoomCal(hp);
}
// px available for the hour grid: from the first hour line (top of the day columns) down to the bottom nav, measured with
// the legend / hint hidden and no bottom padding (class .fit). If the range does not fit at the user's minimum, the grid
// scrolls and the legend + hint come back below it.
function measureFit(col) {
  const m = $('#main'), pg = $('#pager'); if (!m || !pg || !m.clientHeight) return;
  m.classList.add('fit');
  const mr = m.getBoundingClientRect(), cr = col.getBoundingClientRect(), colTop = cr.top - mr.top - m.clientTop + m.scrollTop;
  const below = pg.getBoundingClientRect().bottom - cr.bottom;   // the grid's own bottom padding
  const a = Math.floor((m.clientHeight - colTop - below - 2) * 10) / 10; if (a > ZOOM.min * 2) ZOOM.avail[cal.view] = a;
  const r = cal._r; if (!r) return;
  const z = num((S().calZoom || {})[cal.view]), need = Math.max(ZOOM.min, z || 0) * (r.b - r.a) / 60;
  m.classList.toggle('fit', need <= (ZOOM.avail[cal.view] || 0) + 0.5);
}
addEventListener('resize', () => { if (!stack.length) syncZoomMax(); });
window.amBack = function () {
  if (isSuggestOpen()) { closeSuggest(); return '1'; }
  if ($('.viewer')) { $('.viewer').remove(); return '1'; }
  if ($('#pickLayer') && $('#pickLayer').classList.contains('show')) {
    if ($('#pckClkNest')) { $('#pckClkNest').remove(); return '1'; }
    closePickLayer(); return '1';
  }
  if (calPick) { cancelCalPick(); return '1'; }
  if ($('#modal').classList.contains('show')) { closeModal(); return '1'; }
  const sp = $('#splash'); if (sp && !sp.classList.contains('hide')) return '1';
  if (stack.length) { const s = stack[stack.length - 1]; if (s.beforeBack && s.beforeBack() === false) return '1'; popScreen(); return '1'; }
  if (tab !== 'cal') { tab = 'cal'; render(); return '1'; }
  if (cal.from && cal.view !== cal.from) { const v = cal.from; setCalView(v); return '1'; }   // Day opened from a Month cell -> back to Month
  if (cal.date !== today()) { cal.date = today(); render._tab = null; render(); return '1'; }
  return '0';
};
window.amOnResume = async () => { if (REM.pending) { REM.tries = 0; syncReminders(); } await pullBilling(); if (FEAT.money) await runRecurring(); await syncGcal({ quiet: true }); if (!stack.length && (tab === 'cal' || tab === 'fin')) render(); else if (stack.length && ['gcal', 'rem'].includes(stack[stack.length - 1].type)) renderScreen(); else if (tab === 'cal') armNowLine(); syncReminders(); };
let _lastEsc = 0;
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (window.amBack() === '0') { const n = Date.now(); if (n - _lastEsc < 2000) toast('👋'); else toast(t('pressAgain')); _lastEsc = n; } } });

/* ---------- date / time pickers (native calendar/clock on Android, in-app sheets in the browser) ---------- */
const pickWeekStart = () => weekStart();
function fmtDMY(s) { const x = dayStr(s); if (!x) return ''; const [y, m, d] = x.split('-'); return d + '.' + m + '.' + y; }
function fmtHM(s) { const m = String(s || '').match(/^(\d{1,2}):(\d{2})/); return m ? pad(+m[1]) + ':' + m[2] : ''; }
function hasNativePick() { const a = window.AMB || NATIVE; return !!(a && typeof a.pickDate === 'function' && typeof a.pickTime === 'function'); }
function pickKind(k) { return k === 'jobdate' ? 'date' : k === 'jobtime' ? 'time' : k; }
function pickEl(kind, o = {}) {
  const raw = pickKind(kind) === 'date' ? (dayStr(o.value) || '') : (fmtHM(o.value) || '');
  const shown = pickKind(kind) === 'date' ? fmtDMY(raw) : raw;
  const vis = pickKind(kind);
  const cls = 'inp pick pick-' + vis + (o.cls ? ' ' + o.cls : '');
  const attrs = ['type="button"', `class="${cls}"`, `data-pick="${kind}"`, `value="${esc(raw)}"`];
  if (o.id) attrs.push(`id="${o.id}"`);
  if (o.data) attrs.push(o.data);
  if (o.step) attrs.push(`data-step="${o.step}"`);
  if (o.min) { const mn = dayStr(o.min) || String(o.min); if (mn) attrs.push(`data-min="${esc(mn)}"`); }
  return `<button ${attrs.join(' ')}><span class="pick-v${shown ? '' : ' mu'}">${esc(shown)}</span><span class="pick-ch" aria-hidden="true"></span></button>`;
}
function syncPickLabel(el) {
  if (!el || !el.dataset || !el.dataset.pick) return;
  const kind = pickKind(el.dataset.pick);
  const raw = kind === 'date' ? (dayStr(el.value) || '') : (fmtHM(el.value) || '');
  if (el.value !== raw) el.value = raw;
  const lab = el.querySelector('.pick-v');
  const shown = kind === 'date' ? fmtDMY(raw) : raw;
  if (lab) { lab.textContent = shown; lab.classList.toggle('mu', !shown); }
}
function setPick(el, v, fire) {
  if (!el) return;
  const kind = pickKind(el.dataset.pick);
  el.value = kind === 'date' ? (dayStr(v) || '') : (fmtHM(v) || '');
  syncPickLabel(el);
  if (fire !== false) { el.dispatchEvent(new Event('change')); el.dispatchEvent(new Event('input')); }
}
// Time in the job / event stepper: shown, not tappable (no picker, no keyboard).
function timeVal(id, value) {
  const raw = fmtHM(value) || '';
  return `<input class="inp" id="${id}" value="${esc(raw)}" readonly tabindex="-1" inputmode="none" autocomplete="off">`;
}
function bindTimeVal(el) {
  if (!el) return;
  el.onfocus = () => { try { el.blur(); } catch (e) {} };
  el.onclick = ev => ev.preventDefault();
}


function bindPicks(root) {
  const sc = root && root.querySelectorAll ? root : document;
  sc.querySelectorAll('[data-pick]').forEach(el => {
    if (el._pickBound) return;
    el._pickBound = true;
    el.addEventListener('change', () => syncPickLabel(el));
    el.addEventListener('input', () => syncPickLabel(el));
  });
}
let _pickTok = 0, _picks = {};
// 0.6.14: Date on the job / personal-event form opens the real Month calendar and
// returns to the SAME form. Time is set only with the −/+ stepper (no Day-calendar
// line, no clock sheet, no native picker). Other date / time fields keep the in-app sheets.
const CALPICK_ROLE = { jDate: 'date', eDate: 'date' };
function calPickRole(el) {
  const role = el && el.id && CALPICK_ROLE[el.id];
  const top = stack[stack.length - 1];
  if (!role || !top || !document.contains(el)) return '';
  if (top.type === 'jobForm' && el.id === 'jDate') return 'date';
  if (top.type === 'eventForm' && el.id === 'eDate' && !(typeof EF !== 'undefined' && EF && isGcalEvent(EF))) return 'date';
  return '';
}
function openPick(el) {
  if (!el) return;
  const kind = pickKind(el.dataset.pick);
  if (calPickRole(el)) { startCalPick(el); return; }
  if (kind === 'date') { openDateSheet(el); return; }
  openTimeSheet(el);
}
function applyNativePick(tok, v) {
  const el = _picks[tok]; delete _picks[tok];
  if (!el || v == null || v === '') return;
  setPick(el, v);
  if (el._closeDayOnPick) { el._closeDayOnPick = false; closePickLayer(); }
}
window.amOnPickDate = (tok, v) => applyNativePick(tok, v);
window.amOnPickTime = (tok, v) => applyNativePick(tok, v);
window.amOnPickFail = (tok, kind) => {
  const el = _picks[tok]; delete _picks[tok];
  if (!el) return;
  if (kind === 'date' || pickKind(el.dataset && el.dataset.pick) === 'date') openDateSheet(el);
  else openTimeSheet(el);
};

function pickLayer() { let el = $('#pickLayer'); if (!el) { el = document.createElement('div'); el.id = 'pickLayer'; document.body.appendChild(el); } return el; }
function closePickLayer() { const el = $('#pickLayer'); if (!el) return; el.classList.remove('show', 'pck-daywrap'); el.innerHTML = ''; }
function openPickLayer(html, cls) {
  const el = pickLayer();
  el.className = 'show' + (cls ? ' ' + cls : '');
  el.innerHTML = html;
  el.onclick = e => { if (e.target === el) closePickLayer(); };
}


// calPick: the Month calendar temporarily takes over the screen to pick a date for a form field.
// The form itself is only hidden (never rebuilt), so every typed field stays as it was;
// picking sets the field through setPick() (its own change handler updates F / EF).
let calPick = null;   // { kind: 'date', el, elId, formType, snap }
function calPickField(p) { p = p || calPick; if (!p) return null; return (p.el && document.contains(p.el)) ? p.el : (p.elId ? document.getElementById(p.elId) : null); }
function calPickFormDate(formType) {
  const d = formType === 'jobForm' ? ($('#jDate') && $('#jDate').value) || (typeof F !== 'undefined' && F && F.date)
    : formType === 'eventForm' ? ($('#eDate') && $('#eDate').value) || (typeof EF !== 'undefined' && EF && EF.date) : '';
  return dayStr(d) || today();
}
function startCalPick(el) {
  closePickLayer(); closeSuggest();
  const top = stack[stack.length - 1], formType = top && top.type;
  const sb = $('#scrBody'), m = $('#main');
  calPick = { kind: 'date', el, elId: el && el.id, formType,
    snap: { view: cal.view, date: cal.date, from: cal.from, tab, main: m ? m.scrollTop : 0, form: sb ? sb.scrollTop : 0 } };
  try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) {}
  tab = 'cal';
  cal.date = calPickFormDate(formType);
  cal.view = 'month';
  cal.from = null;
  document.body.classList.add('cal-pick');
  render._tab = null;
  render();
}
function endCalPick() {
  const p = calPick; if (!p) return null;
  closePickLayer();
  calPick = null;
  document.body.classList.remove('cal-pick');
  const snap = p.snap;
  if (snap) { tab = snap.tab || tab; cal.view = snap.view; cal.date = snap.date; cal.from = snap.from; }
  render._tab = null;
  render();
  if (snap) {
    const m = $('#main'); if (m) m.scrollTop = snap.main || 0;
    const sb = $('#scrBody'); if (sb) sb.scrollTop = snap.form || 0;
  }
  return p;
}
function cancelCalPick() { endCalPick(); }
function finishCalPick(o) {
  const p = calPick; if (!p || !o) return false;
  endCalPick();
  const el = calPickField(p);
  if (o.date && el) setPick(el, o.date);
  return true;
}

function isWarrantyPick(el) {
  return !!(el && el.dataset && (el.dataset.u === 'warrantyUntil' || el.dataset.rpu === 'warrantyUntil'));
}
function warrantyBaseDate(el) {
  if (el && el.dataset && el.dataset.u === 'warrantyUntil' && typeof UF !== 'undefined' && UF)
    return dayStr(UF.installDate) || (typeof RF !== 'undefined' && RF && dayStr(RF.doneAt)) || '';
  if (el && el.dataset && el.dataset.rpu === 'warrantyUntil') {
    const uid = el.dataset.uid;
    const inst = uid && document.querySelector('[data-rpu=installDate][data-uid="' + uid + '"]');
    return dayStr(inst && inst.value) || (typeof RF !== 'undefined' && RF && dayStr(RF.doneAt)) || '';
  }
  return '';
}
function openDateSheet(el) {
  const min = dayStr(el.dataset.min) || '';
  const yMin = 1990, yMax = new Date().getFullYear() + 15;
  let sel = dayStr(el.value) || today();
  if (min && sel < min) sel = min;
  let view = sel.slice(0, 7) + '-01';
  let mode = 'days';
  const clampView = () => {
    let y = +view.slice(0, 4), m = view.slice(5, 7);
    if (y < yMin) y = yMin; if (y > yMax) y = yMax;
    view = y + '-' + m + '-01';
  };
  const draw = () => {
    clampView();
    const m0 = view.slice(0, 7) + '-01';
    const y = +m0.slice(0, 4);
    let title = '', body = '';
    if (mode === 'years') {
      const start = Math.max(yMin, Math.floor((y - yMin) / 12) * 12 + yMin);
      const end = Math.min(yMax, start + 11);
      title = start + ' – ' + end;
      let cells = '';
      for (let yy = start; yy <= end; yy++) {
        const dis = !!(min && (yy + '-12-31') < min);
        cells += `<button type="button" class="pck-y${yy === y ? ' on' : ''}${dis ? ' dis' : ''}" data-py="${yy}"${dis ? ' disabled' : ''}>${yy}</button>`;
      }
      body = `<div class="pck-ygrid">${cells}</div>`;
    } else if (mode === 'months') {
      title = String(y);
      let cells = '';
      for (let m = 1; m <= 12; m++) {
        const mm = pad(m), first = y + '-' + mm + '-01', last = addDays(addMonths(first, 1), -1);
        const dis = !!(min && last < min);
        cells += `<button type="button" class="pck-m${m0.slice(5, 7) === mm ? ' on' : ''}${dis ? ' dis' : ''}" data-pm="${mm}"${dis ? ' disabled' : ''}>${esc(cap(fmtDate(first, { month: 'short' })))}</button>`;
      }
      body = `<div class="pck-mgrid">${cells}</div>`;
    } else {
      title = cap(fmtDate(m0, { month: 'long', year: 'numeric' }));
      const ws = weekStart();
      const gs = addDays(m0, -((dow(m0) - ws + 7) % 7));
      const wds = Array.from({ length: 7 }, (_, i) => `<div class="pck-wd">${esc(wdShort((ws + i) % 7))}</div>`).join('');
      let cells = '';
      for (let i = 0; i < 42; i++) {
        const d = addDays(gs, i), inM = d.slice(0, 7) === m0.slice(0, 7), dis = !!(min && d < min);
        cells += `<button type="button" class="pck-cell${!inM ? ' out' : ''}${d === today() ? ' tod' : ''}${d === sel ? ' on' : ''}${dis ? ' dis' : ''}" data-pd="${d}"${dis ? ' disabled' : ''}>${pd(d).getDate()}</button>`;
      }
      body = `<div class="pck-wds">${wds}</div><div class="pck-grid">${cells}</div>`;
    }
    const todayOff = !!(min && today() < min);
    const base = isWarrantyPick(el) ? warrantyBaseDate(el) : '';
    const chips = base ? `<div class="pck-chips" id="pckChips">${[1, 2, 3, 5].map(n => {
      const d = addMonths(base, n * 12), dis = !!(min && d < min);
      return `<button type="button" class="ch pck-chip${sel === d ? ' on' : ''}" data-wplus="${n}"${dis ? ' disabled' : ''}>${esc(t('warrantyPlus' + n))}</button>`;
    }).join('')}</div>` : '';
    openPickLayer(`<div class="pck-sheet pck-cal" onclick="event.stopPropagation()">
      <div class="pck-nav"><button type="button" class="hbtn pck-arr" id="pckPrev" aria-label="${t('back')}">${ic('back', 'flip')}</button>
        <button type="button" class="pck-title" id="pckTitle">${mode === 'years' ? `<span dir="ltr">${esc(title)}</span>` : esc(title)}<i class="pck-caret"></i></button>
        <button type="button" class="hbtn pck-arr" id="pckNext">${ic('fwd', 'flip')}</button></div>
      ${body}${chips}
      <div class="acts"><button type="button" class="btn" id="pckToday"${todayOff ? ' disabled' : ''}>${t('today')}</button><button type="button" class="btn" id="pckNo">${t('cancel')}</button><button type="button" class="btn pri" id="pckOk">${t('ok')}</button></div>
    </div>`, 'pck-wrap');
    const step = dir => {
      if (mode === 'years') view = (y + dir * 12) + m0.slice(4);
      else if (mode === 'months') view = (y + dir) + m0.slice(4);
      else view = addMonths(m0, dir);
      draw();
    };
    $('#pckPrev').onclick = () => step(-1);
    $('#pckNext').onclick = () => step(1);
    $('#pckTitle').onclick = () => { mode = mode === 'years' ? 'days' : 'years'; draw(); };
    $$('#pickLayer [data-py]').forEach(b => b.onclick = () => { view = b.dataset.py + m0.slice(4); mode = 'months'; draw(); });
    $$('#pickLayer [data-pm]').forEach(b => b.onclick = () => { view = m0.slice(0, 5) + b.dataset.pm + '-01'; mode = 'days'; if (sel.slice(0, 7) !== view.slice(0, 7)) { const trySel = view.slice(0, 8) + (sel.slice(8) || '01'); sel = (min && trySel < min) ? (min.slice(0, 7) === view.slice(0, 7) ? min : view) : trySel; } draw(); });
    $$('#pickLayer [data-pd]:not(:disabled)').forEach(b => b.onclick = () => { sel = b.dataset.pd; draw(); });
    $$('#pickLayer [data-wplus]').forEach(b => b.onclick = () => {
      const d = addMonths(base, num(b.dataset.wplus) * 12);
      if (min && d < min) return;
      sel = d; view = sel.slice(0, 7) + '-01'; mode = 'days'; draw();
    });
    $('#pckToday').onclick = () => { if (todayOff) return; sel = today(); view = sel; mode = 'days'; draw(); };
    $('#pckNo').onclick = closePickLayer;
    $('#pckOk').onclick = () => { if (min && sel < min) return; setPick(el, sel); closePickLayer(); };
    const sheet = $('#pickLayer .pck-cal');
    if (sheet) {
      let x0 = null, y0 = null;
      sheet.onpointerdown = e => { if (e.pointerType === 'mouse' && e.button) return; x0 = e.clientX; y0 = e.clientY; };
      sheet.onpointerup = e => {
        if (x0 == null) return;
        const dx = e.clientX - x0, dy = e.clientY - y0; x0 = y0 = null;
        if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
        if (e.target.closest('button')) return;
        const rtl = document.documentElement.dir === 'rtl';
        step((dx < 0) === !rtl ? 1 : -1);
      };
    }
  };
  draw();
}

function openTimeSheet(el, opts) {
  opts = opts || {};
  let h = 0, mi = 0, mode = 'h';
  const cur = fmtHM(el.value) || '09:00';
  const parts = cur.split(':').map(Number); h = parts[0] || 0; mi = parts[1] || 0;
  const apply = () => {
    const v = fromMin(h * 60 + mi);
    if (opts.nested) { const n = $('#pckClkNest'); if (n) n.remove(); }
    else closePickLayer();
    if (opts.onSet) opts.onSet(v); else setPick(el, v);
  };
  const ang = (n, tot) => (n / tot) * 360 - 90;
  const pos = (a, r) => `left:calc(50% + ${r * Math.cos(a * Math.PI / 180)}px);top:calc(50% + ${r * Math.sin(a * Math.PI / 180)}px)`;
  const draw = () => {
    let marks = '';
    if (mode === 'h') {
      for (let i = 0; i < 12; i++) {
        const a = ang(i, 12);
        marks += `<button type="button" class="clk-n inn${h === i ? ' on' : ''}" data-h="${i}" style="${pos(a, 58)}">${pad(i)}</button>`;
        marks += `<button type="button" class="clk-n out${h === i + 12 ? ' on' : ''}" data-h="${i + 12}" style="${pos(a, 104)}">${i + 12}</button>`;
      }
    } else {
      for (let i = 0; i < 12; i++) {
        const a = ang(i, 12), v = i * 5;
        marks += `<button type="button" class="clk-n out${mi === v ? ' on' : ''}" data-m="${v}" style="${pos(a, 104)}">${pad(v)}</button>`;
      }
    }
    const handA = mode === 'h' ? ang(h % 12, 12) : ang(mi, 60);
    const handR = mode === 'h' && h < 12 ? 58 : 104;
    const html = `<div class="pck-sheet pck-clk" onclick="event.stopPropagation()">
      <div class="clk-head"><button type="button" class="clk-hm${mode === 'h' ? ' on' : ''}" id="clkH">${pad(h)}</button><i>:</i><button type="button" class="clk-hm${mode === 'm' ? ' on' : ''}" id="clkM">${pad(mi)}</button></div>
      <div class="clk" id="clkFace">${marks}<i class="clk-hand" style="transform:rotate(${handA + 90}deg);height:${handR}px;margin-top:-${handR}px"></i><i class="clk-dot"></i></div>
      <div class="acts"><button type="button" class="btn" id="pckNo">${t('cancel')}</button><button type="button" class="btn pri" id="pckOk">${t('ok')}</button></div>
    </div>`;
    if (opts.nested) {
      let wrap = $('#pckClkNest');
      if (!wrap) { wrap = document.createElement('div'); wrap.id = 'pckClkNest'; wrap.className = 'pck-nest'; $('#pickLayer').appendChild(wrap); }
      wrap.innerHTML = html;
    } else openPickLayer(html, 'pck-wrap');
    $('#clkH').onclick = () => { mode = 'h'; draw(); };
    $('#clkM').onclick = () => { mode = 'm'; draw(); };
    $$('#pickLayer .pck-clk [data-h], #pckClkNest [data-h]').forEach(b => b.onclick = e => { e.stopPropagation(); h = +b.dataset.h; mode = 'm'; draw(); });
    $$('#pickLayer .pck-clk [data-m], #pckClkNest [data-m]').forEach(b => b.onclick = e => { e.stopPropagation(); mi = +b.dataset.m; draw(); });
    const face = $('#clkFace');
    const fromPt = ev => {
      const r = face.getBoundingClientRect(), cx = (ev.clientX != null ? ev.clientX : ev.touches[0].clientX) - r.left - r.width / 2, cy = (ev.clientY != null ? ev.clientY : ev.touches[0].clientY) - r.top - r.height / 2;
      let deg = Math.atan2(cy, cx) * 180 / Math.PI + 90; if (deg < 0) deg += 360;
      const dist = Math.sqrt(cx * cx + cy * cy);
      if (mode === 'h') { const inner = dist < 80; const idx = Math.round(deg / 30) % 12; h = inner ? idx : idx + 12; }
      else { mi = Math.round(deg / 6) % 60; }
      draw();
    };
    face.onpointerdown = e => { if (e.target.closest('[data-h],[data-m]')) return; face.setPointerCapture(e.pointerId); fromPt(e); };
    face.onpointermove = e => { if (e.buttons) fromPt(e); };
    $('#pckNo').onclick = () => { if (opts.nested) { const n = $('#pckClkNest'); if (n) n.remove(); } else closePickLayer(); };
    $('#pckOk').onclick = () => { if (opts.nested) { const n = $('#pckClkNest'); if (n) n.remove(); } apply(); };
  };
  draw();
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-pick]');
  if (!el || el.closest('#pickLayer')) return;
  e.preventDefault();
  openPick(el);
});


/* ---------- work schedule helpers ---------- */
function daySched(d) {
  if (!FEAT.schedule) return { off: false, allDay: true, start: 0, end: 24 * 60, first: 9 * 60, breaks: [] };   // every day & hour is open
  const s = normSchedDay(S().schedule[dow(d)]);
  const off = !s.on || (S().daysOff || []).includes(d);
  const hasH = s.hours && s.start && s.end && toMin(s.end) > toMin(s.start);
  const breaks = s.breaks.map(b => ({ s: toMin(b.s), e: toMin(b.e) })).filter(b => b.e > b.s);
  // allDay: no working hours set -> the whole day is open; 'first' = sensible default time for new jobs / scrolling
  return { off, allDay: !hasH, start: hasH ? toMin(s.start) : 0, end: hasH ? toMin(s.end) : 24 * 60, first: hasH ? toMin(s.start) : 9 * 60, breaks };
}
function calRange(days) {
  if (!FEAT.schedule) {   // fixed 07:00–21:00 timeline, grows to fit jobs outside it
    const h0 = Math.max(0, Math.min(23, Math.round(num(S().dayStart == null ? 7 : S().dayStart)))), h1 = Math.max(h0 + 1, Math.min(24, Math.round(num(S().dayEnd == null ? 21 : S().dayEnd))));
    let a = h0 * 60, b = h1 * 60;   // visible hours (Calendar settings, default 07–21)
    for (const d of days) for (const j of calItems(d)) { a = Math.min(a, toMin(j.start)); b = Math.max(b, toMin(j.start) + num(j.duration || 60)); }
    return { a: Math.max(0, Math.floor(a / 60) * 60), b: Math.min(24 * 60, Math.ceil(b / 60) * 60) };
  }
  let a = 24 * 60, b = 0, any = false;
  for (const x of S().schedule) { const s = normSchedDay(x); if (s.on && s.hours && s.start && s.end) { any = true; a = Math.min(a, toMin(s.start)); b = Math.max(b, toMin(s.end)); } }
  if (!any || S().schedule.some(x => { const s = normSchedDay(x); return s.on && !(s.hours && s.start && s.end); })) { a = Math.min(a, 7 * 60); b = Math.max(b, 21 * 60); }
  for (const d of days) for (const j of calItems(d)) { a = Math.min(a, toMin(j.start)); b = Math.max(b, toMin(j.start) + num(j.duration || 60)); }
  return { a: Math.max(0, Math.floor(a / 60) * 60 - 60), b: Math.min(24 * 60, Math.ceil(b / 60) * 60 + 60) };
}
function isWorking(d, m) { const s = daySched(d); return !s.off && m >= s.start && m < s.end && !s.breaks.some(b => m >= b.s && m < b.e); }
function dayHoursLabel(s) { return s.off ? t('dayOff') : s.allDay ? t('allDay') : rng(fromMin(s.start), fromMin(s.end)); }

/* ---------- calendar ---------- */
// v0.2.6 (Bumpix-style): week timeline is the main view; finger-following swipe paging (day / week / month),
// vertical pinch-to-zoom of the hour rows (day & week), "choose action" sheet on empty slots, personal events.
// All timeline geometry is expressed in minutes * var(--pm) (px per minute) so a pinch only changes one CSS variable.
const ZOOM = { min: 32, def: { day: 75, week: 48 }, vh: 0 };   // px per hour; max = one hour fills the visible grid (zoomMax)
// visible height of the timeline: the #main scroll area (between the app header and the bottom nav) minus the stuck date header
function zoomMax() {
  const m = $('#main'), col = $('.pane.cur .dcol');
  if (m && col && m.clientHeight) { const hd = $('.pane.cur .whead') || $('.pane.cur .stick'), top = hd ? parseFloat(getComputedStyle(hd).top) || 0 : 0;
    const v = Math.floor(m.clientHeight - (hd ? hd.offsetHeight + top : 0)); if (v > ZOOM.min * 2) ZOOM.vh = v; }
  return ZOOM.vh || Math.max(160, Math.round(innerHeight * 0.62));
}
// 0.4.4: Week / Day fill the screen down to the bottom nav. ZOOM.avail[view] = px from the first hour line to the nav
// (measured in syncZoomMax); the fit height spreads the whole range (default 07–21) over it, so nothing auto-scrolls.
// The user's own hour height (settings preset / pinch) only acts as a minimum: bigger rows -> the grid scrolls.
ZOOM.avail = {};
const fitHp = v => { v = v || cal.view; const r = cal._r, a = ZOOM.avail[v]; return v === cal.view && r && a && r.b > r.a ? a / ((r.b - r.a) / 60) : 0; };
const clampHp = v => Math.min(zoomMax(), Math.max(ZOOM.min, fitHp(), v));
const hourPx = v => { v = v || cal.view; const z = num((S().calZoom || {})[v]); return clampHp(z || (ZOOM.avail[v] ? ZOOM.min : ZOOM.def[v]) || 60); };
const pxm = () => hourPx() / 60;   // px per minute in the current view
const PM = m => `calc(${m} * var(--pm))`;
// v0.2.6.1 month pinch-zoom: one CSS var (--mrow, px per week row) on #pager. 0 = the natural "whole month" look (min);
// max = one week row fills the visible area under the sticky weekday header. Chips that do not fit are folded into "+N".
const MZ = { min: 0, vh: 0 };
const qa = (s, r) => Array.from((r || document).querySelectorAll(s)), q1 = (s, r) => (r || document).querySelector(s);
// min = the month grid fills #main down to the bottom nav, all week rows equal (never below the natural row height)
function monthMin() {
  const m = $('#main'), g = $('.pane.cur .mgrid');
  if (m && g && m.clientHeight) {
    // Month always renders 6 rows — fill #main down to the nav (no leftover gap)
    const rows = 6, top = g.getBoundingClientRect().top - m.getBoundingClientRect().top + m.scrollTop;
    const v = (m.clientHeight - top) / rows; if (v > 20) MZ.min = Math.max(66, v);
  }
  return MZ.min || 80;
}
function monthMax() {
  const m = $('#main'), hd = $('.pane.cur .mhead');
  if (m && hd && m.clientHeight) { const top = parseFloat(getComputedStyle(hd).top) || 0, v = Math.floor(m.clientHeight - hd.offsetHeight - top); if (v > 120) MZ.vh = v; }
  return Math.max(monthMin() + 1, MZ.vh || Math.round(innerHeight * 0.66));
}
// stored month zoom -> row px (0 = natural / min)
const mRow = () => { const z = num((S().calZoom || {}).month), mn = monthMin(); return z > mn + 0.5 ? Math.min(monthMax(), z) : mn; };
const mLevel = r => r >= 300 ? 3 : r >= 170 ? 2 : 1;   // chip detail: 1 time+name, 2 + full name, 3 + short address
function setMonthRow(r) {
  const pg = $('#pager'); if (!pg) return; pg._mrow = r;
  if (r) pg.style.setProperty('--mrow', r + 'px'); else pg.style.removeProperty('--mrow');
  pg.classList.toggle('mzoom', !!r); [1, 2, 3].forEach(k => pg.classList.toggle('mz' + k, mLevel(r) === k));
  fitMonth();
}
// show as many chips per day cell as fit; the rest become "+N" (un-zoomed: the classic 2 chips + "+N")
function fitMonth(root) {
  const pg = $('#pager'); if (!pg || cal.view !== 'month') return;
  const cells = qa((root ? '' : '.pane ') + '.mday', root || pg), z = !!pg._mrow;
  cells.forEach(c => { const ch = qa('.mchip', c); ch.forEach((x, i) => { x.hidden = !z ? i >= 2 : false; }); const mo = q1('.mmore', c); mo.hidden = z || ch.length <= 2; mo.textContent = '+' + (ch.length - 2); });
  if (!z) return;
  const fit = cells.map(c => {
    const b = q1('.md-b', c), ch = qa('.mchip', c); if (!ch.length) return null;
    const bt = b.getBoundingClientRect().top, avail = c.getBoundingClientRect().bottom - 4 - bt;
    const bot = ch.map(x => x.getBoundingClientRect().bottom - bt), moreH = 14;
    let k = bot.filter(y => y <= avail).length;
    if (k < ch.length) while (k > 0 && bot[k - 1] + moreH > avail) k--;
    return k;
  });
  cells.forEach((c, i) => { const k = fit[i]; if (k == null) return; const ch = qa('.mchip', c), mo = q1('.mmore', c);
    ch.forEach((x, j) => { x.hidden = j >= k; }); mo.hidden = k >= ch.length; mo.textContent = '+' + (ch.length - k); });
}
// live month zoom during a pinch, keeping the week row under the fingers in place
function zoomMonth(r, focusY) {
  const pg = $('#pager'), m = $('#main'), g = $('.pane.cur .mgrid'); if (!pg || !g) return;
  const min = monthMin(), max = monthMax(); r = Math.min(max, Math.max(min, r));
  const rows = 6, old = g.offsetHeight / rows;
  if (focusY == null) focusY = m.getBoundingClientRect().top + m.clientHeight / 2;
  const y = focusY - g.getBoundingClientRect().top, f = y / old;
  const z = r <= min + 0.5 ? 0 : Math.round(r * 10) / 10;
  setMonthRow(z || min);
  const nw = g.offsetHeight / rows; m.scrollTop += f * nw - y;
  S().calZoom = Object.assign({}, S().calZoom, { month: z });
}
const events = () => Repo.list('events');
const evDur = e => { const d = toMin(e.end || '') - toMin(e.start); return d > 0 ? d : 60; };
const evEnd = e => fromMin(toMin(e.start) + evDur(e));
const isGcalEvent = e => !!(e && e.source === 'gcal');
const gcalKeyOf = (eventId, begin) => String(eventId) + ':' + String(begin);
function gcalSettings() {
  const s = S();
  if (!s.gcal || typeof s.gcal !== 'object') s.gcal = { on: false, calendarIds: [] };
  if (!Array.isArray(s.gcal.calendarIds)) s.gcal.calendarIds = [];
  return s.gcal;
}
function hasCalBridge() {
  const N = BR();
  return !!(N && typeof N.listCalendars === 'function' && typeof N.listCalendarEvents === 'function');
}
const eventsOn = d => !blockOn('events') ? [] : events().filter(e => e.date === d).sort((a, b) => toMin(a.start) - toMin(b.start));
// timeline items of a day: jobs + personal events (events wrapped so lanesFor / calRange can treat them alike)
const calItems = (d, compact) => [...jobsOn(d).filter(j => isShown(j) || !compact), ...eventsOn(d).map(e => ({ _ev: e, start: e.start, duration: evDur(e) }))].sort((a, b) => toMin(a.start) - toMin(b.start));
function weekStartOf(d) { const k = (dow(d) - weekStart() + 7) % 7; return addDays(d, -k); }
// 0.4.1: month paging lands on the 1st of the month (today in the current month) — carrying the day-of-month over
// (Oct 31 -> Nov 30) made Week / Day opened afterwards show the month's last week instead of its start
function monthAnchor(d) { const ym = d.slice(0, 7); return ym === today().slice(0, 7) ? today() : ym + '-01'; }
function calStep(dir, d) { d = d || cal.date; return cal.view === 'month' ? monthAnchor(addMonths(d, dir)) : addDays(d, dir * (cal.view === 'week' ? 7 : 1)); }
function calHead() {
  const switcher = `<div class="seg sm" id="cView">${['month', 'week', 'day'].map(v => `<button class="${cal.view === v ? 'on' : ''}" data-v="${v}">${t(v)}</button>`).join('')}</div>`;
  const todayBtn = `<button class="hbtn today ${cal.date === today() ? 'dim' : ''}" id="cToday">${t('today')}</button>`;
  if (calPick) {
    return `<header class="hdr cal-h cal-pick-h"><div class="cpk-row"><button class="hbtn flip" id="cpkBack" aria-label="${t('back')}">${ic('back')}</button><h1 class="cpk-hint">${esc(t('pickDayHint'))}</h1></div>
      <div class="cpk-tools"><button class="hbtn mtitle" id="cPick"><span>${esc(monthTitle(cal.date))}</span></button>${switcher}${todayBtn}</div></header>`;
  }
  return `<header class="hdr cal-h"><button class="hbtn mtitle" id="cPick"><span>${esc(monthTitle(cal.date))}</span></button>
    ${switcher}${todayBtn}</header>`;
}
function weekStrip(sel) {
  const ws = weekStartOf(sel); let h = '';
  for (let i = 0; i < 7; i++) {
    const d = addDays(ws, i), n = jobsOn(d).filter(j => isLive(j)).length, off = daySched(d).off;
    h += `<button class="wd ${d === sel ? 'sel' : ''} ${d === today() ? 'tod' : ''} ${off ? 'off' : ''}" data-d="${d}"><small>${esc(wdShort(dow(d)))}</small><b>${pd(d).getDate()}</b><i>${n ? '<em></em>'.repeat(Math.min(n, 4)) : ''}</i></button>`;
  }
  return `<div class="wstrip"><button class="arr flip" data-shift="-1">${ic('back')}</button>${h}<button class="arr flip" data-shift="1">${ic('fwd')}</button></div>`;
}
// block geometry: top / height follow the zoom; every line is always rendered and simply revealed as the block grows
const blkStyle = (top, dur, lane, lanes, minH) => { const w = 100 / lanes; return `top:${PM(top)};height:max(calc(${dur} * var(--pm) - 2px), ${minH}px);inset-inline-start:calc(${lane * w}% + 2px);width:calc(${w}% - 4px)`; };
function jobBlock(j, top, dur, lane, lanes, compact) {
  const c = clientById(j.clientId), p = jobPaint(j), end = fromMin(toMin(j.start) + num(j.duration || 60)), nm = clientName(c);
  const typeLine = isDone(j) ? ('✓ ' + t('calDone')) : jtn(j);
  // Done: keep saturated colour + green leading stripe (CSS) + type line "✓ Done"
  return `<button class="jb ${compact ? 'cmp' : ''} ${jstCls(j)}${tintCls(p)}" data-job="${idAttr(j.id)}" style="${blkStyle(top, dur, lane, lanes, compact ? 22 : 30)};${paintStyle(p)}">
    ${compact
      ? `<b class="jbtm">${esc(j.start)} – ${esc(end)}</b><span class="jbnm">${esc(nm)}</span><small class="jbt">${esc(typeLine)}</small>`
      : `<div class="jb1"><b>${rng(esc(j.start), end)}</b></div>
     <div class="jb2">${esc(nm)}</div>
     <div class="jb3 jbt">${esc(typeLine)}</div>${blockOn('notes') && j.notes ? `<div class="jb3 jbn">${esc(j.notes)}</div>` : ''}`}</button>`;
}
function evBlock(e, top, dur, lane, lanes, compact) {
  const gcal = isGcalEvent(e), badge = gcal ? (compact ? t('gcalChip') : t('gcalBadge')) : t('legPersonal');
  const sub = [e.place, e.note].filter(Boolean).join(' · ');
  const p = personalPaint();
  return `<button class="jb pev ${compact ? 'cmp' : ''}${gcal ? ' gcal' : ''}${tintCls(p)}" data-ev="${idAttr(e.id)}" style="${blkStyle(top, dur, lane, lanes, compact ? 22 : 30)};${paintStyle(p)}">
    ${compact ? `<b>${esc(e.start)}</b><span>${esc(e.title || t('personalEvent'))}</span>${gcal ? `<small class="pevt">${esc(badge)}</small>` : ''}${sub ? `<small class="jbn">${esc(sub)}</small>` : ''}` :
    `<div class="jb1"><b>${rng(esc(e.start), evEnd(e))}</b><span class="pevt">${esc(badge)}</span></div><div class="jb2">${esc(e.title || t('personalEvent'))}</div>${sub ? `<div class="jb3 jbn">${esc(sub)}</div>` : ''}`}</button>`;
}
function lanesFor(list) {
  const out = [], ends = [];
  for (const j of list) { const s = toMin(j.start), e = s + num(j.duration || 60); let l = ends.findIndex(x => x <= s); if (l < 0) { l = ends.length; ends.push(e); } else ends[l] = e; out.push({ j, lane: l, s, e }); }
  // lanes per overlapping cluster
  for (const o of out) o.n = Math.max(...out.filter(x => x.s < o.e && x.e > o.s).map(x => x.lane)) + 1;
  return out;
}
function dayColumn(d, r, compact) {
  const s = daySched(d); let bg = '';
  const shade = (a, b, cls) => { a = Math.max(a, r.a); b = Math.min(b, r.b); if (b > a) bg += `<div class="${cls || 'offz'}" style="top:${PM(a - r.a)};height:${PM(b - a)}"></div>`; };
  if (s.off) shade(r.a, r.b, 'offz full'); else { if (!s.allDay) { shade(r.a, s.start); shade(s.end, r.b); } s.breaks.forEach(b => shade(b.s, b.e, 'offz brk')); }
  let lines = ''; const gst = gridStep();
  for (let m = r.a; m < r.b; m += 60) { lines += `<div class="hl" style="top:${PM(m - r.a)}"></div>`; for (let k = gst; k < 60; k += gst) lines += `<div class="hl hh" style="top:${PM(m - r.a + k)}"></div>`; }
  const blocks = lanesFor(calItems(d, compact)).map(o => (o.j._ev ? evBlock : jobBlock)(o.j._ev || o.j, o.s - r.a, o.e - o.s, o.lane, o.n, compact)).join('');
  // now-line after the job blocks so it paints on top; position is the current minute (kept in sync by armNowLine)
  const now = d === today() ? nowLineHtml(r) : '';
  return `<div class="dcol ${d === today() ? 'tod' : ''}" data-col="${d}" style="height:${PM(r.b - r.a)}">${lines}${bg}${blocks}${now}</div>`;
}
const hoursCol = (r, d) => { let h = ''; for (let m = r.a; m < r.b; m += 60) h += `<div class="hr" style="top:${PM(m - r.a)}">${fromMin(m)}</div>`; return `<div class="tcol" style="height:${PM(r.b - r.a)}">${h}</div>`; };
function nowLabPad(host) {
  return host ? (parseFloat(getComputedStyle(host).paddingTop) || 0) : 9;
}
function nowLabTop(r, host) {
  const top = nowLineTop(r);
  if (top == null) return null;
  // .now-lab is a child of .day / .wbody (padding box), while the line lives in .dcol (content box)
  return `calc(${nowLabPad(host)}px + ${top})`;
}
function nowLabHtml(r, d) {
  return d && paneDays(d).includes(today()) && nowLineTop(r) != null
    ? `<div class="now-lab" style="top:${nowLabTop(r)}">${esc(fromMin(nowMin()))}</div>` : '';
}
const weekDays = d => { const ws = weekStartOf(d); return Array.from({ length: 7 }, (_, i) => addDays(ws, i)); };
const paneDays = d => cal.view === 'week' ? weekDays(d) : [d];
function calLegend() {
  const ct = [...new Set(jobs().filter(j => j.type === 'custom' && (j.customType || '').trim()).map(j => j.customType.trim()))].slice(0, 4);
  const it = (p, l, cls) => `<span class="lg ${cls || ''}${tintCls(p)}"><i style="${paintStyle(p)}"></i>${esc(l)}</span>`;
  const pp = personalPaint();
  return `<div class="legend" id="calLegend">${JOB_TYPES.map(k => it(typePaint(k), jt(k))).join('')}${ct.map(x => it(customPaint(x), x)).join('')}${blockOn('events') ? it(pp, t('legPersonal'), 'ev') : ''}<span class="lg dn">✓ ${esc(t('st_done'))}</span></div>`;
}
function monthPane(sel) {
  const ym = sel.slice(0, 7), m0 = ym + '-01', mEnd = addDays(addMonths(m0, 1), -1);
  // Always 6 week-rows (42 cells) so every month page has identical cell heights —
  // no jump when swiping between 5-row and 6-row months. Leading/trailing days stay greyed + tappable.
  const gs = weekStartOf(m0), weeks = 6;
  const cells = []; for (let i = 0; i < weeks * 7; i++) cells.push(addDays(gs, i));
  const mJobs = jobs().filter(j => j.date >= m0 && j.date <= mEnd && isLive(j));
  const mSum = mJobs.reduce((a, j) => a + num(j.price), 0);
  const wds = Array.from({ length: 7 }, (_, i) => `<div class="mwh">${esc(wdShort((weekStart() + i) % 7))}</div>`).join('');
  const grid = cells.map(d => {
    const inM = d.slice(0, 7) === ym, off = daySched(d).off, dj = jobsOn(d).filter(j => isShown(j)), de = eventsOn(d), n = dj.length + de.length;
    const chips = [...dj.map(j => { const c = clientById(j.clientId); const nm = clientName(c).split(' '), adr = blockOn('addresses') ? shortAddr(j) : '';
      const jp = jobPaint(j);
      return `<span class="mchip ${jstCls(j)}${tintCls(jp)}" data-job="${idAttr(j.id)}" style="${paintStyle(jp)}"><b>${esc(j.start)}</b><span>${esc(nm[0])}<em class="mcx">${nm.length > 1 ? ' ' + esc(nm.slice(1).join(' ')) : ''}</em></span>${adr ? `<small class="mca">${esc(adr)}</small>` : ''}</span>`; }),
      ...de.map(e => { const ep = personalPaint(); return `<span class="mchip pev${tintCls(ep)}" data-ev="${idAttr(e.id)}" style="${paintStyle(ep)}"><b>${esc(e.start)}</b><span>${esc(e.title || t('personalEvent'))}</span></span>`; })].map((h, i) => i >= 2 ? h.replace('<span class="mchip', '<span hidden class="mchip') : h).join('');
    return `<button class="mday ${inM ? '' : 'out'} ${d === today() ? 'tod' : ''} ${d === sel ? 'sel' : ''} ${off ? 'off' : ''}" data-mday="${d}">
      <div class="md-t"><b class="md-n">${pd(d).getDate()}</b></div>
      <div class="md-b">${chips}<span class="mmore" ${n > 2 ? '' : 'hidden'}>+${n - 2}</span></div></button>`;
  }).join('');
  // v0.2.7.1: Month shows only the calendar (no selected-day panel); tap a day -> Day view, tap a chip -> the job
  return `<div class="wnav mnav"><button class="arr flip" data-mshift="-1">${ic('back')}</button><b>${esc(monthTitle(m0))}</b><span class="chip blue">${t('jobsN', { n: mJobs.length })}${msep(mSum)}</span><button class="arr flip" data-mshift="1">${ic('fwd')}</button></div>
    <div class="mcal"><div class="mhead">${wds}</div><div class="mgrid">${grid}</div></div>`;
}
function weekPane(d, r) {
  const days = weekDays(d);
  const tot = days.reduce((a, x) => a + jobsOn(x).filter(j => isLive(j)).length, 0);
  return `<div class="wnav"><button class="arr flip" data-shift="-1">${ic('back')}</button><b>${esc(fmtDate(days[0], { day: 'numeric', month: 'short' }))} – ${esc(fmtDate(days[6], { day: 'numeric', month: 'short' }))}</b><span class="mu">${t('jobsN', { n: tot })}</span><button class="arr flip" data-shift="1">${ic('fwd')}</button></div>
    <div class="week"><div class="whead"><div class="tcol"></div>${days.map(x => `<button class="wh ${x === today() ? 'tod' : ''} ${daySched(x).off ? 'off' : ''}" data-day="${x}"><small>${esc(wdShort(dow(x)))}</small><b>${pd(x).getDate()}</b></button>`).join('')}</div>
    <div class="wbody">${hoursCol(r, d)}${days.map(x => dayColumn(x, r, true)).join('')}${nowLabHtml(r, d)}</div></div>`;
}
function dayPane(d, r) {
  const live = jobsOn(d).filter(j => isLive(j)), sum = live.reduce((a, j) => a + num(j.price), 0), s = daySched(d);
  return `<div class="stick">${weekStrip(d)}<div class="dsum"><b>${esc(cap(fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' })))}</b>
    <span>${s.off ? `<i class="chip gray">${t('dayOff')}</i>` : s.allDay ? '' : `<i class="chip">${rng(fromMin(s.start), fromMin(s.end))}</i>`} ${live.length ? `<i class="chip blue">${t('jobsN', { n: live.length })}${msep(sum)}</i>` : ''}</span></div></div>
    <div class="day">${hoursCol(r, d)}${dayColumn(d, r, false)}${nowLabHtml(r, d)}</div>`;
}
const paneBody = (d, r) => cal.view === 'month' ? monthPane(d) : cal.view === 'week' ? weekPane(d, r) : dayPane(d, r);
function calBody() {
  const dueN = showDueTab() ? dueList().filter(d => d.state === 'overdue' || d.state === 'soon').length : 0;
  const banner = dueN ? `<button class="banner" id="dueBan">${ic('wrench')}<span>${t('dueBanner', { n: dueN })}</span>${ic('fwd', 'flip')}</button>` : '';
  const onboard = FEAT.services && !services().length ? `<div class="tip">${ic('info')}<span>${t('tipServices')}</span></div>` : '';
  const r = cal.view === 'month' ? null : calRange(paneDays(cal.date)); cal._r = r;
  // neighbour panes (prev / next period) are filled in lazily when a horizontal drag starts
  return `${banner}${onboard}<div class="pager v-${cal.view}" id="pager" style="--pm:${cal.view === 'month' ? 1 : pxm()}px"><div class="ptrack" id="ptrack">
    <div class="pane prev" aria-hidden="true"></div><div class="pane cur" data-pd="${cal.date}">${paneBody(cal.date, r)}</div><div class="pane next" aria-hidden="true"></div></div></div>
    ${cal.view === 'month' ? '' : `${calLegend()}<div class="hint center">${t('tapSlot')}</div>`}`;
}
function clearNeighbours() {
  const pg = $('#pager'); if (!pg) return;
  const prev = q1('.pane.prev', pg), next = q1('.pane.next', pg);
  if (prev) prev.innerHTML = '';
  if (next) next.innerHTML = '';
  pg._filled = false;
}
function fillNeighbours() {
  const pg = $('#pager'); if (!pg || pg._filled) return; pg._filled = true;
  const strip = h => h.replace(/ id="[^"]*"/g, '');   // no duplicate ids from the preview panes
  q1('.pane.prev', pg).innerHTML = strip(paneBody(calStep(-1), cal._r));
  q1('.pane.next', pg).innerHTML = strip(paneBody(calStep(1), cal._r));
  if (cal.view === 'month') { fitMonth(q1('.pane.prev', pg)); fitMonth(q1('.pane.next', pg)); }
}
// Current clock time in minutes from midnight (window._nowMin overrides it in e2e).
function nowMin() { if (typeof window._nowMin === 'number') return window._nowMin; const n = new Date(); return n.getHours() * 60 + n.getMinutes(); }
function nowLineTop(r) { const nm = nowMin(); return (nm >= r.a && nm <= r.b) ? PM(nm - r.a) : null; }
function nowLineHtml(r) { const top = nowLineTop(r); return top != null ? `<div class="now" style="top:${top}"></div>` : ''; }
/** Move / show / hide the now-line (and gutter time pill) on the visible Day/Week pane without rebuilding the calendar. */
function syncNowLine() {
  const r = cal._r, pane = $('.pane.cur'); if (!r || !pane || tab !== 'cal' || cal.view === 'month') return;
  const tod = today(), top = paneDays(cal.date).includes(tod) ? nowLineTop(r) : null;
  pane.querySelectorAll('.dcol').forEach(col => {
    const on = col.getAttribute('data-col') === tod && top != null;
    let el = col.querySelector('.now');
    if (!on) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.className = 'now'; col.appendChild(el); }
    el.style.top = top;
  });
  const host = pane.querySelector('.day, .wbody');
  if (host) {
    let lab = host.querySelector(':scope > .now-lab');
    if (top == null) { if (lab) lab.remove(); }
    else {
      if (!lab) { lab = document.createElement('div'); lab.className = 'now-lab'; host.appendChild(lab); }
      lab.style.top = nowLabTop(r, host);
      lab.textContent = fromMin(nowMin());
    }
  }
}
let _nowT = 0;
function armNowLine() {
  clearTimeout(_nowT); _nowT = 0;
  if (tab !== 'cal' || cal.view === 'month' || stack.length) return;
  syncNowLine();
  const n = new Date(), wait = Math.max(500, (60 - n.getSeconds()) * 1000 - n.getMilliseconds());
  _nowT = setTimeout(armNowLine, wait);
}

function scrollCalToNow() {
  const m = $('#main'); if (!m) return; const col = $('.pane.cur .dcol'); if (!col) return;
  const r = cal._r || calRange(paneDays(cal.date)); const n = new Date();
  // earliest visible item (day: that day; week: the 7 rendered columns) so morning jobs are not scrolled away
  const js0 = [].concat(...paneDays(cal.date).map(d => calItems(d, true))).map(j => toMin(j.start)), early = js0.length ? Math.min(...js0) - 30 : Infinity;
  const showsToday = paneDays(cal.date).includes(today());
  if (m.classList.contains('fit')) { m.scrollTop = 0; return; }   // the whole range is on screen: no auto-scroll
  // start on a whole hour so its label sits fully under the stuck header (never half-hidden)
  const target = Math.floor((showsToday ? Math.min(n.getHours() * 60 - 60, cal.view === 'week' ? early : Infinity) : Math.min(early, daySched(cal.date).first - 30)) / 60) * 60;
  const colTop = col.getBoundingClientRect().top - m.getBoundingClientRect().top + m.scrollTop, hd = $('.pane.cur .stick') || $('.pane.cur .whead'), stick = hd ? hd.offsetHeight + (parseFloat(getComputedStyle(hd).top) || 0) : 0;
  // whole-hour offsets only, also when the bottom of the grid caps the scroll (late in the day)
  const base = colTop - stick - 10, hp = hourPx(), maxSt = m.scrollHeight - m.clientHeight;
  let off = Math.round((Math.max(target, r.a) - r.a) / 60) * hp; if (base + off > maxSt) off = Math.max(0, Math.floor((maxSt - base) / hp)) * hp;
  m.scrollTop = Math.max(0, base + off);
}
function setCalView(v, from) { cal.view = v; cal.from = from || null; render._tab = null; render(); }   // session-only (not persisted): every start opens Month
// v0.2.6.1: while the days slide, the hour scale stays put — a fixed copy of the current time column is laid over the pager
// (above the sliding track, below the sticky date header) and the panes' own time columns are hidden until the gesture ends
function pinTimeCol() {
  const pg = $('#pager'); if (!pg || cal.view === 'month' || $('#tfix')) return;
  const tc = $('.pane.cur .wbody > .tcol') || $('.pane.cur .day > .tcol'); if (!tc) return;
  const pr = pg.getBoundingClientRect(), r = tc.getBoundingClientRect(), wb = tc.parentElement.getBoundingClientRect();
  const hd = $('.pane.cur .whead') || $('.pane.cur .stick'), hb = hd ? hd.getBoundingClientRect().bottom : -1e9;
  const el = document.createElement('div'); el.id = 'tfix'; el.className = 'tfix'; el.setAttribute('aria-hidden', 'true');
  el.style.cssText = `top:${wb.top - pr.top}px;left:${r.left - pr.left}px;width:${r.width}px;height:${wb.height}px;padding-top:${r.top - wb.top}px`;
  const clip = hb - wb.top; if (clip > 0) el.style.clipPath = `inset(${clip}px 0 0 0)`;
  const c = tc.cloneNode(true); el.appendChild(c); pg.appendChild(el); pg.classList.add('tpin');
}
function unpinTimeCol() { const f = $('#tfix'); if (f) f.remove(); const pg = $('#pager'); if (pg) pg.classList.remove('tpin'); }
// page step = pager width minus the overlap of the neighbour panes (hour column width in Day / Week)
const pageW = pg => pg.clientWidth - (parseFloat(getComputedStyle(pg).getPropertyValue('--tw')) || 0);
// page to the previous (-1) / next (+1) period; animated slide when the pager is on screen
function pageCal(dir, animate) {
  const tr = $('#ptrack'), pg = $('#pager'), rtl = document.documentElement.dir === 'rtl', target = calStep(dir);
  let fired = false; const done = () => { if (fired) return; fired = true; cal.date = target; render(); };
  if (!tr || !animate || !pg.clientWidth) return done();
  fillNeighbours(); pinTimeCol();
  const phys = (dir > 0) !== rtl ? -1 : 1;   // LTR: the next period sits on the right, so the track slides left
  void tr.offsetWidth;
  tr.style.transition = 'transform .24s cubic-bezier(.2,.7,.3,1)'; tr.style.transform = `translateX(${phys * pageW(pg)}px)`;
  if ($('#cPick span')) $('#cPick span').textContent = monthTitle(target);
  tr.addEventListener('transitionend', done, { once: true }); setTimeout(done, 340);
}
// set the hour height (px) live during a pinch, keeping the minute under the fingers in place
function zoomCal(hp, focusY) {
  const pg = $('#pager'), m = $('#main'), col = $('.pane.cur .dcol'); if (!pg || !col || cal.view === 'month') return;
  hp = clampHp(hp); const old = parseFloat(pg.style.getPropertyValue('--pm')) || pxm(), nw = hp / 60;
  if (focusY == null) focusY = m.getBoundingClientRect().top + m.clientHeight / 2;
  const y = focusY - col.getBoundingClientRect().top, min = y / old;
  pg.style.setProperty('--pm', nw + 'px');
  m.scrollTop += min * nw - y;
  // at the fit height the zoom stays "auto" (0) so it keeps fitting other screens / ranges; bigger rows are the user's minimum
  const f = fitHp(), atFit = f > 0 && hp <= f + 0.05; m.classList.toggle('fit', atFit);
  S().calZoom = Object.assign({}, S().calZoom, { [cal.view]: atFit ? 0 : Math.round(hp * 10) / 10 });
}
function saveZoom() { Repo.saveSettings(S()); }
function clearDragPend() {
  // Cancel a pending long-press without starting a drag (2nd finger / scroll / swipe win).
  document.body.classList.remove('drag-pending');
  if (!window._amPend) return;
  const p = window._amPend; window._amPend = null;
  if (p.el) { clearTimeout(p.el._dlt); p.el._dlt = null; p.el._dst = null; }
  if (p.move) document.removeEventListener('touchmove', p.move, true);
  if (p.end) { document.removeEventListener('touchend', p.end, true); document.removeEventListener('touchcancel', p.end, true); }
}
function bindPager() {
  const m = $('#main'), pg = $('#pager'), tr = $('#ptrack'); if (!pg) return;
  let st = null;
  syncZoomMax();
  const rtl = document.documentElement.dir === 'rtl';
  const reset = anim => {
    tr.style.transition = anim ? 'transform .2s ease-out' : 'none'; tr.style.transform = '';
    clearTimeout(pg._up);
    const finish = () => { unpinTimeCol(); clearNeighbours(); };
    if (anim) pg._up = setTimeout(finish, 220); else finish();
    if ($('#cPick span')) $('#cPick span').textContent = monthTitle(cal.date);
  };
  // Pinch uses both pointers regardless of target (job block or empty grid). Midpoint anchors zoom.
  const pinchStart = e => {
    clearDragPend(); // never drag / never keep LP pending when 2 fingers are down
    const a = e.touches[0], b = e.touches[1]; reset(false);
    const mo = cal.view === 'month';
    st = { mode: 'pinch', d0: Math.max(40, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
      hp0: mo ? (pg._mrow || monthMin()) : hourPx(), fy: (a.clientY + b.clientY) / 2 };
  };
  m.addEventListener('touchstart', e => {
    // Only an active drag owns the gesture — pending LP must NOT block pinch/swipe/scroll.
    if (document.body.classList.contains('dragging') || window._amDrag) { st = null; return; }
    if (st && st.mode === 'anim') return;
    if (e.touches.length >= 2) {
      // 2 fingers anywhere (incl. on jobs) = pinch immediately; cancel pending LP
      try { e.preventDefault(); } catch (err) {}
      pinchStart(e); return;
    }
    st = { mode: 'idle', x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now(), dx: 0 };
  }, { passive: false });
  m.addEventListener('touchmove', e => {
    if (document.body.classList.contains('dragging') || window._amDrag) { st = null; return; }
    // Second finger landed mid-gesture → promote to pinch (even if first finger started on a job)
    if (e.touches.length >= 2 && (!st || st.mode !== 'pinch')) {
      try { e.preventDefault(); } catch (err) {}
      pinchStart(e); return;
    }
    if (!st) return;
    if (st.mode === 'pinch') {
      if (e.touches.length < 2) return;
      e.preventDefault();
      const a = e.touches[0], b = e.touches[1];
      const d = Math.max(40, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY));
      (cal.view === 'month' ? zoomMonth : zoomCal)(st.hp0 * d / st.d0, (a.clientY + b.clientY) / 2); return;
    }
    if (e.touches.length !== 1) return;
    const p = e.touches[0], dx = p.clientX - st.x, dy = p.clientY - st.y;
    // Axis lock after ~8px: vertical wins when mostly vertical (native scroll via pan-y on blocks).
    if (st.mode === 'idle') {
      if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx) * 0.85) { st.mode = 'v'; clearDragPend(); }
      else if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) { st.mode = 'h'; st.x = p.clientX; clearDragPend(); fillNeighbours(); pinTimeCol(); }
    }
    if (st.mode === 'h') {
      e.preventDefault();
      st.dx = p.clientX - st.x; st.lt = Date.now();
      tr.style.transition = 'none'; tr.style.transform = `translateX(${st.dx}px)`;
      const w = pageW(pg), dir = st.dx < 0 ? (rtl ? -1 : 1) : (rtl ? 1 : -1);
      if ($('#cPick span')) $('#cPick span').textContent = monthTitle(Math.abs(st.dx) > w / 2 ? calStep(dir) : cal.date);
    }
    // mode 'v': do NOT preventDefault — compositor scrolls #main (blocks have touch-action:pan-y)
  }, { passive: false });
  const end = e => {
    if (!st) return;
    if (st.mode === 'pinch' || st.mode === 'done') { if (st.mode === 'pinch') saveZoom(); st = (!e.touches || e.touches.length === 0) ? null : { mode: 'done' }; return; }
    if (st.mode === 'h') {
      const w = pageW(pg), dx = st.dx, v = dx / Math.max(1, Date.now() - st.t);
      if (e.type !== 'touchcancel' && (Math.abs(dx) > w * 0.22 || (Math.abs(v) > 0.45 && Math.abs(dx) > 30))) { st = { mode: 'anim' }; pageCal(dx < 0 ? (rtl ? -1 : 1) : (rtl ? 1 : -1), true); return; }
      reset(true);
    }
    if (!e.touches || !e.touches.length) st = null;
  };
  m.addEventListener('touchend', end); m.addEventListener('touchcancel', end);
}
// tap on a free slot -> "choose action" bottom sheet (book a client / personal event, now or at a chosen time)
function slotSheet(d, tm) {
  const dl = cap(fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' }));
  menu(t('chooseAction'), [
    { icon: 'user', label: t('bookAt', { t: tm }), sub: dl, color: '#2563EB', fn: () => bookSlot(d, tm) },
    ...(blockOn('events') ? [{ icon: 'cal', label: t('eventAt', { t: tm }), sub: dl, color: EV_COLOR, fn: () => openEventForm({ date: d, start: tm }) }] : []),
    { icon: 'close', label: t('cancel'), cls: 'mcancel' }
  ]);
  $('#modal .sheet').classList.add('slotsheet');
}
function askTime(d, tm, cb) {
  modal(`<h3>${t('chooseTime')}</h3><p class="mtext">${esc(cap(fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' })))}</p>
    ${pickEl('time', { id: 'mTime', value: tm, cls: 'big' })}<div class="acts"><button class="btn" id="mNo">${t('cancel')}</button><button class="btn pri" id="mOk">${t('ok')}</button></div>`);
  $('#mNo').onclick = closeModal;
  $('#mOk').onclick = () => { const v = $('#mTime').value || tm; closeModal(); cb(v); };
}
function bookSlot(d, tm) { pickClient(c => openJobForm({ clientId: c.id, date: d, start: tm })); }
/* ---------- drag-to-reschedule (long-press lift a job / personal event) ---------- */
const DRAG_LP = 400, DRAG_EDGE = 600, DRAG_SNAP = 15;
window._amDrag = null;
function haptic(ms) {
  try { if (NATIVE && NATIVE.vibrate) { NATIVE.vibrate(ms || 18); return; } } catch (e) {}
  try { if (navigator.vibrate) navigator.vibrate(ms || 18); } catch (e) {}
}
function movedDateLabel(d) {
  const p = pd(d), wd = p.toLocaleDateString(LOCALE[lang], { weekday: 'short' });
  return `${cap(wd)} ${pad(p.getDate())}.${pad(p.getMonth() + 1)}`;
}
// Floating drag label: "Чт, 29 окт · 12:00–13:00" (locale-aware; same in Day/Week/Month)
function dragLabText(date, start, end) {
  const d = cap(fmtDate(date, { weekday: 'short', day: 'numeric', month: 'short' })).replace(/\.$/, '');
  return `${d} · ${start}–${end}`;
}
function snackMoved(d, start, onUndo) {
  const el = $('#toast');
  clearTimeout(toast._t); clearTimeout(window._snackT);
  el.innerHTML = `<span class="sn-msg">${esc(t('movedTo', { d: movedDateLabel(d), t: start }))}</span><span class="sn-sep">—</span><button type="button" class="sn-undo">${esc(t('undo'))}</button>`;
  el.classList.add('show', 'snack');
  let done = false;
  const fin = () => { if (done) return; done = true; el.classList.remove('show', 'snack'); };
  el.querySelector('.sn-undo').onclick = e => { e.stopPropagation(); fin(); onUndo && onUndo(); };
  window._snackT = setTimeout(fin, 5000);
}
function canDragJob(j) { return !!(j && isOpen(j)); }   // active only (not completed / cancelled)

/** After a Month drop onto a different date: bottom sheet to keep or change start time (duration preserved). */
function snapTime15(s) {
  const step = DRAG_SNAP;
  let m = Math.round(toMin(s) / step) * step;
  m = Math.max(0, Math.min(24 * 60 - step, m));
  return fromMin(m);
}
function dayBusyList(date, excludeId) {
  const jobs = [...jobsOn(date), ...jobsOn(addDays(date,-1)).filter(j => toMin(j.start) + num(j.duration || 60) > 1440)].filter(j => isLive(j) && j.id !== excludeId).map(j => {
    const c = clientById(j.clientId);
    const endMinute = toMin(j.start) + num(j.duration || 60) - (j.date === date ? 0 : 1440);
    return { start: j.date === date ? j.start : '00:00', end: endMinute >= 1440 ? '24:00' : fromMin(endMinute), name: c ? clientName(c) : '', job: j };
  });
  const evs = eventsOn(date).filter(e => e.id !== excludeId).map(e => ({ start: e.start, end: toMin(e.start)+evDur(e) >= 1440 ? '24:00' : evEnd(e), name: e.title || t('personalEvent'), ev: e }));
  return jobs.concat(evs).sort((a, b) => toMin(a.start) - toMin(b.start));
}
function overlapAt(date, start, duration, id) {
  let limit = start + duration;
  if (!Number.isFinite(limit) || limit > 1440 * 31) return { start:fromMin(start), name:t('needTime') };
  for (let offset = 0; limit > 0; offset++, limit -= 1440) {
    const hit = dayBusyList(addDays(date, offset),id).find(x => toMin(x.start) < limit && toMin(x.end) > (offset ? 0 : start));
    if (hit) return hit;
  }
  return null;
}
function monthMoveTimeSheet({ id, date, start, dur, snap }) {
  let cur = snapTime15(start || '09:00');
  const endOf = s => fromMin(toMin(s) + Math.max(DRAG_SNAP, num(dur) || 60));
  const titleDate = cap(fmtDate(date, { weekday: 'short', day: 'numeric', month: 'short' })).replace(/\.$/, '');
  const busy = dayBusyList(date, id);
  const busyHtml = busy.length
    ? `<div class="ts-busy"><b>${esc(t('busy'))}:</b>${busy.map(x => {
        const nm = (x.name || '').split(' ')[0];
        return `<span><bdi dir="ltr">${esc(x.start)}–${esc(x.end)}</bdi>${nm ? ' ' + esc(nm) : ''}</span>`;
      }).join('')}</div>`
    : '';
  // 15-min chips across the day's schedule window (fallback 8:00–20:00)
  const sch = daySched(date);
  let a = (sch.start != null && sch.end > sch.start) ? sch.start : 8 * 60;
  let b = (sch.end != null && sch.end > a) ? sch.end : 20 * 60;
  // Prefer a sensible window even on all-day / no-hours schedule
  if (sch.allDay || !(b - a >= 60)) { a = 8 * 60; b = 20 * 60; }
  const chips = [];
  for (let m = a; m <= b - DRAG_SNAP; m += DRAG_SNAP) chips.push(fromMin(m));
  if (!chips.includes(cur)) {
    // ensure current time is in the strip even if outside schedule
    chips.push(cur); chips.sort((x, y) => toMin(x) - toMin(y));
  }
  const chipHtml = chips.map(tm =>
    `<button type="button" class="ts-chip${tm === cur ? ' on' : ''}" data-tm="${tm}">${tm}</button>`
  ).join('');

  modal(`<h3>${esc(titleDate)}</h3>
    <p class="mtext ts-range" id="tsRange" dir="ltr">${esc(cur)}–${esc(endOf(cur))}</p>
    ${pickEl('time', { id: 'mTime', value: cur, cls: 'big' })}
    <div class="ts-chips" id="tsChips" dir="ltr">${chipHtml}</div>
    ${busyHtml}
    <div class="acts"><button class="btn" id="mKeep">${t('keepTime')}</button><button class="btn pri" id="mDone">${t('doneBtn')}</button></div>`, 'timesheet');

  const syncUi = () => {
    const r = $('#tsRange'); if (r) r.textContent = `${cur}–${endOf(cur)}`;
    const inp = $('#mTime'); if (inp && inp.value !== cur) setPick(inp, cur, false);
    qa('#tsChips .ts-chip').forEach(b => b.classList.toggle('on', b.dataset.tm === cur));
    const on = q1(`#tsChips .ts-chip[data-tm="${cur}"]`);
    if (on) try { on.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); } catch (e) {}
  };
  let settled = false;
  const settle = async (chosen) => {
    if (settled) return; settled = true;
    window._onModalClose = null;
    const s = snapTime15(chosen || start);
    if (s !== start) {
      const clash = overlapAt(date, toMin(s), num(dur)||60, id);
      if (clash && !await confirmBox(t('overlapQ'), t('overlapText',{time:clash.start,name:clash.name}),t('saveAnyway'))) {
        await patchJob(id, r => { r.date = snap.date; r.start = snap.start; });
        syncReminders(); render(); return;
      }
      await patchJob(id, r => { r.start = s; });
      syncReminders();
      render();
    }
    snackMoved(date, s, async () => {
      await patchJob(id, r => { r.date = snap.date; r.start = snap.start; });
      syncReminders();
      render();
    });
  };
  // Backdrop / Back → keep original time on the new date
  window._onModalClose = () => { settle(start); };

  $('#mTime').oninput = () => { cur = snapTime15($('#mTime').value || cur); syncUi(); };
  $('#mTime').onchange = () => { cur = snapTime15($('#mTime').value || cur); syncUi(); };
  qa('#tsChips .ts-chip').forEach(b => b.onclick = () => { cur = b.dataset.tm; syncUi(); });
  $('#mKeep').onclick = () => { window._onModalClose = null; closeModal(); settle(start); };
  $('#mDone').onclick = () => {
    window._onModalClose = null;
    cur = snapTime15(($('#mTime') && $('#mTime').value) || cur);
    closeModal();
    settle(cur);
  };
  setTimeout(() => {
    syncUi();
    const i = $('#mTime');
    if (i) { try { i.focus(); } catch (e) {} }
  }, 60);
}

function dragCleanup() {
  const d = window._amDrag; window._amDrag = null;
  document.body.classList.remove('dragging', 'drag-pending');
  const f = $('#dragfloat'), lab = $('#draglab'); if (f) f.remove(); if (lab) lab.remove();
  $$('.ghost').forEach(x => x.classList.remove('ghost'));
  if (d && d.view === 'month') {
    qa('.pane.cur .mday.sel').forEach(c => c.classList.remove('sel'));
    const cur = q1(`.pane.cur .mday[data-mday="${cal.date}"]`); if (cur) cur.classList.add('sel');
  }
  if (d && d._onMove) { document.removeEventListener('touchmove', d._onMove, true); document.removeEventListener('mousemove', d._onMove, true); }
  if (d && d._onEnd) { document.removeEventListener('touchend', d._onEnd, true); document.removeEventListener('touchcancel', d._onEnd, true); document.removeEventListener('mouseup', d._onEnd, true); }
  if (d && d.edgeT) clearInterval(d.edgeT);
  // restore scroll lock leftovers from a cancelled pending press
  if (window._amPend) { const p = window._amPend; window._amPend = null;
    if (p.move) document.removeEventListener('touchmove', p.move, true);
    if (p.end) { document.removeEventListener('touchend', p.end, true); document.removeEventListener('touchcancel', p.end, true); }
  }
}
async function commitMove(d) {
  window._amDragClickGuard = Date.now() + 500;
  const same = d.date === d.origDate && d.start === d.origStart;
  const outside = !d.valid || !d.date || !d.start;
  if (same || outside) { dragCleanup(); return; }
  const kind = d.kind, id = d.id, date = d.date, start = d.start, end = d.end;
  let snap;
  if (kind === 'job') {
    const j = Repo.get('jobs', id); if (!j) { dragCleanup(); return; }
    const clash = overlapAt(date,toMin(start),num(j.duration || 60),id);
    if (clash) {
      dragCleanup();
      if (!await confirmBox(t('overlapQ'), t('overlapText',{time:clash.start,name:clash.name}),t('saveAnyway'))) return;
    }
    snap = { date: j.date, start: j.start };
    await patchJob(id, r => { r.date = date; r.start = start; });
    syncReminders();
  } else {
    const e = Repo.get('events', id); if (!e) { dragCleanup(); return; }
    snap = { date: e.date, start: e.start, end: e.end };
    const dur = Math.max(DRAG_SNAP, evDur(e));
    await Repo.save('events', Object.assign({}, e, { date, start, end: fromMin(toMin(start) + dur) }));
  }
  dragCleanup();
  render();
  // Month job dropped on a different date: open time sheet (date already moved; time kept until sheet settles)
  if (kind === 'job' && d.view === 'month' && date !== snap.date) {
    monthMoveTimeSheet({ id, date, start, dur: d.dur, snap });
    return;
  }
  snackMoved(date, start, async () => {
    if (kind === 'job') { await patchJob(id, r => { r.date = snap.date; r.start = snap.start; }); syncReminders(); }
    else { const e = Repo.get('events', id); if (e) await Repo.save('events', Object.assign({}, e, snap)); }
    render();
  });
}
function hitTimeSlot(x, y, grabY, dur) {
  const cols = qa('.pane.cur .dcol'); if (!cols.length) return null;
  const body = $('.pane.cur .wbody') || $('.pane.cur .day') || cols[0].parentElement;
  if (body) {
    const br = body.getBoundingClientRect();
    if (x < br.left - 36 || x > br.right + 36 || y < br.top - 48 || y > br.bottom + 48) return null;
  }
  let col = cols.find(c => { const r = c.getBoundingClientRect(); return x >= r.left && x < r.right; });
  if (!col) {
    let best = null, bd = 1e9;
    cols.forEach(c => { const r = c.getBoundingClientRect(), mid = (r.left + r.right) / 2, dd = Math.abs(mid - x); if (dd < bd) { bd = dd; best = c; } });
    col = best;
  }
  if (!col) return null;
  const range = cal._r || calRange(paneDays(cal.date));
  const rect = col.getBoundingClientRect();
  let mm = range.a + ((y - grabY) - rect.top) / pxm();
  mm = Math.round(mm / DRAG_SNAP) * DRAG_SNAP;
  const maxS = Math.max(range.a, range.b - Math.min(dur, range.b - range.a));
  mm = Math.max(range.a, Math.min(maxS, mm));
  return { date: col.dataset.col, start: fromMin(mm), end: fromMin(mm + dur), startMin: mm };
}
function hitMonthDay(x, y) {
  const cells = qa('.pane.cur .mday');
  for (const c of cells) {
    const r = c.getBoundingClientRect();
    if (x >= r.left && x < r.right && y >= r.top && y < r.bottom) return c.dataset.mday;
  }
  // Finger in a gap / just outside a cell (common on Month): pick the nearest cell within a small slop, incl. greyed .out days
  let best = null, bd = 28;
  for (const c of cells) {
    const r = c.getBoundingClientRect();
    const dx = x < r.left ? r.left - x : x >= r.right ? x - r.right : 0;
    const dy = y < r.top ? r.top - y : y >= r.bottom ? y - r.bottom : 0;
    const dd = Math.hypot(dx, dy);
    if (dd < bd) { bd = dd; best = c; }
  }
  return best ? best.dataset.mday : null;
}
function updateDragPos(x, y) {
  const d = window._amDrag; if (!d || !d.lifted) return;
  const f = $('#dragfloat'), lab = $('#draglab');
  if (f) { f.style.left = (x - d.grabX) + 'px'; f.style.top = (y - d.grabY) + 'px'; }
  let hit = null;
  if (d.view === 'month') {
    const md = hitMonthDay(x, y);
    if (md) hit = { date: md, start: d.origStart, end: fromMin(toMin(d.origStart) + d.dur) };
  } else {
    hit = hitTimeSlot(x, y, d.grabY, d.dur);
  }
  if (hit) { d.date = hit.date; d.start = hit.start; d.end = hit.end; d.valid = true; }
  else { d.valid = false; }
  if (lab) {
    if (d.valid) {
      lab.textContent = dragLabText(d.date, d.start, d.end);
      lab.style.display = '';
      // Anchor to the finger; clamp fully inside the viewport (8px) — LTR and RTL
      const pad = 8;
      lab.style.transform = 'translate(-50%,-110%)';
      lab.style.left = x + 'px';
      lab.style.top = (y - 36) + 'px';
      const lw = lab.offsetWidth || 0, lh = lab.offsetHeight || 0;
      let lx = x, ly = y - 36;
      let visL = lx - lw / 2, visT = ly - lh * 1.1;
      if (visT < pad) {
        // would clip at top — place below the finger instead
        lab.style.transform = 'translate(-50%,12px)';
        ly = y; visT = ly + 12;
      }
      visL = lx - lw / 2;
      if (visL < pad) lx += pad - visL;
      if (lx + lw / 2 > innerWidth - pad) lx = innerWidth - pad - lw / 2;
      if (lx - lw / 2 < pad) lx = pad + lw / 2;
      lab.style.left = lx + 'px';
      lab.style.top = ly + 'px';
    } else lab.style.display = 'none';
  }
  // Month: live-highlight the drop target cell (incl. greyed .out days)
  if (d.view === 'month') {
    const want = d.valid ? d.date : null;
    qa('.pane.cur .mday.sel').forEach(c => { if (c.dataset.mday !== want) c.classList.remove('sel'); });
    if (want) { const cell = q1(`.pane.cur .mday[data-mday="${want}"]`); if (cell) cell.classList.add('sel'); }
  }
  // edge page (L/R) + vertical auto-scroll
  const rtl = document.documentElement.dir === 'rtl', edge = 28;
  let dir = 0;
  if (x < edge) dir = rtl ? 1 : -1;
  else if (x > innerWidth - edge) dir = rtl ? -1 : 1;
  if (dir) {
    if (!d.edgeSince) d.edgeSince = Date.now();
    else if (Date.now() - d.edgeSince >= DRAG_EDGE && Date.now() >= (d.edgeCool || 0)) {
      d.edgeCool = Date.now() + 700; d.edgeSince = Date.now();
      pageCal(dir, false);
    }
  } else d.edgeSince = 0;
  const main = $('#main');
  if (main) {
    const mr = main.getBoundingClientRect(), hd = $('.pane.cur .whead') || $('.pane.cur .stick'), top = Math.max(mr.top, hd ? hd.getBoundingClientRect().bottom : mr.top);   // edge zone starts below the stuck headers
    if (y < top + 52) main.scrollTop = Math.max(0, main.scrollTop - 20);
    else if (y > mr.bottom - 52) main.scrollTop += 20;
  }
}
function startLift(st, x, y) {
  if (window._amDrag) return;
  // drop pending-press lock handlers; drag handlers take over
  if (window._amPend) { const p = window._amPend; window._amPend = null;
    if (p.move) document.removeEventListener('touchmove', p.move, true);
    if (p.end) { document.removeEventListener('touchend', p.end, true); document.removeEventListener('touchcancel', p.end, true); }
  }
  document.body.classList.remove('drag-pending');
  const el = st.el, kind = st.kind, id = st.id;
  const row = kind === 'job' ? Repo.get('jobs', id) : Repo.get('events', id);
  if (!row || (kind === 'job' && !canDragJob(row)) || (kind === 'ev' && isGcalEvent(row))) return;
  const rect = el.getBoundingClientRect();
  const dur = kind === 'job' ? num(row.duration || 60) : evDur(row);
  const view = cal.view;
  el.classList.add('ghost');
  const float = el.cloneNode(true);
  float.id = 'dragfloat'; float.classList.remove('ghost'); float.removeAttribute('data-job'); float.removeAttribute('data-ev');
  const sc = view === 'month' ? 1.18 : 1.05;
  float.style.cssText = `position:fixed;left:${rect.left}px;top:${rect.top}px;width:${Math.max(rect.width, view === 'month' ? 72 : 0)}px;height:${rect.height}px;z-index:55;pointer-events:none;margin:0;transform:scale(${sc});box-shadow:0 14px 32px rgba(15,23,42,.38);opacity:.97;inset-inline-start:auto;`;
  if (getComputedStyle(el).position === 'absolute' || el.classList.contains('jb')) {
    float.style.position = 'fixed';
  }
  document.body.appendChild(float);
  const lab = document.createElement('div'); lab.id = 'draglab'; lab.style.display = 'none'; document.body.appendChild(lab);
  document.body.classList.add('dragging');
  haptic(18);
  const d = window._amDrag = {
    kind, id, el, view, dur,
    origDate: row.date, origStart: row.start,
    date: row.date, start: row.start, end: kind === 'job' ? fromMin(toMin(row.start) + dur) : evEnd(row),
    grabX: x - rect.left, grabY: y - rect.top, lifted: true, valid: true,
    skipClick: true
  };
  el._skipClick = true;
  updateDragPos(x, y);
  const onMove = e => {
    if (!window._amDrag) return;
    const t = e.touches ? e.touches[0] : e; if (!t) return;
    e.preventDefault(); e.stopPropagation();
    updateDragPos(t.clientX, t.clientY);
  };
  const onEnd = e => {
    if (!window._amDrag) return;
    // touchcancel mid-drag: still commit at the current snapped slot (better than silently dropping)
    try { e.preventDefault(); e.stopPropagation(); } catch (err) {}
    const cur = window._amDrag;
    commitMove(cur);
  };
  d._onMove = onMove; d._onEnd = onEnd;
  document.addEventListener('touchmove', onMove, { passive: false, capture: true });
  document.addEventListener('touchend', onEnd, { capture: true });
  document.addEventListener('touchcancel', onEnd, { capture: true });
  document.addEventListener('mousemove', onMove, { passive: false, capture: true });
  document.addEventListener('mouseup', onEnd, { capture: true });
}
function bindDrag() {
  if (calPick) return;
  const cur = '.pane.cur ';
  const DRAG_JITTER = 10;   // px — finger tremor on phone before long-press fires
  // Pending long-press: timer only. Do NOT set touch-action:none / preventDefault —
  // that killed Day/Week vertical scroll and pinch when the finger started on a wide job.
  // Native pan-y (CSS on .jb/.mchip) scrolls immediately; 2nd finger cancels LP for pinch;
  // only after 400ms still held within jitter do we lift and then claim the gesture.
  const clearPend = el => {
    if (el) { clearTimeout(el._dlt); el._dlt = null; el._dst = null; }
    clearDragPend();
  };
  const attach = (el, kind, id) => {
    if (kind === 'job' && !canDragJob(Repo.get('jobs', id))) return;
    if (kind === 'ev' && (!Repo.get('events', id) || isGcalEvent(Repo.get('events', id)))) return;
    el.addEventListener('touchstart', e => {
      // 2nd finger on a job: cancel any pending LP so pinch (bindPager) owns the gesture
      if (e.touches.length !== 1) { clearPend(el); return; }
      if (window._amDrag || document.body.classList.contains('dragging')) return;
      const t0 = e.touches[0];
      const st = { el, kind, id, x: t0.clientX, y: t0.clientY };
      clearPend(el);
      // Passive-friendly watchers: observe move/end without blocking the compositor.
      const pendMove = ev => {
        if (!el._dst || window._amDrag) return;
        if (!ev.touches || !ev.touches.length) { clearPend(el); return; }
        if (ev.touches.length >= 2) { clearPend(el); return; } // pinch wins — never drag on 2 fingers
        const t = ev.touches[0];
        const dx = Math.abs(t.clientX - st.x), dy = Math.abs(t.clientY - st.y);
        if (dx > DRAG_JITTER || dy > DRAG_JITTER) { clearPend(el); return; }
        // Still within jitter: do NOT preventDefault — scroll/swipe stay available until lift.
      };
      const pendEnd = () => { clearPend(el); };
      window._amPend = { move: pendMove, end: pendEnd, el };
      document.addEventListener('touchmove', pendMove, { passive: true, capture: true });
      document.addEventListener('touchend', pendEnd, { capture: true });
      document.addEventListener('touchcancel', pendEnd, { capture: true });
      el._dlt = setTimeout(() => {
        if (el._dst !== st) return;
        // lift: leave pending end/cancel so startLift can rebind; remove only the end that would clear
        if (window._amPend && window._amPend.end === pendEnd) {
          document.removeEventListener('touchend', pendEnd, true);
          document.removeEventListener('touchcancel', pendEnd, true);
          window._amPend.end = null;
        }
        startLift(st, st.x, st.y);
      }, DRAG_LP);
      el._dst = st;
    }, { passive: true });
    el.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); });
    el.addEventListener('dragstart', e => e.preventDefault());
    el.addEventListener('mousedown', e => {
      if (e.button !== 0 || window._amDrag) return;
      const st = { el, kind, id, x: e.clientX, y: e.clientY };
      clearTimeout(el._dlt);
      el._dlt = setTimeout(() => startLift(st, st.x, st.y), DRAG_LP);
      el._dst = st;
      const up = () => { clearTimeout(el._dlt); el._dst = null; window.removeEventListener('mouseup', up, true); window.removeEventListener('mousemove', mv, true); };
      const mv = ev => { if (!el._dst || window._amDrag) return; if (Math.abs(ev.clientX - st.x) > DRAG_JITTER || Math.abs(ev.clientY - st.y) > DRAG_JITTER) { clearTimeout(el._dlt); el._dst = null; } };
      window.addEventListener('mouseup', up, true); window.addEventListener('mousemove', mv, true);
    });
  };
  $$(cur + '[data-job]').forEach(el => attach(el, 'job', idOf(el.dataset.job)));
  $$(cur + '[data-ev]').forEach(el => attach(el, 'ev', idOf(el.dataset.ev)));
}
function bindCal() {
  const cur = '.pane.cur ';
  $$('#cView [data-v]').forEach(b => b.onclick = () => setCalView(b.dataset.v));
  $('#cToday').onclick = () => { cal.date = today(); render._tab = null; render(); };
  $('#cPick').onclick = () => { const el = document.createElement('button'); el.dataset.pick = 'date'; el.value = cal.date; el.addEventListener('change', () => { if (el.value) { cal.date = el.value; render._tab = null; render(); } }); openPick(el); };
  $$(cur + '[data-shift]').forEach(b => b.onclick = () => pageCal(+b.dataset.shift, true));
  $$(cur + '[data-mshift]').forEach(b => b.onclick = () => pageCal(+b.dataset.mshift, true));
  $$(cur + '.wd[data-d]').forEach(b => b.onclick = () => { cal.date = b.dataset.d; if (calPick && calPick.kind === 'date') { finishCalPick({ date: b.dataset.d }); return; } render(); });
  $$(cur + '.mday[data-mday]').forEach(b => {
    b.onclick = () => { if (b._lp) { b._lp = false; return; } const d = b.dataset.mday; if (calPick && calPick.kind === 'date') return finishCalPick({ date: d }); cal.date = d; setCalView('day', 'month'); };
    // long-press on a day cell (not on a chip) -> "choose action" sheet for that date
    const lp = () => { if (calPick) return; b._lp = true; cal.date = b.dataset.mday; const d = b.dataset.mday, n = new Date(), nx = d === today() ? Math.min(23, n.getHours() + 1) * 60 : (daySched(d).first || 540); slotSheet(d, fromMin(Math.max(0, nx))); };
    b.addEventListener('touchstart', e => { clearTimeout(b._lt); if (e.touches.length !== 1 || e.target.closest('.mchip')) return; const t0 = e.touches[0]; b._lx = t0.clientX; b._ly = t0.clientY; b._lp = false; b._lt = setTimeout(lp, 550); }, { passive: true });
    b.addEventListener('touchmove', e => { const t0 = e.touches[0]; if (e.touches.length !== 1 || Math.abs(t0.clientX - b._lx) > 8 || Math.abs(t0.clientY - b._ly) > 8) clearTimeout(b._lt); }, { passive: true });
    b.addEventListener('touchend', e => { clearTimeout(b._lt); if (b._lp) e.preventDefault(); });
    b.addEventListener('touchcancel', () => clearTimeout(b._lt));
    b.addEventListener('contextmenu', e => { e.preventDefault(); if (!e.target.closest('.mchip') && !b._lp) lp(); setTimeout(() => { b._lp = false; }, 400); });
  });
  $$(cur + '[data-day]').forEach(b => b.onclick = () => { const d = b.dataset.day; if (calPick && calPick.kind === 'date') return finishCalPick({ date: d }); cal.date = d; setCalView('day'); });
  // 0.5.1 (Denis): in Month, tapping a chip / +N opens that day — never the job. Week / Day still open the job.
  $$(cur + '[data-job]').forEach(b => b.onclick = e => {
    if (b.classList.contains('mchip') || b.closest('.mday')) {
      e.stopPropagation();
      if (b._skipClick || Date.now() < (window._amDragClickGuard || 0)) { b._skipClick = false; return; }
      const cell = b.closest('.mday'); if (!cell) return;
      if (calPick && calPick.kind === 'date') return finishCalPick({ date: cell.dataset.mday });
      cal.date = cell.dataset.mday; setCalView('day', 'month');
      return;
    }
    e.stopPropagation(); if (b._skipClick || Date.now() < (window._amDragClickGuard || 0)) { b._skipClick = false; return; }
    if (calPick) { if (calPick.kind === 'date') { const col = b.closest('[data-col]'); finishCalPick({ date: (col && col.dataset.col) || cal.date }); } return; }
    openJob(idOf(b.dataset.job));
  });
  $$(cur + '[data-ev]').forEach(b => b.onclick = e => {
    if (b.classList.contains('mchip') || b.closest('.mday')) {
      e.stopPropagation();
      if (b._skipClick || Date.now() < (window._amDragClickGuard || 0)) { b._skipClick = false; return; }
      const cell = b.closest('.mday'); if (!cell) return;
      if (calPick && calPick.kind === 'date') return finishCalPick({ date: cell.dataset.mday });
      cal.date = cell.dataset.mday; setCalView('day', 'month');
      return;
    }
    e.stopPropagation(); if (b._skipClick || Date.now() < (window._amDragClickGuard || 0)) { b._skipClick = false; return; }
    if (calPick) { if (calPick.kind === 'date') { const col = b.closest('[data-col]'); finishCalPick({ date: (col && col.dataset.col) || cal.date }); } return; }
    openEventForm({ id: idOf(b.dataset.ev) });
  });
  $$(cur + '.mmore').forEach(b => b.onclick = e => {
    e.stopPropagation(); const cell = b.closest('.mday'); if (!cell) return;
    if (calPick && calPick.kind === 'date') return finishCalPick({ date: cell.dataset.mday });
    if (calPick && calPick.kind === 'time') { cal.date = cell.dataset.mday; setCalView('day'); return; }
    cal.date = cell.dataset.mday; setCalView('day', 'month');
  });
  bindDrag();
  if ($('#dueBan')) $('#dueBan').onclick = () => { if (calPick) return; tab = 'due'; render(); };
  $$(cur + '.dcol').forEach(col => col.onclick = e => {
    if (e.target.closest('[data-job],[data-ev]')) return;
    const d = col.dataset.col, r = cal._r || calRange(paneDays(cal.date));
    const y = e.clientY - col.getBoundingClientRect().top, slot = gridStep();
    const mm = Math.min(r.b - slot, Math.max(r.a, Math.floor((r.a + y / pxm()) / slot) * slot));
    const tm = fromMin(mm);
    if (calPick && calPick.kind === 'date') return finishCalPick({ date: d });
    slotSheet(d, tm);
  });
  if ($('#cpkBack')) $('#cpkBack').onclick = () => cancelCalPick();
  bindPager();
}

/* ---------- personal events (no client, no money, not in statistics) ---------- */
let EF = null;
function openEventForm(init) {
  const ex = init && hasId(init.id) ? Repo.get('events', init.id) : null;
  const start = (ex && ex.start) || (init && init.start) || '09:00';
  EF = ex ? Object.assign({}, ex) : { id: uuid(), title: '', date: (init && init.date) || cal.date, start, end: fromMin(Math.min(24 * 60 - 5, toMin(start) + 60)), note: '' };
  EF._new = !ex; EF._dirty = false;
  pushScreen({ type: 'eventForm', beforeBack: () => { if (!EF || !EF._dirty) return true; confirmBox(t('discardQ'), '', t('discard'), true).then(ok => { if (ok) { EF._dirty = false; popScreen(); } }); return false; } });
}
SCREENS.eventForm = (el, s) => {
  const ro = isGcalEvent(EF);
  const place = (EF.place || '').trim();
  el.innerHTML = `${scrHead(ro ? t('personalEvent') : (EF._new ? t('newEvent') : t('editEvent')), ro ? '' : `<button class="hbtn" id="eSave">${ic('check')}</button>`)}
  <div class="form${ro ? ' ro' : ''}" id="scrBody">
    <div class="evhead"><span class="evsw"></span><span>${esc(ro ? t('gcalBadge') : t('personalEvent'))}</span><small>${esc(ro ? t('gcalReadonly') : t('eventHint'))}</small></div>
    <div class="fld"><label>${t('eventTitle')}</label><input class="inp" id="eTitle" value="${esc(EF.title)}" placeholder="${t('eventTitlePh')}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true"${ro ? ' readonly' : ''}></div>
    <div class="sec"><div class="fld"><label>${t('date')}</label>${pickEl('jobdate', { id: 'eDate', value: EF.date })}</div>${ro ? `
      <div class="row2"><div class="fld"><label>${t('time')}</label>${timeVal('eStart', EF.start)}</div>
      <div class="fld"><label>${t('durationHrs')}</label><input class="inp" id="eDur" value="${esc(fmtDurHours(evDur(EF)))}" readonly></div></div>
      <div class="hint" id="eEnd">${t('until')} ${fromMin(toMin(EF.start) + evDur(EF))}</div>` : `
      <div class="row2"><div class="fld"><label>${t('time')}</label><div class="stepper" dir="ltr"><button type="button" class="sbtn" id="eStartMinus" aria-label="−">−</button>${timeVal('eStart', EF.start)}<button type="button" class="sbtn plus" id="eStartPlus" aria-label="+">+</button></div></div>
      <div class="fld"><label>${t('durationHrs')}</label><div class="stepper" dir="ltr"><button type="button" class="sbtn" id="eDurMinus" aria-label="−">−</button><input class="inp" id="eDur" inputmode="decimal" value="${esc(fmtDurHours(evDur(EF)))}"><button type="button" class="sbtn plus" id="eDurPlus" aria-label="+">+</button></div></div></div>
      <div class="hint" id="eEnd">${t('until')} ${fromMin(toMin(EF.start) + evDur(EF))}</div>`}
    </div>
    ${place ? `<div class="sec"><div class="fld"><label>${t('gcalPlace')}</label><input class="inp" id="ePlace" value="${esc(place)}" readonly></div></div>` : ''}
    <div class="sec"><div class="fld"><label>${t('eventNote')}</label><textarea class="inp" id="eNote" placeholder="${t('eventNotePh')}" autocomplete="off"${ro ? ' readonly' : ''}>${esc(EF.note || '')}</textarea></div></div>
    ${ro ? '' : `<button class="btn pri full big" id="eSave2">${ic('check')}${t('save')}</button>`}
    ${EF._new || ro ? '' : `<button class="btn dan full" id="eDel">${ic('trash')}${t('delete')}</button>`}
  </div>`;
  bindBack();
  if (ro) return;
  const dirty = () => { EF._dirty = true; };
  $('#eTitle').oninput = e => { EF.title = e.target.value; dirty(); };
  $('#eDate').onchange = e => { EF.date = e.target.value || EF.date; dirty(); };
  bindTimeVal($('#eStart'));
  const clampStart = m => fromMin(Math.max(0, Math.min(23 * 60 + 59, m)));
  const setEvTimes = (start, dur) => {
    EF.start = start;
    EF.end = fromMin(Math.min(24 * 60 - 5, toMin(start) + dur));
    if ($('#eStart')) $('#eStart').value = EF.start;
    dirty(); syncEvEnd();
  };
  const syncStartBtns = () => { const m = toMin(EF.start); if ($('#eStartMinus')) $('#eStartMinus').disabled = m <= 0; if ($('#eStartPlus')) $('#eStartPlus').disabled = m >= 23 * 60 + 59; };
  const shiftStart = d => { setEvTimes(clampStart(toMin(EF.start) + d), evDur(EF)); syncStartBtns(); };
  const applyHours = (h, snap) => { setEvTimes(EF.start, hoursToMin(h)); if (snap && $('#eDur')) $('#eDur').value = fmtDurHours(evDur(EF)); if ($('#eDurMinus')) $('#eDurMinus').disabled = durHours(evDur(EF)) <= 1; };
  $('#eStart').onchange = e => { const v = e.target.value; if (!v) return; setEvTimes(v, evDur(EF)); syncStartBtns(); };
  if ($('#eStartMinus')) $('#eStartMinus').onclick = () => shiftStart(-30);
  if ($('#eStartPlus')) $('#eStartPlus').onclick = () => shiftStart(30);
  if ($('#eDur')) {
    $('#eDur').oninput = e => { dirty(); const raw = String(e.target.value || '').trim(); if (raw === '' || raw === '.' || raw === ',') return; const h = num(raw); if (h > 0) setEvTimes(EF.start, Math.round(h * 60)); };
    $('#eDur').onchange = () => applyHours(num($('#eDur').value) || 1, true);
  }
  if ($('#eDurMinus')) $('#eDurMinus').onclick = () => applyHours(stepDurHours(durHours(evDur(EF)), -1), true);
  if ($('#eDurPlus')) $('#eDurPlus').onclick = () => applyHours(stepDurHours(durHours(evDur(EF)), 1), true);
  syncStartBtns();
  if ($('#eDurMinus')) $('#eDurMinus').disabled = durHours(evDur(EF)) <= 1;
  $('#eNote').oninput = e => { EF.note = e.target.value; dirty(); };
  $('#eSave').onclick = $('#eSave2').onclick = saveEvent;
  if ($('#eDel')) $('#eDel').onclick = async () => { if (!await confirmBox(t('deleteEventQ'), t('cantUndo'), t('delete'), true)) return; await Repo.remove('events', EF.id); EF._dirty = false; popScreen(); toast(t('eventDeleted')); };
  if (EF._new) setTimeout(() => $('#eTitle') && $('#eTitle').focus(), 120);
};
async function saveEvent() {
  if (isGcalEvent(EF)) return;
  if (!EF.date || !EF.start) { toast(t('needTime')); return; }
  if (toMin(EF.end || '') <= toMin(EF.start)) EF.end = fromMin(Math.min(24 * 60 - 5, toMin(EF.start) + 60));
  const row = { id: EF.id, title: (EF.title || '').trim() || t('personalEvent'), date: EF.date, start: EF.start, end: EF.end, note: (EF.note || '').trim() };
  await Repo.save('events', row);
  EF._dirty = false; popScreen(); cal.date = row.date; toast(t('saved'));
}

/* ---------- photos ---------- */
const urlCache = new Map();
/* 0.6.24 audit 3: one place that frees photo Object URLs. urlDrop(ids) = after a photo delete committed (Repo.delPhoto / Repo.commit
   delPhotos: cancelled form, removed photo, deleted job or client): its thumbnail + full-size URLs are revoked and leave the cache.
   urlClear() = the whole database replaced (restore, undo restore, wipe). A URL shown in the open photo viewer is revoked only when the
   viewer closes. A load that was running while its photo was deleted / the database replaced caches nothing (no stale URL comes back);
   two loads of the same photo at once share one URL. Keys = idAttr(id) (7 and "7" are two photos) + ':f' for the full size.
   0.6.25 audit 2: no per-photo counter that stays after a delete (urlGen grew by 2 per deleted photo). Each running load has its own
   token in urlBusy; a delete marks the token of a running load «gone» and removes it, so that load caches nothing, and a load started
   after the delete (also of a photo created again with the same id) gets a new token. Nothing stays in memory once a load is over. */
const urlBusy = new Map(), urlShown = new Map(), urlStale = new Set(); let urlEpoch = 0;
const okBlob = b => !!b && typeof Blob === 'function' && b instanceof Blob && b.size > 0;
function urlFree(u) { if (!u) return; if (urlShown.has(u)) { urlStale.add(u); return; } try { URL.revokeObjectURL(u); } catch (e) {} }
function urlDrop(ids) {
  for (const id of Array.isArray(ids) ? ids : []) {
    if (id == null) continue;
    for (const k of [idAttr(id), idAttr(id) + ':f']) { const b = urlBusy.get(k); if (b) { b.gone = true; urlBusy.delete(k); } const u = urlCache.get(k); if (u) { urlCache.delete(k); urlFree(u); } }
  }
}
function urlClear() { urlEpoch++; for (const b of urlBusy.values()) b.gone = true; urlBusy.clear(); const l = [...urlCache.values()]; urlCache.clear(); l.forEach(urlFree); }
(function urlHook() {   // only after the write succeeded (a failed delete keeps the URLs: the photo is still there)
  const wrap = (k, after) => { const f = Repo[k]; if (typeof f !== 'function') return; Repo[k] = function (...a) { const r = f.apply(this, a); Promise.resolve(r).then(v => { try { after(a, v); } catch (e) {} }, () => {}); return r; }; };
  wrap('delPhoto', a => urlDrop([a[0]]));
  wrap('commit', a => urlDrop(a[0] && a[0].delPhotos));
  for (const k of ['importAll', 'undoRestore', 'wipe']) wrap(k, (a, v) => { if (v !== false) urlClear(); });
})();
async function loadBitmap(src) {
  try { return await createImageBitmap(src, { imageOrientation: 'from-image' }); }
  catch (e) { return await new Promise((res, rej) => { const im = new Image(), u = URL.createObjectURL(src); im._url = u; im.onload = () => res(im); im.onerror = x => { URL.revokeObjectURL(u); rej(x); }; im.src = u; }); }
}
function freeBitmap(src, cs) {   // 0.6.23: decoded image, its object URL and the work canvases are released as soon as the photo is done (or dropped)
  try { if (src && typeof src.close === 'function') src.close(); else if (src && src._url) URL.revokeObjectURL(src._url); } catch (e) {}
  for (const c of cs || []) if (c) { c.width = 0; c.height = 0; }
}
function drawTo(src, maxSide) {
  const W = src.width, H = src.height, s = Math.min(1, maxSide / Math.max(W, H));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(W * s)); c.height = Math.max(1, Math.round(H * s));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(src, 0, 0, c.width, c.height); return c;
}
const toBlob = (c, q) => new Promise(res => c.toBlob(res, 'image/jpeg', q));
async function addPhoto(file, jobId, kind, onProg, gone) {   // 0.6.23: gone() = its form was closed -> stop after the current step, write nothing (returns null)
  const prog = n => { if (onProg) onProg(n); }, stop = () => !!(gone && gone());
  if (stop()) return null;
  prog(12);
  const src = await loadBitmap(file);
  let c1 = null, c2 = null;
  try {
    if (stop()) return null;
    if (!src || !(src.width > 0) || !(src.height > 0)) throw new Error('photo decode');   // 0.6.24 audit 2
    prog(40);
    const blob = await toBlob(c1 = drawTo(src, 1600), 0.8);
    if (!okBlob(blob)) throw new Error('photo encode');   // 0.6.24 audit 2: toBlob() gave null / an empty Blob -> nothing is written (message + next photo)
    if (stop()) return null;
    prog(70);
    let thumb = null; try { thumb = await toBlob(c2 = drawTo(src, 320), 0.7); } catch (e) { thumb = null; }
    if (!okBlob(thumb)) thumb = null;   // no thumbnail: the lists show the full image instead (photoUrl), as for stored photos without one
    if (stop()) return null;
    prog(88);
    const p = { id: uuid(), jobId, kind, createdAt: new Date().toISOString(), blob, thumb, tmp: true };   // 0.6.24 audit 1: temporary until its form is saved
    await Repo.putPhoto(p); prog(100); return p.id;
  } finally { freeBitmap(src, [c1, c2]); }
}
const photosBusy = o => !!(o && o._pending && o._pending.length);
const anyPhotosBusy = () => photosBusy(F) || photosBusy(RF) || (typeof TF !== 'undefined' && photosBusy(TF));
function pendingThumbs(o) {
  return ((o && o._pending) || []).map(p => `<div class="ph ph-load" data-phpend="${esc(p.tok)}" aria-busy="true"><span class="ph-spin" aria-hidden="true"></span><span class="ph-bar"><i style="width:${Math.max(8, Math.min(100, num(p.progress) || 8))}%"></i></span><small>${esc(t('photoLoading'))}</small></div>`).join('');
}
function lockPhotoSaves() {
  const busy = anyPhotosBusy();
  ['#jSave', '#jSave2', '#rpSave', '#rpSave2', '#tfSave', '#tfSave2'].forEach(s => { const b = $(s); if (b) b.disabled = busy; });
}
function setPendingProgress(owner, tok, n) {
  const p = (owner._pending || []).find(x => x.tok === tok); if (!p) return;
  p.progress = n;
  const el = document.querySelector('[data-phpend="' + tok + '"] .ph-bar i');
  if (el) el.style.width = Math.max(8, Math.min(100, n)) + '%';
}
function acceptPhotos(owner, files, meta) {
  const list = Array.from(files || []); if (!list.length || !owner || owner._saving || owner._closed) return;   // 0.6.22 audit 1: no photo changes while saving; 0.6.23: never into a closed form
  owner._pending = owner._pending || []; owner._photoQ = owner._photoQ || []; owner._added = owner._added || [];
  const items = list.map(file => { const tok = uuid(); owner._pending.push({ tok, progress: 8 }); return { tok, file }; });
  renderScreen();
  (async () => {
    for (const it of items) {
      if (owner._closed) return;   // 0.6.23 audit: the form was closed -> the remaining files are not even read
      try {
        const buf = await it.file.arrayBuffer();
        if (owner._closed) return;
        const stable = new File([buf], it.file.name || 'photo.jpg', { type: it.file.type || 'image/jpeg' });
        owner._photoQ.push(Object.assign({ tok: it.tok, file: stable }, meta));
      } catch (e) {
        if (owner._closed) return;
        owner._pending = (owner._pending || []).filter(x => x.tok !== it.tok);
        toast(t('photoErr'));
        renderScreen();
        continue;
      }
      pumpPhotos(owner);
    }
  })().catch(() => {});
}
/* 0.6.23 audit: the queue belongs to ONE form object. Once that form is closed without saving (owner._closed, set by dropFormPhotos) nothing
   of the queue reaches it any more: steps not started are dropped, a running one stops after its current step without writing, and a photo
   whose write finished after the close is deleted again. Nothing is added to the closed form, its screen is not redrawn, other forms untouched. */
async function pumpPhotos(owner) {
  if (owner._photoPump) return;
  owner._photoPump = true;
  const gone = () => !!owner._closed;
  try {
    while (!gone() && owner._photoQ && owner._photoQ.length) {
      const item = owner._photoQ.shift();
      let id = null;
      try {
        id = await addPhoto(item.file, hasId(item.jobId) ? item.jobId : null, item.kind, n => { if (!gone()) setPendingProgress(owner, item.tok, n); }, gone);
        if (id == null) break;                          // closed before the write: nothing was written
        if (gone()) { dropTempPhoto(id); break; }       // written after the close: deleted again
        owner._added.push(id);                          // temporary until the form is saved (also if the form closes during onStored)
        if (item.onStored) { await item.onStored(id, owner); if (gone()) { dropTempPhoto(id); break; } }
        else if (Array.isArray(owner.photos)) owner.photos.push(id);
        else { const k = item.store || item.kind; (owner.photos[k] = owner.photos[k] || []).push(id); }
      } catch (e) {
        if (id != null) { owner._added = (owner._added || []).filter(x => x !== id); dropTempPhoto(id); }   // stored but not attached: not left behind
        if (gone()) break;
        toast(t('photoErr'));
      }
      item.file = null;
      owner._pending = (owner._pending || []).filter(x => x.tok !== item.tok);
      renderScreen();
    }
  } catch (e) {}
  finally { owner._photoPump = false; if (gone()) { owner._photoQ = []; owner._pending = []; } }
}
function photoUrl(id, full) {
  const k = idAttr(id) + (full ? ':f' : ''); if (urlCache.has(k)) return Promise.resolve(urlCache.get(k));   // 0.6.22: photo 7 and "7" are two photos
  if (urlBusy.has(k)) return urlBusy.get(k).job;
  const ep = urlEpoch, tok = { gone: false, job: null };
  const job = (async () => {
    let p = null; try { p = await Repo.getPhoto(id); } catch (e) { return null; }
    if (!p || tok.gone || ep !== urlEpoch) return null;   // 0.6.24 audit 3: deleted / database replaced meanwhile (0.6.25: this load's token)
    const b = full ? p.blob : (okBlob(p.thumb) ? p.thumb : p.blob);
    if (!okBlob(b)) return null;   // 0.6.24 audit 2: a stored photo without a usable image: no URL.createObjectURL(null)
    if (urlCache.has(k)) return urlCache.get(k);
    let u; try { u = URL.createObjectURL(b); } catch (e) { return null; }
    urlCache.set(k, u); return u;
  })();
  tok.job = job; urlBusy.set(k, tok); job.then(() => { if (urlBusy.get(k) === tok) urlBusy.delete(k); }); return job;
}
function hydrate(root) { const sc = root || document; sc.querySelectorAll('img[data-ph]').forEach(async im => { const u = await photoUrl(idOf(im.dataset.ph)); if (u) im.src = u; }); bindPicks(sc); }
async function viewPhoto(id) {
  const u = await photoUrl(id, true);
  if (!u) { let p = null; try { p = await Repo.getPhoto(id); } catch (e) {} if (p) toast(t('photoErr')); return; }   // 0.6.24 audit 2: damaged stored photo
  urlShown.set(u, (urlShown.get(u) || 0) + 1);
  const v = document.createElement('div'); v.className = 'viewer'; v.innerHTML = `<img src="${u}" alt=""><button class="vx">${ic('close')}</button>`;
  v.onclick = () => { if (!v.isConnected) return; v.remove(); const n = (urlShown.get(u) || 1) - 1; if (n > 0) urlShown.set(u, n); else { urlShown.delete(u); if (urlStale.delete(u)) urlFree(u); } };
  document.body.appendChild(v);
}
/* 0.6.22 audit 1: photos added in a form (f._added) are temporary until the form is saved; closing the form without saving deletes them.
   Never while that form is being saved: they belong to the running transaction. Then the form is only marked closed and the save cleans
   up after its result (success: the photos are the job's; error: nobody uses them any more). Works on the form object itself, not on the
   global F / RF / TF, which may already belong to another form. */
function dropFormPhotos(f) {
  if (!f) return;
  f._closed = true;                  // 0.6.23 audit: permanent; photos of its queue that finish later are deleted, never attached (pumpPhotos)
  f._photoQ = []; f._pending = [];   // files not processed yet are dropped
  if (f._saving) return;
  const ids = f._added || []; f._added = [];
  for (const id of ids) dropTempPhoto(id);
}
function dropTempPhoto(id, again) {   // 0.6.23 audit: deleting a temporary photo never ends in an unhandled rejection; a failed delete is tried once more
  let p; try { p = Promise.resolve(Repo.delPhoto(id)); } catch (e) { p = Promise.reject(e); }
  p.catch(() => { if (!again) setTimeout(() => dropTempPhoto(id, true), 2000); });
}
const thumbs = (ids, rm) => (ids || []).map(id => `<div class="ph"><img data-ph="${idAttr(id)}" data-view="${idAttr(id)}" alt="">${rm ? `<button class="x" data-rmph="${idAttr(id)}" type="button">×</button>` : ''}</div>`).join('');

/* ---------- job form ---------- */
let F = null;
function openJobForm(init) {
  init = init || {};
  const src = hasId(init.id) ? Repo.get('jobs', init.id) : null;   // 0.6.21 audit 4: id 0 is a real id
  if (src) F = JSON.parse(JSON.stringify(src));
  else {
    const d = init.date || today();
    let start = init.start;
    if (!start) { const s = daySched(d), n = new Date(), slot = gridStep(); let m = d === today() ? Math.ceil((n.getHours() * 60 + n.getMinutes()) / slot) * slot : s.first; start = fromMin(Math.min(m, 23 * 60)); }
    F = { id: uuid(), date: d, start, duration: 60, clientId: hasId(init.clientId) ? init.clientId : null, addressId: hasId(init.addressId) ? init.addressId : null, type: init.type || 'installation', customType: init.customType || '', services: [], materials: [], price: init.price || '', priceManual: true, durManual: true,
      paid: false, payments: [], unitIds: Array.isArray(init.unitIds) ? [...init.unitIds] : [], photos: { before: [], after: [] }, notes: '', remind: S().remindBefore, _new: true };
  }
  F.materials = materialRows(F.materials);
  if (!Array.isArray(F.services)) F.services = [];
  if (!Array.isArray(F.unitIds)) F.unitIds = [];
  if (!F.photos) F.photos = {before:[],after:[]};
  F._added = []; F._dirty = false; const f = F;
  if (!src && init.repeatVisit) {
    F.address = typeof init.address === 'string' ? init.address : '';
    if (F.address && F.address !== fmtAddr(visitAddr(F),true)) F.addressPinned = true;
    if (!F.address && !visitAddr(F)) F._chooseAddress = true;
  } else if (!src && hasId(F.clientId) && !hasId(F.addressId)) { const a = addrOf(clientById(F.clientId)); F.addressId = a ? a.id : null; F.address = fmtAddr(a,true); }
  pushScreen({ type: 'jobForm', beforeBack: () => f._saving ? false : formBeforeBack(), onClose: () => { dropFormPhotos(f); if (F === f) F = null; } });   // 0.6.22 audit 1
}
function formBeforeBack() {
  if (!F || !F._dirty) return true;
  confirmBox(t('discardQ'), '', t('discard'), true).then(ok => { if (ok) popScreen(); });
  return false;
}
function recalc() {
  if (!FEAT.services) { F._sv = 0; F._mt = 0; return; }   // v0.2.2: price & duration are entered manually
  const sv = F.services.reduce((a, s) => a + num(s.price) * num(s.qty || 1), 0), mt = F.materials.reduce((a, m) => a + num(m.price) * num(m.qty), 0);
  F._sv = sv; F._mt = mt;
  if (!F.priceManual) F.price = Math.round((sv + mt) * 100) / 100;
  if (!F.durManual && F.services.length) F.duration = Math.max(60, F.services.reduce((a, s) => a + num(s.duration) * num(s.qty || 1), 0));
}
SCREENS.jobForm = (el) => {
  recalc();
  const c = hasId(F.clientId) ? clientById(F.clientId) : null, addrs = c ? c.addresses || [] : [];
  const cu = c ? clientUnits(c.id).filter(u => !hasId(F.addressId) || !hasId(u.addressId) || u.addressId === F.addressId) : [];
  const legacy = F.type !== 'custom' && !JOB_TYPES.includes(F.type);   // old job with a removed preset type: keep it selectable
  const ctypes = customTypes().filter(x => !(F.type === 'custom' && x === F.customType));
  const mtRows = F.materials.map((m, i) => `<div class="mrow3"><input class="inp sm" data-mn="${i}" value="${esc(m.name)}" placeholder="${t('matNamePh')}"><input class="inp sm qty" data-mq="${i}" value="${esc(matQty(m))}" placeholder="${t('matQtyPh')}"><button class="ib" data-mx="${i}">${ic('trash')}</button></div>`).join('');
  const a0 = c ? visitAddr(F,c) : null;
  const historic = historicMismatch(F);
  const shownAddress = frozenAddr(F) ? F.address : fmtAddr(a0);
  const choose = F._chooseAddress || historic || missingAddress(F);
  el.innerHTML = `${scrHead(F._new ? t('newJob') : t('editJob'), `<button class="hbtn" id="jSave"${photosBusy(F) || F._saving ? ' disabled' : ''}>${ic('check')}</button>`)}
  <div class="form" id="scrBody">
    <div class="fld"><label>${t('client')}</label>
      <button class="cpick ${c ? 'set' : ''}" id="jClient">${ic('user')}${c ? `<span class="cp-m"><b>${esc(clientName(c))}</b><small>${esc([c.phone, blockOn('addresses') ? shownAddress : ''].filter(Boolean).join(' · '))}</small></span><span class="link">${t('change')}</span>` : `<span class="cp-m"><span class="mu">${t('chooseClient')}</span></span>`}${ic('fwd', 'flip mu')}</button>
      ${blockOn('addresses') && choose ? '<div class="tip warn">'+esc(t(shownAddress ? 'savedVisitAddress' : 'chooseVisitAddress'))+'</div>' : ''}
      ${blockOn('addresses') && c && (addrs.length > 1 || !addrs.length || !a0 || choose) ? `<div class="chips">${addrs.map((a,i) => `<button data-addr-index="${i}" class="ch ${!historic && hasId(a.id) && a.id === F.addressId ? 'on' : ''}" data-addr="${esc(idAttr(a.id))}">${ic('pin')}${esc(a.label ? a.label + ': ' : '')}${esc(fmtAddr(a))}</button>`).join('')}<button class="ch add" id="jAddAddr">${ic('plus')}${t('address')}</button></div>` : ''}
    </div>
    <div class="sec"><div class="fld"><label>${t('date')}</label>${pickEl('jobdate', { id: 'jDate', value: F.date })}</div><div class="row2">
      <div class="fld"><label>${t('time')}</label><div class="stepper" dir="ltr"><button type="button" class="sbtn" id="jStartMinus" aria-label="−">−</button>${timeVal('jStart', F.start)}<button type="button" class="sbtn plus" id="jStartPlus" aria-label="+">+</button></div></div>
      <div class="fld"><label>${t('durationHrs')}</label><div class="stepper" dir="ltr"><button type="button" class="sbtn" id="jDurMinus" aria-label="−">−</button><input class="inp" id="jDur" inputmode="decimal" value="${esc(fmtDurHours(F.duration))}"><button type="button" class="sbtn plus" id="jDurPlus" aria-label="+">+</button></div></div></div>
      <div class="hint" id="jEnd">${t('until')} ${fromMin(toMin(F.start) + num(F.duration))}</div>
    </div>
    <div class="sec"><div class="sec-t">${t('jobType')}</div><div class="chips">
      ${JOB_TYPES.map(k => { const p = typePaint(k); return `<button class="ch tp ${F.type === k ? 'on' : ''}${tintCls(p)}" data-type="${k}" style="${paintStyle(p)}">${esc(jt(k))}</button>`; }).join('')}
      ${legacy ? (() => { const p = jobPaint(F); return `<button class="ch tp on${tintCls(p)}" data-type="${esc(F.type)}" style="${paintStyle(p)}">${esc(jt(F.type))}</button>`; })() : ''}
      ${F.type === 'custom' && F.customType ? (() => { const p = customPaint(F.customType); return `<button class="ch tp on${tintCls(p)}" data-type="custom" style="${paintStyle(p)}">${esc(F.customType)}</button>`; })() : ''}
      ${ctypes.map(x => { const p = customPaint(x); return `<button class="ch tp${tintCls(p)}" data-ctype="${esc(x)}" style="${paintStyle(p)}">${esc(x)}</button>`; }).join('')}
      <button class="ch tp ${F.type === 'custom' && !F.customType ? 'on' : ''}" id="jCustom" style="--c:${CUSTOM_COLOR}">${ic('plus')}${t('customType')}</button></div>
      ${F.type === 'custom' ? `<input class="inp sm" id="jCType" value="${esc(F.customType || '')}" placeholder="${t('customTypePh')}" autocomplete="off">` : ''}</div>
    ${FEAT.money ? `<div class="sec"><div class="fld"><label>${t('price')}, ${curSym()}</label><input class="inp" id="jPrice" inputmode="decimal" value="${esc(F.price === 0 && F._new ? '' : F.price)}" placeholder="0"></div></div>` : ''}
    ${F._new || !blockOn('materials') ? '' : `<div class="sec"><div class="sec-t">${t('materials')}<button class="link" id="jAddMat">${ic('plus')}${t('add')}</button></div>${mtRows || `<div class="hint">${t('materialsHint')}</div>`}</div>`}
    ${c && blockOn('units') ? `<div class="sec"><div class="sec-t">${t('equipment')}<button class="link" id="jAddUnit">${ic('plus')}${t('add')}</button></div>${cu.length ? cu.map(u => `<button class="toggle ${F.unitIds.includes(u.id) ? 'on' : ''}" data-unit="${idAttr(u.id)}"><span>${ic('ac')}<span class="li-m"><b>${esc(unitTitle(u))}</b>${u.room ? `<small>${esc(u.room)}</small>` : ''}</span></span><span class="cb"></span></button>`).join('') : `<div class="hint">${t('noUnits')}</div>`}</div>` : ''}
    ${F._new || !blockOn('photos') ? '' : `<div class="sec"><div class="sec-t">${t('photos')}</div><div class="photos">${thumbs(allPh(F.photos), true)}${pendingThumbs(F)}${photoBtns('after')}</div></div>`}
    <div class="sec"${blockOn('notes') || blockOn('jobReminders') ? '' : ' hidden'}><div class="fld"${blockOn('notes') ? '' : ' hidden'}><label>${t('notes')}</label><textarea class="inp" id="jNotes" placeholder="${t('notesPh')}">${esc(F.notes)}</textarea></div>
      <div class="fld"${blockOn('jobReminders') ? '' : ' hidden'}><label>${t('remindMe')}</label><select class="inp" id="jRem">${remindOpts(F.remind)}</select></div></div>
    ${F._new ? `<div class="hint ctr" id="jExtrasHint">${ic('info')}${t('extrasLater')}</div>` : ''}
    <button class="btn pri full big" id="jSave2"${photosBusy(F) || F._saving ? ' disabled' : ''}>${ic('check')}${t('save')}</button>
  </div>`;
  bindBack(); hydrate(el); bindJobForm(addrs);
};
// one photo group ("Photos"): new shots are stored as 'after'; legacy 'before' photos are still shown and removable
const allPh = ph => [...((ph || {}).before || []), ...((ph || {}).after || [])];
const photoBtns = k => `<label class="ph add">${ic('cam')}<small>${t('camera')}</small><input type="file" accept="image/*" capture="environment" data-phin="${k}" hidden></label><label class="ph add">${ic('img')}<small>${t('gallery')}</small><input type="file" accept="image/*" multiple data-phin="${k}" hidden></label>`;
function remindOpts(v) { return [0, 15, 30, 60, 120, 180, 1440].map(m => `<option value="${m}" ${num(v) === m ? 'selected' : ''}>${m === 0 ? t('noRemind') : m === 1440 ? t('dayBefore') : t('minBefore', { n: fmtDur(m) })}</option>`).join(''); }
function bindJobForm(addrs) {
  const dirty = () => { F._dirty = true; }, rr = () => { dirty(); renderScreen(); };
  const owner = F;
  const selectAddress = a => {
    if (F !== owner || owner._closed || owner._saving) return;
    const id = a && hasId(a.id) ? a.id : null;
    const changed = owner.addressId !== id || jobLocation(owner) !== fmtAddr(a,true);
    owner.addressId = id;
    owner.address = fmtAddr(a,true);
    delete owner.addressPinned;
    delete owner._chooseAddress;
    if (changed) owner.unitIds = [];
    rr();
  };
  $('#jClient').onclick = () => pickClient(c => { if (F !== owner || c.id === F.clientId) return; F.clientId = c.id; F.unitIds = []; selectAddress(addrOf(c)); });
  $$('[data-addr]').forEach(b => b.onclick = () => { selectAddress(addrs[Number(b.dataset.addrIndex)]); });
  if ($('#jAddAddr')) $('#jAddAddr').onclick = () => addressDialog(clientById(F.clientId), null, selectAddress);
  $('#jDate').onchange = e => { F.date = e.target.value || F.date; dirty(); };
  const clampStart = m => fromMin(Math.max(0, Math.min(23 * 60 + 59, m)));
  const syncStartBtns = () => { const m = toMin(F.start); if ($('#jStartMinus')) $('#jStartMinus').disabled = m <= 0; if ($('#jStartPlus')) $('#jStartPlus').disabled = m >= 23 * 60 + 59; };
  const shiftStart = d => { F.start = clampStart(toMin(F.start) + d); setPick($('#jStart'), F.start, false); dirty(); syncJobEnd(); syncStartBtns(); };
  const applyHours = (h, snap) => { F.duration = hoursToMin(h); F.durManual = true; dirty(); if (snap && $('#jDur')) $('#jDur').value = fmtDurHours(F.duration); if ($('#jDurMinus')) $('#jDurMinus').disabled = durHours(F.duration) <= 1; syncJobEnd(); };
  bindTimeVal($('#jStart'));
  $('#jStart').onchange = e => { F.start = e.target.value || F.start; dirty(); syncJobEnd(); syncStartBtns(); };
  if ($('#jStartMinus')) $('#jStartMinus').onclick = () => shiftStart(-30);
  if ($('#jStartPlus')) $('#jStartPlus').onclick = () => shiftStart(30);
  $('#jDur').oninput = e => { F.durManual = true; dirty(); const raw = String(e.target.value || '').trim(); if (raw === '' || raw === '.' || raw === ',') return; const h = num(raw); if (h > 0) { F.duration = Math.round(h * 60); syncJobEnd(); } };
  $('#jDur').onchange = () => applyHours(num($('#jDur').value) || 1, true);
  if ($('#jDurMinus')) $('#jDurMinus').onclick = () => applyHours(stepDurHours(durHours(F.duration), -1), true);
  if ($('#jDurPlus')) $('#jDurPlus').onclick = () => applyHours(stepDurHours(durHours(F.duration), 1), true);
  syncStartBtns();
  if ($('#jDurMinus')) $('#jDurMinus').disabled = durHours(F.duration) <= 1;
  $$('[data-type]').forEach(b => b.onclick = () => { const k = b.dataset.type; if (k === 'custom') return; F.type = k; F.customType = ''; rr(); });
  $$('[data-ctype]').forEach(b => b.onclick = () => { F.type = 'custom'; F.customType = b.dataset.ctype; rr(); });
  $('#jCustom').onclick = () => { F.type = 'custom'; F.customType = ''; rr(); setTimeout(() => $('#jCType') && $('#jCType').focus(), 50); };
  if ($('#jCType')) { $('#jCType').oninput = e => { F.customType = e.target.value; dirty(); }; $('#jCType').onchange = () => renderScreen(); }
  if ($('#jAddMat')) $('#jAddMat').onclick = () => { F.materials.push({ name: '', qty: '' }); rr(); const ins = $$('[data-mn]'); ins[ins.length - 1] && ins[ins.length - 1].focus(); };
  $$('[data-mn]').forEach(i => i.oninput = () => { F.materials[+i.dataset.mn].name = i.value; dirty(); });
  $$('[data-mq]').forEach(i => i.oninput = () => { const m = F.materials[+i.dataset.mq]; m.qty = i.value; m.unit = ''; dirty(); });
  $$('[data-mx]').forEach(b => b.onclick = () => { F.materials.splice(+b.dataset.mx, 1); rr(); });
  $$('[data-unit]').forEach(b => b.onclick = () => { if (F._saving) return; const id = unitKey(idOf(b.dataset.unit)); F.unitIds = F.unitIds.includes(id) ? F.unitIds.filter(x => x !== id) : [...F.unitIds, id]; rr(); });
  if ($('#jAddUnit')) $('#jAddUnit').onclick = () => openUnitForm({ clientId: F.clientId, addressId: F.addressId, _hideDates: !isDone(F) }, u => {
    if (F !== owner || owner._closed || owner._saving || u.clientId !== owner.clientId) return;
    if (hasId(u.addressId) && hasId(owner.addressId) && u.addressId !== owner.addressId) return;
    if (!owner.unitIds.includes(u.id)) owner.unitIds = [...owner.unitIds,u.id];
    owner._dirty = true;
  });
  if ($('#jPrice')) $('#jPrice').oninput = e => { F.price = num(e.target.value.replace(',', '.')); F.priceManual = true; dirty(); };
  $('#jNotes').oninput = e => { F.notes = e.target.value; dirty(); };
  $('#jRem').onchange = e => { F.remind = num(e.target.value); F._explicitReminder = true; dirty(); };
  $$('[data-phin]').forEach(inp => inp.onchange = () => {
    const files = Array.from(inp.files || []); inp.value = '';
    acceptPhotos(F, files, { jobId: F.id, kind: inp.dataset.phin, store: inp.dataset.phin });
  });
  $$('[data-rmph]').forEach(b => b.onclick = e => { e.stopPropagation(); if (F._saving) return; const id = idOf(b.dataset.rmph); F.photos.before = F.photos.before.filter(x => x !== id); F.photos.after = F.photos.after.filter(x => x !== id); (F._removed = F._removed || []).push(id); rr(); });
  $$('[data-view]').forEach(im => im.onclick = () => viewPhoto(idOf(im.dataset.view)));
  $('#jSave').onclick = $('#jSave2').onclick = saveJob;
}
async function saveJob() {
  if (!F || F._saving) return;   // 0.6.22 audit 1: a double tap saves once
  if (photosBusy(F)) { toast(t('photoLoading')); return; }
  if (!hasId(F.clientId)) { toast(t('needClient')); return; }
  if (!F.date || !F.start) { toast(t('needTime')); return; }
  recalc();
  F.duration = Math.max(60, Math.round(num(F.duration) || 60));
  const s = toMin(F.start), e = s + num(F.duration);
  {
    const clash = overlapAt(F.date,s,e-s,F.id);
    if (clash) { if (!await confirmBox(t('overlapQ'), t('overlapText', { time: clash.start, name: clash.name || '' }), t('saveAnyway'))) return; }
    else if (FEAT.schedule && daySched(F.date).off) { if (!await confirmBox(t('dayOffQ'), t('dayOffText'), t('saveAnyway'))) return; }
    else if (FEAT.schedule && (!isWorking(F.date, s) || !isWorking(F.date, Math.max(s, e - 1)))) { if (!await confirmBox(t('offHoursQ'), t('offHoursText'), t('saveAnyway'))) return; }
  }
  const f = F, prev = Repo.get('jobs', f.id);
  const row = Object.assign({}, f); row.address = jobLocation(row); row.payments = [...(F.payments || [])]; row.price = FEAT.money ? num(F.price) : (prev ? num(prev.price) : 0);
  delete row._explicitReminder;
  row.materials = (f.materials || []).filter(m => (m.name || '').trim() || String(m.qty || '').trim()).map(m => Object.assign({}, m, { name: (m.name || '').trim() }));
  // 0.6.22 audit 1: while the job is written the form cannot be closed (Back / arrow), its photos cannot change, a second tap does nothing
  f._saving = true; ['#jSave', '#jSave2'].forEach(q => { const b = $(q); if (b) b.disabled = true; });
  let saved;
  try {
    if (row.type === 'custom') { row.customType = (row.customType || '').trim(); if (row.customType) { S().customTypes = [row.customType, ...(S().customTypes || []).filter(x => x !== row.customType)].slice(0, 8); await Repo.saveSettings(S()); } }
    else delete row.customType;
    if (FEAT.payments) syncPaid(row);
    // 0.6.25 audit 1: the job, «its new photos are permanent now» and the delete of the photos removed in the form are ONE IndexedDB
    // transaction (Repo.commit, as saveReport): all or nothing. The lists come from the photos really saved (formPhotoChanges).
    const ch = formPhotoChanges(f, allPh(row.photos), 'jobs', row.id);
    saved = (await Repo.commit({ save: { jobs: [row] }, keepPhotos: ch.keep, delPhotos: ch.del }))[0];
  } catch (x) {   // not saved (the error is shown by Repo): the form stays open with its new photos for another try
    f._saving = false; if (f._closed) dropFormPhotos(f); else if (F === f) ['#jSave', '#jSave2'].forEach(q => { const b = $(q); if (b) b.disabled = photosBusy(f); });
    return;
  }
  if (!prev && f._new) usage('job');
  // Installation-local only. The job ID never crosses the analytics bridge or enters an event.
  if (f._explicitReminder && num(saved.remind) > 0 && metricsState() === 'on') {
    const key = 'reminderMetric.' + typeof saved.id + '.' + String(saved.id);
    if (!LS.get(key)) {
      LS.set(key, '1');
      if (LS.get(key)) usage('reminder');
    }
  }
  f._added = []; f._removed = []; f._dirty = false; f._saving = false;   // only after the commit: the new photos belong to the saved job, the removed ones are gone
  try { await afterJobSaved(saved, prev); } catch (x) {}   // 0.6.25: the job is saved; a failed equipment update (shown by Repo) does not keep the form open
  if (F === f) popScreen(); cal.date = saved.date; toast(t('saved'));
}
async function afterJobSaved(j, prev) {
  // 0.6.20 audit 4: creating, editing or moving a job never changes the equipment dates — only finished work does («Работа выполнена»,
  // applyReportToUnits). Here only an already finished job (re-saved, or put back after a cancel) re-applies its completion date.
  if (isLive(j) && isDone(j)) {
    for (const uid of doneUnits(j)) {
      const u = Repo.get('units', uid); if (!u) continue;
      const nu = unitTakeJob(Object.assign({}, u), j);
      if (j.type === 'installation' && !nu.installDate) nu.installDate = doneDay(j);
      if (nu.lastService !== u.lastService || nu.installDate !== u.installDate || nu.lsJob !== u.lsJob) await Repo.save('units', nu);
    }
  }
  syncReminders();
}
/* 0.6.25 audit 1: what a form save does with its photos, built from the photo list that is really saved (finalIds):
   keep = new (temporary) photos of the form that are in the saved list -> permanent in the same transaction;
   del  = photos removed in the form + new photos no longer in the list, never one that is in the saved list (no id is both kept and
   deleted) and never one still used by another saved job or finance record. Ids compared as typed ids (7 and "7" are two photos). */
/* 0.6.26 audit: ONE rule for every photo delete (form save, report, finance record, job delete, client delete).
   photoOwners(ch) = typed ids (idAttr: 7 and "7", 0 and "0" are different photos) of the photos that are still linked AFTER the change set
   ch = { save: { store: [rows] }, remove: { store: [ids] } } (the Repo.commit argument) would be applied: live jobs (before + after) and
   finance records (tx.photos, also the stored data of the disabled finance module) are the only records that link photos (as in
   exportablePhotos / validate / fixIdClashes). Records removed by ch (all jobs of a deleted client together) and records marked deleted are
   not owners; rows saved by ch count in their new form; rows of commits still running count too (Repo._pend: a parallel save that links
   the photo keeps it). One pass over the records per operation, not per photo. freePhotos(ids, ch) = the ids that may be deleted
   physically: no live link left, each id once. It runs synchronously right before Repo.commit, which opens its transaction in the same
   tick, so no other write can come between the check and the delete. */
function photoOwners(ch) {
  const s = new Set(), gone = {}, repl = {};
  for (const e of ['jobs', 'tx']) {
    gone[e] = new Set((((ch && ch.remove) || {})[e] || []).filter(id => id != null).map(idAttr));
    repl[e] = new Map(); for (const r of (((ch && ch.save) || {})[e] || [])) if (r && r.id != null) repl[e].set(idAttr(r.id), r);
  }
  const ph = { jobs: r => allPh(r.photos), tx: r => Array.isArray(r.photos) ? r.photos : [] };
  const take = (e, r) => { if (!r || r.deleted) return; for (const id of ph[e](r)) if (id != null) s.add(idAttr(id)); };
  for (const e of ['jobs', 'tx']) {
    for (const r of Repo.cache[e] || []) { if (!r || r.deleted) continue; const k = idAttr(r.id); if (!gone[e].has(k) && !repl[e].has(k)) take(e, r); }
    for (const [k, r] of repl[e]) if (!gone[e].has(k)) take(e, r);
  }
  for (const l of Repo._pend || []) for (const [e, r] of l) if (ph[e]) take(e, r);
  return s;
}
function freePhotos(ids, ch) {
  const l = (ids || []).filter(id => id != null); if (!l.length) return [];
  const used = photoOwners(ch), out = [], seen = new Set();
  for (const id of l) { const k = idAttr(id); if (seen.has(k) || used.has(k)) continue; seen.add(k); out.push(id); }
  return out;
}
function photoRefsElsewhere(e, recId) { return photoOwners({ remove: { [e]: [recId] } }); }
function formPhotoChanges(f, finalIds, e, recId) {
  const fin = new Set((finalIds || []).filter(id => id != null).map(idAttr)), keep = [], del = [], ks = new Set(), ds = new Set();
  for (const id of f._added || []) { if (id == null) continue; const k = idAttr(id); if (fin.has(k) && !ks.has(k)) { ks.add(k); keep.push(id); } }
  const cand = [...(f._removed || []), ...(f._added || [])].filter(id => id != null && !fin.has(idAttr(id)));
  const used = cand.length ? photoRefsElsewhere(e, recId) : null;
  for (const id of cand) { const k = idAttr(id); if (ds.has(k) || used.has(k)) continue; ds.add(k); del.push(id); }
  return { keep, del };
}
/* 0.6.20 audit 4: where the unit's «last service» date came from. lsJob = id of the finished job that set it ('' = typed by the user or
   kept from before); lsBase = the date the user had before any job set it. Units saved by older versions have neither field: their dates
   are left exactly as they are (nothing is rewritten on update) and only replaced when a finished job gives a newer one. */
const doneUnits = j => ((j && j.report && Array.isArray(j.report.unitIds)) ? j.report.unitIds : (j && j.unitIds)) || [];
const doneDay = j => dayStr(j.doneAt) || j.date;
function unitTakeJob(nu, j) {   // finished job j -> the unit's last service, if it is newer (a later date typed by the user wins)
  const d = doneDay(j); if (!d) return nu;
  if (!nu.lastService || nu.lastService < d || (nu.lastService === d && !nu.lsJob)) {
    if (!nu.lsJob) nu.lsBase = nu.lastService || '';
    nu.lastService = d; nu.lsJob = j.id;
  }
  return nu;
}
/* job j stops counting as finished work (reopened, cancelled, deleted): the unit gets its date back from the remaining finished jobs,
   or the date the user had before. Only if j is the job that set the date; a date typed by the user stays. -> new row or null */
function unitAfterJobGone(u, j) {
  if (!u) return null;
  const rest = jobs().filter(x => x.id !== j.id && isLive(x) && isDone(x) && doneUnits(x).includes(u.id)).sort((a, b) => String(doneDay(b)).localeCompare(String(doneDay(a))))[0];
  const nu = Object.assign({}, u);
  const legacy = u.lsJob == null;   // saved by 0.6.19 or older: provenance unknown
  const mine = legacy ? !!u.lastService && (u.lastService === doneDay(j) || u.lastService === j.date) : u.lsJob === j.id;
  if (mine) {
    const base = 'lsBase' in u ? u.lsBase || '' : null;   // null = not known (older data)
    if (rest && (base == null || doneDay(rest) >= base)) { nu.lastService = doneDay(rest); nu.lsJob = rest.id; }
    else if (base != null) { nu.lastService = base; nu.lsJob = ''; }
    // older data without another finished job: no reliable earlier date -> the date stays.
    // 0.6.22 audit 2: if lastJobId proves that THIS job wrote the date (0.6.19 wrote both together, a date typed later differs), the date
    // stays but is marked as coming from this job (lsJob; no lsBase = the earlier date is unknown), so finishing / editing it again moves it
    else if (legacy && hasId(u.lastJobId) && u.lastJobId === j.id && u.lastService === doneDay(j)) nu.lsJob = j.id;
  }
  if (u.lastJobId === j.id) { const h = unitHistory(u.id).filter(x => x.id !== j.id && isLive(x))[0]; nu.lastCond = h ? (h.report || {}).cond || '' : ''; nu.lastWork = h ? (h.report || {}).work || '' : ''; nu.lastJobId = h ? h.id : ''; }
  return ['lastService', 'lsJob', 'lastCond', 'lastWork', 'lastJobId'].some(k => nu[k] !== u[k]) ? nu : null;
}
const unitsAfterJobGone = j => [...new Set([...(j.unitIds || []), ...doneUnits(j)])].map(uid => unitAfterJobGone(Repo.get('units', uid), j)).filter(Boolean);
async function setStatus(j, status) {
  const prev = Object.assign({}, j), n = Object.assign({}, j, { status });
  if (status === 'done') { n.done = true; n.doneAt = today(); if (n.date > n.doneAt) n.date = n.doneAt; }
  syncPaid(n);
  const saved = await Repo.save('jobs', n); await afterJobSaved(saved, prev); return saved;
}

/* ---------- client picker ---------- */
function pickClient(cb) { pushScreen({ type: 'pickClient', q: '', cb }); }
SCREENS.pickClient = (el, s) => {
  el.innerHTML = `${scrHead(t('chooseClient'))}<div class="form" id="scrBody">
    <div class="search">${ic('search')}<input id="pq" placeholder="${t('searchClients')}" value="${esc(s.q)}" autocomplete="off"></div>
    <button class="btn full" id="pNew">${ic('plus')}${t('newClient')}</button><div id="pList">${pickList(s.q)}</div></div>`;
  bindBack();
  const bindL = () => $$('[data-pc]').forEach(b => b.onclick = () => { const c = clientById(idOf(b.dataset.pc)); popScreen(); s.cb(c); });
  $('#pq').oninput = e => { s.q = e.target.value; $('#pList').innerHTML = pickList(s.q); bindL(); };
  $('#pNew').onclick = () => openClientForm(null, c => { stack.splice(stack.indexOf(s), 1); s.cb(c); renderScreen(); }, s.q);
  bindL();
};
function matchClient(c, q) { if (!q) return true; q = q.toLowerCase(); const d = q.replace(/\D/g, ''); return clientName(c).toLowerCase().includes(q) || (d.length > 2 && (c.phone || '').replace(/\D/g, '').includes(d)) || (c.addresses || []).some(a => [fmtAddr(a), a.city, a.street, a.house, a.apt, a.label, a.notes].filter(Boolean).join(' ').toLowerCase().includes(q)) || (c.tags || []).some(x => x.toLowerCase().includes(q)); }
function pickList(q) { const l = clients().filter(c => matchClient(c, q)); return l.length ? l.map(c => { const a0 = blockOn('addresses') ? fmtAddr((c.addresses || [])[0]) : ''; return `<button class="row" data-pc="${idAttr(c.id)}">${avatar(clientName(c))}<div class="li-m"><b>${esc(clientName(c))}</b><small>${esc([c.phone, a0].filter(Boolean).join(' · '))}</small></div></button>`; }).join('') : `<div class="empty sm">${t('noMatch')}</div>`; }

/* ---------- job detail ---------- */
function openJob(id) { pushScreen({ type: 'job', id, onClose: () => { const j = Repo.get('jobs', id); if (j && (j.materials || []).length !== cleanMats(j.materials).length) patchJob(id, r => { r.materials = cleanMats(r.materials); }); } }); }
const NEXT_ST = { scheduled: 'onway', onway: 'inprogress', inprogress: 'done' };
SCREENS.job = (el, s) => {
  const j = Repo.get('jobs', s.id); if (!j) { popScreen(); return; }
  const c = clientById(j.clientId), addr = jobAddr(j), end = fromMin(toMin(j.start) + num(j.duration));
  const us = (j.unitIds || []).map(id => Repo.get('units', id)).filter(Boolean);
  const nx = NEXT_ST[j.status];
  el.innerHTML = `${scrHead(jtn(j), `<button class="hbtn" id="jdEdit">${ic('edit')}</button><button class="hbtn" id="jdMore">${ic('more')}</button>`)}
  <div class="form" id="scrBody">
    ${''/* Client card is the hero (name first); the date/status card sits quietly underneath. */}
    ${c ? `<div class="card jd-hero${tintCls(jobPaint(j))}" id="jdClientCard" style="${paintStyle(jobPaint(j)) || ('--c:' + jobPaint(j).bg)}"><button class="crow" id="jdClient">${avatar(clientName(c))}<div class="li-m"><b>${esc(clientName(c))}</b><small>${esc(c.phone || '')}</small></div>${ic('fwd', 'flip mu')}</button>
      ${c.phone ? `<div class="acts3"><button class="abtn" id="jdCall">${ic('phone')}<span>${t('call')}</span></button><button class="abtn wa" id="jdWa">${ic('wa')}<span>WhatsApp</span></button><button class="abtn" id="jdSms">${ic('sms')}<span>SMS</span></button></div>` : ''}
</div>` : ''}
    <div class="jhero jmeta${tintCls(jobPaint(j))}" style="${paintStyle(jobPaint(j)) || ('--c:' + jobPaint(j).bg)};--s:${jobPaint(j).bg}">
      <div class="jh1"><span class="stchip">${esc(jtn(j))}</span>${isCancelled(j) ? `<span class="stchip canc">✕ ${t('cancelledBadge')}</span>` : ''}${isDone(j) ? `<span class="stchip donec">${ic('check')}${t('doneOn', { d: fmtDate(visitDay(j), { day: 'numeric', month: 'short' }) })}</span>` : ''}${FEAT.payments && j.paid ? `<span class="stchip paid">${ic('coin')}${t('paid')}</span>` : ''}</div>
      <div class="jh2">${esc(cap(fmtDate(visitDay(j), { weekday: 'long', day: 'numeric', month: 'long' })))}</div>
      <div class="jh3">${ic('clock')}${rng(esc(j.start), end)} · ${fmtDur(j.duration)}</div>
      ${FEAT.money ? `<div class="jh4">${money(j.price)}</div>` : ''}
    </div>
    ${c && isOpen(j) && blockOn('jobReminders') ? `<div class="card remcard" id="jdRemCard"><button class="abtn wa remrow" id="jdRemind">${ic('bell')}<span>${t('sendReminder')}</span>${ic('fwd', 'flip')}</button></div>` : ''}
    ${isCancelled(j) ? `<div class="card canccard" id="jdCanc"><div class="ct">✕ ${t('cancelledOn', { d: fmtDate(j.cancelledAt || j.date, { day: 'numeric', month: 'short' }) })}</div>${j.cancelReason ? `<div class="pre">${esc(j.cancelReason)}</div>` : ''}</div>` : ''}
    ${FEAT.statuses && nx ? `<button class="btn pri full big" id="jdNext" style="--b:${ST_COLOR[nx]}">${ic(nx === 'onway' ? 'car' : nx === 'inprogress' ? 'play' : 'check')}${t('act_' + nx)}</button>` : ''}
    ${FEAT.statuses ? `<div class="chips stbar">${STATUSES.map(k => `<button class="ch st ${j.status === k ? 'on' : ''}" data-st="${k}" style="--c:${ST_COLOR[k]}">${esc(st(k))}</button>`).join('')}</div>` : ''}
    ${blockOn('addresses') && (missingAddress(j) || historicMismatch(j)) ? '<div class="tip warn">'+esc(t('checkVisitAddress'))+'</div>' : ''}
    ${blockOn('addresses') && addr ? `<div class="card sc sc-addr" id="jdAddr">${scHead('addr', t('address'))}<div class="crow">${ic('pin', 'big mu')}<div class="li-m"><b>${esc(addr)}</b>${!historicMismatch(j) && (visitAddr(j,c) || {}).notes ? `<small>${esc(visitAddr(j,c).notes)}</small>` : ''}</div></div>
      <div class="acts2"><button class="abtn waze" id="jdWaze">${ic('nav')}<span>Waze</span></button><button class="abtn" id="jdMaps">${ic('map')}<span>Google Maps</span></button></div></div>` : ''}
    ${(j.services || []).length ? `<div class="card sc sc-svc">${scHead('svc', t('services'))}${j.services.map(x => `<div class="trow"><span>${esc(x.name)}${(x.qty || 1) > 1 ? ' × ' + x.qty : ''}</span></div>`).join('')}</div>` : ''}
    ${blockOn('units') && us.length ? `<div class="card sc sc-units">${scHead('units', t('equipment'))}${us.map(u => unitRow(u)).join('')}</div>` : ''}
    ${blockOn('notes') && j.notes ? `<div class="card sc sc-notes">${scHead('notes', t('notes'))}<div class="pre">${esc(j.notes)}</div></div>` : ''}
    ${isDone(j) ? `${reportCard(j)}
    ${blockOn('materials') && cleanMats(j.materials).length ? `<div class="card sc sc-mats" id="jdMats">${scHead('mats', t('materials'))}${cleanMats(j.materials).map(m => `<div class="trow"><span>${esc(m.name)}</span>${matQty(m) ? `<b>${esc(matQty(m))}</b>` : ''}</div>`).join('')}</div>` : ''}
    ${FEAT.money ? paymentCard(j) : ''}
    ${blockOn('photos') && allPh(j.photos).length ? `<div class="card sc sc-photos" id="jdPhotos">${scHead('photos', t('photos'))}<div class="photos">${thumbs(allPh(j.photos), false)}</div></div>` : ''}
    <div class="grid2">
      ${FEAT.statuses ? `<button class="tile" id="jdOnway">${ic('car')}<span>${t('sendOnway')}</span></button>` : ''}
      <button class="tile" id="jdQuote">${ic(FEAT.money ? 'doc' : 'share')}<span>${t(FEAT.money ? 'quoteReceipt' : 'jobSummary')}</span></button>
      <button class="tile" id="jdPdf">${ic('doc')}<span>${t('sharePdf')}</span></button>
      <button class="tile" id="jdRepeat">${ic('copy')}<span>${t('repeatJob')}</span></button>
    </div>` : ''}
  </div>
  ${isOpen(j) ? `<div class="botbar" id="jdBar"><button class="btn big okb" id="jdDone">${ic('check')}${t('finishJob')}</button><button class="btn big canb" id="jdCancel">${ic('close')}${t('cancelJob')}</button></div>` : isDone(j) ? `<div class="botbar" id="jdBar"><button class="btn big pri" id="jdClose">${t('close')}</button></div>` : ''}`;
  bindBack(); hydrate(el); if (FEAT.money && isDone(j)) bindPaymentCard(j);
  $$('[data-view]').forEach(im => im.onclick = () => viewPhoto(idOf(im.dataset.view)));
  $('#jdEdit').onclick = () => openJobForm({ id: j.id });
  if ($('#jdDone')) $('#jdDone').onclick = () => openReport(j.id);
  if ($('#jdClose')) $('#jdClose').onclick = () => {   // 0.5.2 (Denis): completed job «Закрыть» → calendar, not one step back
    tab = 'cal'; popScreen(stack.length);
  };
  if ($('#jdCancel')) $('#jdCancel').onclick = () => cancelJob(j);
  if ($('#jdRep')) $('#jdRep').onclick = () => openReport(j.id);
  $('#jdMore').onclick = () => menu('', [{ icon: 'edit', label: t('edit'), fn: () => openJobForm({ id: j.id }) }, ...(isCancelled(j) ? [{ icon: 'back', label: t('uncancelJob'), fn: () => uncancelJob(j) }] : isDone(j) ? [{ icon: 'edit', label: t('editReport'), fn: () => openReport(j.id) }, { icon: 'back', label: t('reopenJob'), fn: () => reopenJob(j) }] : [{ icon: 'check', label: t('finishJob'), fn: () => openReport(j.id) }, { icon: 'close', label: t('cancelJob'), cls: 'dan', fn: () => cancelJob(j) }]), { icon: 'copy', label: t('repeatJob'), fn: () => repeatJob(j) }, { icon: 'trash', label: t('delete'), cls: 'dan', fn: () => deleteJob(j) }]);
  if ($('#jdNext')) $('#jdNext').onclick = async () => {
    const n = await setStatus(j, nx); renderScreen(); toast(st(nx));
    if (nx === 'onway' && c && c.phone) sendMenu(c.phone, tpl('onway', jobVars(n)), t('sendOnway'));
    if (nx === 'done' && dueOf(n) > 0) paymentDialog(n, () => renderScreen());
  };
  if (FEAT.statuses) $$('.stbar [data-st]').forEach(b => b.onclick = async () => { const n = await setStatus(j, b.dataset.st); renderScreen(); if (b.dataset.st === 'done' && j.status !== 'done' && dueOf(n) > 0) paymentDialog(n, () => renderScreen()); });
  if (c) $('#jdClient').onclick = () => openClient(c.id);
  if ($('#jdCall')) { $('#jdCall').onclick = () => call(c.phone); $('#jdWa').onclick = () => whatsapp(c.phone); $('#jdSms').onclick = () => sms(c.phone); }
  if ($('#jdWaze')) { const na = jobLocation(j); $('#jdWaze').onclick = () => waze(na); $('#jdMaps').onclick = () => gmaps(na); }
  if ($('#jdRemind')) $('#jdRemind').onclick = () => openReminder(j);
  if ($('#jdOnway')) $('#jdOnway').onclick = () => sendMenu(c && c.phone, tpl('onway', jobVars(j)), t('sendOnway'));
  if ($('#jdQuote')) $('#jdQuote').onclick = () => FEAT.money ? quoteMenu(j) : sendMenu(c && c.phone, summaryText(j), t('jobSummary'));
  if ($('#jdRepeat')) $('#jdRepeat').onclick = () => repeatJob(j);
  if ($('#jdPdf')) $('#jdPdf').onclick = () => shareReportPdf(j);
  $$('[data-unitopen]').forEach(b => b.onclick = () => openUnitForm(Repo.get('units', idOf(b.dataset.unitopen))));
};
// completed job card shows materials + photos read-only; they are edited in the report form (Изменить)
async function patchJob(id, fn) { const cur = Repo.get('jobs', id); if (!cur) return null; const row = JSON.parse(JSON.stringify(cur)); row.photos = row.photos || { before: [], after: [] }; row.materials = row.materials || []; fn(row); return Repo.save('jobs', row); }
const materialRows = ms => (Array.isArray(ms) ? ms : []).filter(m=>m && ['string','object'].includes(typeof m))
  .map(m=>typeof m==='string' ? {name:m,qty:''} : {...m,name:String(m.name == null ? '' : m.name)});
const cleanMats = ms => materialRows(ms).filter(m => (m.name || '').trim() || String(m.qty || '').trim());
const SC_IC = { addr: 'pin', units: 'ac', notes: 'edit', report: 'check', mats: 'box', photos: 'cam', hist: 'clock', svc: 'list' };
function scHead(kind, title, extra) {
  return `<div class="ct">${ic(SC_IC[kind] || 'grid')}<span class="ct-t">${title}</span>${extra || ''}</div>`;
}
function reportCard(j) {
  const r = j.report || {}, us = (r.unitIds || []).map(id => Repo.get('units', id)).filter(Boolean);
  return `<div class="card rep sc sc-report" id="jdReport">${scHead('report', t('serviceReport'), `<button class="link" id="jdRep">${ic('edit')}${t('edit')}</button>`)}
    ${blockOn('units') && us.length ? `<div class="rp-u">${us.map(u => `<span>${ic('ac')}${esc(unitTitle(u))}${u.room ? ' · ' + esc(u.room) : ''}</span>`).join('')}</div>` : ''}
    ${blockOn('workDone') && r.work ? `<div class="rp-t"><small>${t('workDone')}</small><div class="pre">${esc(r.work)}</div></div>` : ''}
    ${blockOn('remarks') && r.condNote ? `<div class="rp-t"><small>${t('remarks')}</small><div class="pre">${esc(r.condNote)}</div></div>` : ''}</div>`;
}
let RF = null;   // draft service report (completion form)
function openReport(id) {
  const j = Repo.get('jobs', id); if (!j) return;
  const r = j.report || {}, cu = clientUnits(j.clientId);
  // 0.6.21 audit 2: editing a finished report starts from ITS equipment list, also when it is empty (a unit taken out stays out)
  const edit = isDone(j) && Array.isArray(r.unitIds);
  const pre = [...new Set((edit ? r.unitIds : r.unitIds && r.unitIds.length ? r.unitIds : (j.unitIds || [])).map(unitKey))].filter(x => cu.some(u => u.id === x));
  RF = { uf: {}, id, unitIds: pre.length || edit ? [...pre] : (cu.length === 1 && blockOn('units') ? [cu[0].id] : []), cond: r.cond || '', checks: [...(r.checks || [])], condNote: r.condNote || '', work: r.work || '',
    doneAt: dayStr(j.doneAt) || (j.date <= today() ? j.date : today()), materials: materialRows(j.materials), photos: JSON.parse(JSON.stringify(j.photos || { before: [], after: [] })), _added: [], _removed: [], _edit: isDone(j) };
  RF._pre = [...RF.unitIds]; const rf = RF;
  // 0.6.22 audit 1: not closed by Back / the arrow while it is being saved; closing works on THIS form (RF may already be another one)
  pushScreen({ type: 'report', beforeBack: () => !rf._saving, onClose: () => { dropFormPhotos(rf); if (RF === rf) RF = null; } });
}
// After the technician picks or saves equipment on the completion form, smoothly
// scroll so the bottom of the equipment block sits just under the sticky header
// (Материалы / חומרים is then ready at the top). Not on first open.
let _eqPinTok = 0;
function pinReportEquip() { if (RF) RF._pinEquip = true; }
function flushReportEquipPin() {
  if (!RF || !RF._pinEquip) return;
  delete RF._pinEquip;
  scheduleScrollReportEquip();
}
function scheduleScrollReportEquip() {
  const tok = ++_eqPinTok;
  const go = () => {
    if (tok !== _eqPinTok) return;
    const body = $('#scrBody');
    const units = document.querySelector('#scrBody [data-rpsec="units"]');
    if (!body || !units || units.hidden || !RF) return;
    if ((stack[stack.length - 1] || {}).type !== 'report') return;
    // Pin the visible bottom of the block (last unit card, else the section), not
    // the section box — .sec padding + .ublk margin would hide the warranty row.
    const edge = units.querySelector('[data-rpunit]:last-of-type') || units.querySelector('.rpu:last-of-type') || units;
    const br = body.getBoundingClientRect(), ur = edge.getBoundingClientRect();
    const gap = 8;   // small air under the header; #scrBody already starts below it
    const max = Math.max(0, body.scrollHeight - body.clientHeight);
    const next = Math.max(0, Math.min(max, body.scrollTop + (ur.bottom - br.top) - gap));
    if (Math.abs(body.scrollTop - next) < 2) return;
    if (typeof body.scrollTo === 'function') body.scrollTo({ top: next, behavior: 'smooth' });
    else body.scrollTop = next;
  };
  const afterKb = () => {
    if (tok !== _eqPinTok) return;
    const body = $('#scrBody');
    const ae = document.activeElement;
    if (ae && body && body.contains(ae) && /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName)) {
      try { ae.blur(); } catch (e) {}
    }
    const run = () => { if (tok !== _eqPinTok) return; requestAnimationFrame(() => requestAnimationFrame(go)); };
    const vv = window.visualViewport;
    const full = window.innerHeight;
    const settled = () => !vv || vv.height >= full - 120;
    if (settled()) { setTimeout(run, 80); return; }
    let done = false;
    const finish = () => {
      if (done || tok !== _eqPinTok) return;
      done = true;
      if (vv) try { vv.removeEventListener('resize', onR); } catch (e) {}
      clearTimeout(tid);
      run();
    };
    const onR = () => { if (settled()) finish(); };
    if (vv) vv.addEventListener('resize', onR);
    const tid = setTimeout(finish, 450);
  };
  afterKb();
}
SCREENS.report = (el) => {
  const j = Repo.get('jobs', RF.id); if (!j) { popScreen(); return; }
  const c = clientById(j.clientId), cu = c ? clientUnits(c.id) : [];
  const mt = RF.materials.map((m, i) => `<div class="mrow3"><input class="inp sm" data-rmn="${i}" value="${esc(m.name)}" placeholder="${t('matNamePh')}"><input class="inp sm qty" data-rmq="${i}" value="${esc(matQty(m))}" placeholder="${t('matQtyPh')}"><button class="ib" data-rmx="${i}">${ic('trash')}</button></div>`).join('');
  el.innerHTML = `${scrHead(t('serviceReport'), `<button class="hbtn" id="rpSave"${photosBusy(RF) || RF._saving ? ' disabled' : ''}>${ic('check')}</button>`)}
  <div class="form" id="scrBody">
    <div class="card rpj"><b>${esc(clientName(c))} · ${esc(jtn(j))}</b><small>${esc(cap(fmtDate(j.date, { weekday: 'short', day: 'numeric', month: 'long' })))} · ${esc(j.start)}${blockOn('addresses') && jobAddr(j) ? ' · ' + esc(jobAddr(j)) : ''}</small></div>
    <div class="sec" data-rpsec="units"${blockOn('units') ? '' : ' hidden'}><div class="sec-t">${t('whichUnit')}<button class="link" id="rpAddUnit">${ic('plus')}${t('add')}</button></div>
      ${cu.length ? cu.map(u => `<button class="toggle ${RF.unitIds.includes(u.id) ? 'on' : ''}" data-runit="${idAttr(u.id)}"><span>${ic('ac')}<span class="li-m"><b>${esc(unitTitle(u))}</b><small>${esc([u.room, u.lastService ? t('lastServiceShort') + ' ' + fmtDate(u.lastService, { day: 'numeric', month: 'short', year: '2-digit' }) : ''].filter(Boolean).join(' · '))}</small></span></span><span class="cb"></span></button>`).join('') : `<div class="hint">${t('noUnits')}</div>`}
      ${blockOn('units') ? RF.unitIds.map(uid => Repo.get('units', uid)).filter(Boolean).map(u => rpUnitCard(u, j)).join('') : ''}
      ${blockOn('units') && cu.length && !RF.unitIds.length ? `<div class="hint" id="rpNoUnit">${t('rpNoUnitHint')}</div>` : ''}</div>
    <div class="sec" data-rpsec="materials"${blockOn('materials') ? '' : ' hidden'}><div class="sec-t">${t('materials')}<button class="link" id="rpAddMat">${ic('plus')}${t('add')}</button></div>${mt || `<div class="hint">${t('materialsHint')}</div>`}</div>
    <div class="sec" data-rpsec="photos" id="rpPhotos"${blockOn('photos') ? '' : ' hidden'}><div class="sec-t">${t('photos')}</div><div class="photos">${thumbs(allPh(RF.photos), true)}${pendingThumbs(RF)}${photoBtns('after')}</div></div>
    <div class="sec" data-rpsec="work"${blockOn('workDone') ? '' : ' hidden'}><div class="fld"><label>${t('workDone')}</label><textarea class="inp" id="rpWork" placeholder="${t('workDonePh')}">${esc(RF.work)}</textarea></div></div>
    <div class="sec" data-rpsec="remarks"${blockOn('remarks') ? '' : ' hidden'}><div class="fld"><label>${t('remarks')}</label><textarea class="inp" id="rpCondNote" placeholder="${t('condNotesPh')}">${esc(RF.condNote)}</textarea></div></div>
    <div class="sec" data-rpsec="date"><div class="fld"><label>${t('doneDate')}</label>${pickEl('date', { id: 'rpDate', value: RF.doneAt })}</div></div>
    <button class="btn full big okb" id="rpSave2"${photosBusy(RF) || RF._saving ? ' disabled' : ''}>${ic('check')}${t(RF._edit ? 'saveReport' : 'finishJob')}</button>
  </div>`;
  bindBack(); hydrate(el);
  const rr = () => renderScreen();
  $$('[data-runit]').forEach(b => b.onclick = () => { if (RF._saving) return; const x = unitKey(idOf(b.dataset.runit)); RF.unitIds = RF.unitIds.includes(x) ? RF.unitIds.filter(y => y !== x) : [...RF.unitIds, x]; pinReportEquip(); rr(); });
  $('#rpAddUnit').onclick = () => !RF._saving && openUnitForm({ clientId: j.clientId, addressId: j.addressId, lastService: RF.doneAt || '', installDate: RF.doneAt || '', _fromComplete: true }, u => { RF.unitIds.push(u.id); pinReportEquip(); });
$('#rpCondNote').oninput = e => { RF.condNote = e.target.value; };
  $('#rpWork').oninput = e => { RF.work = e.target.value; };
  $('#rpDate').onchange = e => { RF.doneAt = e.target.value || RF.doneAt; rr(); };   // last service follows the done date unless edited
  $$('[data-rpu]').forEach(i => i.onchange = () => { const u = Repo.get('units', idOf(i.dataset.uid)); if (!u || RF._saving) return; const x = rpUF(u); const k = i.dataset.rpu; x[k] = k === 'interval' ? num(i.value) : i.value; if (k === 'lastService') x._ls = !!i.value; pinReportEquip(); rr(); });
  $('#rpAddMat').onclick = () => { RF.materials.push({ name: '', qty: '' }); rr(); const ins = $$('[data-rmn]'); ins[ins.length - 1] && ins[ins.length - 1].focus(); };
  $$('[data-rmn]').forEach(i => i.oninput = () => { RF.materials[+i.dataset.rmn].name = i.value; });
  $$('[data-rmq]').forEach(i => i.oninput = () => { const m = RF.materials[+i.dataset.rmq]; m.qty = i.value; m.unit = ''; });
  $$('[data-rmx]').forEach(b => b.onclick = () => { RF.materials.splice(+b.dataset.rmx, 1); rr(); });
  $$('#rpPhotos [data-phin]').forEach(inp => inp.onchange = () => {
    const files = Array.from(inp.files || []); inp.value = '';
    acceptPhotos(RF, files, { jobId: RF.id, kind: inp.dataset.phin, store: inp.dataset.phin });
  });
  $$('#rpPhotos [data-rmph]').forEach(b => b.onclick = e => { e.stopPropagation(); if (RF._saving) return; const x = idOf(b.dataset.rmph); RF.photos.before = RF.photos.before.filter(y => y !== x); RF.photos.after = RF.photos.after.filter(y => y !== x); RF._removed.push(x); rr(); });
  $$('#rpPhotos [data-view]').forEach(im => im.onclick = () => viewPhoto(idOf(im.dataset.view)));
  $('#rpSave').onclick = $('#rpSave2').onclick = saveReport;
  flushReportEquipPin();
};
// 0.5.0: per-unit service step inside «Работа выполнена» (last service = done date, periodicity, next TO, optional install / warranty)
function rpUF(u) {
  if (!u || !hasId(u.id)) return { installDate: '', warrantyUntil: '', interval: num(S().serviceInterval) || 12, lastService: '', _ls: false };
  const k = idAttr(u.id);   // 0.6.22 audit 3: units 7 and "7" keep separate values
  if (!RF.uf[k]) RF.uf[k] = { installDate: u.installDate || '', warrantyUntil: u.warrantyUntil || '', interval: u.interval == null || u.interval === '' ? (num(S().serviceInterval) || 12) : num(u.interval), lastService: '', _ls: false };
  return RF.uf[k];
}
function rpUnitCard(u, j) {
  const x = rpUF(u), ls = x._ls && x.lastService ? x.lastService : RF.doneAt;
  const inst = x.installDate || RF.doneAt || '';
  const next = showDueTab() && num(x.interval) ? addMonths(ls, num(x.interval)) : '';
  const warBad = blockOn('warranty') && warrantyBeforeInstall(inst, x.warrantyUntil);
  const fi = (k, label, v, extra) => `<div class="fld${k === 'warrantyUntil' && warBad ? ' bad' : ''}"><label>${label}</label>${pickEl('date', Object.assign({ data: `data-rpu="${k}" data-uid="${idAttr(u.id)}"`, value: v || '' }, extra || {}))}</div>`;
  return `<div class="ublk ub-svc rpu" data-rpunit="${idAttr(u.id)}"><div class="ublk-t">${ic('ac')}${esc(unitTitle(u))}${u.room ? ' · ' + esc(u.room) : ''}</div>
    <div class="row2">${fi('lastService', t('lastService'), ls)}<div class="fld"${showDueTab() ? '' : ' hidden'}><label>${t('interval')}</label><select class="inp" data-rpu="interval" data-uid="${idAttr(u.id)}">${[0, 3, 6, 12, 24].map(m => `<option value="${m}" ${num(x.interval) === m ? 'selected' : ''}>${m ? t('everyN', { n: m }) : t('noInterval')}</option>`).join('')}</select></div></div>
    ${next ? `<div class="tip">${ic('wrench')}<span>${t('nextService')}: <b>${esc(fmtDate(next))}</b></span></div>` : ''}
    <div class="row2 rpu-dates">${fi('installDate', t('installDate'), inst)}${blockOn('warranty') ? fi('warrantyUntil', t('warrantyUntil'), x.warrantyUntil, inst ? { min: inst } : {}) : ''}</div>${warrantyErr(inst, x.warrantyUntil)}</div>`;
}
async function saveReport() {
  if (!RF || RF._saving) return;   // 0.6.21 audit 3: a double tap saves once
  if (photosBusy(RF)) { toast(t('photoLoading')); return; }
  const j = Repo.get('jobs', RF.id); if (!j) return;
  if (blockOn('warranty') && (RF.unitIds || []).some(id => { const u = Repo.get('units', id), x = rpUF(u); return warrantyBeforeInstall(x.installDate || RF.doneAt, x.warrantyUntil); })) {
    renderScreen(); toast(t('warrantyBeforeInstall')); return;
  }
  const row = JSON.parse(JSON.stringify(j)), ids = [...new Set(RF.unitIds.map(unitKey))];
  row.address = jobLocation(j); row.done = true; row.doneAt = dayStr(RF.doneAt) || today();   // always a local YYYY-MM-DD (never an ISO timestamp)
  if (row.date > row.doneAt) row.date = row.doneAt;   // finished earlier than scheduled → visit moves to the real day, start time kept
  row.report = { unitIds: ids, ...(RF.cond ? { cond: RF.cond } : {}), ...(RF.checks.length ? { checks: [...RF.checks] } : {}), condNote: RF.condNote.trim(), work: RF.work.trim() };
  // 0.6.21 audit 2: a unit taken out of a finished report while editing it also leaves the job's equipment list
  const out = RF._edit ? (RF._pre || []).filter(x => !ids.includes(x)) : [];
  row.unitIds = [...new Set([...(row.unitIds || []).map(unitKey).filter(x => !out.includes(x)), ...ids])];
  row.materials = cleanMats(RF.materials).map(m => Object.assign({}, m, { name: (m.name || '').trim(), qty: String(m.qty || '').trim() }));
  row.photos = RF.photos;
  // 0.6.21 audit 3: the job, the report, every equipment change and the photo deletes are prepared first and written as ONE IndexedDB
  // transaction (Repo.commit). Any error (a failed write, no room, the transaction aborted) changes nothing: the screen data stays as
  // it was, the old photos stay, the new ones are kept for the retry, the form stays open and «Не удалось сохранить» is shown.
  const rf = RF, btns = ['#rpSave', '#rpSave2'].map(q => $(q)).filter(Boolean);
  rf._saving = true; btns.forEach(b => { b.disabled = true; });
  try { const ch = formPhotoChanges(rf, allPh(row.photos), 'jobs', row.id);   // 0.6.25 audit 1: a photo added and removed again is deleted, never kept
    await Repo.commit({ save: { jobs: [row], units: reportUnits(j, row, rf.uf) }, delPhotos: ch.del, keepPhotos: ch.keep }); }
  catch (x) {   // 0.6.22 audit 1: unlocked again; the new photos stay for the retry (or go, if the form was closed by code meanwhile)
    rf._saving = false; if (rf._closed) dropFormPhotos(rf); else if (RF === rf) ['#rpSave', '#rpSave2'].forEach(q => { const b = $(q); if (b) b.disabled = photosBusy(rf); });
    return;
  }
  if (!isDone(j)) usage('complete');
  rf._added = []; rf._removed = []; rf._saving = false;   // the new photos belong to the saved job now (cleared BEFORE the form closes)
  syncReminders();   // only after the commit (0.6.20 audit 3: a finished job loses its reminder at once)
  if (RF === rf) popScreen(); toast(t('jobFinished'));
}
const unitKey = x => { const u = Repo.get('units', x); return u ? u.id : idOf(x); };   // 0.6.21 audit 4: data-* text "7" -> the stored id (7)
/* 0.6.21 audit 1 + 2: equipment rows after the completion form is saved (first time or an edit), computed BEFORE anything is written.
   Every unit of the old OR the new report is recomputed against the jobs as they will be (the old version of this job replaced by the
   new one): a unit taken out (or whose date moved) first loses what the old version gave it (unitAfterJobGone: the next finished job,
   else the date before), then the new version is applied (unitTakeJob: the newest finished work wins, a date typed by the user stays).
   lastCond / lastWork / lastJobId = the newest finished report of the unit. Install date: unchanged rule (0.6.19, Denis). -> changed rows */
function reportUnits(prev, j, uf) {
  const live = x => x && isLive(x) && isDone(x), was = live(prev) ? [...new Set(doneUnits(prev).map(unitKey))] : [], now = [...new Set(doneUnits(j).map(unitKey))];
  const hist = uid => jobs().map(x => x.id === j.id ? j : x).filter(x => isDone(x) && ((x.report && x.report.unitIds) || []).map(unitKey).includes(uid)).sort((a, b) => (b.doneAt || b.date).localeCompare(a.doneAt || a.date));
  const rows = [];
  for (const uid of [...new Set([...was, ...now])]) {
    const u = Repo.get('units', uid); if (!u) continue;
    let nu = Object.assign({}, u);
    if (was.includes(uid)) nu = unitAfterJobGone(nu, prev) || nu;
    if (now.includes(uid)) {
      // 0.6.22 audit 2: the date still comes from THIS job and the date before it is unknown (older data: no lsBase) -> it follows the
      // edited completion date (also backwards). Any other finished job, a typed date or a known earlier date is handled as before.
      const own = hasId(nu.lsJob) && nu.lsJob === j.id && !('lsBase' in nu) && !!prev && !!nu.lastService && nu.lastService === doneDay(prev);
      if (own) nu.lastService = '';
      nu = unitTakeJob(nu, j);
      if (own) delete nu.lsBase;
      const last = hist(uid)[0]; if (last) { nu.lastCond = (last.report || {}).cond || ''; nu.lastWork = (last.report || {}).work || ''; nu.lastJobId = last.id; }
      const x = uf && uf[idAttr(uid)];   // values entered in «Работа выполнена»
      if (x) {
        if (x._ls && x.lastService) { nu.lastService = x.lastService; nu.lsJob = ''; nu.lsBase = x.lastService; }   // typed by the user: kept
        if (x.installDate) nu.installDate = x.installDate;
        if (x.warrantyUntil) nu.warrantyUntil = x.warrantyUntil;
        if (x.interval != null) nu.interval = num(x.interval);
      }
      if (!nu.installDate) nu.installDate = (x && x.installDate) || j.doneAt;   // as in 0.6.19: completion fills an empty install date for any job type (Denis: «Верни как раньше»)
      if (!nu.lastService) { nu.lastService = j.doneAt; nu.lsJob = j.id; }
    }
    if (JSON.stringify(nu) !== JSON.stringify(u)) rows.push(nu);
  }
  return rows;
}
// equipment entry keeps the latest service (kept for callers / tests; saveReport writes the same rows together with the job)
async function applyReportToUnits(j, uf, prev) {
  const rows = reportUnits(prev || null, j, uf); if (rows.length) await Repo.commit({ save: { units: rows } });
}
function unitHistory(uid) { return jobs().filter(j => isDone(j) && ((j.report && j.report.unitIds) || []).includes(uid)).sort((a, b) => (b.doneAt || b.date).localeCompare(a.doneAt || a.date)); }
async function reopenJob(j) {
  if (!await confirmBox(t('reopenJobQ'), t('reopenJobText'), t('reopenJob'))) return;
  // 0.6.20 audit 3 + 4: the job and its equipment dates change in ONE transaction; reminders are recomputed (it may get one again)
  const cur = Repo.get('jobs', j.id); if (!cur) return;
  const row = JSON.parse(JSON.stringify(cur)); row.done = false;   // report is kept, re-finishing pre-fills it
  try { await Repo.commit({ save: { jobs: [row], units: unitsAfterJobGone(cur) } }); } catch (x) { return; }
  syncReminders(); renderScreen(); toast(t('saved'));
}
function cancelJob(j) {
  modal(`<h3>${t('cancelJobQ')}</h3><p class="mtext">${t('cancelJobText')}</p><div class="fld"><label>${t('cancelReason')}</label><textarea class="inp" id="mReason" rows="2" placeholder="${t('cancelReasonPh')}"></textarea></div>
    <div class="acts"><button class="btn" id="mNo">${t('back')}</button><button class="btn canb" id="mOk">${t('cancelJob')}</button></div>`);
  $('#mNo').onclick = closeModal;
  $('#mOk').onclick = async () => { const why = $('#mReason').value.trim(); closeModal(); const cur = Repo.get('jobs', j.id); if (!cur) return; const row = JSON.parse(JSON.stringify(cur)); row.photos = row.photos || { before: [], after: [] }; row.materials = row.materials || []; Object.assign(row, { cancelled: true, cancelledAt: today(), cancelReason: why });
    try { await Repo.commit({ save: { jobs: [row], units: unitsAfterJobGone(cur) } }); } catch (x) { return; }   // 0.6.20 audit 4: job + equipment in one transaction
    syncReminders(); renderScreen(); toast(t('jobCancelled')); };
}
async function unitsAfterCancel(j) {   // kept for callers / tests: same rule as cancel / delete / reopen (0.6.20 audit 4)
  for (const nu of unitsAfterJobGone(j)) await Repo.save('units', nu);
}
async function uncancelJob(j) {
  await patchJob(j.id, r => { r.cancelled = false; delete r.cancelledAt; delete r.cancelReason; }); await afterJobSaved(Repo.get('jobs', j.id)); renderScreen(); toast(t('saved'));
}
function repeatJob(j) {
  openJobForm({ repeatVisit: true, address: j.address, clientId: j.clientId, addressId: j.addressId, type: j.type, customType: j.customType, unitIds: j.unitIds, date: addDays(today(), 1), price: FEAT.money ? j.price : 0 });
  F.duration = num(j.duration) || 60; renderScreen();   // materials / photos are added on the job card after saving
}
async function deleteJob(j) {
  if (!await confirmBox(t('deleteJobQ'), t('cantUndo'), t('delete'), true)) return;
  // 0.6.20 audit 1: job tombstone, its photos, the equipment dates it set and its finance links — ONE IndexedDB transaction.
  // On any error nothing is deleted (records and photos stay), the screen stays and «Не удалось сохранить» is shown.
  const cur = Repo.get('jobs', j.id) || j;
  const ch = { remove: { jobs: [cur.id] }, save: { units: unitsAfterJobGone(cur), tx: unlinkTxRows([cur.id]) } };
  ch.delPhotos = freePhotos(allPh(cur.photos), ch);   // 0.6.26 audit: a photo another live record still uses stays
  try { await Repo.commit(ch); } catch (x) { return; }
  popScreen(); toast(t('deleted')); syncReminders();
}

/* ---------- quote / receipt (text or PDF) ---------- */
function quoteMenu(j) {
  const c = clientById(j.clientId);
  const kind = FEAT.statuses ? (j.status === 'done' ? 'receipt' : 'quote') : (j.date <= today() ? 'receipt' : 'quote');
  menu(t('quoteReceipt'), [
    { icon: 'wa', color: '#16A34A', label: t(kind) + ' — ' + t('asText'), sub: c && c.phone ? 'WhatsApp / SMS' : '', fn: () => sendMenu(c && c.phone, quoteText(j, kind), t(kind)) },
    { icon: 'doc', color: '#DC2626', label: t(kind) + ' — PDF', sub: t('pdfShare'), fn: () => quotePdf(j, kind) },
    { icon: 'doc', label: t(kind === 'quote' ? 'receipt' : 'quote') + ' — PDF', fn: () => quotePdf(j, kind === 'quote' ? 'receipt' : 'quote') }
  ]);
}
function summaryText(j) {   // shareable job summary without any money
  const c = clientById(j.clientId) || {}, a = jobAddr(j), end = fromMin(toMin(j.start) + num(j.duration || 60));
  const out = [`*${bizName()}*${S().phone ? ' · ' + S().phone : ''}`, `${t('jobSummary')} · ${cap(fmtDate(j.date, { weekday: 'long', day: 'numeric', month: 'long' }))}, ${j.start}–${end}`, '', `${t('client')}: ${clientName(c)}${c.phone ? ' · ' + c.phone : ''}`];
  if (a && blockOn('addresses')) out.push(`${t('address')}: ${a}`);
  out.push(`${t('jobType')}: ${jtn(j)}`);
  const us = (j.unitIds || []).map(id => Repo.get('units', id)).filter(Boolean); if (us.length && blockOn('units')) out.push(`${t('equipment')}: ${us.map(u => unitTitle(u) + (u.room ? ' (' + u.room + ')' : '')).join(', ')}`);
  if (cleanMats(j.materials).length && blockOn('materials')) { out.push('', `${t('materials')}:`); cleanMats(j.materials).forEach(m => out.push(`– ${m.name}${matQty(m) ? ' — ' + matQty(m) : ''}`)); }
  if (isDone(j) && j.report) { const r = j.report; out.push('', `✅ ${t('doneOn', { d: fmtDate(j.doneAt || j.date) })}`); if (r.work && blockOn('workDone')) out.push(`${t('workDone')}: ${r.work}`); if (r.condNote && blockOn('remarks')) out.push(`${t('condNotes')}: ${r.condNote}`); }
  if (j.notes && blockOn('notes')) out.push('', `${t('notes')}: ${j.notes}`);
  return out.join('\n');
}
function quoteLines(j) {
  if (!FEAT.services) { const sv = (j.services || []).map(x => x.name).join(', '); return [{ n: jtn(j) + (sv ? ' — ' + sv : ''), v: num(j.price) }]; }
  return [...(j.services || []).map(x => ({ n: x.name + ((x.qty || 1) > 1 ? ' × ' + x.qty : ''), v: num(x.price) * num(x.qty || 1) })),
    ...cleanMats(j.materials).map(m => ({ n: `${m.name} — ${m.qty} ${m.unit || ''} × ${money(m.price)}`, v: num(m.price) * num(m.qty) }))];
}
const docNo = j => String(j.date || '').replace(/-/g, '').slice(2) + '-' + String(j.id).slice(0, 4).toUpperCase();   // 0.6.20 audit 5: numeric ids
function quoteText(j, kind) {
  const c = clientById(j.clientId) || {}, L = quoteLines(j), sum = L.reduce((a, l) => a + l.v, 0);
  const out = [`*${bizName()}*${S().phone ? ' · ' + S().phone : ''}`, `${t(kind)} № ${docNo(j)} · ${fmtDate(j.date)}`, '', `${t('client')}: ${clientName(c)}`];
  const a = jobAddr(j); if (a) out.push(`${t('address')}: ${a}`);
  out.push(`${t('jobType')}: ${jtn(j)}`, '');
  L.forEach(l => out.push(`• ${l.n} — ${money(l.v)}`));
  if (cleanMats(j.materials).length) { out.push('', `${t('materials')}:`); cleanMats(j.materials).forEach(m => out.push(`– ${m.name}${matQty(m) ? ' — ' + matQty(m) : ''}`)); }
  if (Math.abs(sum - num(j.price)) > 0.01 && L.length) out.push(`${num(j.price) < sum ? t('discount') : t('adjustment')}: ${money(num(j.price) - sum)}`);
  out.push('', `*${t('total')}: ${money(j.price)}*`);
  if (kind === 'receipt' && FEAT.payments) { if (paidOf(j)) out.push(`✅ ${t('paid')}: ${money(paidOf(j))}` + ((j.payments || []).length ? ` (${[...new Set(j.payments.map(p => mt(p.method)))].join(', ')})` : '')); if (dueOf(j) || (!paidOf(j) && num(j.price))) out.push(`⏳ ${t('toPay')}: ${money(Math.max(0, num(j.price) - paidOf(j)))}`); }
  out.push('', t('notTaxInvoice'));
  return out.join('\n');
}
function makePdf(pages, title) {   // pages = [{ jpeg: Uint8Array, w, h }] -> A4 portrait, image fitted
  const enc = new TextEncoder(), parts = [], offs = []; let len = 0;
  const push = d => { const b = typeof d === 'string' ? enc.encode(d) : d; parts.push(b); len += b.length; };
  const obj = (id, body) => { offs[id] = len; push(`${id} 0 obj\n`); (Array.isArray(body) ? body : [body]).forEach(push); push('\nendobj\n'); };
  push('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n');
  const n = pages.length, N = 3 + n * 3;
  obj(1, '<</Type/Catalog/Pages 2 0 R>>');
  obj(2, `<</Type/Pages/Kids[${pages.map((_, i) => `${4 + i * 3} 0 R`).join(' ')}]/Count ${n}>>`);
  obj(3, `<</Producer(AirJob)/Title(${String(title || 'AirJob').replace(/[^\x20-\x7e]/g, '').replace(/[()\\]/g, '')})>>`);
  pages.forEach((pg, i) => {
    const PW = 595.28, PH = 841.89, sc = Math.min(PW / pg.w, PH / pg.h), dw = pg.w * sc, dh = pg.h * sc, x = (PW - dw) / 2, y = PH - dh;
    const pid = 4 + i * 3, cid = pid + 1, iid = pid + 2;
    obj(pid, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${PW} ${PH}]/Resources<</XObject<</Im0 ${iid} 0 R>>>>/Contents ${cid} 0 R>>`);
    const cs = `q ${dw.toFixed(2)} 0 0 ${dh.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im0 Do Q`;
    obj(cid, `<</Length ${cs.length}>>\nstream\n${cs}\nendstream`);
    obj(iid, [`<</Type/XObject/Subtype/Image/Width ${pg.w}/Height ${pg.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${pg.jpeg.length}>>\nstream\n`, pg.jpeg, '\nendstream']);
  });
  const xref = len;
  let x = `xref\n0 ${N + 1}\n0000000000 65535 f \n`; for (let i = 1; i <= N; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
  push(x + `trailer\n<</Size ${N + 1}/Root 1 0 R/Info 3 0 R>>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
async function quoteCanvas(j, kind) {
  const W = 1240, H = 1754, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), rtl = lang === 'he', M = 90, X0 = rtl ? W - M : M, X1 = rtl ? M : W - M;
  window.__pdfMeta = { lang, rtl, kind, title: t(kind), date: t('date'), client: t('client'), total: t('total') };
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.direction = rtl ? 'rtl' : 'ltr';
  const F0 = 'Roboto, "Noto Sans Hebrew", Arial, sans-serif';
  const text = (s, x, y, size, opt = {}) => { g.font = `${opt.bold ? '700' : '400'} ${size}px ${F0}`; g.fillStyle = opt.color || '#0F172A'; g.textAlign = opt.end ? (rtl ? 'left' : 'right') : (rtl ? 'right' : 'left'); g.fillText(String(s), x, y, opt.max || W - 2 * M); };
  const grd = g.createLinearGradient(0, 0, W, 0); grd.addColorStop(0, '#0B4F8A'); grd.addColorStop(1, '#0891B2');
  g.fillStyle = grd; g.fillRect(0, 0, W, 230);
  text(bizName(), X0, 110, 58, { bold: true, color: '#fff' });
  text([S().ownerName, S().phone].filter(Boolean).join(' · ') || 'AirJob', X0, 170, 30, { color: '#E0F2FE' });
  text(t(kind).toUpperCase(), X1, 110, 44, { bold: true, color: '#fff', end: true });
  text('№ ' + docNo(j), X1, 170, 30, { color: '#E0F2FE', end: true });
  const cl = clientById(j.clientId) || {}; let y = 320;
  text(t('date') + ': ' + fmtDate(j.date), X0, y, 30); y += 50;
  text(t('client') + ': ' + clientName(cl) + (cl.phone ? ' · ' + cl.phone : ''), X0, y, 30); y += 50;
  const a = jobAddr(j); if (a) { text(t('address') + ': ' + a, X0, y, 30); y += 50; }
  text(t('jobType') + ': ' + jtn(j), X0, y, 30); y += 70;
  g.fillStyle = '#F1F5F9'; g.fillRect(M - 20, y - 46, W - 2 * M + 40, 66); text(t('description'), X0, y, 28, { bold: true, color: '#475569' }); text(t('amount'), X1, y, 28, { bold: true, color: '#475569', end: true }); y += 76;
  const L = quoteLines(j);
  for (const l of L) { text(l.n, X0, y, 30, { max: W - 2 * M - 260 }); text(money(l.v), X1, y, 30, { end: true }); g.fillStyle = '#E2E8F0'; g.fillRect(M, y + 22, W - 2 * M, 2); y += 64; if (y > H - 400) break; }
  const sum = L.reduce((x, l) => x + l.v, 0);
  if (Math.abs(sum - num(j.price)) > 0.01 && L.length) { text(num(j.price) < sum ? t('discount') : t('adjustment'), X0, y, 30, { color: '#475569' }); text(money(num(j.price) - sum), X1, y, 30, { end: true, color: '#475569' }); y += 64; }
  y += 20; g.fillStyle = '#0B4F8A'; g.fillRect(M - 20, y - 56, W - 2 * M + 40, 90);
  text(t('total'), X0, y + 6, 40, { bold: true, color: '#fff' }); text(money(j.price), X1, y + 6, 44, { bold: true, color: '#fff', end: true }); y += 110;
  if (cleanMats(j.materials).length && y < H - 420) { y += 6; text(t('materials') + ':', X0, y, 28, { bold: true, color: '#475569' }); y += 46; for (const m of cleanMats(j.materials)) { text('– ' + m.name + (matQty(m) ? ' — ' + matQty(m) : ''), X0, y, 26, { color: '#334155' }); y += 40; if (y > H - 300) break; } y += 20; }
  if (kind === 'receipt' && FEAT.payments) { if (paidOf(j)) { text('✓ ' + t('paid') + ': ' + money(paidOf(j)), X0, y, 32, { bold: true, color: '#059669' }); y += 50; } const rem = Math.max(0, num(j.price) - paidOf(j)); if (rem > 0.005) text(t('toPay') + ': ' + money(rem), X0, y, 32, { bold: true, color: '#D97706' }); }
  if (kind === 'quote') text(t('quoteValid'), X0, y, 26, { color: '#64748B' });
  text(t('notTaxInvoice'), X0, H - 120, 24, { color: '#94A3B8' });
  text('AirJob · Denis Air Tech', X1, H - 70, 22, { color: '#CBD5E1', end: true });
  return c;
}
async function quotePdf(j, kind) {
  const L = await pickPdfLang(); if (!L) return;
  toast(t('pdfMaking'));
  const pdf = await withLangAsync(L, async () => {
    const c = await quoteCanvas(j, kind), jpeg = new Uint8Array(await (await toBlob(c, 0.9)).arrayBuffer());
    return makePdf([{ jpeg, w: c.width, h: c.height }], t(kind));
  });
  const name = await withLangAsync(L, () => `${kind === 'quote' ? 'Quote' : 'Receipt'}_${docNo(j)}.pdf`);
  const text = await withLangAsync(L, () => `${bizName()} — ${t(kind)} № ${docNo(j)}`);
  if (NATIVE && NATIVE.share) { NATIVE.share(JSON.stringify({ text, files: [{ data: await blobToB64(pdf), mime: 'application/pdf', name }] })); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(pdf); a.download = name; a.click();
}

/* ---------- clients ---------- */
const CLIENT_SORTS = ['name', 'jobs', 'last', 'acs', 'due'];
function clientSortMode() {
  const raw = (S() && S().clientSort) || LS.get('clientSort') || 'name';
  return CLIENT_SORTS.includes(raw) ? raw : 'name';
}
async function setClientSort(k) {
  const v = CLIENT_SORTS.includes(k) ? k : 'name';
  LS.set('clientSort', v);
  if (S()) { S().clientSort = v; await Repo.saveSettings(S()); }
}
function clientDueNext(c) {
  let soon = null;
  for (const u of clientUnits(c.id)) {
    const d = unitDue(u);
    if (d && d.next && (!soon || d.next < soon)) soon = d.next;
  }
  return soon;
}
function sortClientList(list) {
  const mode = clientSortMode();
  const loc = LOCALE[lang];
  const byName = (a, b) => clientName(a).localeCompare(clientName(b), loc);
  const arr = list.slice();
  if (mode === 'jobs') return arr.sort((a, b) => (clientStats(b.id).n - clientStats(a.id).n) || byName(a, b));
  if (mode === 'last') return arr.sort((a, b) => {
    const la = clientStats(a.id).last || '', lb = clientStats(b.id).last || '';
    if (!la && !lb) return byName(a, b);
    if (!la) return 1;
    if (!lb) return -1;
    return lb.localeCompare(la) || byName(a, b);
  });
  if (mode === 'acs') return arr.sort((a, b) => (clientUnits(b.id).length - clientUnits(a.id).length) || byName(a, b));
  if (mode === 'due') return arr.sort((a, b) => {
    const da = clientDueNext(a), db = clientDueNext(b);
    if (!da && !db) return byName(a, b);
    if (!da) return 1;
    if (!db) return -1;
    return da.localeCompare(db) || byName(a, b);
  });
  return arr.sort(byName);
}
function visibleClients() { return sortClientList(clients().filter(c => matchClient(c, ui.clientQ))); }
function openClientSort() {
  const cur = clientSortMode();
  const opts = [
    { k: 'name', icon: 'users', label: t('sortName') },
    { k: 'jobs', icon: 'wrench', label: t('sortJobs') },
    { k: 'last', icon: 'clock', label: t('sortLast') },
    { k: 'acs', icon: 'ac', label: t('sortAcs') },
    { k: 'due', icon: 'cal', label: t('sortDue') }
  ];
  modal(`<h3>${esc(t('sortClients'))}</h3><div class="mlist" id="cSortList">${opts.map(o => `<button class="mitem" data-csort="${o.k}">${`<span class="mi-ic">${ic(o.icon)}</span>`}<span class="mi-t">${esc(o.label)}</span>${o.k === cur ? ic('check', 'mi-ck') : ''}</button>`).join('')}</div>`);
  $$('[data-csort]').forEach(b => b.onclick = async () => { closeModal(); await setClientSort(b.dataset.csort); if (tab === 'clients') render(); });
}
function clientStats(id) {
  const js = clientJobs(id), live = js.filter(isLive), past = live.filter(j => visitDay(j) <= today()).sort((a, b) => visitDay(b).localeCompare(visitDay(a)));
  const total = live.reduce((a, j) => a + num(j.price), 0);
  // «Следующий выезд» / «העבודה הבאה»: only not-yet-finished jobs (a completed one must never appear here, even if its scheduled date is still in the future)
  const up = js.filter(j => isOpen(j) && j.date >= today() && !(j.date === today() && toMin(j.start) + num(j.duration) < new Date().getHours() * 60 + new Date().getMinutes())).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))[0];
  return { n: live.length, done: past.length, total, paid: total, unpaid: 0, last: past[0] ? visitDay(past[0]) : null, next: up || null };
}
function clientsBody() {
  const all = clients(), list = visibleClients();
  if (!all.length) return `<div class="empty">${ic('users')}<b>${t('noClients')}</b><p>${t('noClientsHint')}</p></div>`;
  return `<div class="search">${ic('search')}<input id="cq" placeholder="${t('searchClients')}" value="${esc(ui.clientQ)}" autocomplete="off"></div>
    <div class="sum"><span>${t('clientsN', { n: list.length })}</span><button type="button" class="sortchip" id="cSort" aria-haspopup="dialog" aria-label="${esc(t('sortClients'))}">${ic('sort')}<span>${esc(t({ name: 'sortName', jobs: 'sortJobs', last: 'sortLast', acs: 'sortAcs', due: 'sortDue' }[clientSortMode()]))}</span></button></div><div id="cList">${clientRows(list)}</div>`;
}
function clientRows(list) {
  if (!list.length) return `<div class="empty sm">${t('noMatch')}</div>`;
  return list.map(c => { const s = clientStats(c.id), nu = blockOn('units') ? clientUnits(c.id).length : 0, a0 = blockOn('addresses') ? fmtAddr((c.addresses || [])[0]) : '', nm = clientName(c);
    return `<button class="row" data-client="${idAttr(c.id)}">${avatar(nm)}<div class="li-m"><b>${esc(nm)}</b>
      <small>${esc([c.phone, a0].filter(Boolean).join(' · '))}</small>
      <span class="mini">${nu ? `<i>${ic('ac')}${nu}</i>` : ''}${s.n ? `<i>${ic('wrench')}${s.n}</i>` : ''}${s.last ? `<i>${ic('clock')}${esc(fmtDate(s.last, { day: 'numeric', month: 'short' }))}</i>` : ''}${(blockOn('tags') ? c.tags || [] : []).slice(0, 2).map(x => `<i class="tg">${esc(x)}</i>`).join('')}</span></div>
      ${FEAT.money && s.total ? `<b class="amt">${money(s.total)}</b>` : ''}</button>`; }).join('');
}
function bindClients() {
  const q = $('#cq'); if (q) q.oninput = () => { ui.clientQ = q.value; const l = visibleClients(); $('#cList').innerHTML = clientRows(l); $('.sum span').textContent = t('clientsN', { n: l.length }); bindRows(); };
  const s = $('#cSort'); if (s) s.onclick = () => openClientSort();
  const bindRows = () => $$('[data-client]').forEach(b => b.onclick = () => openClient(idOf(b.dataset.client))); bindRows();
}
function openClient(id) { pushScreen({ type: 'client', id }); }
SCREENS.client = (el, s) => {
  const c = clientById(s.id); if (!c) { popScreen(); return; }
  const st0 = clientStats(c.id), js = clientJobs(c.id).filter(j => isDone(j) && !isCancelled(j)).sort((a, b) => visitDay(b).localeCompare(visitDay(a)) || String(b.start || '').localeCompare(String(a.start || ''))),   // 0.5.0: history = completed visits only (by completion day)
    us = clientUnits(c.id), nm = clientName(c);
  const lastDone = js.filter(j => j.report).sort((a, b) => visitDay(b).localeCompare(visitDay(a)))[0] || null;   // «Последний визит» tile → its report window
  el.innerHTML = `${scrHead(t('clientCard'), `<button class="hbtn" id="ccEdit">${ic('edit')}</button><button class="hbtn" id="ccMore">${ic('more')}</button>`)}
  <div class="form" id="scrBody">
    <div class="chero">${avatar(nm, true)}<h2>${esc(nm)}</h2>${c.phone ? `<div class="mu" dir="ltr">${esc(c.phone)}</div>` : ''}
      ${blockOn('tags') && (c.tags || []).length ? `<div class="chips center">${c.tags.map(x => `<span class="ch tag">${ic('tag')}${esc(x)}</span>`).join('')}</div>` : ''}
      ${c.phone ? `<div class="acts3"><button class="abtn" id="ccCall">${ic('phone')}<span>${t('call')}</span></button><button class="abtn wa" id="ccWa">${ic('wa')}<span>WhatsApp</span></button><button class="abtn" id="ccSms">${ic('sms')}<span>SMS</span></button></div>` : ''}
    </div>
    <div class="kpis${FEAT.money ? '' : ' k2'}" id="ccKpis"><div><b>${js.length}</b><small>${t('jobs')}</small></div>${FEAT.money ? `<div><b>${money(st0.total)}</b><small>${t('revenue')}</small></div>` : ''}<${lastDone ? `button type="button" class="kpi-last tap" id="ccLast" data-hist="${idAttr(lastDone.id)}"` : 'div class="kpi-last" id="ccLast"'}><b>${lastDone ? esc(fmtLongDate(lastDone.doneAt || lastDone.date)) : '—'}</b><small>${t('lastVisit')}</small></${lastDone ? 'button' : 'div'}></div>
    ${FEAT.payments && st0.unpaid ? `<div class="tip warn">${ic('coin')}<span>${t('unpaidN', { sum: money(st0.unpaid) })}</span></div>` : ''}
    ${st0.next ? `<button class="card nextj tap" id="ccNext" data-job="${idAttr(st0.next.id)}"><span class="li-m"><small>${t('nextVisit')}</small><b>${esc(cap(fmtDay(st0.next.date)))} · ${esc(st0.next.start)} · ${esc(jtn(st0.next))}</b></span>${ic('fwd', 'flip')}</button>` : ''}
    <button class="btn pri full big" id="ccNew">${ic('plus')}${t('newJob')}</button>
    ${blockOn('addresses') ? `<div class="card sc sc-addr">${scHead('addr', t('addresses'), `<button class="link" id="ccAddA">${ic('plus')}${t('add')}</button>`)}
      ${(c.addresses || []).map(a => { const fa = fmtAddr(a); return `<div class="addr"><div class="crow">${ic('pin', 'mu')}<div class="li-m"><b>${esc(a.label || t('address'))}</b><small>${esc([fa, a.notes].filter(Boolean).join(' · ') || '—')}</small></div><button class="ib" data-ea="${esc(idAttr(a.id))}">${ic('edit')}</button></div>
        ${fa ? `<div class="acts2 sm"><button class="abtn waze" data-waze="${esc(fmtAddr(a, true))}">${ic('nav')}<span>Waze</span></button><button class="abtn" data-maps="${esc(fmtAddr(a, true))}">${ic('map')}<span>Google Maps</span></button></div>` : ''}</div>`; }).join('') || `<div class="hint">${t('noAddresses')}</div>`}
    </div>` : ''}
    ${blockOn('units') ? `<div class="card sc sc-units">${scHead('units', t('equipment'), `<button class="link" id="ccAddU">${ic('plus')}${t('add')}</button>`)}
      ${us.length ? us.map(u => unitRow(u, c)).join('') : `<div class="hint">${t('noUnits')}</div>`}</div>` : ''}
    ${blockOn('notes') && c.notes ? `<div class="card sc sc-notes">${scHead('notes', t('notes'))}<div class="pre">${esc(c.notes)}</div></div>` : ''}
    ${blockOn('history') ? `<div class="card sc sc-hist">${scHead('hist', t('jobHistory'), `<span class="mu">${js.length}</span>`)}
      ${js.length ? js.map((j, i) => `<button class="hrow ${jstCls(j)}${i % 2 ? ' alt' : ''}" style="--hc:${jtColor(j)}" data-job="${idAttr(j.id)}"><span class="hdot"></span><div class="li-m"><b>${esc(fmtDate(visitDay(j)))} · ${esc(jtn(j))}${doneIc(j)}</b><small>${esc(j.start + (blockOn('materials') && cleanMats(j.materials).length ? ' · ' + cleanMats(j.materials).map(m => m.name).filter(Boolean).join(', ') : ''))}</small>${histRep(j)}</div>
        ${FEAT.money ? `<div class="hend"><b>${money(j.price)}</b></div>` : ''}</button>`).join('') : `<div class="hint">${t('noJobsYet')}</div>`}</div>` : ''}
  </div>`;
  bindBack();
  $('#ccEdit').onclick = () => openClientForm(c.id);
  $('#ccMore').onclick = () => menu('', [{ icon: 'edit', label: t('edit'), fn: () => openClientForm(c.id) }, { icon: 'share', label: t('shareContact'), fn: () => shareText(`${nm}\n${c.phone || ''}\n${(blockOn('addresses') ? c.addresses || [] : []).map(a => fmtAddr(a)).filter(Boolean).join('\n')}`) }, { icon: 'trash', label: t('delete'), cls: 'dan', fn: () => deleteClient(c) }]);
  if (c.phone) { $('#ccCall').onclick = () => call(c.phone); $('#ccWa').onclick = () => whatsapp(c.phone); $('#ccSms').onclick = () => sms(c.phone); }
  $('#ccNew').onclick = () => openJobForm({ clientId: c.id });
  if ($('#ccAddA')) $('#ccAddA').onclick = () => addressDialog(c, null, () => renderScreen());
  $$('[data-ea]').forEach((b,i) => b.onclick = () => addressDialog(c, idOf(b.dataset.ea), () => renderScreen(), i));
  $$('[data-waze]').forEach(b => b.onclick = () => waze(b.dataset.waze)); $$('[data-maps]').forEach(b => b.onclick = () => gmaps(b.dataset.maps));
  if ($('#ccAddU')) $('#ccAddU').onclick = () => openUnitForm({ clientId: c.id, addressId: (c.addresses || [])[0] && c.addresses[0].id });
  $$('[data-unitopen]').forEach(b => b.onclick = () => openUnitForm(Repo.get('units', idOf(b.dataset.unitopen))));
  $$('[data-unitwa]').forEach(b => b.onclick = e => { e.stopPropagation(); const u = Repo.get('units', idOf(b.dataset.unitwa)); openDueMsg(u); });
  if ($('#ccLast[data-hist]')) $('#ccLast').onclick = () => openHist(idOf($('#ccLast').dataset.hist));
  $$('[data-job]').forEach(b => b.onclick = () => { const j = Repo.get('jobs', idOf(b.dataset.job)); if (j && isDone(j) && j.report) openHist(j.id); else openJob(idOf(b.dataset.job)); });   // done jobs → report window
};
function histRep(j) {   // service report summary in history lists
  if (!isDone(j) || !j.report) return '';
  const r = j.report, us = (r.unitIds || []).map(id => Repo.get('units', id)).filter(Boolean);
  return `<span class="mini">${(blockOn('units') ? us : []).map(u => `<i>${ic('ac')}${esc([u.brand, u.room].filter(Boolean).join(' · ') || ut(u.type))}</i>`).join('')}</span>${blockOn('workDone') && r.work ? `<small class="rp-w">${esc(r.work)}</small>` : ''}`;
}
// 0.4.4+: a deleted unit is also dropped from the jobs that listed it (equipment + report), so no job points to a missing unit
async function unlinkUnit(uid) {
  for (const j of jobs()) if ((j.unitIds || []).includes(uid) || ((j.report || {}).unitIds || []).includes(uid))
    await patchJob(j.id, r => { r.unitIds = (r.unitIds || []).filter(x => x !== uid); if (r.report && r.report.unitIds) r.report.unitIds = r.report.unitIds.filter(x => x !== uid); });
}
async function deleteClient(c) {
  const n = clientJobs(c.id).length;
  if (!await confirmBox(t('deleteClientQ'), n ? t('deleteClientText', { n }) : t('cantUndo'), t('delete'), true)) return;
  // 0.6.20 audit 1: the client, all their jobs (+ photos, 0.4.4+: no orphan blobs), their equipment and the finance links — ONE transaction
  const js = clientJobs(c.id);
  const ch = { remove: { jobs: js.map(j => j.id), units: clientUnits(c.id).map(u => u.id), clients: [c.id] }, save: { tx: unlinkTxRows(js.map(j => j.id)) } };
  ch.delPhotos = freePhotos(js.flatMap(j => allPh(j.photos)), ch);   // 0.6.26 audit: all jobs of this client are excluded together; other owners keep the photo
  try { await Repo.commit(ch); } catch (x) { return; }
  popScreen(); toast(t('deleted')); syncReminders();
}
let CF = null;
function openClientForm(id, onSaved, prefill) {
  if ((!hasId(id) || !clientById(id)) && !canAddClient()) { openPaywall('limit'); return; }   // only NEW clients beyond the free limit are blocked; existing ones stay editable
  const src = hasId(id) ? clientById(id) : null;
  CF = src ? JSON.parse(JSON.stringify(src)) : { id: uuid(), name: /\d{4,}/.test(prefill || '') ? '' : (prefill || ''), phone: /\d{4,}/.test(prefill || '') ? prefill : '', addresses: [normAddr()], notes: '', tags: [], _new: true };
  CF.tags = Array.isArray(CF.tags) ? CF.tags : [];
  CF.addresses = (CF.addresses && CF.addresses.length ? CF.addresses : [normAddr()]).map(normAddr);
  pushScreen({ type: 'clientForm', onSaved });
}
SCREENS.clientForm = (el, s) => {
  const allTags = [...new Set(clients().flatMap(c => c.tags || []).concat(t('tagSuggest').split(',')))].filter(x => x && !CF.tags.includes(x)).slice(0, 10);
  el.innerHTML = `${scrHead(CF._new ? t('newClient') : t('editClient'), `<button class="hbtn" id="cfSave">${ic('check')}</button>`)}
  <div class="form" id="scrBody">
    ${CF._new && NATIVE && NATIVE.pickContact ? `<button class="btn full" id="cfImp">${ic('contact')}${t('importContact')}</button>` : ''}
    <div class="fld"><label>${t('name')}</label><input class="inp" id="cfName" value="${esc(CF.name)}" autocomplete="off" placeholder="${t('namePh')}"></div>
    <div class="fld"><label>${t('phone')}</label><input class="inp" id="cfPhone" type="tel" dir="ltr" value="${esc(CF.phone)}" placeholder="${t('phonePh')}"></div>
    <div${blockOn('addresses') ? '' : ' hidden'}><div class="sec-t">${t('addresses')}<button class="link" id="cfAddA">${ic('plus')}${t('add')}</button></div>
    ${CF.addresses.map((a, i) => `<div class="abox">
      <div class="row2"><input class="inp sm" data-al="${i}" value="${esc(a.label || '')}" placeholder="${t('addrLabelPh')}"><button class="ib" data-ax="${i}">${ic('trash')}</button></div>
      <input class="inp" data-ac="${i}" value="${esc(a.city || '')}" placeholder="${t('city')}"${blockOn('city') ? '' : ' hidden'}>
      <input class="inp" data-as="${i}" value="${esc(a.street || '')}" placeholder="${t('street')}">
      <div class="row2"><input class="inp sm" data-ah="${i}" value="${esc(a.house || '')}" placeholder="${t('house')}"><input class="inp sm" data-aap="${i}" value="${esc(a.apt || '')}" placeholder="${t('apt')}"></div>
      <input class="inp sm" data-an="${i}" value="${esc(a.notes || '')}" placeholder="${t('addrNotesPh')}">
    </div>`).join('')}</div>
    <div class="fld"${blockOn('tags') ? '' : ' hidden'}><label>${t('tags')}</label><div class="chips">${CF.tags.map((x, i) => `<button class="ch tag on" data-tx="${i}">${esc(x)} ×</button>`).join('')}${allTags.map(x => `<button class="ch tag" data-ta="${esc(x)}">+ ${esc(x)}</button>`).join('')}</div>
      <input class="inp sm" id="cfTag" placeholder="${t('newTagPh')}"></div>
    <div class="fld"${blockOn('notes') ? '' : ' hidden'}><label>${t('notes')}</label><textarea class="inp" id="cfNotes" placeholder="${t('clientNotesPh')}">${esc(CF.notes)}</textarea></div>
    <button class="btn pri full big" id="cfSave2">${ic('check')}${t('save')}</button></div>`;
  bindBack();
  $('#cfName').oninput = e => CF.name = e.target.value; $('#cfPhone').oninput = e => CF.phone = e.target.value; $('#cfNotes').oninput = e => CF.notes = e.target.value;
  $$('[data-al]').forEach(i => i.oninput = () => CF.addresses[+i.dataset.al].label = i.value);
  $$('[data-ac]').forEach(i => i.oninput = () => CF.addresses[+i.dataset.ac].city = i.value);
  $$('[data-as]').forEach(i => i.oninput = () => CF.addresses[+i.dataset.as].street = i.value);
  $$('[data-ah]').forEach(i => i.oninput = () => CF.addresses[+i.dataset.ah].house = i.value);
  $$('[data-aap]').forEach(i => i.oninput = () => CF.addresses[+i.dataset.aap].apt = i.value);
  $$('[data-an]').forEach(i => i.oninput = () => CF.addresses[+i.dataset.an].notes = i.value);
  $$('[data-ax]').forEach(b => b.onclick = () => { CF.addresses.splice(+b.dataset.ax, 1); renderScreen(); });
  $('#cfAddA').onclick = () => { CF.addresses.push(normAddr()); renderScreen(); };
  $$('[data-tx]').forEach(b => b.onclick = () => { CF.tags.splice(+b.dataset.tx, 1); renderScreen(); });
  $$('[data-ta]').forEach(b => b.onclick = () => { CF.tags.push(b.dataset.ta); renderScreen(); });
  $('#cfTag').onchange = e => { const v = e.target.value.trim(); if (v && !CF.tags.includes(v)) CF.tags.push(v); renderScreen(); };
  if ($('#cfImp')) $('#cfImp').onclick = importContact;
  $('#cfSave').onclick = $('#cfSave2').onclick = async () => {
    if (CF._saving) return;
    if (CF._new && !canAddClient()) { openPaywall('limit'); return; }
    const tg = $('#cfTag').value.trim(); if (tg && !CF.tags.includes(tg)) CF.tags.push(tg);
    CF.name = (CF.name || '').trim();
    CF.phone = (CF.phone || '').trim();
    const addresses = (CF.addresses || []).map(a => {
      const v = { id: hasId(a.id) ? a.id : uuid(), label: (a.label || '').trim(), city: (a.city || '').trim(), street: (a.street || '').trim(), house: (a.house || '').trim(), apt: (a.apt || '').trim(), notes: (a.notes || '').trim() };
      v.address = fmtAddr(v, true);
      return v;
    }).filter(a => a.address || a.label || a.notes);
    if (!CF.name && !CF.phone && !addresses.some(a => a.address)) { toast(t('emptyClient')); return; }
    const cf = CF;
    const dup = CF._new && CF.phone && clients().find(c => c.id !== CF.id && c.phone && c.phone.replace(/\D/g, '').slice(-9) === CF.phone.replace(/\D/g, '').slice(-9));
    if (dup && !await confirmBox(t('dupQ'), t('dupText', { name: clientName(dup) }), t('saveAnyway'))) return;
    if (CF !== cf || cf._saving) return;
    const row = Object.assign({}, cf, { addresses }); delete row._new;
    cf._saving = true;
    try {
      const c = await saveClientAddresses(row);
      if (!c) return;
      if (cf._new) usage('client');
      if (CF === cf && stack[stack.length-1] === s) { popScreen(); toast(t('saved')); if (s.onSaved) s.onSaved(c); }
    } catch (e) { toast(t('saveErr')); }
    finally { cf._saving = false; }
  };
};
function addressDialog(c, aid, cb, index) {
  const list0 = c.addresses || [];
  const idx = Number.isInteger(index) ? index : hasId(aid) ? list0.findIndex(x => x.id === aid) : -1;
  const a = normAddr(idx >= 0 ? list0[idx] : { id: uuid() });
  if (!hasId(a.id)) a.id = uuid();
  modal(`<h3>${idx >= 0 ? t('editAddress') : t('newAddress')}</h3>
    <input class="inp sm" id="adL" value="${esc(a.label)}" placeholder="${t('addrLabelPh')}">
    <input class="inp" id="adC" value="${esc(a.city)}" placeholder="${t('city')}"${blockOn('city') ? '' : ' hidden'}>
    <input class="inp" id="adS" value="${esc(a.street)}" placeholder="${t('street')}">
    <div class="row2"><input class="inp sm" id="adH" value="${esc(a.house)}" placeholder="${t('house')}"><input class="inp sm" id="adAp" value="${esc(a.apt)}" placeholder="${t('apt')}"></div>
    <input class="inp sm" id="adN" value="${esc(a.notes || '')}" placeholder="${t('addrNotesPh')}">
    <div class="acts">${idx >= 0 ? `<button class="btn dan" id="adDel">${ic('trash')}</button>` : ''}<button class="btn" id="adNo">${t('cancel')}</button><button class="btn pri" id="adOk">${t('save')}</button></div>`);
  setTimeout(() => { const f = blockOn('city') ? $('#adC') : $('#adS'); if (f) f.focus(); }, 100);
  $('#adNo').onclick = closeModal;
  if ($('#adDel')) $('#adDel').onclick = async () => { const n = Object.assign({}, c, { addresses: list0.filter((_,i) => i !== idx) }); closeModal(); try { if (await saveClientAddresses(n)) cb && cb(); } catch (e) { toast(t('saveErr')); } };
  $('#adOk').onclick = async () => {
    const v = { id: a.id, label: $('#adL').value.trim(), city: $('#adC').value.trim(), street: $('#adS').value.trim(), house: $('#adH').value.trim(), apt: $('#adAp').value.trim(), notes: $('#adN').value.trim() };
    v.address = fmtAddr(v, true);
    if (!v.address && !v.label && !v.notes) { closeModal(); return; }
    const list = list0.slice();
    if (idx >= 0) list.splice(idx, 1, v); else list.push(v);
    try { await saveClientAddresses(Object.assign({}, c, { addresses: list })); } catch (e) { toast(t('saveErr')); return; } closeModal(); cb && cb(v);
  };
}
function importContact() { if (NATIVE && NATIVE.pickContact) NATIVE.pickContact(); }
window.amOnContact = (name, phone) => {
  if (!name && !phone) return;
  const top = stack[stack.length - 1];
  if (top && top.type === 'clientForm') { CF.name = CF.name || name || ''; CF.phone = phone || CF.phone; renderScreen(); }
  else { openClientForm(null, c => openClient(c.id)); CF.name = name || ''; CF.phone = phone || ''; renderScreen(); }
};

/* ---------- equipment (AC units) ---------- */
const unitTitle = u => [ut(u.type), u.brand, u.model].filter(Boolean).join(' ') + (u.capacity ? ` · ${u.capacity} ${u.capUnit || 'BTU'}` : '');
function unitDue(u) {
  const iv = num(u.interval == null ? S().serviceInterval : u.interval);
  const fromInstall = !u.lastService && !!u.installDate;
  const base = u.lastService || u.installDate;
  if (!iv || !base) return { next: null, state: 'none', fromInstall: false };
  const next = addMonths(base, iv), d = daysBetween(today(), next);
  return { next, days: d, state: d < 0 ? 'overdue' : d <= 30 ? 'soon' : 'ok', fromInstall };
}
function warrantyBeforeInstall(install, warranty) {
  install = dayStr(install) || ''; warranty = dayStr(warranty) || '';
  return !!(install && warranty && warranty < install);
}
function warrantyErr(install, warranty) {
  return warrantyBeforeInstall(install, warranty) ? `<div class="ferr">${esc(t('warrantyBeforeInstall'))}</div>` : '';
}
function nextServiceTip(d) {
  if (!showDueTab() || !d || !d.next) return '';
  const basis = d.fromInstall ? ` <span class="mu">(${esc(t('nextFromInstall'))})</span>` : '';
  return `<div class="tip ${d.state === 'overdue' ? 'warn' : ''}">${ic('wrench')}<span>${t('nextService')}: <b>${esc(fmtDate(d.next))}</b>${basis}</span></div>`;
}
function unitRow(u, c) {
  const d = unitDue(u), adr = c ? addrOf(c, u.addressId) : null;
  const wr = blockOn('warranty') && u.warrantyUntil && u.warrantyUntil >= today(), dueOn = showDueTab();
  return `<button class="urow" data-unitopen="${idAttr(u.id)}"><span class="uic">${ic('ac')}</span><div class="li-m"><b>${esc(unitTitle(u))}</b>
    <small>${[u.room, blockOn('addresses') && adr && (c.addresses || []).length > 1 ? (adr.label || fmtAddr(adr)) : '', u.lastService ? `${t('lastServiceShort')} ${fmtDate(u.lastService, { day: 'numeric', month: 'short', year: '2-digit' })}` : (u.installDate ? `${t('installDate')} ${fmtDate(u.installDate, { day: 'numeric', month: 'short', year: '2-digit' })}` : '')].filter(Boolean).map(esc).join(' · ')}</small>
    ${blockOn('workDone') && u.lastWork ? `<small class="rp-w">${esc(u.lastWork)}</small>` : ''}
    <span class="mini">${dueOn && d.next ? `<i class="due ${d.state}">${ic('wrench')}${esc(fmtDate(d.next, { day: 'numeric', month: 'short', year: '2-digit' }))}</i>` : ''}${wr ? `<i class="ok">${t('warranty')}</i>` : ''}</span></div>
    ${dueOn && c && c.phone && (d.state === 'overdue' || d.state === 'soon') ? `<span class="ib wa" data-unitwa="${idAttr(u.id)}">${ic('wa')}</span>` : ''}</button>`;
}
function unitHistCard(uid) {
  const h = unitHistory(uid);
  return `<div class="card" id="ufHist"><div class="ct">${t('serviceHistory')} <span class="mu">${h.length}</span></div>${h.length ? h.map((j, i) => `<button class="hrow${i % 2 ? ' alt' : ''}" style="--hc:${jtColor(j)}" data-uhjob="${idAttr(j.id)}"><span class="hdot"></span><div class="li-m"><b>${esc(fmtDate(j.doneAt || j.date))} · ${esc(jtn(j))}</b>${blockOn('workDone') && j.report.work ? `<small class="rp-w">${esc(j.report.work)}</small>` : ''}${blockOn('remarks') && j.report.condNote ? `<small class="rp-w">${esc(j.report.condNote)}</small>` : ''}</div></button>`).join('') : `<div class="hint">${t('noServiceYet')}</div>`}</div>`;
}
let UF = null;
function uvLine(k, v, raw) { return v ? `<div class="uv-line"><small>${esc(k)}</small><b>${raw ? v : esc(v)}</b></div>` : ''; }
function unitViewBody(u) {
  const d = unitDue(u);
  const cap = u.capacity ? `<span dir="ltr">${esc(u.capacity)} ${esc(u.capUnit || 'BTU')}</span>` : '';
  const typ = ut(u.type) ? `<div class="ublk ub-type ub-view" id="ubType"><div class="ublk-t">${ic('ac')}${t('unitType')}</div>${uvLine(t('unitType'), ut(u.type))}</div>` : '';
  const model = [uvLine(t('brand'), u.brand), uvLine(t('model'), u.model), uvLine(t('capacity'), cap, true)].join('');
  const modelBlk = model ? `<div class="ublk ub-model ub-view" id="ubModel"><div class="ublk-t">${ic('box')}${t('brand')} · ${t('model')}</div>${model}</div>` : '';
  const place = [uvLine(t('room'), u.room), uvLine(t('serial'), u.serial)].join('');
  const placeBlk = place ? `<div class="ublk ub-place ub-view" id="ubPlace"><div class="ublk-t">${ic('pin')}${t('room')} · ${t('serial')}</div>${place}</div>` : '';
  const dates = [uvLine(t('installDate'), u.installDate ? fmtDate(u.installDate) : ''), blockOn('warranty') ? uvLine(t('warrantyUntil'), u.warrantyUntil ? fmtDate(u.warrantyUntil) : '') : ''].join('');
  const datesBlk = dates ? `<div class="ublk ub-dates ub-view" id="ubDates"><div class="ublk-t">${ic('shield')}${t('installDate')}${blockOn('warranty') ? ' · ' + t('warrantyUntil') : ''}</div>${dates}</div>` : '';
  const iv = num(u.interval == null ? S().serviceInterval : u.interval);
  const svc = [uvLine(t('lastService'), u.lastService ? fmtDate(u.lastService) : ''), (showDueTab() && iv) ? uvLine(t('interval'), t('everyN', { n: iv })) : ''].join('');
  const tip = nextServiceTip(d);
  const svcBlk = (svc || tip) ? `<div class="ublk ub-svc ub-view" id="ubSvc"><div class="ublk-t">${ic('wrench')}${t('lastService')}</div>${svc}${tip}</div>` : '';
  const hist = hasId(u.id) && !u._new && blockOn('history') ? `<div class="ublk ub-hist" id="ubHist">${unitHistCard(u.id)}</div>` : '';
  const notes = blockOn('notes') && u.notes ? `<div class="fld"><label>${t('notes')}</label><div class="pre">${esc(u.notes)}</div></div>` : '';
  return typ + modelBlk + placeBlk + datesBlk + svcBlk + hist + notes;
}
function openUnitForm(src, onSaved) {
  UF = src && hasId(src.id) ? JSON.parse(JSON.stringify(src)) : Object.assign({ id: uuid(), type: 'split', brand: '', model: '', capacity: '', capUnit: 'BTU', serial: '', room: '', installDate: '', warrantyUntil: '', lastService: '', interval: S().serviceInterval, notes: '', _new: true }, src || {});
  pushScreen({
    type: 'unitForm', onSaved,
    view: !!(src && hasId(src.id) && !UF._new),
    beforeBack() {
      const s = stack[stack.length - 1];
      if (s && s._fromView && !s.view) {
        const u = Repo.get('units', UF.id);
        if (u) UF = JSON.parse(JSON.stringify(u));
        s.view = true; s._fromView = false; renderScreen(); return false;
      }
      return true;
    }
  });
}
SCREENS.unitForm = (el, s) => {
  const c = clientById(UF.clientId), d = unitDue(UF), hideDates = !!(UF._new && UF._hideDates);
  const view = !!(s.view && !UF._new);
  if (view) {
    el.innerHTML = `${scrHead(t('editUnit'), `<button class="hbtn" id="ufEdit" aria-label="${t('edit')}">${ic('edit')}</button>`)}
  <div class="form uf-view" id="scrBody">
    ${c ? `<div class="pick static">${avatar(clientName(c))}<div class="li-m"><b>${esc(clientName(c))}</b><small>${blockOn('addresses') ? esc(fmtAddr(addrOf(c, UF.addressId))) : ''}</small></div></div>` : ''}
    ${unitViewBody(UF)}
  </div>`;
    bindBack();
    $$('[data-uhjob]').forEach(b => b.onclick = () => openHist(idOf(b.dataset.uhjob)));
    $('#ufEdit').onclick = () => { s.view = false; s._fromView = true; renderScreen(); };
    return;
  }
  const warBad = !hideDates && blockOn('warranty') && warrantyBeforeInstall(UF.installDate, UF.warrantyUntil);
  const brands = brandChipList();
  const brandOn = (UF.brand || '').trim();
  const brandKnown = brands.some(b => b.toLowerCase() === brandOn.toLowerCase());
  const f = (k, l, o = {}) => `<div class="fld${k === 'warrantyUntil' && warBad ? ' bad' : ''}"><label>${l}</label>${o.type === 'date' ? pickEl('date', { data: `data-u="${k}"`, value: UF[k] || '', min: o.min }) : `<input class="inp" data-u="${k}" value="${esc(UF[k] || '')}" ${o.type ? `type="${o.type}"` : ''} ${o.mode ? `inputmode="${o.mode}"` : ''} placeholder="${esc(o.ph || '')}" autocomplete="off">`}</div>`;
  el.innerHTML = `${scrHead(UF._new ? t('newUnit') : t('editUnit'), `<button class="hbtn" id="ufSave">${ic('check')}</button>`)}
  <div class="form" id="scrBody">
    ${c ? `<div class="pick static">${avatar(clientName(c))}<div class="li-m"><b>${esc(clientName(c))}</b><small>${blockOn('addresses') ? esc(fmtAddr(addrOf(c, UF.addressId))) : ''}</small></div></div>` : ''}
    ${blockOn('addresses') && c && (c.addresses || []).length > 1 ? `<div class="chips">${c.addresses.map(a => `<button class="ch ${a.id === UF.addressId ? 'on' : ''}" data-uaddr="${esc(idAttr(a.id))}">${ic('pin')}${esc(a.label || fmtAddr(a))}</button>`).join('')}</div>` : ''}
    <div class="ublk ub-type" id="ubType"><div class="ublk-t">${ic('ac')}${t('unitType')}</div><div class="chips">${UNIT_TYPES.map(k => `<button class="ch ${utSel(UF.type) === k ? 'on' : ''}" data-ut="${k}">${esc(ut(k))}</button>`).join('')}</div></div>
    <div class="ublk ub-model" id="ubModel"><div class="ublk-t">${ic('box')}${t('brand')} · ${t('model')}</div>
      <div class="chips" id="ufBrandChips">${brands.map(b => `<button type="button" class="ch ${brandOn && b.toLowerCase() === brandOn.toLowerCase() ? 'on' : ''}" data-brand="${esc(b)}">${esc(b)}</button>`).join('')}<button type="button" class="ch ${brandOn && !brandKnown ? 'on' : ''}" id="ufBrandOther">${t('brandOther')}</button></div>
      <div class="row2">${f('brand', t('brand'))}${f('model', t('model'))}</div>
      <div class="row2">${f('capacity', t('capacity'), { mode: 'decimal', ph: '12000' })}<div class="fld"><label>&nbsp;</label><div class="seg">${CAP_UNITS.map(k => `<button class="${UF.capUnit === k ? 'on' : ''}" data-cu="${k}">${k}</button>`).join('')}</div></div></div></div>
    <div class="ublk ub-place" id="ubPlace"><div class="ublk-t">${ic('pin')}${t('room')} · ${t('serial')}</div>
      <div class="row2">${f('room', t('room'), { ph: t('roomPh') })}${f('serial', t('serial'))}</div></div>
    ${hideDates ? '' : `<div class="ublk ub-dates" id="ubDates"><div class="ublk-t">${ic('shield')}${t('installDate')}${blockOn('warranty') ? ' · ' + t('warrantyUntil') : ''}</div>
      <div class="row2">${f('installDate', t('installDate'), { type: 'date' })}${blockOn('warranty') ? f('warrantyUntil', t('warrantyUntil'), { type: 'date', min: UF.installDate || '' }) : ''}</div>${warrantyErr(UF.installDate, UF.warrantyUntil)}</div>
    <div class="ublk ub-svc" id="ubSvc"><div class="ublk-t">${ic('wrench')}${t('lastService')}</div>
      <div class="row2">${f('lastService', t('lastService'), { type: 'date' })}<div class="fld"${showDueTab() ? '' : ' hidden'}><label>${t('interval')}</label><select class="inp" id="ufIv">${[0, 3, 6, 12, 24].map(m => `<option value="${m}" ${num(UF.interval) === m ? 'selected' : ''}>${m ? t('everyN', { n: m }) : t('noInterval')}</option>`).join('')}</select></div></div>
      ${nextServiceTip(d)}</div>`}
    ${!UF._new && blockOn('history') ? `<div class="ublk ub-hist" id="ubHist">${unitHistCard(UF.id)}</div>` : ''}
    <div class="fld"${blockOn('notes') ? '' : ' hidden'}><label>${t('notes')}</label><textarea class="inp" data-u="notes" placeholder="${t('unitNotesPh')}">${esc(UF.notes || '')}</textarea></div>
    <button class="btn pri full big" id="ufSave2">${ic('check')}${t('save')}</button>
    ${!UF._new ? `<button class="btn full dan ghost" id="ufDel">${ic('trash')}${t('delete')}</button>` : ''}</div>`;
  bindBack();
  $$('[data-u]').forEach(i => i.oninput = i.onchange = () => { UF[i.dataset.u] = i.value; });
  $$('[data-uhjob]').forEach(b => b.onclick = () => openHist(idOf(b.dataset.uhjob)));
  $$('[data-ut]').forEach(b => b.onclick = () => { UF.type = b.dataset.ut; renderScreen(); });
  $$('[data-brand]').forEach(b => b.onclick = () => { UF.brand = b.dataset.brand; renderScreen(); });
  const ufOther = $('#ufBrandOther');
  if (ufOther) ufOther.onclick = () => {
    const known = brandChipList().some(x => x.toLowerCase() === (UF.brand || '').trim().toLowerCase());
    if (known || !(UF.brand || '').trim()) { UF.brand = ''; renderScreen(); }
    setTimeout(() => { const i = document.querySelector('[data-u=brand]'); if (i) i.focus(); }, 40);
  };
  $$('[data-cu]').forEach(b => b.onclick = () => { UF.capUnit = b.dataset.cu; renderScreen(); });
  $$('[data-uaddr]').forEach(b => b.onclick = () => { UF.addressId = idOf(b.dataset.uaddr); renderScreen(); });
  if ($('#ufIv')) $('#ufIv').onchange = e => { UF.interval = num(e.target.value); renderScreen(); };
  $$('[data-u=lastService],[data-u=installDate],[data-u=warrantyUntil]').forEach(i => i.addEventListener('change', () => renderScreen()));
  if ($('#ufDel')) $('#ufDel').onclick = async () => { if (!await confirmBox(t('deleteUnitQ'), t('cantUndo'), t('delete'), true)) return; await Repo.remove('units', UF.id); await unlinkUnit(UF.id); popScreen(); toast(t('deleted')); };
  const wasNew = !!UF._new;
  const saveUnit = async () => {
    if (!hideDates && warrantyBeforeInstall(UF.installDate, UF.warrantyUntil)) { renderScreen(); toast(t('warrantyBeforeInstall')); return; }
    const was = Repo.get('units', UF.id);   // 0.6.20 audit 4: a «last service» date typed here is the user's own -> kept on reopen / cancel / delete
    if ((UF.lastService || '') !== ((was && was.lastService) || '')) { UF.lsJob = ''; UF.lsBase = UF.lastService || ''; }
    if (s.saving || stack[stack.length-1] !== s) return;
    const draft = UF;
    s.saving = true;
    let u;
    try { u = await Repo.save('units', draft); }
    catch (_) { toast(t('saveErr')); return; }
    finally { s.saving = false; }
    if (UF !== draft || stack[stack.length-1] !== s) return;
    toast(t('saved'));
    if (!wasNew) { UF = JSON.parse(JSON.stringify(u)); s.view = true; s._fromView = false; renderScreen(); return; }
    const cb = s.onSaved; popScreen(); if (cb) { cb(u); renderScreen(); }
  };
  $('#ufSave').onclick = $('#ufSave2').onclick = saveUnit;
};


/* ---------- service history → read-only report window + PDF (0.4.7, Denis) ---------- */
async function demoShotPhotos(j) {   // screenshots only (?shot=hist|histPdf in demo): 3 placeholder photos
  if (!DEMO) return;   // never in the real app (demo DB only)
  for (const [i, col] of [['#0B4F8A', 0], ['#0891B2', 1], ['#C2410C', 2]].map((x, n) => [n, x[0]])) {
    const c = document.createElement('canvas'); c.width = 800; c.height = 600; const g = c.getContext('2d'); g.fillStyle = col; g.fillRect(0, 0, 800, 600); g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(200, 200, 400, 160); g.fillStyle = col; g.font = '700 60px Arial'; g.textAlign = 'center'; g.fillText('AC ' + (i + 1), 400, 300);
    const id = await addPhoto(new File([await toBlob(c, 0.9)], 'p.jpg', { type: 'image/jpeg' }), j.id, 'after'); await patchJob(j.id, r => { r.photos.after.push(id); });
  }
}
function openHist(id) { pushScreen({ type: 'hist', id }); }
SCREENS.hist = (el, s) => {
  const j = Repo.get('jobs', s.id); if (!j) { popScreen(); return; }
  const c = clientById(j.clientId), r = j.report || {}, addr = jobAddr(j);
  const us = ((r.unitIds || []).length ? r.unitIds : (j.unitIds || [])).map(id => Repo.get('units', id)).filter(Boolean);
  const mats = cleanMats(j.materials), ph = allPh(j.photos);
  el.innerHTML = `${scrHead(t('serviceReport'))}
  <div class="form" id="scrBody">
    ${c ? `<div class="card jd-hero${tintCls(jobPaint(j))}" id="hdClient" style="${paintStyle(jobPaint(j)) || ('--c:' + jobPaint(j).bg)}"><div class="crow">${avatar(clientName(c))}<div class="li-m"><b>${esc(clientName(c))}</b>${blockOn('addresses') && addr ? `<small>${esc(addr)}</small>` : ''}</div></div></div>` : ''}
    <div class="jhero jmeta hd-hero${tintCls(jobPaint(j))}" style="${paintStyle(jobPaint(j)) || ('--c:' + jobPaint(j).bg)};--s:${jobPaint(j).bg}"><div class="jh1"><span class="stchip">${esc(jtn(j))}</span>${isDone(j) ? `<span class="stchip donec">${ic('check')}${t('doneOn', { d: fmtDate(j.doneAt || j.date, { day: 'numeric', month: 'short' }) })}</span>` : ''}</div>
      <div class="jh2" id="hdDate">${esc(cap(fmtDate(j.doneAt || j.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })))}</div></div>
    <div class="card rep sc sc-report" id="hdReport">${scHead('report', t('serviceReport'))}
      ${blockOn('units') && us.length ? `<div class="rp-u" id="hdUnits">${us.map(u => `<span>${ic('ac')}${esc(unitTitle(u))}${u.room ? ' · ' + esc(u.room) : ''}</span>`).join('')}</div>` : ''}
      ${blockOn('workDone') && r.work ? `<div class="rp-t" id="hdWork"><small>${t('workDone')}</small><div class="pre">${esc(r.work)}</div></div>` : ''}
      ${blockOn('remarks') && r.condNote ? `<div class="rp-t" id="hdRemarks"><small>${t('remarks')}</small><div class="pre">${esc(r.condNote)}</div></div>` : ''}
      ${!r.work && !r.condNote ? `<div class="hint">${t('noReportText')}</div>` : ''}</div>
    ${blockOn('materials') && mats.length ? `<div class="card sc sc-mats" id="hdMats">${scHead('mats', t('materials'))}${mats.map(m => `<div class="trow"><span>${esc(m.name)}</span>${matQty(m) ? `<b>${esc(matQty(m))}</b>` : ''}</div>`).join('')}</div>` : ''}
    ${blockOn('photos') && ph.length ? `<div class="card sc sc-photos" id="hdPhotos">${scHead('photos', t('photos'), `<span class="mu">${ph.length}</span>`)}<div class="photos">${thumbs(ph, false)}</div></div>` : ''}
  </div>
  <div class="botbar" id="hdBar"><button class="btn big pri" id="hdPdf">${ic('doc')}${t('sharePdf')}</button><button class="btn big" id="hdBack">${ic('back', 'flip')}${t('back')}</button></div>`;
  bindBack(); hydrate(el);
  $$('[data-view]').forEach(im => im.onclick = () => viewPhoto(idOf(im.dataset.view)));
  $('#hdBack').onclick = () => window.amBack();
  $('#hdPdf').onclick = () => shareReportPdf(j);
};
const loadImg = u => new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = u; });
async function reportPdfPages(j) {   // A4 canvases (1240×1754): header, job details, report text as entered, materials, photos
  j = Repo.get('jobs', j.id) || j;   // always the saved version (photos / report edited since the screen was drawn)
  const W = 1240, H = 1754, M = 90, rtl = lang === 'he', F0 = 'Roboto, "Noto Sans Hebrew", Arial, sans-serif';
  window.__pdfMeta = { lang, rtl, serviceReport: t('serviceReport'), date: t('date'), workDone: t('workDone'), materials: t('materials'), photos: t('photos'), client: t('client') };
  const pages = []; let c, g, y;
  const X0 = rtl ? W - M : M, X1 = rtl ? M : W - M;
  const setF = (size, bold) => { g.font = `${bold ? '700' : '400'} ${size}px ${F0}`; };
  const text = (s, x, y, size, o = {}) => { setF(size, o.bold); g.fillStyle = o.color || '#0F172A'; g.textAlign = o.end ? (rtl ? 'left' : 'right') : (rtl ? 'right' : 'left'); g.fillText(String(s), x, y, o.max || W - 2 * M); };
  const footer = () => { text('AirJob · Denis Air Tech', X1, H - 60, 22, { color: '#94A3B8', end: true }); text(String(pages.length), X0, H - 60, 22, { color: '#94A3B8' }); };
  const newPage = first => {
    if (c) footer();
    c = document.createElement('canvas'); c.width = W; c.height = H; g = c.getContext('2d'); g.direction = rtl ? 'rtl' : 'ltr';
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); pages.push(c);
    const grd = g.createLinearGradient(0, 0, W, 0); grd.addColorStop(0, '#0B4F8A'); grd.addColorStop(1, '#0891B2'); g.fillStyle = grd; g.fillRect(0, 0, W, first ? 230 : 110);
    if (first) { text(bizName() || 'AirJob', X0, 110, 56, { bold: true, color: '#fff', max: 700 }); text([S().ownerName, S().phone].filter(Boolean).join(' · ') || 'Denis Air Tech · AirJob', X0, 170, 28, { color: '#E0F2FE', max: 700 }); text(t('serviceReport').toUpperCase(), X1, 110, 38, { bold: true, color: '#fff', end: true, max: 380 }); text(fmtDate(j.doneAt || j.date), X1, 170, 28, { color: '#E0F2FE', end: true }); y = 310; }
    else { text(bizName() || 'AirJob', X0, 70, 34, { bold: true, color: '#fff' }); text(t('serviceReport'), X1, 70, 28, { color: '#E0F2FE', end: true }); y = 190; }
  };
  const need = h => { if (y + h > H - 120) newPage(false); };
  const wrap = (s, size, maxW) => { setF(size); const out = []; for (const para of String(s).split('\n')) { let line = ''; for (const w of para.split(/(\s+)/)) { const tr = line + w; if (g.measureText(tr).width > maxW && line.trim()) { out.push(line.trim()); line = w.trimStart(); } else line = tr; } out.push(line.trim()); } return out; };
  const para = (label, body, color) => { need(110); text(label, X0, y, 26, { bold: true, color: color || '#475569' }); y += 48; for (const ln of wrap(body, 30, W - 2 * M)) { need(46); text(ln, X0, y, 30); y += 44; } y += 26; };
  newPage(true);
  const cl = clientById(j.clientId) || {}, r = j.report || {};
  const rows = [[t('date'), fmtDate(j.doneAt || j.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })], [t('jobType'), jtn(j)], [t('client'), clientName(cl) + (cl.phone ? ' · ' + cl.phone : '')]];
  const a = jobAddr(j); if (a && blockOn('addresses')) rows.push([t('address'), a]);
  const us = ((r.unitIds || []).length ? r.unitIds : (j.unitIds || [])).map(id => Repo.get('units', id)).filter(Boolean);
  if (us.length && blockOn('units')) rows.push([t('equipment'), us.map(u => unitTitle(u) + (u.room ? ' · ' + u.room : '')).join('; ')]);
  g.fillStyle = '#F1F5F9'; g.fillRect(M - 20, y - 50, W - 2 * M + 40, rows.length * 56 + 34);
  for (const [k, v] of rows) { text(k + ':', X0, y, 28, { bold: true, color: '#475569', max: 260 }); text(v, rtl ? X0 - 280 : X0 + 280, y, 28, { max: W - 2 * M - 290 }); y += 56; }
  y += 50;
  if (blockOn('workDone') && r.work) para(t('workDone'), r.work, '#0B4F8A');
  if (blockOn('remarks') && r.condNote) para(t('remarks'), r.condNote, '#C2410C');
  const mats = cleanMats(j.materials);
  if (blockOn('materials') && mats.length) { need(110); text(t('materials') + ':', X0, y, 26, { bold: true, color: '#475569' }); y += 46; for (const m of mats) { need(44); text('– ' + m.name + (matQty(m) ? ' — ' + matQty(m) : ''), X0, y, 28, { color: '#334155' }); y += 42; } y += 26; }
  const ph = blockOn('photos') ? allPh(j.photos) : [];
  if (ph.length) {
    need(140); text(t('photos') + ` (${ph.length})`, X0, y, 26, { bold: true, color: '#475569' }); y += 30;
    const gap = 30, cw = (W - 2 * M - gap) / 2, chh = cw * 0.75; let col = 0;
    for (const id of ph) {
      const u = await photoUrl(id, true), im = u && await loadImg(u); if (!im) continue;
      if (col === 0) need(chh + gap);
      const cx = rtl ? W - M - cw - col * (cw + gap) : M + col * (cw + gap);
      const sc = Math.min(cw / im.width, chh / im.height), dw = im.width * sc, dh = im.height * sc;
      g.fillStyle = '#F1F5F9'; g.fillRect(cx, y, cw, chh); g.drawImage(im, cx + (cw - dw) / 2, y + (chh - dh) / 2, dw, dh);
      col = (col + 1) % 2; if (col === 0) y += chh + gap;
    }
    if (col) y += chh + gap;
  }
  footer();
  return pages;
}
async function jobReportPdf(j) {
  const pages = [];
  for (const c of await reportPdfPages(j)) pages.push({ jpeg: new Uint8Array(await (await toBlob(c, 0.88)).arrayBuffer()), w: c.width, h: c.height });
  return makePdf(pages, 'AirJob report');
}
async function shareReportPdf(j) {
  const L = await pickPdfLang(); if (!L) return;   // cancel → stay, no share
  toast(t('pdfMaking'));
  let pdf; try { pdf = await withLangAsync(L, () => jobReportPdf(j)); } catch (e) { toast(t('proErr')); return; }
  const cl = clientById(j.clientId) || {};
  const name = await withLangAsync(L, () => `Report_${String(j.doneAt || j.date).replace(/-/g, '')}_${(clientName(cl) || 'client').replace(/[^\p{L}\p{N}]+/gu, '_').slice(0, 30)}.pdf`);
  const nb = window.AMB || NATIVE;
  const text = await withLangAsync(L, () => `${bizName()} — ${t('serviceReport')} ${fmtDate(j.doneAt || j.date)}`);
  if (nb && nb.share) { nb.share(JSON.stringify({ text, files: [{ data: await blobToB64(pdf), mime: 'application/pdf', name }] })); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(pdf); a.download = name; a.click();
}

/* ---------- due for service ---------- */
function dueList() {
  return units().map(u => Object.assign({ u, c: clientById(u.clientId) }, unitDue(u))).filter(x => x.c && x.next).sort((a, b) => a.next.localeCompare(b.next));
}
function dueText(u, L) {
  const c = clientById(u.clientId) || {};
  L = L || remLangOf(c);
  return withLang(L, () => { const d = unitDue(u); return fillTpl(msgTpl('due', L), { name: clientName(c).split(' ')[0], unit: [ut(u.type), u.brand].filter(Boolean).join(' '), room: u.room ? ` (${u.room})` : '', last: u.lastService ? fmtDate(u.lastService, { month: 'long', year: 'numeric' }) : (u.installDate ? fmtDate(u.installDate, { month: 'long', year: 'numeric' }) : ''), due: d.next ? fmtDate(d.next) : '', business: msgBizName(), phone: S().phone || '' }); });
}
function dueBody() {
  const all = dueList(), f = ui.dueFilter;
  const list = all.filter(x => f === 'all' ? true : f === 'soon' ? (x.state === 'overdue' || x.state === 'soon') : x.state === f);
  const cnt = k => all.filter(x => k === 'soon' ? (x.state === 'overdue' || x.state === 'soon') : k === 'all' || x.state === k).length;
  if (!units().length) return `<div class="empty">${ic('ac')}<b>${t('noUnitsAll')}</b><p>${t('noUnitsHint')}</p></div>`;
  return `<div class="seg wide" id="dueSeg">${[['soon', t('dueSoon')], ['overdue', t('overdue')], ['all', t('all')]].map(([k, l]) => `<button class="${f === k ? 'on' : ''}" data-df="${k}">${l} <small>${cnt(k)}</small></button>`).join('')}</div>
    <div class="hint">${t('dueHint')}</div>
    ${list.length ? list.map(x => `<div class="card due-c ${x.state}"><button class="crow" data-client="${idAttr(x.c.id)}">${avatar(clientName(x.c))}<div class="li-m"><b>${esc(clientName(x.c))}</b><small>${esc(unitTitle(x.u))}${x.u.room ? ' · ' + esc(x.u.room) : ''}</small>
        ${blockOn('addresses') ? `<small>${esc(fmtAddr(addrOf(x.c, x.u.addressId)))}</small>` : ''}</div>
        <span class="dbadge ${x.state}">${x.state === 'overdue' ? t('overdueBy', { n: -x.days }) : x.days === 0 ? t('today') : t('inDays', { n: x.days })}<small>${esc(fmtDate(x.next, { day: 'numeric', month: 'short' }))}</small></span></button>
      <div class="acts3 sm">${x.c.phone ? `<button class="abtn wa" data-dwa="${idAttr(x.u.id)}">${ic('wa')}<span>${t('offer')}</span></button><button class="abtn" data-dsms="${idAttr(x.u.id)}">${ic('sms')}<span>SMS</span></button>` : ''}<button class="abtn pri" data-dbook="${idAttr(x.u.id)}">${ic('cal')}<span>${t('book')}</span></button></div></div>`).join('')
    : `<div class="empty sm">${ic('check')}<p>${t('nothingDue')}</p></div>`}`;
}
function bindDue() {
  $$('[data-df]').forEach(b => b.onclick = () => { ui.dueFilter = b.dataset.df; render(); });
  $$('[data-client]').forEach(b => b.onclick = () => openClient(idOf(b.dataset.client)));
  $$('[data-dwa]').forEach(b => b.onclick = () => openDueMsg(Repo.get('units', idOf(b.dataset.dwa))));   // language switch + preview, then WhatsApp / SMS / share
  $$('[data-dsms]').forEach(b => b.onclick = () => openDueMsg(Repo.get('units', idOf(b.dataset.dsms))));
  $$('[data-dbook]').forEach(b => b.onclick = () => { const u = Repo.get('units', idOf(b.dataset.dbook)); openJobForm({ clientId: u.clientId, addressId: u.addressId, type: 'service', unitIds: [u.id], date: addDays(today(), 1) }); });
}

/* ---------- statistics ---------- */
function statRange() {
  const d = ui.statDate, p = ui.statP;
  if (p === 'day') return { from: d, to: d, title: fmtDate(d, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }) };
  if (p === 'week') { const a = weekStartOf(d), b = addDays(a, 6); return { from: a, to: b, title: fmtDate(a, { day: 'numeric', month: 'short' }) + ' – ' + fmtDate(b, { day: 'numeric', month: 'short', year: 'numeric' }) }; }
  if (p === 'year') { const y = d.slice(0, 4); return { from: y + '-01-01', to: y + '-12-31', title: y }; }
  const a = d.slice(0, 8) + '01', b = addDays(addMonths(a, 1), -1); return { from: a, to: b, title: monthTitle(a) };
}
function statsCalc(from, to) {
  // no statuses: every (non-cancelled legacy) job in the range counts, its price is revenue on the job date
  const all = jobs(), inR = all.filter(j => j.date >= from && j.date <= to && isLive(j)), done = inR, canc = all.filter(j => j.date >= from && j.date <= to && isCancelled(j)).length;
  const rev = done.reduce((a, j) => a + num(j.price), 0);
  const byType = {}; done.forEach(j => { const k = j.type === 'custom' ? 'c:' + jtn(j) : j.type; byType[k] = byType[k] || { n: 0, rev: 0, name: jtn(j), color: jtColor(j) }; byType[k].n++; byType[k].rev += num(j.price); });
  const grp = { installation: { n: 0, rev: 0 }, repair: { n: 0, rev: 0 }, other: { n: 0, rev: 0 } };
  done.forEach(j => { const g = INSTALL_GROUP.includes(j.type) ? 'installation' : j.type === 'repair' ? 'repair' : 'other'; grp[g].n++; grp[g].rev += num(j.price); });
  const svc = {}; done.forEach(j => (j.services || []).forEach(s => { const k = s.name; svc[k] = svc[k] || { n: 0, rev: 0 }; svc[k].n += num(s.qty || 1); svc[k].rev += num(s.price) * num(s.qty || 1); }));
  const mat = done.reduce((a, j) => a + materialRows(j.materials).reduce((b, m) => b + num(m.price) * num(m.qty), 0), 0);
  const cl = {}; done.forEach(j => { cl[j.clientId] = cl[j.clientId] || { n: 0, rev: 0 }; cl[j.clientId].n++; cl[j.clientId].rev += num(j.price); });
  const first = {}; all.filter(j => isLive(j)).forEach(j => { if (!first[j.clientId] || j.date < first[j.clientId]) first[j.clientId] = j.date; });
  const ids = [...new Set(inR.filter(j => isLive(j)).map(j => j.clientId))];
  const nw = ids.filter(id => first[id] >= from && first[id] <= to).length;
  const inst = done.filter(j => INSTALL_GROUP.includes(j.type)), serv = done.filter(j => !INSTALL_GROUP.includes(j.type));
  return { inR, done, canc, rev, avg: done.length ? rev / done.length : 0, byType, grp, svc, mat, cl, nw, ret: ids.length - nw, inst: { n: inst.length, rev: inst.reduce((a, j) => a + num(j.price), 0) }, serv: { n: serv.length, rev: serv.reduce((a, j) => a + num(j.price), 0) },
    planned: inR.filter(j => j.date > today()).reduce((a, j) => a + num(j.price), 0) };
}
function statsBody() {
  const r = statRange(), s = statsCalc(r.from, r.to);
  if (!FEAT.money) return statsCounts(r, s);
  let chart = '';
  if (ui.statP !== 'day') {
    const buckets = [];
    if (ui.statP === 'year') for (let m = 0; m < 12; m++) { const a = r.from.slice(0, 4) + '-' + pad(m + 1) + '-01'; buckets.push({ a, b: addDays(addMonths(a, 1), -1), l: pd(a).toLocaleDateString(LOCALE[lang], { month: 'narrow' }) }); }
    else for (let d = r.from; d <= r.to; d = addDays(d, 1)) buckets.push({ a: d, b: d, l: ui.statP === 'week' ? wdShort(dow(d)) : String(pd(d).getDate()) });
    const vals = buckets.map(b => s.done.filter(j => j.date >= b.a && j.date <= b.b).reduce((a, j) => a + num(j.price), 0)), mx = Math.max(1, ...vals);
    chart = `<div class="card"><div class="ct">${t('revenueChart')}</div><div class="bars ${buckets.length > 12 ? 'dense' : ''}">${buckets.map((b, i) => `<div class="bar" title="${esc(money(vals[i]))}"><i style="height:${Math.round(vals[i] / mx * 100)}%"></i><small>${buckets.length > 12 && (i % 5) && i !== buckets.length - 1 ? '' : esc(b.l)}</small></div>`).join('')}</div></div>`;
  }
  const tRows = Object.values(s.byType).sort((a, b) => b.rev - a.rev), tTotal = Math.max(1, ...tRows.map(x => x.rev));
  const G = [['installation', JT_COLOR.installation, jt('installation')], ['repair', JT_COLOR.repair, jt('repair')], ['other', CUSTOM_COLOR, t('jt_other')]], gT = G.reduce((a, [k]) => a + s.grp[k].rev, 0);
  const topS = Object.entries(s.svc).sort((a, b) => b[1].rev - a[1].rev).slice(0, 5), topC = Object.entries(s.cl).sort((a, b) => b[1].rev - a[1].rev).slice(0, 5);
  const ivs = s.inst.rev + s.serv.rev, ip = ivs ? Math.round(s.inst.rev / ivs * 100) : 0;
  const nr = s.nw + s.ret, np = nr ? Math.round(s.nw / nr * 100) : 0;
  return `<div class="seg wide" id="stP">${['day', 'week', 'month', 'year'].map(k => `<button class="${ui.statP === k ? 'on' : ''}" data-sp="${k}">${t(k)}</button>`).join('')}</div>
    <div class="wnav"><button class="arr flip" data-sshift="-1">${ic('back')}</button><b>${esc(r.title)}</b><button class="arr flip" data-sshift="1">${ic('fwd')}</button></div>
    <div class="kgrid"><div class="k main"><small>${t('revenue')}</small><b>${money(s.rev)}</b>${s.planned ? `<span>${t('planned')}: ${money(s.planned)}</span>` : ''}</div>
      <div class="k"><small>${t('jobs')}</small><b>${s.done.length}</b></div>
      <div class="k"><small>${t('avgCheck')}</small><b>${money(Math.round(s.avg))}</b></div></div>
    ${chart}
    <div class="card"><div class="ct">${t('installRepairOther')}</div><div class="stline">${G.filter(([k]) => s.grp[k].rev).map(([k, col]) => `<i style="flex:${s.grp[k].rev};background:${col}"></i>`).join('') || '<i style="flex:1;background:#E2E8F0"></i>'}</div>
      ${G.map(([k, col, name]) => `<div class="trow"><span><em class="sq" style="background:${col}"></em>${esc(name)} · ${s.grp[k].n}</span><b>${money(s.grp[k].rev)} <small class="mu">${gT ? Math.round(s.grp[k].rev / gT * 100) : 0}%</small></b></div>`).join('')}</div>
    <div class="card"><div class="ct">${t('byJobType')}</div>${tRows.map(x => `<div class="hb"><div class="hb1"><span>${esc(x.name)} <small>× ${x.n}</small></span><b>${money(x.rev)}</b></div><div class="hbar"><i style="width:${Math.round(x.rev / tTotal * 100)}%;background:${x.color}"></i></div></div>`).join('') || `<div class="hint">${t('noData')}</div>`}</div>
    <div class="card"><div class="ct">${t('topClients')}</div>${topC.map(([id, v], i) => { const c = clientById(id); return `<button class="trow btnrow" data-client="${idAttr(id)}"><span><em class="rk">${i + 1}</em>${esc(c ? clientName(c) : '—')} <small class="mu">× ${v.n}</small></span><b>${money(v.rev)}</b></button>`; }).join('') || `<div class="hint">${t('noData')}</div>`}</div>
    <div class="card"><div class="ct">${t('newVsReturning')}</div><div class="split nr"><i style="width:${np}%"></i></div>
      <div class="trow"><span><em class="sq" style="background:#10B981"></em>${t('newClients')}</span><b>${s.nw}</b></div><div class="trow"><span><em class="sq" style="background:#CBD5E1"></em>${t('returningClients')}</span><b>${s.ret}</b></div></div>`;
}
function statsCounts(r, s) {   // v0.2.3: statistics with counts only (no money)
  let chart = '';
  if (ui.statP !== 'day') {
    const buckets = [];
    if (ui.statP === 'year') for (let m = 0; m < 12; m++) { const a = r.from.slice(0, 4) + '-' + pad(m + 1) + '-01'; buckets.push({ a, b: addDays(addMonths(a, 1), -1), l: pd(a).toLocaleDateString(LOCALE[lang], { month: 'narrow' }) }); }
    else for (let d = r.from; d <= r.to; d = addDays(d, 1)) buckets.push({ a: d, b: d, l: ui.statP === 'week' ? wdShort(dow(d)) : String(pd(d).getDate()) });
    const vals = buckets.map(b => s.done.filter(j => j.date >= b.a && j.date <= b.b).length), mx = Math.max(1, ...vals);
    chart = `<div class="card"><div class="ct">${t('jobsChart')}</div><div class="bars ${buckets.length > 12 ? 'dense' : ''}">${buckets.map((b, i) => `<div class="bar" title="${vals[i]}"><i style="height:${Math.round(vals[i] / mx * 100)}%"></i><small>${buckets.length > 12 && (i % 5) && i !== buckets.length - 1 ? '' : esc(b.l)}</small></div>`).join('')}</div></div>`;
  }
  const N = s.done.length, pct = n => N ? Math.round(n / N * 100) : 0;
  const tRows = Object.values(s.byType).sort((a, b) => b.n - a.n), tMax = Math.max(1, ...tRows.map(x => x.n));
  const G = [['installation', JT_COLOR.installation, jt('installation')], ['repair', JT_COLOR.repair, jt('repair')], ['other', CUSTOM_COLOR, t('jt_other')]];
  const topC = Object.entries(s.cl).sort((a, b) => b[1].n - a[1].n).slice(0, 5);
  const nr = s.nw + s.ret, np = nr ? Math.round(s.nw / nr * 100) : 0;
  const dl = dueList(), dOver = dl.filter(x => x.state === 'overdue').length, dSoon = dl.filter(x => x.state === 'soon').length;
  const periodDays = daysBetween(r.from, r.to) + 1;
  return `<div class="seg wide" id="stP">${['day', 'week', 'month', 'year'].map(k => `<button class="${ui.statP === k ? 'on' : ''}" data-sp="${k}">${t(k)}</button>`).join('')}</div>
    <div class="wnav"><button class="arr flip" data-sshift="-1">${ic('back')}</button><b>${esc(r.title)}</b><button class="arr flip" data-sshift="1">${ic('fwd')}</button></div>
    <div class="kgrid"><div class="k main"><small>${t('jobs')}</small><b>${N}</b>${s.inR.some(j => j.date > today()) ? `<span>${t('planned')}: ${s.inR.filter(j => j.date > today()).length}</span>` : ''}${s.canc ? `<span class="kcanc" id="stCanc">${t('cancelledN')}: ${s.canc}</span>` : ''}</div>
      <div class="k"><small>${t('clientsServed')}</small><b>${nr}</b></div>
      <div class="k"><small>${t('perDay')}</small><b>${periodDays > 1 ? (Math.round(N / periodDays * 10) / 10).toLocaleString(LOCALE[lang]) : N}</b></div></div>
    ${chart}
    <div class="card"><div class="ct">${t('installRepairOther')}</div><div class="stline">${G.filter(([k]) => s.grp[k].n).map(([k, col]) => `<i style="flex:${s.grp[k].n};background:${col}"></i>`).join('') || '<i style="flex:1;background:#E2E8F0"></i>'}</div>
      ${G.map(([k, col, name]) => `<div class="trow"><span><em class="sq" style="background:${col}"></em>${esc(name)}</span><b>${s.grp[k].n} <small class="mu">${pct(s.grp[k].n)}%</small></b></div>`).join('')}</div>
    <div class="card"><div class="ct">${t('byJobType')}</div>${tRows.map(x => `<div class="hb"><div class="hb1"><span>${esc(x.name)}</span><b>${x.n}</b></div><div class="hbar"><i style="width:${Math.round(x.n / tMax * 100)}%;background:${x.color}"></i></div></div>`).join('') || `<div class="hint">${t('noData')}</div>`}</div>
    <div class="card"><div class="ct">${t('topClients')}</div>${topC.map(([id, v], i) => { const c = clientById(id); return `<button class="trow btnrow" data-client="${idAttr(id)}"><span><em class="rk">${i + 1}</em>${esc(c ? clientName(c) : '—')}</span><b>${t('jobsN', { n: v.n })}</b></button>`; }).join('') || `<div class="hint">${t('noData')}</div>`}</div>
    <div class="card"><div class="ct">${t('newVsReturning')}</div><div class="split nr"><i style="width:${np}%"></i></div>
      <div class="trow"><span><em class="sq" style="background:#10B981"></em>${t('newClients')}</span><b>${s.nw}</b></div><div class="trow"><span><em class="sq" style="background:#CBD5E1"></em>${t('returningClients')}</span><b>${s.ret}</b></div></div>
    ${showDueTab() ? `<button class="card btnrow" id="stDue"><div class="ct">${t('unitsDueStat')}</div>
      <div class="trow"><span><em class="sq" style="background:#DC2626"></em>${t('overdue')}</span><b>${dOver}</b></div><div class="trow"><span><em class="sq" style="background:#D97706"></em>${t('dueSoon')}</span><b>${dSoon}</b></div></button>` : ''}`;
}
function bindStats() {
  if ($('#stDue')) $('#stDue').onclick = () => { tab = 'due'; ui.dueFilter = 'soon'; render(); };
  $$('[data-sp]').forEach(b => b.onclick = () => { ui.statP = b.dataset.sp; render(); });
  $$('[data-sshift]').forEach(b => b.onclick = () => { const k = +b.dataset.sshift, p = ui.statP; ui.statDate = p === 'day' ? addDays(ui.statDate, k) : p === 'week' ? addDays(ui.statDate, 7 * k) : p === 'year' ? addMonths(ui.statDate, 12 * k) : addMonths(ui.statDate.slice(0, 8) + '01', k); render(); });
  $$('[data-client]').forEach(b => b.onclick = () => openClient(idOf(b.dataset.client)));
}

/* ---------- 0.5.0 Google Play in-app update (same as ClimaSnap v3.6.41; state pushed by MainActivity: unk|none|avail|dl|ready|err) ---------- */
let UPD = { s: 'unk' }, updTimer = 0;
const updOn = () => ['avail', 'dl', 'ready'].includes(UPD.s);
function updVer(code) {   // ClimaSnap csVerOf: available versionCode → «0.4.N» (patch + code difference)
  const c = Number(code), cur = Number(UPD.cur), m = String(APP_VERSION).match(/^(\d+)\.(\d+)\.(\d+)(?:-.*)?$/);
  if (!m || !(c > cur) || c - cur > 40) return ''; return m[1] + '.' + m[2] + '.' + (Number(m[3]) + (c - cur));
}
const updT = (k) => { const v = updVer(UPD.code); return v ? t(k, { v }) : t(k + 'N'); };
function updSub() {
  if (UPD.s === 'checking') return t('upChecking');
  if (UPD.s === 'none') return t('upNone') + ' · ' + APP_VERSION;
  if (UPD.s === 'err') return t('upNoPlay');
  if (updOn()) return updT(UPD.s === 'avail' ? 'upAvail' : UPD.s === 'dl' ? 'upDl' : 'upReady');
  return t('version') + ' ' + APP_VERSION;
}
function updBox() {
  if (UPD.s === 'avail') return `<div class="upd-box avail" id="updAv"><span>🎉 ${esc(updT('upAvail'))}</span><button class="upd-btn" id="updGo">${esc(t('upBtn'))}</button></div>`;
  if (UPD.s === 'dl') return `<div class="upd-box dl" id="updDl"><div class="upd-row"><span>${esc(updT('upDl'))}</span><bdi dir="ltr">${num(UPD.p)}%</bdi></div><div class="upd-bar"><i style="width:${num(UPD.p)}%"></i></div></div>`;
  if (UPD.s === 'ready') return `<div class="upd-box rd" id="updRd"><span>✓ ${esc(updT('upReady'))}</span><button class="upd-btn rs" id="updRs">${esc(t('upRestart'))}</button></div>`;
  return '';
}
function updTap() {
  const N = BR();
  if (UPD.s === 'avail' && N && typeof N.startUpdate === 'function') { N.startUpdate(); return; }
  if (UPD.s === 'ready' && N && typeof N.completeUpdate === 'function') { N.completeUpdate(); return; }
  if (UPD.s === 'dl') return;
  if (!N || typeof N.checkUpdate !== 'function') { UPD = Object.assign({}, UPD, { s: 'err' }); updRender(); toast(t('upNoPlay')); return; }   // browser / old wrapper
  UPD = Object.assign({}, UPD, { s: 'checking' }); updRender();
  clearTimeout(updTimer); updTimer = setTimeout(() => { if (UPD.s === 'checking') { UPD = Object.assign({}, UPD, { s: 'err' }); updRender(); toast(t('upNoPlay')); } }, 15000);
  try { N.checkUpdate(); } catch (e) { UPD.s = 'err'; updRender(); }
}
function updRender() { if (!stack.length && tab === 'more') render(); else { const tb = document.querySelector('.tab[data-tab=more] .tic'); if (tb) { const d = tb.querySelector('.upd-dot'); if (updOn() && !d) tb.insertAdjacentHTML('beforeend', '<i class="upd-dot"></i>'); if (!updOn() && d) d.remove(); } } }
window.amOnUpd = o => {
  try { if (typeof o === 'string') o = JSON.parse(o); if (!o || !o.s) return; const was = UPD.s; UPD = o; clearTimeout(updTimer);
    if (was === 'checking' && o.s === 'err') toast(t('upNoPlay')); else if (was === 'checking' && o.s === 'none') toast(t('upNone'));
    updRender(); } catch (e) { }
};
function updInit() { if (isIosNative()) return; try { const N = BR(); if (N && typeof N.updState === 'function') { const st = N.updState(); if (st) window.amOnUpd(st); } } catch (e) { } }


/* ---------- phone calendar meetings (one-way read via AMB; imported as personal events) ---------- */
function parseCalJson(s) { try { return typeof s === 'string' ? JSON.parse(s) : s; } catch (e) { return null; } }
function requestCalPerm() {
  return new Promise(res => {
    const N = BR();
    if (!N) return res(false);
    try { if (typeof N.hasCalendarPermission === 'function' && N.hasCalendarPermission()) return res(true); } catch (e) {}
    if (typeof N.requestCalendarPermission !== 'function') return res(false);
    const prev = window.amOnCalendarPerm;
    let done = false;
    const fin = ok => { if (done) return; done = true; window.amOnCalendarPerm = prev; res(ok === true || ok === 1 || ok === '1'); };
    window.amOnCalendarPerm = fin;
    try { N.requestCalendarPermission(); } catch (e) { fin(false); }
    setTimeout(() => fin(false), 120000);
  });
}
function instToLocal(begin, end) {
  const a = new Date(Number(begin)), b = new Date(Number(end));
  const date = ds(a);
  const start = fromMin(a.getHours() * 60 + a.getMinutes());
  let endStr = ds(b) === date ? fromMin(b.getHours() * 60 + b.getMinutes()) : '24:00';
  if (toMin(endStr) <= toMin(start)) endStr = fromMin(Math.min(24 * 60 - 5, toMin(start) + 60));
  return { date, start, end: endStr };
}
async function applyGcalEvents(list) {
  const items = [];
  for (const x of list || []) {
    if (!x || x.allDay) continue;
    const begin = Number(x.begin), evEndMs = Number(x.end);
    if (!begin || !evEndMs || evEndMs <= begin) continue;
    const eventId = String(x.eventId || x.id || '');
    if (!eventId) continue;
    // Split at local midnight, including 23/25 hour days. Keep the original occurrence key.
    if (!Number.isFinite(begin) || !Number.isFinite(evEndMs)) continue;
    for (let cursor = begin, part = 0; cursor < evEndMs && part < 400; part++) {
      const next = new Date(cursor); next.setHours(24,0,0,0);
      if (!(+next > cursor)) break;
      const loc = instToLocal(cursor, Math.min(+next, evEndMs));
      cursor = +next;
      items.push({
      calKey: gcalKeyOf(eventId, begin) + (part ? '/' + loc.date : ''), eventId, begin,
      title: String(x.title || '').trim() || t('personalEvent'),
      date: loc.date, start: loc.start, end: loc.end,
      place: String(x.place || x.location || '').trim(),
      calendarId: String(x.calendarId || ''),
      calendarName: String(x.calendarName || ''),
      account: String(x.account || '')
      });
    }
  }
  const incomingKeys = new Set(items.map(i => i.calKey));
  const all = Repo.cache.events || [];
  const byKey = new Map();
  all.forEach(e => { if (e && e.source === 'gcal' && e.calKey) byKey.set(String(e.calKey), e); });
  const live = all.filter(e => e && e.source === 'gcal' && !e.deleted);
  const unmatched = live.filter(e => !incomingKeys.has(String(e.calKey)));
  const used = new Set();
  for (const it of items) {
    let row = byKey.get(it.calKey);
    if (!row) {
      const orphans = unmatched.filter(e => String(e.eventId) === it.eventId && !used.has(e.id));
      const incomingSame = items.filter(x => x.eventId === it.eventId && !byKey.has(x.calKey));
      if (orphans.length === 1 && incomingSame.length === 1) { row = orphans[0]; used.add(row.id); }
    }
    const next = {
      id: row ? row.id : uuid(),
      title: it.title, date: it.date, start: it.start, end: it.end,
      note: (row && row.source === 'gcal' && row.note) || '',
      place: it.place, source: 'gcal', calKey: it.calKey, eventId: it.eventId, begin: it.begin,
      calendarId: it.calendarId, calendarName: it.calendarName, account: it.account
    };
    if (!row || row.deleted || Object.keys(next).some(k=>row[k]!==next[k])) await Repo.save('events', next);
  }
  for (const e of unmatched) { if (!used.has(e.id)) await Repo.remove('events', e.id); }
}
async function syncGcal(opts) {
  opts = opts || {};
  if (!hasCalBridge()) return { ok: false, reason: 'nobridge' };
  const g = gcalSettings();
  if (!g.on) return { ok: false, reason: 'off' };
  const N = BR();
  let perm = false;
  try { perm = typeof N.hasCalendarPermission === 'function' && !!N.hasCalendarPermission(); } catch (e) { perm = false; }
  if (!perm) return { ok: false, reason: 'perm' };
  const ids = (g.calendarIds || []).map(String).filter(Boolean);
  if (!ids.length) return { ok: false, reason: 'nocal' };
  const from = Date.now() - 864e5, to = Date.now() + 60 * 864e5;
  let raw;
  try { raw = N.listCalendarEvents(JSON.stringify(ids), from, to); } catch (e) { return { ok: false, reason: 'err' }; }
  const data = parseCalJson(raw);
  if (data == null) return { ok: false, reason: 'err' };
  if (data && data.error) return { ok: false, reason: data.error };
  const incoming = Array.isArray(data) ? data : (data.events || []);
  await applyGcalEvents(incoming);
  // The calendar is device-local. Its refresh time is not a business data change.
  if (!opts.quiet) toast(t('gcalSynced'));
  return { ok: true, n: incoming.length };
}
function loadCalendars() {
  const N = BR();
  if (!hasCalBridge()) return [];
  try {
    if (typeof N.hasCalendarPermission === 'function' && !N.hasCalendarPermission()) return [];
    const data = parseCalJson(N.listCalendars());
    return Array.isArray(data) ? data : [];
  } catch (e) { return []; }
}
async function setGcalOn(on) {
  const g = gcalSettings();
  if (on) {
    const ok = await requestCalPerm();
    if (!ok) { g.on = false; await Repo.saveSettings(S()); toast(t('gcalPermDenied')); return false; }
    g.on = true;
    await Repo.saveSettings(S());
    if (g.calendarIds.length) await syncGcal({ quiet: true });
    return true;
  }
  const imported = events().filter(isGcalEvent);
  g.on = false;
  await Repo.saveSettings(S());
  if (imported.length) {
    const del = await confirmBox(t('gcalDelQ'), t('gcalDelText'), t('gcalDelOk'), true);
    if (del) { for (const e of imported) await Repo.remove('events', e.id); }
  }
  return true;
}
SCREENS.gcal = el => {
  const g = gcalSettings();
  const bridge = hasCalBridge();
  const cals = bridge ? loadCalendars() : [];
  const selected = new Set((g.calendarIds || []).map(String));
  const perm = (() => { try { return !!(bridge && BR().hasCalendarPermission && BR().hasCalendarPermission()); } catch (e) { return false; } })();
  let body = '';
  if (!bridge) {
    body = `<div class="tip">${ic('info')}<span>${esc(t('gcalBrowser'))}</span></div>`;
  } else {
    body = `<button class="toggle ${g.on ? 'on' : ''}" id="gcalOn"><span>${ic('cal')}<span class="li-m"><b>${esc(t('gcalTitle'))}</b><small>${esc(t('gcalHint'))}</small></span></span><span class="sw"></span></button>`;
    if (g.on && !perm) body += `<div class="tip">${ic('info')}<span>${esc(t('gcalPermDenied'))}</span></div>`;
    if (g.on && perm) {
      body += `<div class="sec-t">${esc(t('gcalCalendars'))}</div>`;
      if (!cals.length) body += `<div class="hint">${esc(t('gcalEmpty'))}</div>`;
      else {
        body += `<div class="hint">${esc(t('gcalPick'))}</div><div class="gcal-list">` + cals.map(c => {
          const id = String(c.id), on = selected.has(id);
          const acc = (c.account || '').trim();
          return `<button type="button" class="toggle ${on ? 'on' : ''}" data-cid="${esc(id)}"><span><span class="li-m"><b>${esc(c.name || id)}</b>${acc ? `<small class="gcal-acc">${esc(acc)}</small>` : ''}</span></span><span class="cb"></span></button>`;
        }).join('') + '</div>';
      }
      body += `<button class="btn full" id="gcalRefresh">${ic('download')}${t('gcalRefresh')}</button>`;
    }
  }
  el.innerHTML = `${scrHead(t('gcalTitle'))}<div class="form" id="scrBody">${body}</div>`;
  bindBack();
  if ($('#gcalOn')) $('#gcalOn').onclick = async () => { await setGcalOn(!gcalSettings().on); renderScreen(); };
  $$('[data-cid]').forEach(b => b.onclick = async () => {
    const g2 = gcalSettings(), id = b.dataset.cid;
    const set = new Set((g2.calendarIds || []).map(String));
    if (set.has(id)) set.delete(id); else set.add(id);
    g2.calendarIds = [...set];
    await Repo.saveSettings(S());
    if (g2.on && g2.calendarIds.length) await syncGcal({ quiet: true });
    else if (g2.on) await applyGcalEvents([]);
    renderScreen();
  });
  if ($('#gcalRefresh')) $('#gcalRefresh').onclick = async () => { const r = await syncGcal(); if (r && r.reason === 'perm') toast(t('gcalPermDenied')); renderScreen(); };
};

/* ---------- more / settings ---------- */
function moreBody() {
  const s = S();
  const item = (id, icon, label, sub, color) => `<button class="mrow" id="${id}"><span class="mi-ic" style="color:${color};background:${color}1a">${ic(icon)}</span><span class="mi-t">${esc(label)}${sub ? `<small>${esc(sub)}</small>` : ''}</span>${ic('fwd', 'flip mu')}</button>`;
  const onDays = s.schedule.map((d, i) => d.on ? i : -1).filter(i => i >= 0);
  return `<div class="biz"><img src="logo.png" alt=""><div><b>${esc(s.businessName || t('appName'))}</b><small>${esc([s.ownerName, s.phone].filter(Boolean).join(' · ') || t('setBizHint'))}</small></div></div>
    <div class="group">${item('mPro', 'star', t('proTitle'), proStatusText(), '#D97706')}</div>
    ${s.onboarded ? '' : `<button class="obbanner" id="mOb">${ic('list')}<span><b>${esc(t('obTitle'))}</b><small>${esc(t('obBanner'))}</small></span>${ic('fwd', 'flip')}</button>`}
    <div class="group">${item('mBiz', 'user', t('business'), s.businessName || t('notSet'), '#2563EB')}
      ${item('mBlocks', 'list', t('blocksTitle'), t('blocksSub', { n: BLOCK_DEFS.filter(d => blockOn(d.k)).length, m: BLOCK_DEFS.length }), '#7C3AED')}
      ${item('mCalset', 'grid', t('calSetTitle'), t('calSetSub', { n: fmtDur(gridStep()), a: String(s.dayStart).padStart(2, '0'), b: String(s.dayEnd).padStart(2, '0') }), '#0EA5E9')}
      ${item('mEvcol', 'grid', t('evColors'), t('evColorsSub'), '#64748B')}
      ${item('mGcal', 'cal', t('gcalTitle'), hasCalBridge() ? (gcalSettings().on ? t('gcalOnSub', { n: gcalSettings().calendarIds.length }) : t('off')) : t('gcalSub'), '#475569')}
      ${FEAT.services ? item('mSvc', 'list', t('servicesCatalog'), t('servicesN', { n: services().length }) + ' · ' + t('materialsN', { n: (s.materials || []).length }), '#0891B2') : ''}
      ${FEAT.schedule ? item('mSched', 'clock', t('workSchedule'), onDays.map(i => wdShort(i)).join(', '), '#0E7490') : ''}
      ${item('mRem', 'bell', t('reminders'), s.notify && s.remindBefore ? t('minBefore', { n: fmtDur(s.remindBefore) }) : t('off'), '#D97706')}
      ${item('mTpl', 'sms', t('templates'), t('templatesSub'), '#16A34A')}</div>
    <div class="group"><div class="gt">${ic('globe')}${t('language')}</div><div class="seg wide lang">${LANGS.map(k => `<button class="${lang === k ? 'on' : ''}" data-lang="${k}">${LANG_NAME[k]}</button>`).join('')}</div>
      <div class="gt">${ic('theme')}${t('theme')}</div><div class="seg wide" id="mTheme">${[['light', t('themeLight')], ['dark', t('themeDark')], ['system', t('themeSystem')]].map(([k, l]) => `<button class="${themePref() === k ? 'on' : ''}" data-theme="${k}">${l}</button>`).join('')}</div>
      ${FEAT.money ? `<div class="gt">${ic('coin')}${t('currency')}</div><div class="seg wide">${CURRENCIES.map(([k, sym]) => `<button class="${cur() === k ? 'on' : ''}" data-cur="${k}"><b>${sym}</b> <small>${k}</small></button>`).join('')}</div>` : ''}
      ${FEAT.schedule ? '' : `<div class="gt">${ic('cal')}${t('weekStarts')}</div><div class="seg wide" id="mWs">${[0, 1, 6].map(k => `<button class="${S().weekStart === k ? 'on' : ''}" data-ws="${k}">${esc(wdLong(k))}</button>`).join('')}</div>`}
      <div class="gt">${ic('phone')}${t('countryCode')}</div><div class="cc"><span class="plus">+</span><input class="inp sm" id="mCC" inputmode="numeric" value="${esc(s.cc || defCC())}"><small class="mu">${t('countryCodeHint')}</small></div></div>
    ${isIosNative() ? '' : `<div class="group">${item('mUpd', 'download', t('upCheck'), updSub(), '#0284C7')}${updBox()}</div>`}
    <div class="group">${item('mBackup', 'download', t('backup'), t('backupSub'), '#0F766E')}${item('mRestore', 'upload', t('restore'), t('restoreSub'), '#475569')}${undoRestoreAt ? item('mUndoR', 'upload', t('undoRestore'), abFmt(Date.parse(undoRestoreAt)), '#B45309') : ''}${abNative() ? item('mAb', 'download', t('abTitle'), abSub(), '#2563EB') : ''}
      ${!clients().length ? item('mDemo', 'play', t('loadDemo'), t('loadDemoSub'), '#DB2777') : ''}</div>
    ${['on','off'].includes(metricsState()) ? '<div class="group">'+item('mMetrics','star',t('metrics'),t(metricsState()==='on'?'metricsOn':'metricsOff'),'#0F766E')+'</div>' : ''}
    <div class="about">AirJob ${esc(APP_VERSION)}${IS_TEST_BUILD ? ' · TEST' : ''} · Denis Air Tech<br><small>${t('offlineNote')}</small></div>`;
}
function metricsState() {
  try { return !DEMO && NATIVE && NATIVE.usageState ? NATIVE.usageState() : 'unconfigured'; } catch (_) { return 'unconfigured'; }
}
function usage(action) {
  try { if (metricsState() === 'on') NATIVE.usageEvent(action); } catch (_) {}
}
window.airUsageChanged = () => { if (tab === 'more' && !stack.length) render(); };
function bindMore() {
  if ($('#mMetrics')) $('#mMetrics').onclick = () => NATIVE.usageToggle();
  $('#mPro').onclick = () => openPaywall();
  $('#mBiz').onclick = () => pushScreen({ type: 'biz' });
  $('#mBlocks').onclick = () => pushScreen({ type: 'blocks' });
  $('#mCalset').onclick = () => pushScreen({ type: 'calset' });
  if ($('#mEvcol')) $('#mEvcol').onclick = () => pushScreen({ type: 'evcolors' });
  if ($('#mGcal')) $('#mGcal').onclick = () => pushScreen({ type: 'gcal' });
  if ($('#mOb')) $('#mOb').onclick = openOnboard;
  if ($('#mSvc')) $('#mSvc').onclick = () => pushScreen({ type: 'services', tab: 'svc' });
  if ($('#mSched')) $('#mSched').onclick = () => pushScreen({ type: 'sched' });
  $('#mRem').onclick = () => pushScreen({ type: 'rem' });
  $('#mTpl').onclick = () => pushScreen({ type: 'tpl' });
  if ($('#mUpd')) $('#mUpd').onclick = updTap;
  if ($('#updGo')) $('#updGo').onclick = e => { e.stopPropagation(); const N = BR(); if (N && typeof N.startUpdate === 'function') N.startUpdate(); };
  if ($('#updRs')) $('#updRs').onclick = e => { e.stopPropagation(); const N = BR(); if (N && typeof N.completeUpdate === 'function') N.completeUpdate(); };
  $('#mBackup').onclick = doBackup; $('#mRestore').onclick = doRestore; if ($('#mUndoR')) $('#mUndoR').onclick = undoLastRestore; if ($('#mAb')) $('#mAb').onclick = () => pushScreen({ type: 'ab' });
  if ($('#mDemo')) $('#mDemo').onclick = async () => { await seedDemo(); render(); toast(t('demoLoaded')); };
  $$('#mTheme [data-theme]').forEach(b => b.onclick = async () => { S().theme = b.dataset.theme; await Repo.saveSettings(S()); applyTheme(); render(); });
  $$('[data-lang]').forEach(b => b.onclick = async () => { lang = b.dataset.lang; S().lang = lang; await Repo.saveSettings(S()); applyLang(); render(); syncReminders(); });
  $$('[data-cur]').forEach(b => b.onclick = async () => { S().currency = b.dataset.cur; _nf = {}; await Repo.saveSettings(S()); render(); });
  $$('#mWs [data-ws]').forEach(b => b.onclick = async () => { S().weekStart = +b.dataset.ws; await Repo.saveSettings(S()); render(); });
  $('#mCC').onchange = async e => { const v = e.target.value.replace(/\D/g, '') || defCC(); e.target.value = v; S().cc = v; S().ccSet = true; await Repo.saveSettings(S()); };
}
/* ---------- interface blocks (v0.3.9, as the NailBook constructor) ---------- */
const blkToggle = (d, on, attr, hint) => `<button class="toggle ${on ? 'on' : ''}" ${attr}="${d.k}"><span>${ic(d.icon)}<span class="li-m"><b>${esc(t('blk_' + d.k))}</b>${hint ? `<small>${esc(t('blkHint_' + d.k))}</small>` : ''}</span></span><span class="cb"></span></button>`;
async function flipBlock(k) { const s = S(); ensureBlocks(s); s.blocks[k] = s.blocks[k] === false; await Repo.saveSettings(s); syncReminders(); }
function proStatusText() {
  const s = S();
  if (s.proPending && !isPro()) return t('proPending');
  if (s.proLifetime) return t('proLifetime');
  if (s.proSub) return t('proSubActive') + (s.proPlan ? ' · ' + t(s.proPlan === 'yearly' ? 'proYear' : 'proMonth') : '');
  return isTrialActive() ? t('proTrialLeft', { n: trialDaysLeft() }) : t('proTrialOver') + ' · ' + t('proFreeUsed', { a: clients().length, n: FREE_CLIENT_LIMIT });
}
SCREENS.paywall = (el, s) => {
  const pro = isPro();
  const card = (plan, title, note) => `<button class="pro-card${plan === 'yearly' ? ' best' : ''}" data-plan="${plan}"><span class="li-m"><b>${esc(title)}</b>${note ? `<small>${esc(note)}</small>` : ''}</span><span class="pro-price" dir="ltr">${esc(priceOf(plan))}</span></button>`;
  el.innerHTML = `${scrHead(t('proTitle'))}<div class="form pro-screen" id="scrBody">
    <div class="pro-hero"><span class="pro-badge">${ic('star')}</span><h2>${esc(t('proTitle'))}</h2><p>${esc(t('proSub'))}</p>
      <div class="pro-status" id="proStatus">${esc(proStatusText())}</div></div>
    ${s.reason === 'limit' ? `<div class="tip warn" id="proLimit">${ic('info')}<span><b>${esc(t('proLimitTitle'))}</b><br>${esc(t('proLimitText', { n: FREE_CLIENT_LIMIT }))}</span></div>` : ''}
    ${pro || S().proPending ? '' : `<div class="pro-cards">${card('monthly', t('proMonth'), '')}${card('yearly', t('proYear'), t('proYearSave'))}${card('lifetime', t('proLife'), '')}</div>`}
    <button class="btn full" id="proRestore">${ic('upload')}${t('proRestore')}</button>
    <div class="pro-links"><a href="#" id="proPriv">${esc(t('proPrivacy'))}</a><span>·</span><a href="#" id="proTerms">${esc(t('proTerms'))}</a></div></div>`;
  bindBack();
  $$('[data-plan]').forEach(b => b.onclick = () => buyPro(b.dataset.plan));
  $('#proRestore').onclick = restorePro;
  $('#proPriv').onclick = e => { e.preventDefault(); openUrl(PRO_PRIVACY); };
  $('#proTerms').onclick = e => { e.preventDefault(); openUrl(PRO_TERMS); };
};
SCREENS.blocks = el => {
  const b = S().blocks || {};
  el.innerHTML = `${scrHead(t('blocksTitle'))}<div class="form" id="scrBody"><div class="hint">${t('blocksHint')}</div>
    ${BLOCK_DEFS.map(d => blkToggle(d, b[d.k] !== false, 'data-blk', true)).join('')}
    <button class="btn pri full big" id="blkDone">${ic('check')}${t('doneBtn')}</button></div>`;
  bindBack();
  $$('[data-blk]').forEach(x => x.onclick = async () => { await flipBlock(x.dataset.blk); renderScreen(); });
  $('#blkDone').onclick = () => { popScreen(); toast(t('saved')); };
};
/* ---------- calendar display: grid step, hours, row heights, start view ---------- */
const nearestIdx = (arr, v) => arr.reduce((bi, x, i) => Math.abs(x - v) < Math.abs(arr[bi] - v) ? i : bi, 0);
SCREENS.calset = el => {
  const s = S(), st = gridStep(), h0 = s.dayStart == null ? 7 : num(s.dayStart), h1 = s.dayEnd == null ? 21 : num(s.dayEnd);
  const szN = ['szS', 'szM', 'szL'], hp = v => num((s.calZoom || {})[v]) || ZOOM.def[v];
  const mz = num((s.calZoom || {}).month), mi = mz > 0.5 ? nearestIdx(ROW_PRESETS.month, mz) : 0;
  const hOpt = (from, to, sel) => Array.from({ length: to - from + 1 }, (_, i) => from + i).map(h => `<option value="${h}" ${h === sel ? 'selected' : ''}>${String(h).padStart(2, '0')}:00</option>`).join('');
  const seg = (id, items, on) => `<div class="seg wide" id="${id}">${items.map(([k, l]) => `<button class="${k === on ? 'on' : ''}" data-v="${k}">${esc(l)}</button>`).join('')}</div>`;
  el.innerHTML = `${scrHead(t('calSetTitle'))}<div class="form" id="scrBody">
    <div class="sec-t">${t('gridStep')}</div>${seg('csStep', GRID_STEPS.map(k => [k, fmtDur(k)]), st)}<div class="hint">${t('gridStepHint')}</div>
    <div class="sec-t">${t('dayHours')}</div>
    <div class="row2"><div class="fld"><label>${t('hFrom')}</label><select class="inp" id="csH0">${hOpt(0, 12, h0)}</select></div><div class="fld"><label>${t('hTo')}</label><select class="inp" id="csH1">${hOpt(13, 24, h1)}</select></div></div>
    <div class="hint">${t('dayHoursHint')}</div>
    <div class="sec-t">${t('rowDay')}</div>${seg('csDay', szN.map((k, i) => [i, t(k)]), nearestIdx(ROW_PRESETS.day, hp('day')))}
    <div class="sec-t">${t('rowWeek')}</div>${seg('csWeek', szN.map((k, i) => [i, t(k)]), nearestIdx(ROW_PRESETS.week, hp('week')))}
    <div class="sec-t">${t('rowMonth')}</div>${seg('csMonth', ['szAuto', 'szM', 'szL'].map((k, i) => [i, t(k)]), mi)}
    <div class="hint">${t('rowHint')}</div>
    <div class="sec-t">${t('startView')}</div>${seg('csView', ['month', 'week', 'day'].map(v => [v, t(v)]), s.startView || 'month')}
    <div class="sec-t">${t('weekStarts')}</div>${seg('csWs', [0, 1, 6].map(k => [k, wdLong(k)]), s.weekStart)}
    <button class="btn full" id="csReset">${ic('back')}${t('calSetReset')}</button>
    <button class="btn pri full big" id="csDone">${ic('check')}${t('doneBtn')}</button></div>`;
  bindBack();
  const save = async () => { await Repo.saveSettings(S()); renderScreen(); };
  const zoomSet = (v, px) => { S().calZoom = Object.assign({}, S().calZoom, { [v]: px }); };
  $$('#csStep [data-v]').forEach(b => b.onclick = () => { S().slot = +b.dataset.v; save(); });
  $('#csH0').onchange = e => { S().dayStart = +e.target.value; save(); };
  $('#csH1').onchange = e => { S().dayEnd = +e.target.value; save(); };
  $$('#csDay [data-v]').forEach(b => b.onclick = () => { zoomSet('day', ROW_PRESETS.day[+b.dataset.v]); save(); });
  $$('#csWeek [data-v]').forEach(b => b.onclick = () => { zoomSet('week', ROW_PRESETS.week[+b.dataset.v]); save(); });
  $$('#csMonth [data-v]').forEach(b => b.onclick = () => { zoomSet('month', ROW_PRESETS.month[+b.dataset.v]); save(); });
  $$('#csView [data-v]').forEach(b => b.onclick = () => { S().startView = b.dataset.v; save(); });
  $$('#csWs [data-v]').forEach(b => b.onclick = () => { S().weekStart = +b.dataset.v; save(); });
  $('#csReset').onclick = () => { Object.assign(S(), { slot: 30, dayStart: 7, dayEnd: 21, startView: 'month' }); S().calZoom = {}; save(); toast(t('saved')); };
  $('#csDone').onclick = () => { popScreen(); toast(t('saved')); };
};
function evColorRows() {
  const rows = [
    { key: 'installation', label: jt('installation'), current: typePaint('installation'), selected: eventColorId('installation') },
    { key: 'repair', label: jt('repair'), current: typePaint('repair'), selected: eventColorId('repair') }
  ];
  for (const name of customTypes()) {
    rows.push({ key: 'custom', name, label: name, current: customPaint(name), selected: eventColorId('custom', name) });
  }
  if (blockOn('events')) {
    const p = personalPaint();
    rows.push({ key: 'personal', label: t('personalEvent'), current: p, selected: eventColorId('personal') || 'slate' });
  }
  return rows;
}
SCREENS.evcolors = el => {
  const swatch = (row, id, paint, title) => {
    const on = (row.selected || '') === (id || '');
    const cls = 'evc-sw' + (id ? ' tint-' + id : '') + (on ? ' on' : '');
    const key = row.key === 'custom' ? `data-evck="custom" data-evcn="${esc(row.name)}"` : `data-evck="${row.key}"`;
    return `<button type="button" class="${cls}" ${key} data-tid="${id || ''}" style="${paintStyle(paint)}" title="${esc(title)}" aria-label="${esc(title)}" aria-pressed="${on}"></button>`;
  };
  const body = evColorRows().map(row => {
    const defPaint = row.key === 'custom'
      ? { bg: ctColor(row.name), ink: '#fff', tint: '' }
      : { bg: JT_COLOR[row.key] || CUSTOM_COLOR, ink: '#fff', tint: '' };
    const showDef = row.key !== 'personal';
    const tints = EVENT_TINTS.map(tn => swatch(row, tn.id, paintFromId(tn.id, tn.light, tn.inkL), tn.id)).join('');
    const defBtn = showDef ? swatch({ ...row, selected: row.selected || '' }, '', defPaint, t('evColorsDefault')) : '';
    return `<div class="evc-block"><div class="evc-lab"><i style="${paintStyle(row.current)}" class="${tintCls(row.current).trim()}"></i>${esc(row.label)}</div><div class="evc-row">${defBtn}${tints}</div></div>`;
  }).join('');
  el.innerHTML = `${scrHead(t('evColors'))}<div class="form" id="scrBody">${body}</div>`;
  bindBack();
  $$('#scrBody [data-evck]').forEach(b => b.onclick = async () => {
    await setEventColor(b.dataset.evck, b.dataset.tid, b.dataset.evcn);
    renderScreen();
  });
};

/* ---------- first-run setup: language -> business -> blocks (fresh installs only) ---------- */
function openOnboard() { pushScreen({ type: 'onboard', step: 0, beforeBack() { if (this.step > 0) { this.step--; renderScreen(); return false; } return true; } }); }
SCREENS.onboard = (el, sc) => {
  const s = S(), steps = ['obStepLang', 'obStepBiz', 'obStepBlocks'], k = sc.step || 0, b = s.blocks || {};
  const body = k === 0 ? `<div class="hint">${t('obLangHint')}</div><div class="seg wide lang">${LANGS.map(l => `<button class="${lang === l ? 'on' : ''}" data-olang="${l}">${LANG_NAME[l]}</button>`).join('')}</div>`
    : k === 1 ? `<div class="hint">${t('obBizHint')}</div>
      <div class="fld"><label>${t('businessName')}</label><input class="inp" id="obBiz" value="${esc(s.businessName)}" placeholder="${t('businessNamePh')}"></div>
      <div class="fld"><label>${t('ownerName')}</label><input class="inp" id="obOwner" value="${esc(s.ownerName)}"></div>
      <div class="fld"><label>${t('phone')}</label><input class="inp" id="obPhone" type="tel" dir="ltr" value="${esc(s.phone)}"></div>`
    : `<div class="hint">${t('obBlocksHint')}</div>${BLOCK_DEFS.map(d => blkToggle(d, b[d.k] !== false, 'data-oblk', false)).join('')}`;
  el.innerHTML = `<header class="hdr"><h1>${esc(t('obTitle'))}</h1></header><div class="form" id="scrBody">
    <div class="ob-steps">${steps.map((x, i) => `<span class="ob-step ${i === k ? 'on' : i < k ? 'done' : ''}">${i < k ? '✓ ' : (i + 1) + '. '}${esc(t(x))}</span>`).join('')}</div>
    ${body}
    <div class="row2 ob-nav">${k > 0 ? `<button class="btn big" id="obBack">${ic('back', 'flip')}${t('back')}</button>` : ''}<button class="btn pri big" id="obNext">${k < 2 ? t('obNext') : ic('check') + t('obFinish')}${k < 2 ? ic('fwd', 'flip') : ''}</button></div></div>`;
  const keepBiz = () => { if ($('#obBiz')) { s.businessName = $('#obBiz').value.trim(); s.ownerName = $('#obOwner').value.trim(); s.phone = $('#obPhone').value.trim(); } };
  if ($('#obBiz')) ['#obBiz', '#obOwner', '#obPhone'].forEach(q => $(q).oninput = keepBiz);   // hardware back keeps what was typed
  $$('[data-olang]').forEach(x => x.onclick = async () => { const l = x.dataset.olang; lang = l; s.lang = l; await Repo.saveSettings(s); applyLang(); render(); renderScreen(); });
  $$('[data-oblk]').forEach(x => x.onclick = async () => { await flipBlock(x.dataset.oblk); renderScreen(); });
  if ($('#obBack')) $('#obBack').onclick = async () => { keepBiz(); await Repo.saveSettings(s); sc.step = k - 1; renderScreen(); };
  $('#obNext').onclick = async () => {
    keepBiz();
    if (k < 2) { await Repo.saveSettings(s); sc.step = k + 1; renderScreen(); return; }
    s.onboarded = true; await Repo.saveSettings(s); popScreen(stack.length); syncReminders(); toast(t('obDone'));
  };
};
SCREENS.biz = el => {
  const s = S();
  el.innerHTML = `${scrHead(t('business'))}<div class="form" id="scrBody">
    <div class="fld"><label>${t('businessName')}</label><input class="inp" id="bName" value="${esc(s.businessName)}" placeholder="${t('businessNamePh')}"></div>
    <div class="fld"><label>${t('ownerName')}</label><input class="inp" id="bOwner" value="${esc(s.ownerName)}"></div>
    <div class="fld"><label>${t('bizPhone')}</label><input class="inp" id="bPhone" type="tel" dir="ltr" value="${esc(s.phone)}"></div>
    <div class="hint">${t('bizHint')}</div><button class="btn pri full big" id="bSave">${ic('check')}${t('save')}</button></div>`;
  bindBack();
  $('#bSave').onclick = async () => { Object.assign(s, { businessName: $('#bName').value.trim(), ownerName: $('#bOwner').value.trim(), phone: $('#bPhone').value.trim() }); await Repo.saveSettings(s); popScreen(); toast(t('saved')); };
};
SCREENS.services = (el, s) => {
  const list = services(), mats = S().materials || [];
  const body = s.tab === 'svc'
    ? JOB_TYPES.filter(k => list.some(x => x.type === k)).map(k => `<div class="mgrp" style="--c:${JT_COLOR[k]}">${esc(jt(k))}</div>` + list.filter(x => x.type === k).map(x => `<button class="row svc ${x.active === false ? 'dim' : ''}" data-svc="${x.id}"><span class="hdot" style="background:${JT_COLOR[k]}"></span><div class="li-m"><b>${esc(x.name)}</b><small>${fmtDur(x.duration)}</small></div><b class="amt">${money(x.price)}</b></button>`).join('')).join('') || `<div class="empty sm">${t('noServicesYet')}</div>`
    : mats.map((m, i) => `<button class="row" data-matr="${i}"><span class="uic">${ic('box')}</span><div class="li-m"><b>${esc(m.name)}</b><small>${t('perUnit', { u: m.unit })}${m.cost ? ' · ' + t('costPrice') + ' ' + money(m.cost) : ''}</small></div><b class="amt">${money(m.price)}</b></button>`).join('') || `<div class="empty sm">—</div>`;
  el.innerHTML = `${scrHead(t('servicesCatalog'))}<div class="form" id="scrBody">
    <div class="seg wide"><button class="${s.tab === 'svc' ? 'on' : ''}" data-stab="svc">${t('services')}</button><button class="${s.tab === 'mat' ? 'on' : ''}" data-stab="mat">${t('materials')}</button></div>
    ${s.tab === 'svc' ? `<div class="hint">${t('svcHint')}</div>` : `<div class="hint">${t('matHint')}</div>`}${body}
    <button class="btn pri full" id="sAdd">${ic('plus')}${s.tab === 'svc' ? t('newService') : t('newMaterial')}</button>
    ${s.tab === 'svc' ? `<button class="btn full ghost" id="sPreset">${ic('list')}${t('addPresets')}</button>` : ''}</div>`;
  bindBack();
  $$('[data-stab]').forEach(b => b.onclick = () => { s.tab = b.dataset.stab; renderScreen(); });
  $$('[data-svc]').forEach(b => b.onclick = () => openServiceForm(b.dataset.svc));
  $$('[data-matr]').forEach(b => b.onclick = () => materialDialog(+b.dataset.matr));
  $('#sAdd').onclick = () => s.tab === 'svc' ? openServiceForm() : materialDialog(-1);
  if ($('#sPreset')) $('#sPreset').onclick = async () => { const ex = new Set(list.map(x => x.name)); for (const p of presetServices(lang, cur())) if (!ex.has(p.name)) await Repo.save('services', p); renderScreen(); toast(t('saved')); };
};
function openServiceForm(id) {
  const x = hasId(id) ? Repo.get('services', id) : { id: uuid(), name: '', type: 'service', price: '', duration: 60, active: true };
  modal(`<h3>${hasId(id) ? t('editService') : t('newService')}</h3>
    <input class="inp" id="svN" value="${esc(x.name)}" placeholder="${t('serviceNamePh')}">
    <div class="chips">${JOB_TYPES.map(k => `<button class="ch tp ${x.type === k ? 'on' : ''}" data-svt="${k}" style="--c:${JT_COLOR[k]}">${esc(jt(k))}</button>`).join('')}</div>
    <div class="row2"><div class="fld"><label>${t('price')}, ${curSym()}</label><input class="inp" id="svP" inputmode="decimal" value="${esc(x.price)}"></div><div class="fld"><label>${t('durationMin')}</label><input class="inp" id="svD" inputmode="numeric" value="${esc(x.duration)}"></div></div>
    ${hasId(id) ? `<button class="toggle ${x.active !== false ? 'on' : ''}" id="svA"><span>${t('activeService')}</span><span class="sw"></span></button>` : ''}
    <div class="acts">${hasId(id) ? `<button class="btn dan" id="svDel">${ic('trash')}</button>` : ''}<button class="btn" id="svNo">${t('cancel')}</button><button class="btn pri" id="svOk">${t('save')}</button></div>`);
  let type = x.type, active = x.active !== false;
  $$('[data-svt]').forEach(b => b.onclick = () => { type = b.dataset.svt; $$('[data-svt]').forEach(z => z.classList.toggle('on', z === b)); });
  if ($('#svA')) $('#svA').onclick = () => { active = !active; $('#svA').classList.toggle('on', active); };
  $('#svNo').onclick = closeModal;
  if ($('#svDel')) $('#svDel').onclick = async () => { await Repo.remove('services', x.id); closeModal(); renderScreen(); };
  $('#svOk').onclick = async () => { const n = $('#svN').value.trim(); if (!n) { $('#svN').focus(); return; } await Repo.save('services', Object.assign({}, x, { name: n, type, price: num($('#svP').value), duration: Math.max(5, num($('#svD').value) || 60), active })); closeModal(); if (stack.length) renderScreen(); };
}
function materialDialog(i) {
  const mats = S().materials = S().materials || [], m = i >= 0 ? mats[i] : { id: uuid(), name: '', unit: t('mUnitPcs'), price: '' };
  modal(`<h3>${i >= 0 ? t('editMaterial') : t('newMaterial')}</h3><input class="inp" id="mtN" value="${esc(m.name)}" placeholder="${t('material')}">
    <div class="row3 m3"><div class="fld"><label>${t('unitOfMeasure')}</label><input class="inp" id="mtU" value="${esc(m.unit)}" list="dlUnits"></div><div class="fld"><label>${t('price')}, ${curSym()}</label><input class="inp" id="mtP" inputmode="decimal" value="${esc(m.price)}"></div><div class="fld"><label>${t('costPrice')}, ${curSym()}</label><input class="inp" id="mtC" inputmode="decimal" value="${esc(m.cost || '')}"></div></div>
    <div class="hint">${t('costHint')}</div>
    <datalist id="dlUnits">${['mUnitM', 'mUnitKg', 'mUnitPcs', 'mUnitL'].map(k => `<option value="${esc(t(k))}">`).join('')}</datalist>
    <div class="acts">${i >= 0 ? `<button class="btn dan" id="mtDel">${ic('trash')}</button>` : ''}<button class="btn" id="mtNo">${t('cancel')}</button><button class="btn pri" id="mtOk">${t('save')}</button></div>`);
  $('#mtNo').onclick = closeModal;
  if ($('#mtDel')) $('#mtDel').onclick = async () => { mats.splice(i, 1); await Repo.saveSettings(S()); closeModal(); renderScreen(); };
  $('#mtOk').onclick = async () => { const n = $('#mtN').value.trim(); if (!n) return; const v = { id: m.id, name: n, unit: $('#mtU').value.trim(), price: num($('#mtP').value), cost: num($('#mtC').value) }; if (i >= 0) mats[i] = v; else mats.push(v); await Repo.saveSettings(S()); closeModal(); renderScreen(); };
}
SCREENS.sched = (el, s) => {
  S().schedule = S().schedule.map(normSchedDay);
  const sc = S().schedule, order = Array.from({ length: 7 }, (_, i) => (i + S().weekStart) % 7), offs = (S().daysOff || []).filter(d => d >= addDays(today(), -1)).sort();
  const dayCard = i => { const d = sc[i];
    const sub = !d.on ? t('dayOff') : d.hours && d.start && d.end ? rng(d.start, d.end) : t('allDay');
    return `<div class="sday ${d.on ? '' : 'off'}"><button class="toggle ${d.on ? 'on' : ''}" data-son="${i}"><span><b>${esc(wdLong(i))}</b><small>${esc(sub)}${d.on && d.breaks.length ? ' · ' + t('breaksN', { n: d.breaks.length }) : ''}</small></span><span class="sw"></span></button>
      ${d.on ? `<div class="stimes">
        <div class="seg sm2"><button class="${d.hours ? '' : 'on'}" data-shrs="${i}:0">${t('allDay')}</button><button class="${d.hours ? 'on' : ''}" data-shrs="${i}:1">${t('setHours')}</button></div>
        ${d.hours ? `<label>${t('work')}<span>${pickEl('time', { cls: 'sm', data: `data-sk="${i}:start"`, value: d.start })}<i>–</i>${pickEl('time', { cls: 'sm', data: `data-sk="${i}:end"`, value: d.end })}</span></label>` : ''}
        ${d.breaks.map((br, k) => `<label>${t('break')}<span>${pickEl('time', { cls: 'sm', data: `data-sb="${i}:${k}:s"`, value: br.s })}<i>–</i>${pickEl('time', { cls: 'sm', data: `data-sb="${i}:${k}:e"`, value: br.e })}<button class="ib" data-sbx="${i}:${k}">${ic('trash')}</button></span></label>`).join('')}
        <button class="link sadd" data-sba="${i}">${ic('plus')}${t('addBreak')}</button></div>` : ''}</div>`; };
  el.innerHTML = `${scrHead(t('workSchedule'))}<div class="form" id="scrBody">
    <div class="hint">${t('schedHint')}</div>
    ${order.map(dayCard).join('')}
    <div class="sec-t">${t('weekStarts')}</div><div class="seg wide">${[0, 1, 6].map(k => `<button class="${S().weekStart === k ? 'on' : ''}" data-ws="${k}">${esc(wdLong(k))}</button>`).join('')}</div>
    <div class="sec-t">${t('slotStep')}</div><div class="seg wide">${[15, 30, 60].map(k => `<button class="${(S().slot || 30) === k ? 'on' : ''}" data-slot="${k}">${fmtDur(k)}</button>`).join('')}</div>
    <div class="sec-t">${t('daysOff')}</div><div class="hint">${t('daysOffHint')}</div>
    <div class="chips">${offs.map(d => `<button class="ch on" data-offx="${d}">${esc(fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' }))} ×</button>`).join('')}</div>
    <div class="row2 off3">${pickEl('date', { id: 'offA', cls: 'sm' })}${pickEl('date', { id: 'offB', cls: 'sm' })}<button class="btn pri" id="offAdd">${ic('plus')}</button></div></div>`;
  bindBack();
  const save = async () => { await Repo.saveSettings(S()); };
  $$('[data-son]').forEach(b => b.onclick = async () => { const d = sc[+b.dataset.son]; d.on = !d.on; await save(); renderScreen(); });
  $$('[data-shrs]').forEach(b => b.onclick = async () => { const [i, v] = b.dataset.shrs.split(':'), d = sc[+i]; d.hours = v === '1'; if (d.hours && !d.start) { d.start = '08:00'; d.end = '18:00'; } await save(); renderScreen(); });
  $$('[data-sk]').forEach(i => i.onchange = async () => { const [d, k] = i.dataset.sk.split(':'); sc[+d][k] = i.value; await save(); });
  $$('[data-sb]').forEach(i => i.onchange = async () => { const [d, k, f] = i.dataset.sb.split(':'); sc[+d].breaks[+k][f] = i.value; await save(); });
  $$('[data-sbx]').forEach(b => b.onclick = async () => { const [d, k] = b.dataset.sbx.split(':'); sc[+d].breaks.splice(+k, 1); await save(); renderScreen(); });
  $$('[data-sba]').forEach(b => b.onclick = async () => { const d = sc[+b.dataset.sba]; d.breaks.push({ s: '13:00', e: '14:00' }); await save(); renderScreen(); });
  $$('[data-ws]').forEach(b => b.onclick = async () => { S().weekStart = +b.dataset.ws; await save(); renderScreen(); });
  $$('[data-slot]').forEach(b => b.onclick = async () => { S().slot = +b.dataset.slot; await save(); renderScreen(); });
  $$('[data-offx]').forEach(b => b.onclick = async () => { S().daysOff = S().daysOff.filter(x => x !== b.dataset.offx); await save(); renderScreen(); });
  $('#offAdd').onclick = async () => { const a = $('#offA').value; let b = $('#offB').value || a; if (!a) return; if (b < a) b = a; const set = new Set(S().daysOff || []); for (let d = a, n = 0; d <= b && n < 120; d = addDays(d, 1), n++) set.add(d); S().daysOff = [...set]; await save(); renderScreen(); };
};
SCREENS.rem = el => {
  const s = S();
  el.innerHTML = `${scrHead(t('reminders'))}<div class="form" id="scrBody">
    <button class="toggle ${s.notify ? 'on' : ''}" id="rOn"><span>${ic('bell')}${t('notifyMe')}</span><span class="sw"></span></button>
    ${s.notify && exactDenied() ? `<div class="tip" id="rExact">${ic('info')}<span>${t('exactOff')}</span></div><button class="btn full" id="rExactGo">${t('exactOpen')}</button>` : ''}
    <div class="fld"><label>${t('remindDefault')}</label><select class="inp" id="rBefore">${remindOpts(s.remindBefore)}</select></div>
    <div class="hint">${t('remindHint')}</div>
    <div class="fld"><label>${t('defaultInterval')}</label><select class="inp" id="rIv">${[3, 6, 12, 24].map(m => `<option value="${m}" ${num(s.serviceInterval) === m ? 'selected' : ''}>${t('everyN', { n: m })}</option>`).join('')}</select></div>
    <div class="hint">${t('intervalHint')}</div>
    ${NATIVE ? `<button class="btn full" id="rTest">${ic('bell')}${t('testNotif')}</button>` : `<div class="tip">${ic('info')}<span>${t('notifBrowser')}</span></div>`}</div>`;
  bindBack();
  $('#rOn').onclick = async () => { s.notify = !s.notify; await Repo.saveSettings(s); if (s.notify && NATIVE && NATIVE.askNotify) NATIVE.askNotify(); syncReminders(); renderScreen(); };
  if ($('#rExactGo')) $('#rExactGo').onclick = openExactSettings;
  $('#rBefore').onchange = async e => { s.remindBefore = num(e.target.value); await Repo.saveSettings(s); };
  $('#rIv').onchange = async e => { s.serviceInterval = num(e.target.value); await Repo.saveSettings(s); };
  if ($('#rTest')) $('#rTest').onclick = () => { if (NATIVE.askNotify) NATIVE.askNotify(); NATIVE.setReminders(JSON.stringify(reminderList().concat([{ id: 999999, at: Date.now() + 5000, title: t('appName'), text: t('testNotifText') }]))); toast(t('testNotifSent')); };
};
const TPLS = ['reminder_he', 'reminder_ru', ...(FEAT.statuses ? ['onway'] : []), 'due_he', 'due_ru', ...(FEAT.payments ? ['debt'] : [])];
const tplML = k => { const m = /^(reminder|due)_(he|ru)$/.exec(k); return m ? { kind: m[1], L: m[2] } : null; };
const tplDef = k => { const m = tplML(k); return m ? msgTplDefault(m.kind, m.L) : t('tpl_' + k); };
const tplLabel = k => { const m = tplML(k); return m ? `${t('tplName_' + m.kind)} — ${m.L === 'he' ? 'עברית' : 'Русский'}` : t('tplName_' + k); };
SCREENS.tpl = el => {
  const s = S(); s.templates = s.templates || {};
  el.innerHTML = `${scrHead(t('templates'))}<div class="form" id="scrBody"><div class="hint">${t('tplHint')}</div>
    ${TPLS.map(k => `<div class="fld"><label>${tplLabel(k)}</label><textarea class="inp tall" data-tpl="${k}" ${tplML(k) ? `dir="${tplML(k).L === 'he' ? 'rtl' : 'ltr'}" lang="${tplML(k).L}"` : ''}>${esc(s.templates[k] || tplDef(k))}</textarea>
      <div class="tpl-f"><span class="mu">${t('tplVars_' + k.replace(/_(he|ru)$/, ''))}</span>${s.templates[k] ? `<button class="link" data-tplr="${k}">${t('resetDefault')}</button>` : ''}</div></div>`).join('')}
    <button class="btn pri full big" id="tSave">${ic('check')}${t('save')}</button></div>`;
  bindBack();
  $$('[data-tplr]').forEach(b => b.onclick = async () => { delete s.templates[b.dataset.tplr]; await Repo.saveSettings(s); renderScreen(); });
  $('#tSave').onclick = async () => { $$('[data-tpl]').forEach(a => { const v = a.value.trim(); if (!v || v === tplDef(a.dataset.tpl)) delete s.templates[a.dataset.tpl]; else s.templates[a.dataset.tpl] = v; }); await Repo.saveSettings(s); popScreen(); toast(t('saved')); };
};

/* ---------- backup / restore ---------- */
async function exportOK(st) {
  return !st.missing || await confirmBox(t('backup'), t('missingExport',{p:st.missing}), t('save'),true);
}
async function offerMaterialRepair(id) {
  const job = Repo.get('jobs',id);
  if (!job) { toast(t('error')); return; }
  const who = [clientName(clientById(job.clientId)),job.date,job.start].filter(Boolean).join(' · ');
  if (await confirmBox(t('backup'),t('repairJobMaterials',{who}),t('edit'))) openJobForm({id});
}
async function backupFailure(e, partial) {
  if (e && hasId(e.materialJobId)) return offerMaterialRepair(e.materialJobId);
  if (!partial && e && e.code === 'photo') {
    if (await confirmBox(t('backup'),t('partialPhoto'),t('save'),true)) return doBackup(true);
    return;
  }
  toast(t('error'));
}
async function doBackup(mode) {
  const partial = mode === true;
  toast(t('processing'));
  let name = `AirJob-${partial?'partial':'backup'}-${today()}.json`;
  // 0.6.18 audit 5: the backup is written in pieces (Repo.exportStream: same file, no single huge string, photos one at a time)
  if (NATIVE && typeof NATIVE.saveBegin === 'function') {
    const tok = NATIVE.saveBegin(); if (!tok) { toast(t('error')); return; }
    try { const meta = await Repo.exportStream(p => NATIVE.saveChunk(tok, p), null, partial); if (meta.missing) name = `AirJob-partial-${today()}.json`; if (!await exportOK(meta)) { NATIVE.saveAbort(tok); return; } } catch (e) { try { NATIVE.saveAbort(tok); } catch (x) {} return backupFailure(e,partial); }
    if (!NATIVE.saveEnd(tok, name)) toast(t('error'));   // the system «save as» dialog -> amOnSaved
    return;
  }
  // 0.6.9 audit 4.4 / 4.6: an unreadable photo -> error message instead of a silent stop
  const parts = []; try { const meta = await Repo.exportStream(p => { parts.push(p); return true; }, null, partial); if (meta.missing) name = `AirJob-partial-${today()}.json`; if (!await exportOK(meta)) return; } catch (e) { return backupFailure(e,partial); }
  if (NATIVE && NATIVE.saveFile) { let json; try { json = parts.join(''); } catch (e) { toast(t('error')); return; } NATIVE.saveFile(name, json); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(parts, { type: 'application/json' })); a.download = name; a.click(); toast(t('backupDone'));
}
window.amOnSaved = s => { if (s === 'ok') toast(t('backupDone')); else if (s === 'err') toast(t('error')); };
function doRestore() {
  if (NATIVE && NATIVE.pickFile) { NATIVE.pickFile(); return; }
  const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.onchange = async () => { const f = i.files[0]; if (f) restoreText(await f.text()); }; i.click();
}
window.amOnFile = (text, info) => { if (text) restoreText(text); else if (info !== 'cancel') toast(t(info === 'big' ? 'backupTooBig' : 'badFile')); };   // 0.6.9 audit 4.4: a too-big file is not called «invalid»
// 0.6.9 audit 4.4: Android streams the picked file in pieces (no 200 MB limit): amOnFileStart → amOnFileChunk… → amOnFileEnd(ok|bad|big|err).
// Each call returns 1 so the native side sends the next piece only after this one is taken (0 = stop).
// 0.6.18 audit 5: the pieces are never joined — BackupReader parses them as they come (any size, photos one at a time).
let _fileReader = null;
window.amOnFileStart = () => { _fileReader = BackupReader(); return 1; };
window.amOnFileChunk = s => { if (!_fileReader) return 0; return _fileReader.push(s) ? 1 : 0; };
window.amOnFileEnd = info => {
  const r = _fileReader; _fileReader = null;
  const e = r && r.failed();
  if (e) { toast(t(memErr(e) ? 'backupTooBig' : 'badFile')); return; }
  if (info !== 'ok' || !r) { window.amOnFile(null, info === 'bad' ? 'err' : info || 'err'); return; }
  restoreGuard(async () => {
    let o, P; try { const x = r.end(); o = x.o; P = Repo.prepareImport(o, { photos: x.photos }); } catch (e2) { toast(t(memErr(e2) ? 'backupTooBig' : 'badFile')); return; }
    await restoreChecked(o, P);
  });
};
// AirMaster = backups made before the rename. 0.6.9 audit 3.1: the whole file is checked before the question (structure, ids, photos)
// 0.6.9 audit 4.4: running out of memory on a huge (valid) file is «too big for this device», not «invalid file»
const memErr = e => e instanceof RangeError || /memory|allocation/i.test(String(e && e.message));
function restoreText(text) { return restoreGuard(() => restoreText2(text)); }
async function restoreGuard(fn) {
  if (_restoreBusy) return;   // 0.6.17: one restore at a time (double taps, a second file arriving)
  _restoreBusy = true; try { await fn(); } finally { _restoreBusy = false; }
}
let _restoreBusy = false;
// 0.6.17 audit 2.1: why a restore did not happen — always «your current data is unchanged» (nothing was deleted)
const restoreErr = e => t(e && e.code === 'photo' ? 'restoreBadPhoto' : /quota/i.test(String((e && e.name) || '') + ' ' + String((e && e.message) || '')) ? 'restoreNoSpace' : 'restoreFailed');
async function restoreText2(text) {
  let o, P; try { o = JSON.parse(text); text = null; P = Repo.prepareImport(o, { release: true }); } catch (e) { toast(t(memErr(e) ? 'backupTooBig' : 'badFile')); return; }
  await restoreChecked(o, P);
}
async function restoreChecked(o, P) {
  // 0.6.17 audit 3.4: every photo is decoded (one at a time) BEFORE the question — a damaged copy is refused, nothing is touched
  if (P.photos.length) { toast(t('processing')); try { await Repo.verifyImages(P); } catch (e) { toast(memErr(e) ? t('backupTooBig') : restoreErr(e)); return; } }
  if (P.settings) P.settings = keepDeviceEntitlement(P.settings);
  const n = (o.data.clients || []).filter(c => !c.deleted).length, m = (o.data.jobs || []).filter(c => !c.deleted).length;
  const w = P.warn || {};
  if ((w.jobClient || w.unitClient || w.jobPhoto || w.txPhoto) && !await confirmBox(t('restoreQ'), t('lostRefs',{j:w.jobClient,u:w.unitClient,p:(w.jobPhoto||0)+(w.txPhoto||0)}),t('restore'),true)) return;
  if (!await confirmBox(t('restoreQ'), t('restoreText', { c: n, j: m, d: (o.exportedAt || '').slice(0, 10) }), t('restore'), true)) return;
  try { await Repo.importAll(o, P); P = null; } catch (e) { toast(restoreErr(e)); return; }
  try { await afterRestore(); } catch (e) { await recoveryPanel(); return; }
  // 0.6.16 audit 1: the data that was replaced is kept for 7 days (Repo.importAll safety copy) — «Undo» in the snack or in Settings puts it back
  await loadUndoRestore();
  if (undoRestoreAt) snackAction(t('restored'), t('undo'), undoLastRestore); else toast(t('restored'));
}
let undoRestoreAt = null;
async function loadUndoRestore() { try { const c = await Repo.undoCopy(); undoRestoreAt = c && c.at || null; } catch (e) { undoRestoreAt = null; } }
let _undoBusy = false;
async function undoLastRestore() {
  if (!undoRestoreAt || _undoBusy) return;   // 0.6.17 audit 3.5: double taps
  _undoBusy = true;
  try {
    if (!await confirmBox(t('undoRestore'), t('undoRestoreQ', { d: abFmt(Date.parse(undoRestoreAt)) }), t('undo'), true)) return;
    let done = false; try { done = await Repo.undoRestore(keepDeviceEntitlement); } catch (e) { toast(t('restoreFailed')); return; }
    await loadUndoRestore();
    if (done) { try { await afterRestore(); } catch (e) { await recoveryPanel(); return; } toast(t('restored')); } else if (curScreen() === undefined && tab === 'more') render();
  } finally { _undoBusy = false; }
}
/* 0.6.16 audit 4: Pro comes only from Google Play (native cache), never from a backup file — the restored settings keep THIS device's
   purchase state, and the trial start is the earlier of the two (a backup cannot extend the trial). Play is asked again right after. */
const PRO_KEYS = ['proSub', 'proLifetime', 'proPlan', 'proPending', 'proChecked'];
function keepDeviceEntitlement(set) {
  const cur = S() || {}, o = Object.assign({}, set);
  for (const k of PRO_KEYS) { if (k in cur) o[k] = cur[k]; else delete o[k]; }
  const a = num(cur.firstLaunch), b = num(set.firstLaunch); o.firstLaunch = a > 0 && b > 0 ? Math.min(a, b) : (a || b || 0);
  return o;
}
async function afterRestore() {
  if (S() && S().lang && LANGS.includes(S().lang)) lang = S().lang;
  await ensureSettings(); S().onboarded = true; await Repo.saveSettings(S());
  try { await ensureFirstLaunch(); await pullBilling(); } catch (e) {}
  applyLang(); applyTheme(); urlClear(); stack.length = 0; $('#screen').classList.remove('show'); tab = 'cal';
  await syncGcal({ quiet: true }); render(); syncReminders();
}

/* ---------- T-2 automatic backup (Android; free; OFF by default) ----------
   Native code cannot read IndexedDB, so the page keeps a SNAPSHOT for it: the same JSON as the manual backup, streamed to the app
   (AMB.abSnapBegin → abSnapChunk… → abSnapEnd(counts)), which verifies it and only then replaces the previous snapshot.
   When: after a change, as the app goes to the background (amOnPause); a minute after changes while open (only small databases,
   at most every 10 min); on «Back up now». The daily Android job copies the newest snapshot to Google Drive and/or the phone folder. */
const AB = { st: null, busy: null, ready: false, idleT: 0, lastSnap: 0, nowBusy: false, rev: 0, okRev: -1 };   // 0.6.20 audit 2: rev = data change counter, okRev = rev a good snapshot started at
const abNative = () => !!(NATIVE && typeof NATIVE.abState === 'function');
function abState() { if (!abNative()) return null; try { AB.st = JSON.parse(NATIVE.abState() || '{}'); } catch (e) { AB.st = null; } return AB.st; }
const abOn = () => !!(AB.st && AB.st.on);
const abDirty = () => !!(AB.st && AB.st.dirty) || !!LS.get('abDirty');
function abMarkDirty() { AB.rev++; if (!AB.ready) return; if (abOn() && NATIVE.abChanged) NATIVE.abChanged(); LS.set('abDirty', String(Date.now())); abIdleSoon(); }
function abHook() {
  Repo.on((e,v) => { if (e !== 'events' || !isGcalEvent(v)) abMarkDirty(); });
  for (const k of ['saveSettings', 'putPhoto', 'delPhoto', 'importAll', 'undoRestore', 'wipe', 'commit']) {   // commit: also a photo-only delete marks the backup
    const f = Repo[k]; if (typeof f !== 'function') continue;
    Repo[k] = function (...a) { const r = f.apply(this, a); Promise.resolve(r).then(abMarkDirty, () => {}); return r; };
  }
}
function abIdleSoon() {
  if (!abOn()) return;
  clearTimeout(AB.idleT);
  AB.idleT = setTimeout(() => {
    if (!abDirty() || !abOn()) return;
    if ((AB.st.snapBytes || 0) > 30e6) return;   // big database: only on pause / «Back up now» (export is heavy)
    const wait = AB.lastSnap + 10 * 60000 - Date.now();
    if (wait > 0) { AB.idleT = setTimeout(abIdleSoon, wait); return; }
    abSnapshot('idle');
  }, 60000);
}
/** -> 'ok' | 'export' (a photo could not be read) | 'big' (too big for one string on this device) | 'begin' | 'write' | 'err:<native reason>' */
function abSnapshot(why) {
  if (!abNative() || typeof NATIVE.abSnapBegin !== 'function') return Promise.resolve('none');
  if (AB.busy) return AB.busy;
  const startRev = AB.rev;   // 0.6.20 audit 2: every change committed before this point is in the snapshot (it reads the database after it)
  AB.busy = (async () => {
    const started = Date.now();
    // 0.6.18 audit 5: written in pieces straight from the database (no single huge string; any size). The native side keeps the
    // previous snapshot until abSnapEnd has verified the new one; an error here aborts it (the old snapshot stays).
    const tok = NATIVE.abSnapBegin(); if (!tok) return 'begin';
    const dataAt = Number(LS.get('abDirty')) || (!abDirty() && AB.st && AB.st.snapAt) || started;
    let st; try { st = await Repo.exportStream(p => NATIVE.abSnapChunk(tok, p), new Date(dataAt).toISOString()); }
    catch (e) { try { NATIVE.abSnapAbort(tok); } catch (x) {} if (e && hasId(e.materialJobId)) return {materialJobId:e.materialJobId};
      return e && e.code === 'write' ? 'write' : 'export'; }
    if (st.missing) { try { NATIVE.abSnapAbort(tok); } catch (_) {} return 'missing'; }
    const r = String(NATIVE.abSnapEnd(tok, JSON.stringify({ rows: st.rows, photos: st.photos, missing: st.missing, dataAt, why })) || 'err');
    // a change made while it was written keeps abDirty (another snapshot follows); the native side replaced the old copy only after checking this one
    if (r === 'ok') { AB.lastSnap = Date.now(); AB.okRev = Math.max(AB.okRev, startRev); const d = Number(LS.get('abDirty') || 0); if (d && d <= started && AB.rev === startRev) LS.set('abDirty', null); abState(); }
    return r;
  })().catch(() => 'err').finally(() => { AB.busy = null; });
  return AB.busy;
}
window.amOnPause = () => { if (!abNative()) return; abState(); if (abOn() && (abDirty() || !AB.st.snapAt)) abSnapshot('pause'); };
function abStart() {   // end of init
  AB.ready = true; abHook0();
  if (!abNative()) return; abState();
  if (abOn() && (abDirty() || !AB.st.snapAt)) setTimeout(() => abSnapshot('start'), 20000);
}
let abHooked = false; function abHook0() { if (!abHooked) { abHooked = true; abHook(); } }
const abFmt = ms => { try { return new Date(ms).toLocaleString(LOCALE[lang], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } };
function abErrText(code) {
  const c = String(code || '');
  let m;
  if ((m = /^shrink:(\d+)>(\d+)/.exec(c))) return t('abErrShrink', { o: m[1], n: m[2] });
  if (/^photos:/.test(c)) return t('abErrPhotos');
  if (c === 'stale') return t('needsSnapshot');
  if (c === 'empty') return t('abErrEmpty');
  if (c === 'signout-off') return t('abSoOff');
  if (c === 'nosnap' || c === 'badsnap') return t('abErrNoSnap');
  if (/^(no-folder|folder-missing|folder-access)/.test(c)) return t('abErrFolder');
  if (/^(no-account|auth|token|signin)/.test(c)) return t('abErrSignIn');
  if (/storageQuotaExceeded|quota/i.test(c)) return t('abErrQuota');
  if (/^(UnknownHost|Socket|Connect|NoRoute|SSL|InterruptedIO|EOF|IOException|stopped|session-expired)|HTTP 5\d\d|HTTP 429|HTTP 408/.test(c)) return t('abErrNet');
  if (/^(verify|unconfirmed|write|rename|create|drive-check)/.test(c)) return t('abErrWrite');
  return t('abErrOther', { c: c.slice(0, 80) });
}
function abResultText(r) {
  if (!r) return '';
  if (r.err && !r.phone && !r.drive) return abErrText(r.err);
  const parts = [];
  if (r.drive && !r.drive.ok) parts.push('Google Drive: ' + abErrText(r.drive.err));
  if (r.phone && !r.phone.ok) parts.push(t('abPhone') + ': ' + abErrText(r.phone.err));
  return parts.join('\n');
}
function abLastErrText(st) {
  const e = String(st.lastErr || ''); if (!e) return '';
  return e.split('; ').map(x => x.startsWith('drive:') ? 'Google Drive: ' + abErrText(x.slice(6)) : x.startsWith('phone:') ? t('abPhone') + ': ' + abErrText(x.slice(6)) : abErrText(x)).join('\n');
}
function abSub() { const st = AB.st || abState() || {}; if (!st.on) return t('off'); if (abDirty() || st.waiting) return t('needsSnapshot'); return t('abMode_' + (st.mode || 'drive')) + (st.lastAt ? ' · ' + abFmt(st.lastAt) : ''); }
/* 0.6.20 audit 2: «Back up now» must contain every change saved before the tap. A snapshot already running (idle / pause) may have
   started before that change: wait for it, and if it is older than the tap (or failed), make a new one. At most 3 rounds (no loops);
   only our own snapshot's error is reported. */
async function abFreshSnapshot(why) {
  const want = AB.rev; let r = 'err';
  for (let i = 0; i < 3; i++) {
    const own = !AB.busy;
    r = await abSnapshot(why);
    if (r === 'err:stale') continue;
    if (r === 'ok' && AB.okRev >= want) return 'ok';
    if (own) return r === 'ok' ? 'err' : r;
  }
  return r === 'ok' ? 'err' : r;
}
async function abBackupNow(force) {
  if (AB.nowBusy || !abNative()) return;
  AB.nowBusy = true; toast(t('processing')); if (curScreen() === 'ab') renderScreen();
  const r = await abFreshSnapshot('now');
  if (r && hasId(r.materialJobId)) { AB.nowBusy = false; if (curScreen()==='ab') renderScreen(); return offerMaterialRepair(r.materialJobId); }
  if (r !== 'ok') { AB.nowBusy = false; toast(t(r === 'missing' ? 'missingOriginals' : r === 'big' ? 'backupTooBig' : r === 'export' ? 'abErrExport' : 'abErrSnap')); if (curScreen() === 'ab') renderScreen(); return; }
  if (!NATIVE.abNow(!!force)) { AB.nowBusy = false; toast(t('error')); }
}
const curScreen = () => (stack[stack.length - 1] || {}).type;
window.amOnAutoBackup = async st => {
  try { st = typeof st === 'string' ? JSON.parse(st) : st; } catch (e) { return; }
  if (!st) return;
  AB.st = st; const r = String(st.reason || '');
  if (r === 'now' || r === 'drive-retry') {
    AB.nowBusy = false; const res = st.now || {};
    if (res.ok) toast(t('abSaved'));
    else {
      const shr = [res.err, res.phone && res.phone.err, res.drive && res.drive.err].find(x => /^(shrink|photos):/.test(String(x || '')));
      if (shr && await confirmBox(t('abReplaceQ'), abErrText(shr) + ' ' + t('abReplaceText'), t('abReplace'), true)) { if (curScreen() === 'ab') renderScreen(); abNowForce(); return; }
      toast(t('abNotSaved') + ' ' + abResultText(res), 6000);
    }
  } else if (r === 'signout') {
    const wd = st.mode === 'drive' || st.mode === 'both';
    if (st.on && wd && st.hasFolder) {
      if (await confirmBox(t('abSignOut'), t('abSoAsk'), t('abMode_phone'))) {
        try { AB.st = JSON.parse(NATIVE.abSet(true, 'phone') || '{}'); } catch (e) { AB.st = st; }
        toast(t('abSoPhone'));
      } else {
        try { AB.st = JSON.parse(NATIVE.abSet(false, null) || '{}'); } catch (e) { AB.st = st; }
        toast(t('abSoOff'));
      }
    } else if (String(st.lastErr || '') === 'signout-off') toast(t('abSoOff'));
  } else if (r === 'drive-info') {
    const rm = st.remote || {};
    if (rm.ok && !rm.empty) {
      let when = '';
      const ms = Date.parse(rm.modified || '');
      if (ms) when = t('abRestWhen', { d: abFmt(ms) });
      const rows = rm.rows != null ? rm.rows : rm.objects, photos = rm.photos || 0;
      if (await confirmBox(t('abRestoreDrive'), t('abRestAsk', { rows, photos, when }), t('restore'))) {
        toast(t('abRestoring')); NATIVE.abRestore('drive');
      }
    } else if (rm.ok && rm.empty) toast(t('abRestoreNone'));
    else toast(t((rm.err === 'signin' || rm.err === 'auth' || /^(no-account|auth|token|signin)/.test(String(rm.err || ''))) ? 'abErrSignIn' : 'abErrNet'));
  } else if (r === 'signin-ok') toast(t('abSignedIn', { e: st.email || '' }));
  else if (r.startsWith('signin-err')) toast(t('abSignInErr'));
  else if (r === 'folder-ok') toast(t('abFolderOk'));
  else if (r === 'folder-err') toast(t('abFolderErr'));
  else if (r === 'auth-cancel') toast(t('abAuthCancel'));
  else if (r.startsWith('restore-err:')) { const k = r.slice(12); toast(t(k === 'none' ? 'abRestoreNone' : k === 'net' ? 'abErrNet' : k === 'signin' || k === 'auth' ? 'abErrSignIn' : k === 'bad' ? 'abRestoreBad' : (k === 'no-folder' || /^folder/.test(k)) ? 'abErrFolder' : 'error')); }
  if (curScreen() === 'ab') renderScreen();
  else if (!stack.length && tab === 'more') render();
};
function abNowForce() { AB.nowBusy = true; if (!NATIVE.abNow(true)) AB.nowBusy = false; }
SCREENS.ab = el => {
  const st = abState() || {}, on = !!st.on, mode = st.mode || 'drive', drive = mode !== 'phone', phone = mode !== 'drive';
  const errTxt = st.lastTry && !st.lastOk ? abLastErrText(st) : '';
  el.innerHTML = `${scrHead(t('abTitle'))}<div class="form" id="scrBody">
    ${abNative() ? '' : `<div class="tip">${ic('info')}<span>${t('abAndroidOnly')}</span></div>`}
    <button class="toggle ${on ? 'on' : ''}" id="abOn"><span>${ic('download')}${t('abToggle')}</span><span class="sw"></span></button>
    <div class="hint">${t('abHint')}</div>
    <div class="gt">${t('abWhere')}</div>
    <div class="seg wide" id="abMode">${['drive', 'phone', 'both'].map(k => `<button class="${mode === k ? 'on' : ''}" data-abm="${k}">${t('abMode_' + k)}</button>`).join('')}</div>
    ${drive ? `<div class="fld"><label>Google Drive</label>${st.signed ? `<div class="hint" id="abAcct" dir="ltr">${esc(st.email || '')}</div><button class="btn full" id="abOut">${t('abSignOut')}</button>` : `<button class="btn full" id="abIn">${t('abSignIn')}</button>`}<div class="hint">${t('abDriveHint')}</div></div>` : ''}
    ${phone ? `<div class="fld"><label>${t('abFolder')}</label><div class="hint" id="abFolderName">${st.hasFolder ? esc(st.folder || '…') : t('abNoFolder')}</div><button class="btn full" id="abFolder">${t(st.hasFolder ? 'abChangeFolder' : 'abPickFolder')}</button><div class="hint">${t('abPhoneHint')}</div></div>` : ''}
    <div class="fld"><label>${t('abLast')}</label><div class="hint" id="abLastAt">${st.lastAt ? esc(abFmt(st.lastAt)) : t('abNever')}</div>
      ${errTxt ? `<div class="tip warn" id="abErr">${ic('info')}<span>${esc(t('abLastFailed', { d: abFmt(st.lastTry) }))}<br>${esc(errTxt).replace(/\n/g, '<br>')}</span></div>` : ''}
      ${on && drive && !st.signed ? `<div class="tip warn" id="abNeedSign">${ic('info')}<span>${t('abNeedSignIn')}</span></div>` : ''}
      ${on && phone && !st.hasFolder ? `<div class="tip warn" id="abNeedFolder">${ic('info')}<span>${t('abNeedFolder')}</span></div>` : ''}
      ${on && (abDirty() || st.waiting) ? '<div class="tip warn">'+esc(t('needsSnapshot'))+'</div>' : ''}
      ${phone ? '<div class="hint">'+esc(t('abPhone'))+' · '+(st.phoneAt ? esc(abFmt(st.phoneAt)) : t('abNever'))+'</div>' : ''}
      ${drive ? '<div class="hint">Google Drive · '+(st.driveAt ? esc(abFmt(st.driveAt)) : t('abNever'))+'</div>' : ''}
      ${st.snapAt ? `<div class="hint" id="abSnap">${esc(t('dataTime', { d: abFmt(st.snapAt) }))}</div>` : ''}</div>
    <button class="btn pri full big" id="abNow" ${!on || AB.nowBusy ? 'disabled' : ''}>${ic('download')}${t(AB.nowBusy ? 'abNowBusy' : 'abNowBtn')}</button>
    <div class="gt">${t('abRestoreTitle')}</div>
    ${st.signed ? `<button class="btn full" id="abRDrive">${ic('upload')}${t('abRestoreDrive')}</button>` : ''}
    ${st.hasFolder ? `<button class="btn full" id="abRPhone">${ic('upload')}${t('abRestorePhone')}</button>` : ''}
    <div class="hint">${t(st.signed || st.hasFolder ? 'abRestoreHint' : 'abRestoreNoSrc')}</div></div>`;
  bindBack();
  if (!abNative()) { $$('#scrBody button').forEach(b => { if (b.id !== 'scrBack') b.disabled = true; }); return; }
  const need = m => { const s2 = abState() || {}; if (!s2.on) return; if (m !== 'drive' && !s2.hasFolder) NATIVE.abPickFolder(); else if (m !== 'phone' && !s2.signed) NATIVE.abSignIn(); };
  $('#abOn').onclick = () => { const v = !on; AB.st = JSON.parse(NATIVE.abSet(v, mode) || '{}'); if (v) { abMarkDirty(); abSnapshot('on'); need(mode); } renderScreen(); };
  $$('[data-abm]').forEach(b => b.onclick = () => { AB.st = JSON.parse(NATIVE.abSet(on, b.dataset.abm) || '{}'); need(b.dataset.abm); renderScreen(); });
  if ($('#abIn')) $('#abIn').onclick = () => NATIVE.abSignIn();
  if ($('#abOut')) $('#abOut').onclick = async () => { if (await confirmBox(t('abSignOut'), t('abSignOutQ'), t('abSignOut'))) NATIVE.abSignOut(); };
  if ($('#abFolder')) $('#abFolder').onclick = () => NATIVE.abPickFolder();
  $('#abNow').onclick = () => abBackupNow(false);
  if ($('#abRDrive')) $('#abRDrive').onclick = () => {
    if (typeof NATIVE.abDriveInfo === 'function') { toast(t('processing')); NATIVE.abDriveInfo(); }
    else { toast(t('abRestoring')); NATIVE.abRestore('drive'); }
  };
  if ($('#abRPhone')) $('#abRPhone').onclick = () => { toast(t('abRestoring')); NATIVE.abRestore('phone'); };
};

/* ---------- local notifications (native AlarmManager) ---------- */
/* 0.6.20 audit 3 / 5 / 6: a finished (done flag, or old status done / inprogress), cancelled or deleted job has no reminder; one bad record
   (numeric id from an imported backup, no date / time) is skipped instead of stopping the whole list; notification ids are unique
   (same hash as before for normal ids, a collision moves to the next free number). The list covers REM_DAYS ahead; Android stores it and
   arms only the next 45 days (at most 200 alarms), moving that window forward by itself every day (WorkManager) without the app. */
const REM_DAYS = 400, REM_MAX = 1000;
const remHash = id => { let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h) % 2000000000; };
function reminderList() {
  const s = S(), now = Date.now(), out = [], used = new Set();
  if (!s.notify || !blockOn('jobReminders')) return out;
  const key = j => typeof j.id + ':' + String(j.id);
  const list = jobs().slice().sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);   // stable ids when two hashes collide
  for (const j of list) {
    try {
      if (!isLive(j) || isDone(j) || ['done', 'inprogress'].includes(j.status)) continue;
      const mins = num(j.remind == null ? s.remindBefore : j.remind); if (!mins) continue;
      if (typeof j.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(j.date) || typeof j.start !== 'string' || !/^\d{1,2}:\d{2}/.test(j.start)) continue;
      const [y, m, d] = j.date.split('-').map(Number), at = new Date(y, m - 1, d, Math.floor(toMin(j.start) / 60), toMin(j.start) % 60).getTime() - mins * 60000;
      if (!isFinite(at) || at < now - 60000 || at > now + REM_DAYS * 864e5) continue;
      const c = clientById(j.clientId) || {};
      let id = remHash(j.id); while (used.has(id)) id = (id + 1) % 2000000000; used.add(id);
      out.push({ id, at, ld: j.date, lt: j.start, mb: mins, title: `${j.start} · ${jtn(j)} · ${c.name || ''}`, text: jobAddr(j), job: remJobKey(j.id) });
    } catch (e) { /* one broken record never stops the others */ }
  }
  return out.sort((a, b) => a.at - b.at).slice(0, REM_MAX);
}
/* 0.6.21 audit 4: the job id in a notification. Text ids go as they are (uuids: unchanged since 0.6.20); a NUMERIC id gets "#n:" so that
   7 and "7" are never the same notification target; a text id that itself starts with "#" gets "#s:" (no mix-up possible). */
const remJobKey = id => typeof id === 'number' ? '#n:' + id : String(id)[0] === '#' ? '#s:' + id : String(id);
const remJobId = k => { k = String(k == null ? '' : k); return k.startsWith('#n:') ? Number(k.slice(3)) : k.startsWith('#s:') ? k.slice(3) : k; };
const REM = { t: 0, tries: 0, pending: false };   // 0.6.21 audit 3: the Android bridge did not take the list -> hand it over again
function syncReminders() {
  if (!(NATIVE && NATIVE.setReminders)) return;
  let list = [], sent = false; try { list = reminderList(); sent = NATIVE.setReminders(JSON.stringify(list)) !== false; } catch (e) { sent = false; }
  clearTimeout(REM.t); REM.pending = !sent;
  if (sent) REM.tries = 0; else if (++REM.tries <= 10) REM.t = setTimeout(syncReminders, 3000);   // after 10 tries: again at the next resume
  // 0.6.9 audit 4.5: reminders exist but exact alarms are not allowed -> say it ONCE (snack with a settings button); always visible in Reminders settings
  if (list.length && exactDenied() && !S().exactWarned) { S().exactWarned = true; Repo.saveSettings(S()).catch(() => {}); snackAction(t('exactOff'), t('exactOpen'), openExactSettings); }
}
function exactDenied() { try { return !!(NATIVE && typeof NATIVE.exactAlarmState === 'function' && NATIVE.exactAlarmState() === 'denied'); } catch (e) { return false; } }
function openExactSettings() { try { if (NATIVE && NATIVE.openExactAlarmSettings) NATIVE.openExactAlarmSettings(); } catch (e) {} }
function snackAction(msg, label, fn) {   // same look as the «moved — Undo» snack
  const el = $('#toast'); clearTimeout(toast._t); clearTimeout(window._snackT);
  el.innerHTML = `<span class="sn-msg">${esc(msg)}</span><span class="sn-sep">—</span><button type="button" class="sn-undo">${esc(label)}</button>`;
  el.classList.add('show', 'snack');
  const fin = () => el.classList.remove('show', 'snack');
  el.querySelector('.sn-undo').onclick = e => { e.stopPropagation(); fin(); fn && fn(); };
  window._snackT = setTimeout(fin, 8000);
}
window.amOpenJob = id => { if (!Repo.settings) { window.amPendingJob = id; return; } window.amPendingJob = null; const j = Repo.get('jobs', remJobId(id)); if (j) { tab = 'cal'; cal.date = j.date; render(); openJob(j.id); } };   // 0.6.21 audit 4: opens exactly the job of the notification

/* ---------- demo data (HVAC) ---------- */
const DEMO_DATA = {
  ru: { names: ['Александр Коэн', 'Ирина Левина', 'Михаил Шапиро', 'Ольга Кац', 'Дмитрий Фридман', 'Наталья Розен', 'Сергей Голд', 'Елена Беккер', 'Андрей Гринберг', 'Татьяна Вайс', 'Игорь Мизрахи', 'Светлана Перец', 'Владимир Леви', 'Марина Альтман', 'Константин Бар', 'Юлия Штерн', 'Алексей Мор', 'Анна Хаимов', 'Павел Ошеров', 'Виктория Даян', 'Роман Финкель', 'Оксана Брук', 'Евгений Цукерман', 'ООО «Офис-Центр»', 'Кафе «Шалом»'],
    streets: ['ул. Герцль', 'ул. Жаботинский', 'бульв. Ротшильд', 'ул. Вейцман', 'ул. Бен-Гурион', 'ул. Соколов', 'ул. Ахад ха-Ам', 'ул. Бялик'], cities: ['Ришон-ле-Цион', 'Холон', 'Бат-Ям', 'Тель-Авив', 'Реховот', 'Петах-Тиква'],
    fmt: (s, n, c) => `${s}, ${n}, ${c}`, owner: 'Денис Золотарь', phone: i => `05${[0, 2, 3, 4, 8][i % 5]}-${String(1000000 + i * 7919 % 8999999).slice(0, 3)}-${String(1000 + i * 4271 % 8999)}` },
  uk: { names: ['Олександр Коваленко', 'Ірина Шевченко', 'Михайло Бондаренко', 'Оксана Ткаченко', 'Дмитро Кравченко', 'Наталія Олійник', 'Сергій Мельник', 'Олена Поліщук', 'Андрій Лисенко', 'Тетяна Савчук', 'Ігор Марченко', 'Світлана Руденко', 'Володимир Гнатюк', 'Марина Павленко', 'Костянтин Левченко', 'Юлія Мороз', 'Олексій Козак', 'Ганна Захарченко', 'Павло Сидоренко', 'Вікторія Петренко', 'Роман Ковальчук', 'Галина Білик', 'Євген Остапенко', 'ТОВ «Офіс-Центр»', 'Кав’ярня «Світанок»'],
    streets: ['вул. Хрещатик', 'просп. Перемоги', 'вул. Січових Стрільців', 'вул. Велика Васильківська', 'вул. Лесі Українки', 'бульв. Шевченка', 'вул. Антоновича'], cities: ['Київ', 'Бровари', 'Ірпінь', 'Бориспіль'],
    fmt: (s, n, c) => `${s}, ${n}, ${c}`, owner: 'Денис Золотар', phone: i => `+380 ${[67, 50, 63, 97, 93][i % 5]} ${String(100 + i * 37 % 899)} ${String(10 + i * 13 % 89)} ${String(10 + i * 29 % 89)}` },
  en: { names: ['James Walker', 'Emma Rossi', 'Lucas Silva', 'Sofia Müller', 'Daniel Chen', 'Olivia Martin', 'Noah Patel', 'Mia Dubois', 'Ethan Baker', 'Ava Nguyen', 'Benjamin Lee', 'Chloe Adams', 'Henry Wright', 'Isabella Costa', 'Jack Thompson', 'Amelia Brown', 'Leo Schmidt', 'Harper Wilson', 'Mateo García', 'Ella Johansson', 'Oliver Kim', 'Grace Taylor', 'William Clark', 'Office Center Ltd', 'Sunrise Café'],
    streets: ['High Street', 'Main Street', 'Oak Avenue', 'King Street', 'Church Road', 'Park Lane', 'Via Roma', 'Calle Mayor'], cities: ['London', 'Berlin', 'Madrid', 'New York', 'Toronto', 'Sydney'],
    fmt: (s, n, c) => `${n} ${s}, ${c}`, owner: 'Denis Zolotar', phone: i => `+1 202 555 ${String(1000 + (i * 37) % 8999).padStart(4, '0')}` },
  he: { names: ['דניאל כהן', 'שרה לוי', 'מיכאל מזרחי', 'רחל פרץ', 'דוד פרידמן', 'נועה ביטון', 'יונתן כץ', 'מאיה אברהם', 'איתן שפירו', 'תמר דהן', 'יוסי בן דוד', 'הילה אזולאי', 'עמית גולן', 'שירה רוזן', 'אורן קליין', 'יעל סגל', 'גיא מלכה', 'דנה חדד', 'רון אשכנזי', 'ליאת אוחנה', 'אבי גבאי', 'מיכל עמר', 'איתי וייס', 'משרדי המרכז בע"מ', 'קפה שלום'],
    streets: ['הרצל', 'ז׳בוטינסקי', 'רוטשילד', 'ויצמן', 'בן גוריון', 'סוקולוב', 'אחד העם', 'ביאליק'], cities: ['ראשון לציון', 'חולון', 'בת ים', 'תל אביב', 'רחובות', 'פתח תקווה'],
    fmt: (s, n, c) => `${s} ${n}, ${c}`, owner: 'דניס זולוטר', phone: null }
};
async function seedDemo() {
  let seed = 42; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = a => a[Math.floor(R() * a.length)], ri = (a, b) => a + Math.floor(R() * (b - a + 1));
  const D = DEMO_DATA[lang] || DEMO_DATA.en, phoneOf = D.phone || DEMO_DATA.ru.phone, c0 = cur(), now = new Date().toISOString();
  const meta = r => Object.assign(r, { createdAt: now, updatedAt: now, rev: 1, dirty: true, deleted: false });
  const s = S(); Object.assign(s, { businessName: 'Denis Air Tech', ownerName: D.owner, phone: lang === 'uk' ? '+380 67 555 01 01' : lang === 'en' ? '+44 20 7946 0018' : '052-555-0101' });
  const pickM = () => { let x = R() * 100; for (const [k, w] of [['cash', 34], ['bit', 26], ['transfer', 20], ['card', 15], ['other', 5]]) { if ((x -= w) < 0) return k; } return 'cash'; };
  const lbl = [t('lblHome'), t('lblOffice'), t('lblParents')], rooms = [t('room_living'), t('room_bed'), t('room_kids'), t('room_office'), t('room_kitchen')];
  const tags = t('tagSuggest').split(','), brands = AC_BRANDS;
  const cl = [], un = [], jb = [];
  D.names.forEach((name, i) => {
    const biz = i >= 23, na = biz ? 1 : (R() < 0.18 ? 2 : 1), addresses = [];
    for (let k = 0; k < na; k++) { const street = pick(D.streets), house = String(ri(2, 140)), city = pick(D.cities), apt = biz ? '' : String(ri(1, 48)); const a = { id: uuid(), label: biz ? lbl[1] : lbl[k === 0 ? 0 : 2], city, street, house, apt, notes: R() < 0.3 ? t('demoAddrNote' + ri(1, 3)) : '' }; a.address = fmtAddr(a); addresses.push(a); }
    const c = meta({ id: uuid(), name, phone: phoneOf(i + 3), addresses, notes: R() < 0.3 ? t('demoClientNote' + ri(1, 3)) : '', tags: R() < 0.45 ? [tags[biz ? 1 : ri(0, tags.length - 1)]] : [] });
    cl.push(c);
    const nu = biz ? ri(3, 5) : ri(1, 3);
    for (let k = 0; k < nu; k++) {
      const type = biz ? pick(['minicentral', 'split', 'vrf']) : (R() < 0.8 ? 'split' : pick(['minicentral', 'multisplit', 'portable']));
      const inst = addDays(today(), -ri(200, 2200)), iv = biz || type === 'minicentral' ? 6 : 12;
      un.push(meta({ id: uuid(), clientId: c.id, addressId: pick(addresses).id, type, brand: pick(brands), model: type === 'split' ? pick(['Platinum', 'Inverter X', 'Elite', 'Prime', 'Smart']) : pick(['MC-60', 'DUCT 3HP', 'Pro']), capacity: type === 'minicentral' || type === 'vrf' ? pick([3, 4, 5]) : pick([9000, 12000, 18000, 24000]), capUnit: type === 'minicentral' || type === 'vrf' ? 'HP' : 'BTU',
        serial: 'SN' + ri(100000, 999999), room: biz ? t('room_office') + ' ' + (k + 1) : rooms[k % rooms.length], installDate: inst, warrantyUntil: addMonths(inst, 36), lastService: addDays(today(), -ri(120, 420)), interval: iv, notes: '' }));
    }
  });
  const customW = [t('jt_service'), t('jt_service'), t('jt_gasrefill')];
  const pickType = () => { const x = R(); return x < 0.3 ? ['installation', ''] : x < 0.6 ? ['repair', ''] : ['custom', pick(customW)]; };
  const P1 = v => roundPrice(v, c0), mtxt = (k, n, u) => ({ name: t(k), qty: n + (u ? ' ' + t(u) : '') });
  const mkJob = (date, start) => {
    const c = pick(cl), [type, customType] = pickType(), cu = un.filter(u => u.clientId === c.id), unit = cu.length ? pick(cu) : null;
    const materials = [];
    if (type === 'installation') materials.push(mtxt('mat_pipe1', ri(3, 6), 'mUnitM'), mtxt('mat_bracket', 1, 'mUnitPcs'), mtxt('mat_cable', ri(3, 8), 'mUnitM'), mtxt('mat_drain', ri(2, 4), 'mUnitM'));
    if (customType === t('jt_gasrefill')) materials.push(mtxt('mat_r32', pick([0.5, 0.8, 1, 1.2]), 'mUnitKg'));
    if (type === 'repair' && R() < 0.5) materials.push(mtxt('mat_cap', 1, 'mUnitPcs'));
    const price = type === 'installation' ? P1(pick([1200, 1500, 1700, 2200, 4500])) : type === 'repair' ? P1(pick([250, 350, 450, 650])) : P1(pick([200, 250, 300, 450]));
    const duration = type === 'installation' ? pick([180, 240]) : type === 'repair' ? pick([60, 90]) : pick([60, 90, 120]);
    const addressId = unit ? unit.addressId : c.addresses[0].id;
    const o = { id: uuid(), date, start, duration, clientId: c.id, addressId, address: (c.addresses.find(a => a.id === addressId) || {}).address, type, services: [], materials,
      price, priceManual: true, durManual: true, paid: false, payments: [], unitIds: unit ? [unit.id] : [], photos: { before: [], after: [] }, notes: R() < 0.2 ? t('demoNote' + ri(1, 3)) : '', remind: s.remindBefore };
    if (type === 'custom') o.customType = customType;
    return meta(o);
  };
  for (let k = -80; k <= 12; k++) {
    const d = addDays(today(), k), ds1 = daySched(d); if (ds1.off) continue;
    const b0 = ds1.breaks[0], ds0 = { start: ds1.allDay ? 8 * 60 : ds1.start, end: ds1.allDay ? 18 * 60 : ds1.end, bs: b0 ? b0.s : null, be: b0 ? b0.e : null };
    const n = k === 0 ? 4 : ri(1, 4); let tcur = ds0.start;
    for (let q = 0; q < n && tcur + 60 <= ds0.end; q++) {
      tcur = Math.max(tcur, ds0.start) + (q ? ri(0, 1) * 30 : 0); if (ds0.bs != null && tcur >= ds0.bs - 30 && tcur < ds0.be) tcur = ds0.be;
      let j = null; for (let tr = 0; tr < 6 && !j; tr++) { const x = mkJob(d, fromMin(tcur)); if (tcur + x.duration <= ds0.end + 30) j = x; }
      if (!j) break; tcur += Math.ceil(j.duration / 30) * 30 + 30; jb.push(j);
    }
  }
  // past jobs are finished, with a short service report
  { let sd = 7; const R2 = () => (sd = (sd * 48271) % 2147483647) / 2147483647, p2 = a => a[Math.floor(R2() * a.length)];
    for (const j of jb) if (j.date < today()) {
      const gas = j.type === 'custom' && j.customType === t('jt_gasrefill'), svc = j.type === 'custom' && !gas;
      const x = R2(), hasNote = j.type === 'repair' ? x >= 0.5 : x >= 0.8;
      j.done = true; j.doneAt = j.date;
      j.report = { unitIds: [...j.unitIds], condNote: !hasNote ? '' : t(p2(['demoCond1', 'demoCond2', 'demoCond3'])), work: t(j.type === 'installation' ? 'demoWorkInst' : j.type === 'repair' ? 'demoWorkRep' : gas ? 'demoWorkGas' : 'demoWorkSvc') };
    } }
  // unit last service from past jobs
  for (const j of jb) if (!j.done) { j.materials = []; }   // materials are recorded when the work is finished
  for (const j of jb) if (j.done) for (const uid of j.unitIds) { const u = un.find(x => x.id === uid); if (u && u.lastService < j.date) u.lastService = j.date; if (u && j.done && (!u._ld || u._ld <= j.date)) { u._ld = j.date; u.lastWork = j.report.work; u.lastJobId = j.id; } }
  for (const u of un) delete u._ld;
  // expenses & manual income
  const tx = [], P0 = v => roundPrice(v, c0), X = (date, category, amount, o = {}) => tx.push(meta(Object.assign({ id: uuid(), kind: 'expense', date, amount, category, method: o.method || pickM(), note: o.note || '', jobId: o.jobId || null, photos: [] }, o.extra || {})));
  for (let k = -80; k <= 0; k++) {
    const d = addDays(today(), k), off = daySched(d).off;
    if (!off && R() < 0.22) X(d, 'fuel', P0(ri(18, 32) * 10), { method: 'card', note: t('demoFuel') });
    if (!off && R() < 0.18) X(d, 'parking', P0(ri(2, 6) * 5), { method: 'bit' });
    if (pd(d).getDate() === 15) X(d, 'taxes', P0(950), { method: 'transfer', note: t('demoTax') });
    if (R() < 0.04) X(d, 'tools', P0(ri(15, 60) * 10), { method: 'card', note: t('demoTools') });
  }
  X(addDays(today(), -33), 'car', P0(1450), { method: 'card', note: t('demoCar') });
  for (const j of jb.filter(j => j.date <= today())) {
    if (j.type === 'installation' && R() < 0.45) X(j.date, 'salary', P0(ri(3, 5) * 100), { method: 'cash', note: t('demoHelper'), jobId: j.id });
    if (j.type === 'installation' && R() < 0.5) X(addDays(j.date, -1), 'materials', P0(ri(20, 45) * 10), { method: 'card', note: t('demoExpNote'), jobId: j.id });
    if (j.customType === t('jt_gasrefill') && R() < 0.5) X(j.date, 'gas', P0(ri(25, 40) * 10), { method: 'card', note: 'R32', jobId: j.id });
  }
  const fut = jb.find(j => j.date > today() && j.type === 'installation');
  if (fut) tx.push(meta({ id: uuid(), kind: 'income', date: addDays(today(), -2), amount: P0(500), category: 'advance', method: 'bit', note: t('demoAdvance'), jobId: fut.id, photos: [] }));
  tx.push(meta({ id: uuid(), kind: 'income', date: addDays(today(), -12), amount: P0(350), category: 'partsSale', method: 'cash', note: t('demoPartsSale'), jobId: null, photos: [] }));
  const m3 = addMonths(today(), -2).slice(0, 7);
  s.recurring = [{ id: uuid(), kind: 'expense', category: 'phone', amount: P0(120), method: 'card', note: t('demoPhone'), day: 10, start: m3, last: null, active: true },
    { id: uuid(), kind: 'expense', category: 'rent', amount: P0(900), method: 'transfer', note: t('demoRent'), day: 1, start: m3, last: null, active: true }];
  await DBX.putMany('tx', tx);
  // personal events (v0.2.6): a lunch break and a private errand in the coming days, placed in free slots
  const evs = [], free = (d, a, b) => !jb.some(j => j.date === d && toMin(j.start) < b && toMin(j.start) + num(j.duration) > a);
  const spot = (from, wants) => { for (let k = from; k < from + 7; k++) { const d = addDays(today(), k); if (daySched(d).off) continue; for (const [a, b] of wants) if (free(d, a, b)) return { d, a, b, k }; } return null; };
  const e1 = spot(0, [[13 * 60, 14 * 60], [12 * 60, 13 * 60], [14 * 60, 15 * 60]]);
  if (e1) evs.push(meta({ id: uuid(), title: t('demoEv1'), date: e1.d, start: fromMin(e1.a), end: fromMin(e1.b), note: '' }));
  const e2 = spot(e1 ? e1.k + 1 : 1, [[8 * 60, 9 * 60 + 30], [17 * 60, 18 * 60 + 30], [15 * 60, 16 * 60 + 30]]);
  if (e2) evs.push(meta({ id: uuid(), title: t('demoEv2'), date: e2.d, start: fromMin(e2.a), end: fromMin(e2.b), note: t('demoEvNote') }));
  await DBX.putMany('events', evs);
  await DBX.putMany('clients', cl); await DBX.putMany('units', un); await DBX.putMany('jobs', jb);
  s.seeded = true; await Repo.saveSettings(s); await Repo.load();
}

/* ---------- boot ---------- */
async function ensureSettings() {
  if (!Repo.settings) { const l = sysLang(); await Repo.saveSettings(defaultSettings(l)); }
  const s = Repo.settings, d = defaultSettings(s.lang || 'en');
  const hadSched = !!s.schedule; if (!hadSched) s.schedV = 2;
  const legacy = !s.blocks;   // settings from 0.3.8 and older: keep the app as it was, no first-run wizard
  for (const k in d) if (s[k] == null) s[k] = d[k];
  ensureBlocks(s); if (legacy) s.onboarded = true;
  for (const kind of MSG_KINDS) if (s.templates && s.templates[kind]) { const L = s.lang === 'he' ? 'he' : 'ru'; if (!s.templates[kind + '_' + L]) s.templates[kind + '_' + L] = s.templates[kind]; delete s.templates[kind]; }   // single custom template from before the he/ru split -> kept for its language, never overwrites
  s.cc = String(s.cc == null ? '' : s.cc).replace(/\D/g, '');
  // empty or pre-0.3.9 language auto-default → device/locale calling code. Never touch a code the user set (ccSet) or an already-stored 972.
  if (!s.ccSet && (!s.cc || s.cc === OLD_DEF_CC[s.lang])) s.cc = defCC();
  if (!s.cc) s.cc = defCC();
  if (migrateSchedule(s) && hadSched) await Repo.saveSettings(s);
  if (!LANGS.includes(s.lang)) s.lang = 'en';
  if (!CURRENCIES.some(c => c[0] === s.currency)) s.currency = defCurrency(s.lang);
  if (!['light', 'dark', 'system'].includes(s.theme)) s.theme = 'system';
  if (s.weekStart !== 0 && s.weekStart !== 1 && s.weekStart !== 6) s.weekStart = defWeekStart(s.lang || lang);
  if (s.eventColors != null && (typeof s.eventColors !== 'object' || Array.isArray(s.eventColors))) s.eventColors = undefined;
}

// Independent of the calendar, client data and active screen stack.
async function recoveryPanel() {
  if (!LANGS.includes(lang)) lang = 'en';
  const panel = document.createElement('section');
  panel.id = 'airRecovery';
  panel.style.cssText = 'position:fixed;inset:0;z-index:999999;background:white;color:#17324d;padding:15vh 24px 24px;overflow:auto';
  panel.innerHTML = '<h2></h2><p role="alert"></p>';
  panel.querySelector('h2').textContent = t('recoverTitle');
  { const p = document.getElementById(panel.id); if (p) p.remove(); }
  document.body.append(panel);
  const add = (label, action) => {
    const b = document.createElement('button'); b.textContent = t(label); b.className = 'btn full';
    b.style.marginBottom = '16px'; panel.append(b);
    b.onclick = async () => {
      if (panel.inProgress || !window.confirm(t(label)+'?')) return;
      panel.inProgress = true;
      try { await action(); location.reload(); }
      catch (_) { panel.inProgress = false; panel.querySelector('p').textContent = t('restoreFailed'); }
    };
  };
  add('repairSettings', async () => {
    const current = await Repo.kvGet('settings');
    if (!current) throw Error();
    await Repo.saveSettings({...current, schedule:defaultSchedule(lang), schedV:2});
  });
  if (await Repo.hasUndoRestore()) add('undoRestore', async () => {
    if (!await Repo.undoRestore(keepDeviceEntitlement)) throw Error();
  });
}
async function init() {
  try {
    await DBX.open(DEMO ? 'airmaster_demo' : 'airmaster');
    Repo.onError = () => toast(t('saveErr'));   // 0.6.9 audit 3.4: a failed IndexedDB write is reported, never shown as saved
    await Repo.load();
    if (DEMO) { await Repo.wipe(); Repo.settings = null; await DBX.clear('kv'); }
    else { await loadUndoRestore(); }   // 0.6.16: the pre-restore safety copy is kept 7 days
    const ql = QS.get('lang');
    if (!Repo.settings) { const l = LANGS.includes(ql) ? ql : sysLang(); await Repo.saveSettings(defaultSettings(l)); }
    await ensureSettings();
    await ensureFirstLaunch(); await pullBilling();
    if (DEMO && QS.get('trial')) { const tr = QS.get('trial'); if (tr === 'expired') S().firstLaunch = Date.now() - TRIAL_MS - DAY_MS; else if (/^\d+$/.test(tr)) S().firstLaunch = Date.now() - (TRIAL_DAYS - num(tr)) * DAY_MS + 3600000; }
    if (DEMO && QS.get('cur')) S().currency = QS.get('cur');
    lang = S().lang;
    if (QS.get('theme') && THEMES.includes(QS.get('theme'))) S().theme = QS.get('theme');
    if (!S().seeded && !services().length) { await DBX.putMany('services', presetServices(lang, cur()).map(r => Object.assign(r, { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), rev: 1, dirty: true, deleted: false }))); S().seeded = true; await Repo.saveSettings(S()); await Repo.load(); }
    const mig = migratePayments(); for (const j of mig) await Repo.save('jobs', j);
    if (DEMO) await seedDemo();
    if (FEAT.money) await runRecurring();
    applyLang(); applyTheme(); watchSystemTheme();
    if (QS.get('tab')) tab = QS.get('tab');
    if (tab === 'stats') { tab = 'fin'; ui.finSeg = 'stats'; }
    if (!FEAT.money && tab === 'fin') ui.finSeg = 'stats';
    if (QS.get('fp')) ui.finP = QS.get('fp');
    if (['month', 'week', 'day'].includes(S().startView)) cal.view = S().startView;
    if (QS.get('view')) cal.view = QS.get('view');
    if (DEMO && QS.get('blkoff')) QS.get('blkoff').split(',').forEach(k => { S().blocks[k] = false; });
    if (DEMO && QS.get('slot')) S().slot = num(QS.get('slot'));
    if (QS.get('zoom')) S().calZoom = Object.assign({}, S().calZoom, { [cal.view]: num(QS.get('zoom')) });
    if (DEMO && QS.get('day') === 'work') { let d = today(); while (daySched(d).off) d = addDays(d, 1); cal.date = d; }
    updInit(); render(); syncReminders(); abStart();
    syncGcal({ quiet: true }).then(r => { if (r && r.ok && !stack.length && tab === 'cal') render(); });
    if (!S().onboarded && !QS.get('shot') && !DEMO) openOnboard();
    if (window.amPendingJob) { const id = window.amPendingJob; window.amPendingJob = null; window.amOpenJob(id); }
    shotHook();
    if (!DEMO) { await Repo.dropUndoRestore(7 * DAY_MS); await loadUndoRestore(); }
  } catch (e) { console.error(e); await recoveryPanel(); }
  const sp = $('#splash'); if (sp) setTimeout(() => { sp.classList.add('hide'); setTimeout(() => sp.remove(), 400); }, QS.get('nosplash') ? 0 : QS.get('splashhold') ? 60000 : 900);
}
function shotHook() {   // ?shot=... opens a screen directly (browser preview / screenshots)
  const k = QS.get('shot'); if (!k) return;
  const busy = clients().map(c => ({ c, n: clientJobs(c.id).length + clientUnits(c.id).length * 2 })).sort((a, b) => b.n - a.n)[0];
  const tj = jobsOn(today())[0] || jobs()[0];
  if (k === 'client' && busy) openClient(busy.c.id);
  if (k === 'newClient') openClientForm();
  if (k === 'blocks') pushScreen({ type: 'blocks' });
  if (k === 'calset') pushScreen({ type: 'calset' });
  if (k === 'gcal') pushScreen({ type: 'gcal' });
  if (k === 'ab') pushScreen({ type: 'ab' });
  if (k === 'onboard') { openOnboard(); if (QS.get('step')) { stack[stack.length - 1].step = num(QS.get('step')); renderScreen(); } }
  const oj = jobsOn(today()).find(isOpen) || jobs().find(isOpen) || tj;
  if (k === 'job' && oj) openJob(oj.id);
  if (k === 'remind' && oj) { openJob(oj.id); const c = clientById(oj.clientId); if (c && QS.get('rl')) c.remLang = QS.get('rl'); openReminder(oj); }
  if (k === 'tplRem') pushScreen({ type: 'tpl' });
  if (k === 'dueMsg') { const x = dueList().find(x => x.c.phone) || dueList()[0]; if (x) { if (QS.get('rl')) x.c.remLang = QS.get('rl'); openDueMsg(x.u); } }
  if (k === 'jobCanc') { const cj = jobs().filter(j => isOpen(j) && j.date >= today()).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))[1]; if (cj) Repo.save('jobs', Object.assign({}, cj, { cancelled: true, cancelledAt: today(), cancelReason: t('demoCancelReason') })).then(() => { cal.date = cj.date; openJob(cj.id); if (QS.get('cal')) { popScreen(stack.length); tab = 'cal'; cal.view = QS.get('cal'); render(); setTimeout(() => { const e = $('.jb.iscanc'); if (e) e.scrollIntoView({ block: 'center' }); }, 500); } }); }
  const dj = jobs().filter(j => isDone(j) && (j.report.unitIds || []).length && j.report.condNote && j.materials.length).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (k === 'jobDone' && dj) openJob(dj.id);
  if (k === 'report' && oj) { openReport(oj.id); RF.work = t('demoWorkSvc'); RF.materials = [{ name: t('mat_drain'), qty: '2 ' + t('mUnitM') }]; renderScreen(); }
  if (QS.get('bottom') && k !== 'newJob') setTimeout(() => { const m = $('#scrBody'); if (m) m.scrollTop = m.scrollHeight; }, 300);
  if (k === 'newJob' && busy) { openJobForm({ clientId: busy.c.id, date: cal.date, start: '16:00', type: 'installation', price: roundPrice(1700, cur()) }); F.duration = 180; F.unitIds = []; renderScreen(); if (QS.get('bottom')) setTimeout(() => { const m = $('#scrBody'); if (m) m.scrollTop = m.scrollHeight; }, 300); }
  if (k === 'expense' && FEAT.money) { const jj = jobs().filter(j => j.type === 'installation' && j.date <= today()).sort((a, b) => b.date.localeCompare(a.date))[0]; openTxForm({ kind: 'expense', category: 'materials', jobId: jj && jj.id }); TF.amount = String(roundPrice(380, cur())); TF.note = t('demoExpNote'); renderScreen(); }
  if (k === 'slot' || k === 'slotPick') { const d = paneDays(cal.date).find(x => x >= today() && !daySched(x).off) || cal.date; if (k === 'slot') slotSheet(d, '15:00'); else bookSlot(d, '15:00'); }
  if (k === 'eventNew') { openEventForm({ date: cal.date, start: '13:00' }); EF.title = t('demoEv1'); EF.end = '14:00'; renderScreen(); setTimeout(() => document.activeElement && document.activeElement.blur(), 200); }
  if (k === 'zoomed') setTimeout(() => { const j = jobsOn(today()).concat(jobsOn(addDays(today(), 1)))[0]; const b = j && $(`.pane.cur [data-job="${idAttr(j.id)}"]`); if (b) b.scrollIntoView({ block: 'center' }); }, 120);
  if (k === 'debts') pushScreen({ type: 'debts' });
  if (k === 'services') pushScreen({ type: 'services', tab: QS.get('stab') || 'svc' });
  if (k === 'sched' && FEAT.schedule) pushScreen({ type: 'sched' });
  if (k === 'tpl') pushScreen({ type: 'tpl' });
  if (k === 'paywall') openPaywall(QS.get('reason') || '');
  if (k === 'hist' || k === 'histPdf') { const j = jobs().filter(x => isDone(x) && x.report && x.report.work && x.report.condNote && cleanMats(x.materials).length).concat(jobs().filter(x => isDone(x) && x.report && x.report.work))[0]; if (j) (allPh(j.photos).length || !DEMO ? Promise.resolve() : demoShotPhotos(j)).then(() => { if (k === 'hist') openHist(j.id); else reportPdfPages(j).then(cs => { document.body.innerHTML = ''; cs[0].style.width = '100%'; document.body.appendChild(cs[0]); document.body.style.overflow = 'auto'; window.__pdfPages = cs.length; }); }); }
  if (k === 'unitEdit') { const u = units().find(x => x.lastService && unitHistory(x.id).length) || units()[0]; if (u) openUnitForm(u); }
  if (k === 'unit') { const u = units()[0]; if (u) openUnitForm(u); }
  if (k === 'quote' && tj && FEAT.money) quoteMenu(tj);
  if (k === 'quotePdf' && tj && FEAT.money) quoteCanvas(tj, 'quote').then(c => { document.body.innerHTML = ''; c.style.width = '100%'; document.body.appendChild(c); document.body.style.overflow = 'auto'; });
}
window.addEventListener('load', init);
