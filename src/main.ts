import { subscribeTutorialConfig, saveTutorialConfig, extractYouTubeId, watchSuperAdmin, loginSuperAdmin, logoutSuperAdmin } from './helpers.ts';
import './style.css';
import { onValue, set } from 'firebase/database';
import { createSaltedHash, verifyPassword } from './crypto.ts';
import { calculateAll, checkMessExists, defaultMessLedger, escapeHtml, extractMessId, formatDateBn, formatMoney, isUsernameTaken, normalizeLedger, refsForMess, resolveMessLogin, setUsernameIndex, uid } from './helpers.ts';
import { ICONS, SFT_LOGO_SVG } from './icons.ts';
import { renderModalHtml } from './modals.ts';
import type { AdminTab, AuthConfig, BazarEntry, LedgerData, Member, ModalKind, MonthHistory, Role, TutorialConfig } from './types.ts';
import type { User } from 'firebase/auth';

const EDITOR_WINDOW_MS = 10 * 60 * 1000;
let ledger: LedgerData = { messName: 'SFT মেস হিসাব', currentMonth: 'চলতি মাস', members: [], entries: [], adjustments: [], history: [] };
let authConfig: AuthConfig | null = null;
let loading = true, loadError: string | null = null, actionError: string | null = null;
let currentRole: Role | null = null, currentUsername = '';
const sessionAddedIds = new Set<string>();
let selectedMemberFilter = 'all', searchQuery = '', confirmDeleteEntryId: string | null = null, expandedHistoryId: string | null = null;
let tutorialConfig: TutorialConfig | null = null, superAdminUser: User | null = null, superAdminError: string | null = null, superAdminBusy = false, saFailCount = 0, saLockUntil = 0;

function showInterstitialAd(onDone?: () => void) {
  const bridge = (window as unknown as { SftAds?: { showInterstitial?: () => void } }).SftAds;
  if (!bridge || typeof bridge.showInterstitial !== 'function') {
    onDone?.();
    return;
  }
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    (window as unknown as { __sftOnAdDone?: () => void }).__sftOnAdDone = undefined;
    onDone?.();
  };
  (window as unknown as { __sftOnAdDone?: () => void }).__sftOnAdDone = finish;
  setTimeout(finish, 12000);
  try { bridge.showInterstitial(); } catch { finish(); }
}

function maybeShowRoleEntryAd() {
  try {
    const ever = localStorage.getItem('sft_ad_ever_shown');
    const acc = Number(localStorage.getItem('sft_ad_active_ms') || '0');
    if (!ever || acc >= 270000) {
      localStorage.setItem('sft_ad_ever_shown', '1');
      localStorage.setItem('sft_ad_active_ms', '0');
      showInterstitialAd();
    }
  } catch {}
}

setInterval(() => {
  try {
    if (!document.hidden && (currentRole === 'editor' || currentRole === 'admin')) {
      const prev = Number(localStorage.getItem('sft_ad_active_ms') || '0');
      localStorage.setItem('sft_ad_active_ms', String(Math.min(prev + 10000, 600000)));
    }
  } catch {}
}, 10000);

let activeModal: ModalKind = null, editingEntry: BazarEntry | null = null, adminTab: AdminTab = 'members';
let adjMemberId: string | null = null;
let editingMemberId: string | null = null, confirmDeleteMemberId: string | null = null;
let adminFeedback: { ok: boolean; text: string } | null = null;
let toast: { text: string; isErr: boolean } | null = null, toastTimer: number | undefined;

const canModify = (e: BazarEntry) =>
  currentRole === 'admin' || (currentRole === 'editor' && e.addedByRole === 'editor' && sessionAddedIds.has(e.id) && Date.now() - e.createdAt <= EDITOR_WINDOW_MS);

function showToast(text: string, isErr = false): void {
  toast = { text, isErr };
  if (toastTimer) window.clearTimeout(toastTimer);
  render();
  toastTimer = window.setTimeout(() => { toast = null; render(); }, 3200);
}

let activeMessId: string | null = extractMessId(new URLSearchParams(window.location.search).get('mess') || '') || null;
let openedViaLink = Boolean(activeMessId);
let unsubLedger: (() => void) | null = null;
let unsubAuth: (() => void) | null = null;
function copyText(text: string): void {
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).catch(() => {});
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); } catch {}
  ta.remove();
}
function connectMess(messId: string | null): void {
  unsubLedger?.(); unsubAuth?.(); unsubLedger = null; unsubAuth = null;
  activeMessId = messId;
  if (!messId) { loading = false; loadError = null; authConfig = null; ledger = defaultMessLedger('মেস হিসাব'); render(); return; }
  loading = true; loadError = null; render();
  const r = refsForMess(messId);
  unsubLedger = onValue(r.ledgerRef, (s) => { loading = false; if (s.exists()) { loadError = null; ledger = normalizeLedger(s.val()); } else { loadError = 'এই মেস লিংক বা কোডে কোনো হিসাব পাওয়া যায়নি।'; } render(); }, (err) => { loading = false; loadError = `Firebase ত্রুটি: ${err.message}`; render(); });
  unsubAuth = onValue(r.authRef, (s) => { authConfig = s.exists() ? (s.val() as AuthConfig) : null; render(); });
}
async function saveLedger(next: LedgerData): Promise<void> { if (!activeMessId) throw new Error('মেস নির্বাচন নেই'); const clean = normalizeLedger(next); await set(refsForMess(activeMessId).ledgerRef, clean); ledger = clean; }
async function saveAuth(next: AuthConfig): Promise<void> { if (!activeMessId) throw new Error('মেস নির্বাচন নেই'); await set(refsForMess(activeMessId).authRef, next); authConfig = next; }

function render(): void {
  const root = document.getElementById('app');
  if (!root) return;
  const activeEl = document.activeElement as HTMLElement | null;
  const keepSearch = activeEl?.id === 'search-input';
  const curPos = keepSearch && activeEl instanceof HTMLInputElement ? activeEl.selectionStart : null;
  const calc = calculateAll(ledger);
  const canEdit = currentRole === 'admin' || currentRole === 'editor';
  const isAdmin = currentRole === 'admin';
  const q = searchQuery.trim().toLowerCase();
  const filtered = ledger.entries
    .filter((e) => (selectedMemberFilter === 'all' || e.memberId === selectedMemberFilter) && (!q || e.items.toLowerCase().includes(q) || (calc.memberMap.get(e.memberId) ?? '').toLowerCase().includes(q)))
    .sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : b.date.localeCompare(a.date)));
  const filteredTotal = filtered.reduce((s, x) => s + x.amount, 0);

  root.innerHTML = `<div class="page-wrap">
    <header class="topbar"><div class="topbar-inner">
      <a href="#summary" class="brand-link">${SFT_LOGO_SVG}<span>${escapeHtml(ledger.messName)}</span></a>
      ${activeMessId ? `<nav class="topnav"><a href="#summary">সারসংক্ষেপ</a><a href="#members">সদস্য হিসাব</a><a href="#bazar-log">বাজার খাতা</a><a href="#history">মাসিক হিস্ট্রি</a></nav>` : ""}
      <div>${canEdit ? `<button type="button" id="btn-top-add-bazar" class="btn btn-teal">${ICONS.plus}<span>বাজার যোগ করুন</span></button>` : `<button type="button" id="btn-top-login" class="btn btn-dark">${ICONS.key}<span>লগইন</span></button>`}</div>
    </div></header>
    <main class="main-container">${!activeMessId ? `<div class="welcome-hero">
    ${tutorialConfig?.youtubeId ? `<button type="button" id="btn-open-tutorial" class="tutorial-card"><div class="tutorial-thumb-wrap"><img class="tutorial-thumb-img" src="https://i.ytimg.com/vi/${tutorialConfig.youtubeId}/hqdefault.jpg" alt="Tutorial Video" /><div class="tutorial-scrim"><div class="tutorial-play-btn"><svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></div><span style="font-size:.76rem;color:#e2e8f0;font-weight:600;background:rgba(6,10,20,0.72);padding:4px 10px;border-radius:8px;border:1px solid rgba(94,234,212,0.35);">ভিডিও দেখতে ট্যাপ করুন</span></div></div><div class="tutorial-meta"><span class="tutorial-title">${escapeHtml(tutorialConfig.title || 'অ্যাপ ব্যবহারের নিয়ম — সম্পূর্ণ গাইডলাইন')}</span><span class="tutorial-sub">▶ গাইডলাইন</span></div></button>` : `<div class="tutorial-card" style="cursor:default;"><div class="tutorial-meta" style="border-top:none;"><span class="tutorial-title">অ্যাপ ব্যবহারের ভিডিও গাইডলাইন</span><span class="tutorial-sub">শীঘ্রই আসছে</span></div></div>`}
    <h1 class="hero-title welcome-title-grad" style="margin-bottom:8px;">মেস হিসাব — ব্যক্তিগত বাজার খাতা</h1>
    <p style="color:#94a3b8;font-size:.86rem;line-height:1.6;margin:0 0 18px;">বাই ডিফল্ট হোম পেজে কারো কোনো হিসাব দেখানো হয় না। আপনার মেসের হিসাব দেখতে লগইন করুন, নতুন মেস অ্যাকাউন্ট খুলুন অথবা মেসের ইউনিক লিংক / কোড দিন।</p>
    <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-bottom:18px;">
      <button type="button" id="btn-hero-login" class="btn btn-dark"><span>অ্যাডমিন / এডিটর লগইন</span></button>
      <button type="button" id="btn-open-register" class="btn btn-teal"><span>নতুন মেস অ্যাকাউন্ট খুলুন</span></button>
    </div>
    <form id="mess-code-form" style="display:flex;gap:8px;max-width:400px;margin:0 auto;border-top:1px solid rgba(255,255,255,0.08);padding-top:16px;">
      <input id="mess-code-input" class="field-input" placeholder="মেস কোড বা শেয়ার লিংক দিন..." />
      <button type="submit" class="btn btn-white">খুলুন</button>
    </form>
  </div></main>` : `
      <section id="summary" class="section-block">
        <div class="hero-row">
          <div>
            <h1 class="hero-title">${escapeHtml(ledger.messName)} — বাজার ও খরচের চূড়ান্ত খাতা</h1>
            <div class="hero-sub"><strong class="c-sky">${escapeHtml(ledger.currentMonth)}</strong> · <span class="tabular-nums">${calc.activeCount}/${ledger.members.length} জন স্টার্ট</span> · <span class="tabular-nums">${ledger.entries.length} টি বাজার এন্ট্রি</span> · <span>সবার জন্য উন্মুক্ত হিসাব</span></div>
          </div>
          <div class="role-strip">${canEdit
            ? `<span class="role-label">${isAdmin ? 'অ্যাডমিন লগইন' : 'এডিটর লগইন'}</span>${isAdmin ? `<button type="button" id="btn-open-admin" class="btn btn-white">${ICONS.settings}<span>সদস্য ও পাসওয়ার্ড</span></button>` : ''}<button type="button" id="btn-share-link" class="btn btn-white"><span>শেয়ার লিংক</span></button><button type="button" id="btn-logout" class="btn btn-white">${ICONS.logout}<span>লগআউট</span></button>`
            : `<span class="c-slate" style="font-size:.82rem;">হিসাব যোগ করতে</span><button type="button" id="btn-hero-login" class="link-btn c-teal" style="font-size:.85rem;font-weight:600;text-decoration:underline;">অ্যাডমিন / এডিটর লগইন</button>`}</div>
        </div>
        ${actionError ? `<div class="alert-banner alert-rose"><span>${escapeHtml(actionError)}</span><button type="button" id="btn-dismiss-err" class="link-btn" style="font-size:.75rem;text-decoration:underline;">বন্ধ</button></div>` : ''}
        ${loadError ? `<div class="alert-banner alert-rose"><span>${escapeHtml(loadError)}</span><button type="button" id="btn-go-home" class="btn btn-white btn-sm">হোম পেজে যান</button></div>` : ''}
        <div class="kpi-grid">
          <div class="kpi-card k-amber"><span class="kpi-label">সর্বমোট বাজার</span><div class="kpi-val font-num">৳ ${formatMoney(calc.grandTotal)}</div><span class="kpi-sub">মোট ${ledger.entries.length} টি বাজার</span></div>
          <div class="kpi-card k-teal"><span class="kpi-label">সক্রিয় (স্টার্ট) সদস্য</span><div class="kpi-val font-num c-teal">${calc.activeCount} / ${ledger.members.length} জন</div><span class="kpi-sub">${ledger.members.length - calc.activeCount} জন স্টপ</span></div>
          <div class="kpi-card k-emerald"><span class="kpi-label">ব্যাক পাবেন</span><div class="kpi-val font-num c-emerald">৳ ${formatMoney(calc.totalReceive)}</div><span class="kpi-sub">${calc.receiveCount} জন বেশি দিয়েছেন</span></div>
          <div class="kpi-card k-rose"><span class="kpi-label">আরো ভরতে হবে</span><div class="kpi-val font-num c-rose">৳ ${formatMoney(calc.totalPay)}</div><span class="kpi-sub">${calc.payCount} জন কম দিয়েছেন</span></div>
        </div>
      </section>
      <section id="members" class="section-block">
        <div class="section-head">
          <div><h2 class="section-title">সদস্য ভিত্তিক হিসাব (ব্যাক পাবে / ভরতে হবে)</h2><p class="section-sub">স্টপ করলে নতুন বাজার ওই সদস্যের ভাগে ঢুকবে না।</p></div>
          ${isAdmin ? `<button type="button" id="btn-members-panel" class="btn btn-white">${ICONS.userPlus}<span>সদস্য যোগ / পরিচালনা</span></button>` : ''}
        </div>
        <div class="card-box">${loading ? `<div class="empty-box">লোড হচ্ছে...</div>` : calc.memberStats.length === 0
          ? `<div class="empty-box"><p style="margin:0;">কোনো সদস্য যোগ করা হয়নি।</p>${isAdmin ? `<button type="button" id="btn-empty-add-member" class="btn btn-teal">প্রথম সদস্য যোগ করুন</button>` : ''}</div>`
          : `<div class="desktop-only table-scroll"><table class="ledger-table"><thead><tr><th>সদস্য</th><th>অবস্থা</th><th class="text-right">পূর্বের জের</th><th class="text-right">বাজার করেছে</th><th class="text-right">খরচ (ভাগ)</th><th class="text-right">চূড়ান্ত হিসাব</th>${isAdmin ? '<th class="text-right">অ্যাকশন</th>' : ''}</tr></thead><tbody>
              ${calc.memberStats.map((r) => `<tr class="${selectedMemberFilter === r.member.id ? 'is-filtered' : ''}">
                <td><button type="button" class="link-btn js-filter-member" data-id="${r.member.id}"><strong style="color:#fff;">${escapeHtml(r.member.name)}</strong> <span class="c-slate" style="font-size:.75rem;">(${r.entryCount}টি)</span></button></td>
                <td><span class="status-dot ${r.member.active ? 'c-emerald' : 'c-rose'}">${r.member.active ? 'স্টার্ট' : 'স্টপ'}</span></td>
                <td class="text-right font-num ${r.member.previousBalance > 0 ? 'c-emerald' : r.member.previousBalance < 0 ? 'c-rose' : 'c-slate'}">৳ ${formatMoney(r.member.previousBalance)}</td>
                <td class="text-right font-num" style="color:#fff;">৳ ${formatMoney(r.totalSpent)}</td>
                <td class="text-right font-num" style="color:var(--soft);">৳ ${formatMoney(r.share)}</td>
                <td class="text-right">${r.status === 'receive' ? `<span class="status-inline c-emerald">${ICONS.downLeft} ব্যাক পাবে · <span class="font-num">৳ ${formatMoney(r.balance)}</span></span>` : r.status === 'pay' ? `<span class="status-inline c-rose">${ICONS.upRight} ভরতে হবে · <span class="font-num">৳ ${formatMoney(Math.abs(r.balance))}</span></span>` : `<span class="status-inline c-slate">${ICONS.check} সমান · ৳ 0</span>`}</td>
                ${isAdmin ? `<td class="text-right"><button type="button" class="btn btn-white btn-sm js-quick-toggle" data-id="${r.member.id}">${r.member.active ? 'স্টপ করুন' : 'স্টার্ট করুন'}</button></td>` : ''}
              </tr>`).join('')}
            </tbody><tfoot><tr><td colspan="3">সর্বমোট (${calc.memberStats.length} জন)</td><td class="text-right font-num">৳ ${formatMoney(calc.grandTotal)}</td><td class="text-right font-num">৳ ${formatMoney(calc.grandTotal)}</td><td class="text-right c-slate">সমান (৳ 0)</td>${isAdmin ? '<td></td>' : ''}</tr></tfoot></table></div>
            <div class="mobile-only">${calc.memberStats.map((r) => `<div class="mobile-row">
              <div class="mobile-row-top">
                <button type="button" class="link-btn js-filter-member" data-id="${r.member.id}"><strong style="font-size:1rem;color:#fff;">${escapeHtml(r.member.name)}</strong> <span class="status-dot ${r.member.active ? 'c-emerald' : 'c-rose'}">${r.member.active ? 'স্টার্ট' : 'স্টপ'}</span></button>
                <div style="font-size:.78rem;">${r.status === 'receive' ? `<span class="status-inline c-emerald">${ICONS.downLeft} ব্যাক পাবে · <span class="font-num">৳ ${formatMoney(r.balance)}</span></span>` : r.status === 'pay' ? `<span class="status-inline c-rose">${ICONS.upRight} ভরতে হবে · <span class="font-num">৳ ${formatMoney(Math.abs(r.balance))}</span></span>` : `<span class="status-inline c-slate">${ICONS.check} হিসাব সমান · ৳ 0</span>`}</div>
              </div>
              <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;font-size:.78rem;color:var(--mut);">
                <span>বাজার করেছে: <strong class="font-num" style="color:#fff;">৳ ${formatMoney(r.totalSpent)}</strong></span>
                <span>জনপ্রতি ভাগ: <strong class="font-num" style="color:var(--soft);">৳ ${formatMoney(r.share)}</strong></span>
                ${r.member.previousBalance !== 0 ? `<span>জের: <strong class="font-num">৳ ${formatMoney(r.member.previousBalance)}</strong></span>` : ''}
              </div>
              ${isAdmin ? `<div style="display:flex;justify-content:flex-end;"><button type="button" class="btn btn-white btn-sm js-quick-toggle" data-id="${r.member.id}">${r.member.active ? 'স্টপ করুন' : 'স্টার্ট করুন'}</button></div>` : ''}
            </div>`).join('')}<div class="mobile-foot"><span>সর্বমোট বাজার</span><span class="font-num">৳ ${formatMoney(calc.grandTotal)}</span></div></div>`}
        </div>
      </section>
      <section id="bazar-log" class="section-block">
        <div class="section-head">
          <div><h2 class="section-title">দৈনিক বাজার খাতা</h2><p class="section-sub">প্রতিটি বাজার কতজনের মধ্যে ভাগ হয়েছে তা এখানে দেখা যাবে।</p></div>
          <div class="filters-row">
            <div class="search-wrap"><span class="search-icon">${ICONS.search}</span><input id="search-input" type="text" class="input-control with-icon" value="${escapeHtml(searchQuery)}" placeholder="বাজার বা নাম খুঁজুন..." /></div>
            <select id="member-filter" class="input-control" style="width:auto;"><option value="all">সকল সদস্য</option>${ledger.members.map((m) => `<option value="${m.id}" ${selectedMemberFilter === m.id ? 'selected' : ''}>${escapeHtml(m.name)}</option>`).join('')}</select>
            ${canEdit ? `<button type="button" id="btn-log-add-bazar" class="btn btn-teal">${ICONS.plus}<span>নতুন বাজার</span></button>` : ''}
          </div>
        </div>
        <div class="card-box">${loading ? `<div class="empty-box">লোড হচ্ছে...</div>` : filtered.length === 0
          ? `<div class="empty-box">${ICONS.bag}<div>${ledger.entries.length === 0 ? 'এখনও কোনো বাজারের হিসাব নেই' : 'কোনো বাজার মেলেনি'}</div>${selectedMemberFilter !== 'all' || searchQuery ? `<button type="button" id="btn-clear-filter" class="btn btn-muted btn-sm">সব দেখান</button>` : canEdit ? `<button type="button" id="btn-empty-add-bazar" class="btn btn-teal">${ICONS.plus} প্রথম বাজার যোগ করুন</button>` : ''}</div>`
          : `<div class="desktop-only table-scroll"><table class="ledger-table"><thead><tr><th>তারিখ</th><th>সদস্য</th><th>বিবরণ ও ভাগ</th><th>লিখেছেন</th><th class="text-right">টাকা</th>${canEdit ? '<th class="text-right">অ্যাকশন</th>' : ''}</tr></thead><tbody>
              ${filtered.map((e) => {
                const sp = e.splitMemberIds.length || ledger.members.length || 1;
                const mod = canModify(e), del = confirmDeleteEntryId === e.id;
                return `<tr>
                  <td class="tabular-nums c-slate" style="font-size:.78rem;">${escapeHtml(formatDateBn(e.date))}</td>
                  <td style="font-weight:600;color:#fff;">${escapeHtml(calc.memberMap.get(e.memberId) ?? 'অজানা')}</td>
                  <td><div style="color:var(--soft);">${escapeHtml(e.items)}</div><div class="c-slate" style="font-size:.74rem;">${sp} জনে ভাগ (৳${formatMoney(e.amount / sp)}/জন)</div></td>
                  <td class="c-slate" style="font-size:.78rem;">${e.addedByRole === 'admin' ? 'অ্যাডমিন' : 'এডিটর'}</td>
                  <td class="text-right font-num" style="font-weight:600;color:#fff;">৳ ${formatMoney(e.amount)}</td>
                  ${canEdit ? `<td class="text-right">${!mod ? `<span class="c-slate" style="font-size:.72rem;">লক</span>` : del ? `<button type="button" class="btn btn-danger btn-sm js-confirm-del-entry" data-id="${e.id}">মুছুন</button> <button type="button" class="btn btn-muted btn-sm js-cancel-del-entry">না</button>` : `<button type="button" class="icon-btn js-edit-entry" data-id="${e.id}">${ICONS.pencil}</button><button type="button" class="icon-btn del js-ask-del-entry" data-id="${e.id}">${ICONS.trash}</button>`}</td>` : ''}
                </tr>`;
              }).join('')}
            </tbody><tfoot><tr><td colspan="4">মোট (${filtered.length} টি)</td><td class="text-right font-num">৳ ${formatMoney(filteredTotal)}</td>${canEdit ? '<td></td>' : ''}</tr></tfoot></table></div>
            <div class="mobile-only">${filtered.map((e) => {
              const sp = e.splitMemberIds.length || ledger.members.length || 1;
              const mod = canModify(e), del = confirmDeleteEntryId === e.id;
              return `<div class="mobile-row">
                <div class="mobile-row-top">
                  <div><strong style="color:#fff;">${escapeHtml(calc.memberMap.get(e.memberId) ?? 'অজানা')}</strong><div class="c-slate" style="font-size:.75rem;">${escapeHtml(formatDateBn(e.date))} · ${sp} জনে ভাগ</div></div>
                  <div class="font-num c-teal" style="font-weight:700;">৳ ${formatMoney(e.amount)}</div>
                </div>
                <p style="margin:0;font-size:.86rem;color:var(--soft);">${escapeHtml(e.items)}</p>
                ${mod ? `<div style="display:flex;justify-content:flex-end;gap:8px;">${del ? `<button type="button" class="btn btn-danger btn-sm js-confirm-del-entry" data-id="${e.id}">মুছুন</button><button type="button" class="btn btn-muted btn-sm js-cancel-del-entry">বাতিল</button>` : `<button type="button" class="btn btn-white btn-sm js-edit-entry" data-id="${e.id}">${ICONS.pencil} এডিট</button><button type="button" class="btn btn-danger-outline btn-sm js-ask-del-entry" data-id="${e.id}">${ICONS.trash} মুছুন</button>`}</div>` : ''}
              </div>`;
            }).join('')}<div class="mobile-foot"><span>মোট (${filtered.length} টি)</span><span class="font-num">৳ ${formatMoney(filteredTotal)}</span></div></div>`}
        </div>
      </section>
      <section id="history" class="section-block">
        <div class="section-head">
          <div><h2 class="section-title">মাসিক হিস্ট্রি ও পূর্বের হিসাব</h2><p class="section-sub">পুরনো মাসের হিসাব এখানে সেভ থাকে এবং জের নতুন মাসে যুক্ত হয়।</p></div>
          ${isAdmin ? `<button type="button" id="btn-section-close-month" class="btn btn-white">মাস ক্লোজ ও নতুন মাস শুরু</button>` : ''}
        </div>
        <div class="card-box">${ledger.history.length === 0 ? `<div class="empty-box">এখনও কোনো ক্লোজ করা মাসের হিস্ট্রি নেই।</div>` : ledger.history.map((h) => `
          <div class="history-item">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
              <div><strong style="color:#fff;">${escapeHtml(h.monthName)}</strong><div class="c-slate" style="font-size:.78rem;">মোট: <span class="font-num c-amber">৳ ${formatMoney(h.totalBazar)}</span> · ${h.entryCount} টি এন্ট্রি</div></div>
              <button type="button" class="btn btn-white btn-sm js-toggle-history" data-id="${h.id}">${expandedHistoryId === h.id ? 'বন্ধ' : 'বিস্তারিত'}</button>
            </div>
            ${expandedHistoryId === h.id ? `<div class="table-scroll" style="margin-top:10px;"><table class="ledger-table"><thead><tr><th>সদস্য</th><th class="text-right">জের</th><th class="text-right">জমা</th><th class="text-right">খরচ</th><th class="text-right">সমাপনী</th></tr></thead><tbody>
              ${h.memberSummaries.map((ms) => `<tr><td style="color:#fff;">${escapeHtml(ms.name)}</td><td class="text-right font-num">৳ ${formatMoney(ms.previousBalance)}</td><td class="text-right font-num">৳ ${formatMoney(ms.deposited)}</td><td class="text-right font-num">৳ ${formatMoney(ms.share)}</td><td class="text-right font-num ${ms.endingBalance > 0.5 ? 'c-emerald' : ms.endingBalance < -0.5 ? 'c-rose' : 'c-slate'}">${ms.endingBalance > 0.5 ? `ব্যাক পাবে · ৳ ${formatMoney(ms.endingBalance)}` : ms.endingBalance < -0.5 ? `ভরতে হবে · ৳ ${formatMoney(Math.abs(ms.endingBalance))}` : '৳ 0'}</td></tr>`).join('')}
            </tbody></table></div>` : ''}
          </div>`).join('')}</div>
      </section>
    </main>
    `}<footer class="footer"><div class="footer-inner"><span>${escapeHtml(ledger.messName)} · স্বচ্ছ ও সহজ মাসিক বাজার হিসাব</span><span>স্টার্ট/স্টপ ও মাসিক জের অনুযায়ী স্বয়ংক্রিয় হিসাব</span></div></footer>
    ${renderModalHtml({ tutorialConfig, superAdminUser, superAdminError, superAdminBusy, activeMessId, activeModal, authConfig, ledger, currentRole, editingEntry, adminTab, editingMemberId, adjMemberId, confirmDeleteMemberId, adminFeedback, memberStats: calc.memberStats })}
    ${toast ? `<div class="toast-bar ${toast.isErr ? 'err' : ''}">${escapeHtml(toast.text)}</div>` : ''}
  </div>`;
  if (keepSearch) {
    const el = document.getElementById('search-input') as HTMLInputElement | null;
    if (el) { el.focus(); if (curPos !== null) el.setSelectionRange(curPos, curPos); }
  }
}

document.addEventListener('click', async (ev) => {
  const t = ev.target as HTMLElement | null;
  if (!t) return;
  const el = t.closest('button, a') as HTMLElement | null;
  if (!el) return;
  try {
    if (el.id === 'btn-top-login' || el.id === 'btn-hero-login') { adminFeedback = null; activeModal = 'auth'; render(); return; }
    if (el.id === 'btn-top-add-bazar' || el.id === 'btn-log-add-bazar' || el.id === 'btn-empty-add-bazar') {
      if (!ledger.members.length) { showToast('প্রথমে সদস্য যোগ করুন', true); return; }
      if (!ledger.members.some((m) => m.active)) { showToast('অন্তত একজনকে স্টার্ট করুন', true); return; }
      editingEntry = null; adminFeedback = null; activeModal = 'bazar'; render(); return;
    }
    if (el.id === 'btn-open-tutorial') { if ((window as any).SftAds?.openVideo && tutorialConfig?.youtubeId) { (window as any).SftAds.openVideo(tutorialConfig.youtubeId, tutorialConfig.title || 'App টি কিভাবে চালাবেন'); } else { activeModal = 'tutorial'; render(); } return; }
    if (el.id === 'btn-remove-tutorial') { if (!superAdminUser) return; superAdminBusy = true; render(); await saveTutorialConfig(null); superAdminBusy = false; superAdminError = null; render(); showToast('ভিডিও সরানো হয়েছে'); return; }
    if (el.id === 'btn-sa-logout') { await logoutSuperAdmin(); superAdminError = null; render(); showToast('সুপার অ্যাডমিন লগআউট হয়েছে'); return; }
    if (el.id === 'btn-open-admin' || el.id === 'btn-members-panel' || el.id === 'btn-empty-add-member') {
      if (el.id === 'btn-open-admin') maybeShowRoleEntryAd();
      adminTab = 'members'; adminFeedback = null; editingMemberId = null; confirmDeleteMemberId = null; activeModal = 'admin'; render(); return;
    }
    if (el.id === 'btn-open-register' || el.classList.contains('js-open-register')) { activeModal = 'register'; adminFeedback = null; render(); return; }
    if (el.classList.contains('js-open-auth')) { activeModal = 'auth'; adminFeedback = null; render(); return; }
    if (el.id === 'btn-share-link') { activeModal = 'share'; render(); return; }
    if (el.classList.contains('js-copy-share')) { copyText(el.dataset.val || ''); showToast('কপি হয়েছে'); return; }
    if (el.id === 'btn-go-home') { openedViaLink = false; currentRole = null; currentUsername = ''; activeModal = null; if (window.location.protocol.startsWith('http')) history.replaceState(null, '', window.location.pathname); connectMess(null); return; }
    if (el.id === 'btn-section-close-month' || el.id === 'btn-open-close-month') { activeModal = 'closeMonth'; render(); return; }
    if (el.id === 'btn-logout') { currentRole = null; currentUsername = ''; activeModal = null; sessionAddedIds.clear(); if (!openedViaLink) { if (window.location.protocol.startsWith('http')) history.replaceState(null, '', window.location.pathname); connectMess(null); } showToast('লগআউট হয়েছে'); render(); return; }
    if (el.id === 'btn-dismiss-err') { actionError = null; render(); return; }
    if (el.id === 'btn-clear-filter') { selectedMemberFilter = 'all'; searchQuery = ''; render(); return; }
    if (el.classList.contains('js-close-modal')) { activeModal = null; adminFeedback = null; render(); return; }
    if (el.classList.contains('js-admin-tab')) { adminTab = (el.dataset.tab as AdminTab) || 'members'; adminFeedback = null; render(); return; }
    if (el.classList.contains('js-filter-member')) { const id = el.dataset.id || 'all'; selectedMemberFilter = selectedMemberFilter === id ? 'all' : id; render(); return; }
    if (el.classList.contains('js-toggle-history')) { const id = el.dataset.id || null; expandedHistoryId = expandedHistoryId === id ? null : id; render(); return; }
    if (el.classList.contains('js-quick-toggle') && currentRole === 'admin') {
      const m = ledger.members.find((x) => x.id === el.dataset.id);
      if (!m) return;
      await saveLedger({ ...ledger, members: ledger.members.map((x) => (x.id === m.id ? { ...x, active: !x.active } : x)) });
      showToast(`${m.name} এখন ${!m.active ? 'স্টার্ট' : 'স্টপ'}`); return;
    }
    if (el.classList.contains('js-edit-entry')) {
      const f = ledger.entries.find((x) => x.id === el.dataset.id);
      if (f && canModify(f)) { editingEntry = f; adminFeedback = null; activeModal = 'bazar'; render(); } return;
    }
    if (el.classList.contains('js-ask-del-entry')) { confirmDeleteEntryId = el.dataset.id || null; render(); return; }
    if (el.classList.contains('js-cancel-del-entry')) { confirmDeleteEntryId = null; render(); return; }
    if (el.classList.contains('js-confirm-del-entry')) {
      const f = ledger.entries.find((x) => x.id === el.dataset.id);
      if (!f || !canModify(f)) return;
      await saveLedger({ ...ledger, entries: ledger.entries.filter((x) => x.id !== f.id) });
      confirmDeleteEntryId = null; showToast('এন্ট্রি মুছে ফেলা হয়েছে'); return;
    }
    if (el.classList.contains('js-toggle-active')) {
      const m = ledger.members.find((x) => x.id === el.dataset.id);
      if (!m) return;
      await saveLedger({ ...ledger, members: ledger.members.map((x) => (x.id === m.id ? { ...x, active: !x.active } : x)) });
      adminFeedback = { ok: true, text: `${m.name} এখন ${!m.active ? 'স্টার্ট' : 'স্টপ'}।` }; render(); return;
    }
    if (el.classList.contains('js-start-edit-member')) { editingMemberId = el.dataset.id || null; confirmDeleteMemberId = null; render(); return; }
    if (el.classList.contains('js-open-adj')) { adjMemberId = el.dataset.id || null; editingMemberId = null; confirmDeleteMemberId = null; render(); return; }
    if (el.classList.contains('js-cancel-adj')) { adjMemberId = null; render(); return; }
    if (el.classList.contains('js-save-adj')) {
      const mid = el.dataset.id || '';
      const type = ((document.getElementById('adj-type') as HTMLSelectElement).value === 'charge' ? 'charge' : 'discount') as 'discount' | 'charge';
      const amount = Number((document.getElementById('adj-amt') as HTMLInputElement).value || 0);
      const note = (document.getElementById('adj-note') as HTMLInputElement).value.trim();
      if (!mid || !(amount > 0)) { adminFeedback = { ok: false, text: 'সঠিক টাকার পরিমাণ লিখুন।' }; render(); return; }
      const targets = ledger.members.filter((m) => m.active && m.id !== mid).map((m) => m.id);
      if (!targets.length) { adminFeedback = { ok: false, text: 'ভাগ নেওয়ার মতো অন্য রানিং সদস্য নেই।' }; render(); return; }
      const adj = { id: uid('adj'), memberId: mid, type, amount, note, targetMemberIds: targets, createdAt: Date.now() };
      await saveLedger({ ...ledger, adjustments: [...(ledger.adjustments ?? []), adj] });
      adjMemberId = null; adminFeedback = { ok: true, text: `${type === 'discount' ? 'ছাড়' : 'চার্জ'} ৳${formatMoney(amount)} ${targets.length} জন রানিং সদস্যে সমন্বয় হয়েছে।` }; render(); return;
    }
    if (el.classList.contains('js-del-adj')) {
      const aid = el.dataset.id || '';
      await saveLedger({ ...ledger, adjustments: (ledger.adjustments ?? []).filter((a) => a.id !== aid) });
      adminFeedback = { ok: true, text: 'সমন্বয় মুছে ফেলা হয়েছে।' }; render(); return;
    }
    if (el.classList.contains('js-cancel-edit-member')) { editingMemberId = null; render(); return; }
    if (el.classList.contains('js-save-member')) {
      const name = (document.getElementById('edit-m-name') as HTMLInputElement).value.trim(), prev = Number((document.getElementById('edit-m-prev') as HTMLInputElement).value || 0);
      if (!name) return;
      await saveLedger({ ...ledger, members: ledger.members.map((m) => (m.id === el.dataset.id ? { ...m, name, previousBalance: prev } : m)) });
      editingMemberId = null; adminFeedback = { ok: true, text: 'আপডেট হয়েছে।' }; render(); return;
    }
    if (el.classList.contains('js-ask-del-member')) { confirmDeleteMemberId = el.dataset.id || null; render(); return; }
    if (el.classList.contains('js-cancel-del-member')) { confirmDeleteMemberId = null; render(); return; }
    if (el.classList.contains('js-confirm-del-member')) {
      const id = el.dataset.id;
      if (ledger.entries.some((e) => e.memberId === id || e.splitMemberIds.includes(id || ''))) {
        confirmDeleteMemberId = null; adminFeedback = { ok: false, text: 'হিসাব থাকায় ডিলিট করা যাবে না; স্টপ করুন।' }; render(); return;
      }
      await saveLedger({ ...ledger, members: ledger.members.filter((m) => m.id !== id) });
      confirmDeleteMemberId = null; adminFeedback = { ok: true, text: 'সদস্য সরানো হয়েছে।' }; render(); return;
    }
  } catch (err) {
    showToast(err instanceof Error ? err.message : 'কাজটি সম্পন্ন হয়নি', true);
  }
});

document.addEventListener('input', (ev) => {
  const t = ev.target as HTMLElement | null;
  if (t?.id === 'search-input') { searchQuery = (t as HTMLInputElement).value; render(); }
});

document.addEventListener('change', (ev) => {
  const t = ev.target as HTMLElement | null;
  if (t?.id === 'member-filter') { selectedMemberFilter = (t as HTMLSelectElement).value; render(); }
});

document.addEventListener('submit', async (ev) => {
  const form = ev.target as HTMLFormElement | null;
  if (!form) return;
  ev.preventDefault();
  try {
    if (form.id === 'mess-code-form') {
      const inp = document.getElementById('mess-code-input') as HTMLInputElement;
      const raw = inp.value.trim();
      if (raw === 'অ্যাডমিন' || raw.toLowerCase() === 'admin') {
        inp.value = ''; superAdminError = null; activeModal = 'superAdmin'; render(); return;
      }
      const code = extractMessId(raw);
      if (!code || !(await checkMessExists(code))) { showToast('সঠিক মেস কোড বা লিংক দিন', true); return; }
      showInterstitialAd(() => {
        openedViaLink = true;
        if (window.location.protocol.startsWith('http')) history.replaceState(null, '', '?mess=' + encodeURIComponent(code));
        connectMess(code);
      });
      return;
    }
    if (form.id === 'super-admin-login-form') {
      if (Date.now() < saLockUntil) { superAdminError = 'অনেকবার ভুল চেষ্টা হয়েছে। ৩০ সেকেন্ড পর আবার চেষ্টা করুন।'; render(); return; }
      const email = (document.getElementById('sa-email') as HTMLInputElement).value.trim();
      const pass = (document.getElementById('sa-pass') as HTMLInputElement).value;
      superAdminBusy = true; superAdminError = null; render();
      try {
        await loginSuperAdmin(email, pass);
        saFailCount = 0;
      } catch {
        saFailCount++;
        if (saFailCount >= 5) { saLockUntil = Date.now() + 30000; saFailCount = 0; }
        superAdminError = 'জিমেইল বা পাসওয়ার্ড সঠিক নয় (অথবা Firebase Auth-এ অনুমতি নেই)।';
      } finally { superAdminBusy = false; render(); }
      return;
    }
    if (form.id === 'super-admin-tutorial-form') {
      if (!superAdminUser) return;
      const rawUrl = (document.getElementById('sa-yt-url') as HTMLTextAreaElement).value;
      const title = (document.getElementById('sa-yt-title') as HTMLInputElement).value.trim();
      const vid = extractYouTubeId(rawUrl);
      if (!vid) { superAdminError = 'সঠিক YouTube ভিডিও লিংক বা iframe কোড দিন।'; render(); return; }
      superAdminBusy = true; superAdminError = null; render();
      try {
        await saveTutorialConfig({ youtubeId: vid, title: title || 'অ্যাপ ব্যবহারের সম্পূর্ণ গাইডলাইন', updatedAt: Date.now() });
        activeModal = null; showToast('টিউটোরিয়াল ভিডিও সফলভাবে আপডেট হয়েছে');
      } catch {
        superAdminError = 'সেভ ব্যর্থ! Firebase Rules-এ আপনার UID সেট করা আছে কি না দেখুন।';
      } finally { superAdminBusy = false; render(); }
      return;
    }
    if (form.id === 'login-form') {
      const u = (document.getElementById('login-u') as HTMLInputElement).value.trim();
      const p = (document.getElementById('login-p') as HTMLInputElement).value;
      const res = await resolveMessLogin(u, p, verifyPassword);
      if (!res) { adminFeedback = { ok: false, text: 'ইউজারনেম বা পাসওয়ার্ড ভুল।' }; render(); return; }
      currentRole = res.role; currentUsername = u; authConfig = res.authConfig; activeModal = null;
      if (activeMessId !== res.messId) {
        if (window.location.protocol.startsWith('http')) history.replaceState(null, '', '?mess=' + encodeURIComponent(res.messId));
        connectMess(res.messId);
      } else render();
      showToast(res.role === 'admin' ? 'অ্যাডমিন লগইন সফল' : 'এডিটর লগইন সফল'); maybeShowRoleEntryAd(); return;
    }
    if (form.id === 'register-form') {
      const messName = (document.getElementById('reg-mess-name') as HTMLInputElement).value.trim();
      const au = (document.getElementById('reg-admin-u') as HTMLInputElement).value.trim();
      const ap = (document.getElementById('reg-admin-p') as HTMLInputElement).value;
      const eu = (document.getElementById('reg-editor-u') as HTMLInputElement).value.trim();
      const ep = (document.getElementById('reg-editor-p') as HTMLInputElement).value;
      if (!messName || !au || ap.length < 4) { adminFeedback = { ok: false, text: 'মেসের নাম, ইউজারনেম ও কমপক্ষে ৪ অক্ষরের পাসওয়ার্ড দিন।' }; render(); return; }
      if (eu && (eu.toLowerCase() === au.toLowerCase() || ep.length < 4)) { adminFeedback = { ok: false, text: 'এডিটরের ইউজারনেম ভিন্ন এবং পাসওয়ার্ড কমপক্ষে ৪ অক্ষর হতে হবে।' }; render(); return; }
      if (await isUsernameTaken(au) || (eu && await isUsernameTaken(eu))) { adminFeedback = { ok: false, text: 'এই ইউজারনেমটি ইতিমধ্যে অন্য অ্যাকাউন্টে নেওয়া হয়েছে।' }; render(); return; }
      let mid = 'm_' + Math.random().toString(36).slice(2, 8);
      if (await checkMessExists(mid)) mid = 'm_' + Date.now().toString(36).slice(-6);
      const cfg: AuthConfig = { adminUsername: au, adminPassHash: await createSaltedHash(ap), editorUsername: eu, editorPassHash: eu ? await createSaltedHash(ep) : '' };
      const initLedger = defaultMessLedger(messName);
      const r = refsForMess(mid);
      await Promise.all([set(r.authRef, cfg), set(r.ledgerRef, initLedger), setUsernameIndex('', au, mid, 'admin'), eu ? setUsernameIndex('', eu, mid, 'editor') : Promise.resolve()]);
      currentRole = 'admin'; currentUsername = au; openedViaLink = false; authConfig = cfg; ledger = initLedger;
      if (window.location.protocol.startsWith('http')) history.replaceState(null, '', '?mess=' + encodeURIComponent(mid));
      connectMess(mid);
      activeModal = 'share'; render(); showToast('নতুন মেস অ্যাকাউন্ট তৈরি হয়েছে'); return;
    }
    if (form.id === 'bazar-form' && currentRole) {
      const memberId = (document.getElementById('bz-member') as HTMLSelectElement).value;
      const items = (document.getElementById('bz-items') as HTMLInputElement).value.trim();
      const amount = Number((document.getElementById('bz-amount') as HTMLInputElement).value);
      const date = (document.getElementById('bz-date') as HTMLInputElement).value;
      let splitIds = editingEntry ? editingEntry.splitMemberIds : ledger.members.filter((m) => m.active).map((m) => m.id);
      if (currentRole === 'admin') splitIds = Array.from(document.querySelectorAll<HTMLInputElement>('.bz-split-cb:checked')).map((x) => x.value);
      if (!memberId || !items || !(amount > 0) || !splitIds.length) { adminFeedback = { ok: false, text: 'সঠিক তথ্য দিন।' }; render(); return; }
      if (editingEntry) {
        await saveLedger({ ...ledger, entries: ledger.entries.map((x) => (x.id === editingEntry?.id ? { ...x, memberId, items, amount, date, splitMemberIds: splitIds } : x)) });
        activeModal = null; showToast('বাজার আপডেট হয়েছে');
      } else {
        const entry: BazarEntry = { id: uid('b'), memberId, items, amount, date, splitMemberIds: splitIds, addedByRole: currentRole, addedByName: currentUsername, createdAt: Date.now() };
        if (currentRole === 'editor') sessionAddedIds.add(entry.id);
        await saveLedger({ ...ledger, entries: [...ledger.entries, entry] });
        activeModal = null; showToast(`${splitIds.length} জনের ভাগে বাজার যোগ হয়েছে`);
      }
      return;
    }
    if (form.id === 'add-member-form') {
      const name = (document.getElementById('new-member-name') as HTMLInputElement).value.trim();
      if (!name) return;
      const next: Member = { id: uid('m'), name, active: true, previousBalance: 0, createdAt: Date.now() };
      await saveLedger({ ...ledger, members: [...ledger.members, next] });
      adminFeedback = { ok: true, text: 'সদস্য যোগ হয়েছে।' }; render(); return;
    }
    if (form.id === 'editor-auth-form' && authConfig) {
      const u = (document.getElementById('up-editor-u') as HTMLInputElement).value.trim(), p = (document.getElementById('up-editor-p') as HTMLInputElement).value;
      if (!u || u === authConfig.adminUsername || (!authConfig.editorPassHash && !p)) { adminFeedback = { ok: false, text: 'ভিন্ন ইউজারনেম ও পাসওয়ার্ড দিন।' }; render(); return; }
      if (u !== authConfig.editorUsername && (await isUsernameTaken(u, activeMessId || undefined))) { adminFeedback = { ok: false, text: 'এই ইউজারনেমটি অন্য অ্যাকাউন্টে ব্যবহৃত হচ্ছে।' }; render(); return; }
      await setUsernameIndex(authConfig.editorUsername || '', u, activeMessId!, 'editor');
      await saveAuth({ ...authConfig, editorUsername: u, editorPassHash: p ? await createSaltedHash(p) : authConfig.editorPassHash });
      adminFeedback = { ok: true, text: 'এডিটর তথ্য সেভ হয়েছে।' }; render(); return;
    }
    if (form.id === 'admin-auth-form' && authConfig) {
      const u = (document.getElementById('up-admin-u') as HTMLInputElement).value.trim(), p = (document.getElementById('up-admin-p') as HTMLInputElement).value;
      if (!u || u === authConfig.editorUsername) { adminFeedback = { ok: false, text: 'ইউজারনেম ভিন্ন হতে হবে।' }; render(); return; }
      if (u !== authConfig.adminUsername && (await isUsernameTaken(u, activeMessId || undefined))) { adminFeedback = { ok: false, text: 'এই ইউজারনেমটি অন্য অ্যাকাউন্টে ব্যবহৃত হচ্ছে।' }; render(); return; }
      await setUsernameIndex(authConfig.adminUsername, u, activeMessId!, 'admin');
      await saveAuth({ ...authConfig, adminUsername: u, adminPassHash: p ? await createSaltedHash(p) : authConfig.adminPassHash });
      currentUsername = u; adminFeedback = { ok: true, text: 'অ্যাডমিন তথ্য সেভ হয়েছে।' }; render(); return;
    }
    if (form.id === 'mess-settings-form') {
      const messName = (document.getElementById('st-mess-name') as HTMLInputElement).value.trim(), currentMonth = (document.getElementById('st-month-name') as HTMLInputElement).value.trim();
      if (!messName || !currentMonth) return;
      await saveLedger({ ...ledger, messName, currentMonth });
      adminFeedback = { ok: true, text: 'সেটিংস আপডেট হয়েছে।' }; render(); return;
    }
    if (form.id === 'close-month-form') {
      const nextMonth = (document.getElementById('cm-next-month') as HTMLInputElement).value.trim();
      if (!nextMonth) return;
      const calc = calculateAll(ledger);
      const archived: MonthHistory = {
        id: uid('hist'), monthName: ledger.currentMonth, closedAt: Date.now(), totalBazar: calc.grandTotal, entryCount: ledger.entries.length,
        memberSummaries: calc.memberStats.map((s) => ({ memberId: s.member.id, name: s.member.name, previousBalance: s.member.previousBalance, deposited: s.totalSpent, share: s.share, endingBalance: s.balance })),
        entries: [...ledger.entries],
      };
      const nextMembers = ledger.members.map((m) => { const f = calc.memberStats.find((s) => s.member.id === m.id); return { ...m, previousBalance: f ? f.balance : m.previousBalance }; });
      await saveLedger({ ...ledger, currentMonth: nextMonth, members: nextMembers, entries: [], history: [archived, ...ledger.history] });
      activeModal = null; showToast(`${archived.monthName} ক্লোজ হয়ে ${nextMonth} শুরু হয়েছে`);
    }
  } catch (err) {
    adminFeedback = { ok: false, text: `সেভ হয়নি: ${err instanceof Error ? err.message : 'Firebase ত্রুটি'}` };
    render();
  }
});

window.addEventListener('error', (e) => { actionError = `ত্রুটি: ${e.message}`; render(); });
render();
connectMess(activeMessId);
subscribeTutorialConfig((cfg) => { tutorialConfig = cfg; render(); });
watchSuperAdmin((u) => { superAdminUser = u; render(); });

// __sftFocusFix
document.addEventListener('focusin', (e) => {
  const t = e.target as HTMLElement | null;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) {
    setTimeout(() => t.scrollIntoView({ block: 'center', inline: 'nearest' }), 220);
  }
});

let __lastBackAt = 0;
(window as any).__sftHandleBack = (): boolean => {
  if (activeModal) { activeModal = null; editingEntry = null; editingMemberId = null; confirmDeleteMemberId = null; adjMemberId = null; adminFeedback = null; actionError = null; render(); return true; }
  if (confirmDeleteEntryId) { confirmDeleteEntryId = null; render(); return true; }
  if (expandedHistoryId) { expandedHistoryId = null; render(); return true; }
  if (currentRole === 'admin' && adminTab !== 'members') { adminTab = 'members'; render(); return true; }
  if (currentRole) { currentRole = null; currentUsername = ''; showToast('ড্যাশবোর্ডে ফিরে এসেছেন'); render(); return true; }
  if (selectedMemberFilter !== 'all' || searchQuery.trim()) { selectedMemberFilter = 'all'; searchQuery = ''; render(); return true; }
  if (activeMessId) { openedViaLink = false; try { window.history.replaceState(null, '', window.location.pathname); } catch {} connectMess(null); return true; }
  const now = Date.now();
  if (now - __lastBackAt < 2200) return false;
  __lastBackAt = now;
  showToast('অ্যাপ থেকে বের হতে আবার ব্যাক চাপুন');
  return true;
};
