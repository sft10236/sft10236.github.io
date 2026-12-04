import { escapeHtml, formatMoney, todayIso, getShareUrl } from './helpers.ts';
import { ICONS } from './icons.ts';
import type { AdminTab, AuthConfig, BazarEntry, LedgerData, MemberStat, ModalKind, Role, TutorialConfig } from './types.ts';
import type { User } from 'firebase/auth';

export interface ModalCtx {
  activeModal: ModalKind;
  authConfig: AuthConfig | null;
  ledger: LedgerData;
  currentRole: Role | null;
  editingEntry: BazarEntry | null;
  adminTab: AdminTab;
  activeMessId?: string | null;
  editingMemberId: string | null;
  adjMemberId?: string | null;
  confirmDeleteMemberId: string | null;
  adminFeedback: { ok: boolean; text: string } | null;
  memberStats: MemberStat[];
  tutorialConfig?: TutorialConfig | null;
  superAdminUser?: User | null;
  superAdminError?: string | null;
  superAdminBusy?: boolean;
}

export function renderModalHtml(c: ModalCtx): string {
  const fb = c.adminFeedback
    ? `<div class="alert-banner ${c.adminFeedback.ok ? 'alert-emerald' : 'alert-rose'}">${escapeHtml(c.adminFeedback.text)}</div>`
    : '';

  if (c.activeModal === 'auth') {
    return `<div class="modal-overlay" role="dialog"><div class="modal-card"><div class="modal-header"><strong>অ্যাডমিন / এডিটর লগইন</strong><button type="button" class="icon-btn js-close-modal">${ICONS.close}</button></div><form id="login-form" class="modal-body">${fb}<label class="field-label">ইউজারনেম<input id="login-u" class="field-input" required autocomplete="username" placeholder="আপনার ইউজারনেম" /></label><label class="field-label">পাসওয়ার্ড<input id="login-p" type="password" class="field-input" required autocomplete="current-password" placeholder="পাসওয়ার্ড" /></label><button type="submit" class="btn btn-teal" style="width:100%;">লগইন করুন</button><div style="text-align:center;font-size:.8rem;color:#94a3b8;padding-top:4px;">নতুন মেস? <button type="button" class="link-btn c-teal js-open-register" style="font-weight:600;text-decoration:underline;">নতুন অ্যাকাউন্ট খুলুন</button></div></form></div></div>`;
  }
  if (c.activeModal === 'register') {
    return `<div class="modal-overlay" role="dialog"><div class="modal-card"><div class="modal-header"><strong>নতুন মেস অ্যাকাউন্ট খুলুন</strong><button type="button" class="icon-btn js-close-modal">${ICONS.close}</button></div><form id="register-form" class="modal-body">${fb}<label class="field-label">মেসের নাম<input id="reg-mess-name" class="field-input" required placeholder="যেমন: SFT মেস" /></label><label class="field-label">অ্যাডমিন ইউজারনেম (ইউনিক)<input id="reg-admin-u" class="field-input" required placeholder="যেমন: karim_admin" /></label><label class="field-label">অ্যাডমিন পাসওয়ার্ড<input id="reg-admin-p" type="password" minlength="4" class="field-input" required placeholder="কমপক্ষে ৪ অক্ষর" /></label><label class="field-label">এডিটর ইউজারনেম (ঐচ্ছিক, পরেও দেওয়া যাবে)<input id="reg-editor-u" class="field-input" placeholder="যেমন: rahim_editor" /></label><label class="field-label">এডিটর পাসওয়ার্ড (ঐচ্ছিক)<input id="reg-editor-p" type="password" class="field-input" placeholder="কমপক্ষে ৪ অক্ষর" /></label><button type="submit" class="btn btn-teal" style="width:100%;">অ্যাকাউন্ট তৈরি করুন</button><div style="text-align:center;font-size:.8rem;color:#94a3b8;padding-top:4px;">আগেই অ্যাকাউন্ট আছে? <button type="button" class="link-btn c-teal js-open-auth" style="font-weight:600;text-decoration:underline;">লগইন করুন</button></div></form></div></div>`;
  }
  if (c.activeModal === 'share' && c.activeMessId) {
    const link = getShareUrl(c.activeMessId);
    return `<div class="modal-overlay" role="dialog"><div class="modal-card"><div class="modal-header"><strong>সদস্যদের শেয়ার লিংক ও মেস কোড</strong><button type="button" class="icon-btn js-close-modal">${ICONS.close}</button></div><div class="modal-body"><p style="font-size:.82rem;color:#94a3b8;margin:0;">এই ইউনিক লিংকটি আপনার মেসের সদস্যদের দিন—এতে ক্লিক করেই তারা শুধু এই মেসের বাজার ও হিসাব দেখতে পারবেন।</p><label class="field-label">ইউনিক শেয়ার লিংক<div style="display:flex;gap:6px;"><input class="field-input font-num" readonly value="${escapeHtml(link)}" /><button type="button" class="btn btn-teal btn-sm js-copy-share" data-val="${escapeHtml(link)}">কপি</button></div></label><label class="field-label">মেস কোড (APK-তে দেখার জন্য)<div style="display:flex;gap:6px;"><input class="field-input font-num" readonly value="${escapeHtml(c.activeMessId)}" /><button type="button" class="btn btn-white btn-sm js-copy-share" data-val="${escapeHtml(c.activeMessId)}">কপি</button></div></label></div></div></div>`;
  }
  if (c.activeModal === 'bazar') {
    const isAdmin = c.currentRole === 'admin';
    const defSplits = c.editingEntry ? c.editingEntry.splitMemberIds : c.ledger.members.filter((m) => m.active).map((m) => m.id);
    return `<div class="modal-overlay" role="dialog" aria-modal="true"><div class="modal-card">
      <div class="modal-header"><h2 class="modal-title"><span class="c-teal">${ICONS.bag}</span> ${c.editingEntry ? 'বাজার সম্পাদনা' : 'নতুন বাজার যোগ করুন'}</h2><button type="button" class="icon-btn js-close-modal">${ICONS.close}</button></div>
      <form id="bazar-form" class="modal-body">
        <div class="field-group"><label class="field-label">কে বাজার করেছেন?</label>
          <select id="bz-member" class="field-input" required>${c.ledger.members.map((m) => `<option value="${m.id}" ${c.editingEntry?.memberId === m.id ? 'selected' : ''}>${escapeHtml(m.name)}${m.active ? '' : ' (স্টপ)'}</option>`).join('')}</select>
        </div>
        <div class="field-group"><label class="field-label">কী বাজার করা হয়েছে?</label><input id="bz-items" class="field-input" required maxlength="200" value="${c.editingEntry ? escapeHtml(c.editingEntry.items) : ''}" placeholder="যেমন: চাল, ডাল, মাছ, সবজি" /></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
          <div class="field-group"><label class="field-label">টাকা (৳)</label><input id="bz-amount" class="field-input font-num" type="number" required min="1" step="any" value="${c.editingEntry ? c.editingEntry.amount : ''}" /></div>
          <div class="field-group"><label class="field-label">তারিখ</label><input id="bz-date" class="field-input font-num" type="date" required value="${c.editingEntry ? c.editingEntry.date : todayIso()}" /></div>
        </div>
        <div class="field-group"><label class="field-label">কাদের মধ্যে ভাগ হবে (${defSplits.length} জন)</label>
          ${isAdmin
            ? `<div class="check-grid">${c.ledger.members.map((m) => `<label class="check-chip"><input type="checkbox" class="bz-split-cb" value="${m.id}" ${defSplits.includes(m.id) ? 'checked' : ''} /><span>${escapeHtml(m.name)}${m.active ? '' : ' (স্টপ)'}</span></label>`).join('')}</div>`
            : `<div class="panel-subcard" style="padding:10px 12px;font-size:.8rem;">সক্রিয় (${defSplits.length} জন): ${defSplits.map((id) => escapeHtml(c.ledger.members.find((m) => m.id === id)?.name || '')).join(', ')}</div>`}
        </div>
        ${fb}
        <div style="display:flex;justify-content:flex-end;gap:10px;"><button type="button" class="btn btn-muted js-close-modal">বাতিল</button><button type="submit" class="btn btn-teal">${c.editingEntry ? 'আপডেট করুন' : 'যোগ করুন'}</button></div>
      </form>
    </div></div>`;
  }

  if (c.activeModal === 'admin' && c.currentRole === 'admin') {
    return `<div class="modal-overlay" role="dialog" aria-modal="true"><div class="modal-card wide">
      <div class="modal-header"><h2 class="modal-title"><span class="c-teal">${ICONS.settings}</span> অ্যাডমিন প্যানেল</h2><button type="button" class="icon-btn js-close-modal">${ICONS.close}</button></div>
      <div style="padding:14px 22px 0;"><div class="modal-tabs">
        <button type="button" class="modal-tab-btn ${c.adminTab === 'members' ? 'active' : ''} js-admin-tab" data-tab="members">সদস্য (${c.ledger.members.length})</button>
        <button type="button" class="modal-tab-btn ${c.adminTab === 'passwords' ? 'active' : ''} js-admin-tab" data-tab="passwords">পাসওয়ার্ড</button>
        <button type="button" class="modal-tab-btn ${c.adminTab === 'settings' ? 'active' : ''} js-admin-tab" data-tab="settings">মেস সেটিংস</button>
      </div></div>
      <div class="modal-body">${fb}
        ${c.adminTab === 'members' ? `<form id="add-member-form" style="display:flex;gap:8px;"><input id="new-member-name" class="field-input" required maxlength="60" placeholder="নতুন সদস্যের নাম..." style="flex:1;" /><button type="submit" class="btn btn-teal">${ICONS.plus} যোগ</button></form>
          <div class="card-box">${c.ledger.members.length === 0 ? `<div class="empty-box">কোনো সদস্য নেই।</div>` : c.ledger.members.map((m, i) => `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;border-bottom:1px solid rgba(148,163,184,.1);">
              ${c.adjMemberId === m.id ? `<div style="flex:1;display:flex;flex-direction:column;gap:6px;"><div style="font-size:.82rem;font-weight:600;color:#fff;">${escapeHtml(m.name)} — ছাড় / চার্জ</div><select id="adj-type" class="field-input" style="padding:6px 8px;font-size:.8rem;"><option value="discount">ছাড় দিন (চলে যাচ্ছে: এর +, রানিংদের -)</option><option value="charge">চার্জ যোগ (নতুন: এর -, রানিংদের +)</option></select><div style="display:flex;gap:6px;flex-wrap:wrap;"><input id="adj-amt" type="number" min="1" step="0.01" class="field-input font-num" style="width:110px;padding:6px 8px;" placeholder="টাকা" /><input id="adj-note" class="field-input" style="flex:1;min-width:110px;padding:6px 8px;" placeholder="কারণ (ঐচ্ছিক)" /></div><div style="display:flex;gap:6px;"><button type="button" class="btn btn-teal btn-sm js-save-adj" data-id="${m.id}">সেভ করুন</button><button type="button" class="btn btn-muted btn-sm js-cancel-adj">বাতিল</button></div></div>` : c.editingMemberId === m.id
                ? `<div style="flex:1;display:flex;flex-wrap:wrap;gap:6px;"><input id="edit-m-name" class="field-input" style="flex:1;min-width:100px;padding:6px 10px;" value="${escapeHtml(m.name)}" /><input id="edit-m-prev" type="number" step="0.01" class="field-input font-num" style="width:95px;padding:6px 10px;" value="${m.previousBalance}" /><button type="button" class="btn btn-teal btn-sm js-save-member" data-id="${m.id}">সেভ</button><button type="button" class="btn btn-muted btn-sm js-cancel-edit-member">বাতিল</button></div>`
                : `<div><div style="font-size:.9rem;font-weight:600;color:#fff;">${i + 1}. ${escapeHtml(m.name)}</div><div style="font-size:.73rem;" class="${m.active ? 'c-emerald' : 'c-rose'}">${m.active ? '● স্টার্ট' : '○ স্টপ'} ${m.previousBalance !== 0 ? `· জের ৳${formatMoney(m.previousBalance)}` : ''}</div></div>
                   <div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end;">${c.confirmDeleteMemberId === m.id
                     ? `<button type="button" class="btn btn-danger btn-sm js-confirm-del-member" data-id="${m.id}">মুছুন</button><button type="button" class="btn btn-muted btn-sm js-cancel-del-member">না</button>`
                     : `<button type="button" class="btn btn-white btn-sm js-open-adj" data-id="${m.id}">ছাড়/চার্জ</button><button type="button" class="btn btn-white btn-sm js-toggle-active" data-id="${m.id}">${m.active ? 'স্টপ' : 'স্টার্ট'}</button><button type="button" class="icon-btn js-start-edit-member" data-id="${m.id}">${ICONS.pencil}</button><button type="button" class="icon-btn del js-ask-del-member" data-id="${m.id}">${ICONS.trash}</button>`}</div>`}
            </div>`).join('')}</div>` : ''}
        ${c.adminTab === 'members' && (c.ledger.adjustments ?? []).length ? `<div class="panel-subcard" style="margin-top:8px;"><strong style="font-size:.84rem;">সমন্বয় তালিকা (ছাড় / চার্জ)</strong>${(c.ledger.adjustments ?? []).map((a) => { const mn = c.ledger.members.find((x) => x.id === a.memberId)?.name || 'সদস্য'; return `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 0;border-top:1px solid rgba(255,255,255,0.08);font-size:.8rem;"><div><span style="color:#fff;font-weight:600;">${escapeHtml(mn)}</span> · <span class="${a.type === 'discount' ? 'c-emerald' : 'c-rose'}">${a.type === 'discount' ? 'ছাড় +' : 'চার্জ -'}৳${formatMoney(a.amount)}</span><div style="font-size:.72rem;color:#94a3b8;">${a.targetMemberIds.length} জন রানিং সদস্যে${a.note ? ' · ' + escapeHtml(a.note) : ''}</div></div><button type="button" class="icon-btn del js-del-adj" data-id="${a.id}">${ICONS.trash}</button></div>`; }).join('')}</div>` : ''}
        ${c.adminTab === 'passwords' && c.authConfig ? `${c.activeMessId ? `<div class="panel-subcard" style="margin-bottom:8px;"><strong style="font-size:.85rem;">সদস্যদের দেখার ইউনিক লিংক</strong><div style="display:flex;gap:6px;margin-top:6px;"><input class="field-input font-num" readonly value="${escapeHtml(getShareUrl(c.activeMessId))}" /><button type="button" class="btn btn-teal btn-sm js-copy-share" data-val="${escapeHtml(getShareUrl(c.activeMessId))}">কপি</button></div><div style="font-size:.74rem;color:#94a3b8;margin-top:4px;">মেস কোড: <strong class="font-num c-sky">${escapeHtml(c.activeMessId)}</strong></div></div>` : ''}
          <form id="editor-auth-form" class="panel-subcard"><strong style="font-size:.88rem;">এডিটর ইউজারনেম ও পাসওয়ার্ড</strong>
            <input id="up-editor-u" class="field-input" required value="${escapeHtml(c.authConfig.editorUsername)}" />
            <div style="display:flex;gap:8px;"><input id="up-editor-p" type="password" minlength="4" class="field-input" style="flex:1;" placeholder="নতুন পাসওয়ার্ড (খালি রাখলে আগেরটা)" /><button type="submit" class="btn btn-dark">সেভ</button></div>
          </form>
          <form id="admin-auth-form" class="panel-subcard"><strong style="font-size:.88rem;">অ্যাডমিন ইউজারনেম ও পাসওয়ার্ড</strong>
            <input id="up-admin-u" class="field-input" required value="${escapeHtml(c.authConfig.adminUsername)}" />
            <div style="display:flex;gap:8px;"><input id="up-admin-p" type="password" minlength="4" class="field-input" style="flex:1;" placeholder="নতুন পাসওয়ার্ড (খালি রাখলে আগেরটা)" /><button type="submit" class="btn btn-teal">সেভ</button></div>
          </form>` : ''}
        ${c.adminTab === 'settings' ? `
          <form id="mess-settings-form" class="panel-subcard"><label class="field-label">মেসের নাম ও চলতি মাস</label>
            <input id="st-mess-name" class="field-input" required value="${escapeHtml(c.ledger.messName)}" />
            <div style="display:flex;gap:8px;"><input id="st-month-name" class="field-input" required style="flex:1;" value="${escapeHtml(c.ledger.currentMonth)}" /><button type="submit" class="btn btn-teal">আপডেট</button></div>
          </form>
          <div class="panel-subcard" style="border-color:rgba(251,113,133,.28);background:rgba(244,63,94,.1);">
            <strong style="font-size:.88rem;color:#fecdd3;">মাস ক্লোজ ও নতুন মাস শুরু</strong>
            <p class="section-sub" style="color:#fda4af;">হিস্ট্রি সেভ থাকবে এবং সবার বর্তমান পাওনা/দেনা নতুন মাসে জের হিসেবে যাবে।</p>
            <button type="button" id="btn-open-close-month" class="btn btn-danger-outline">মাস ক্লোজ প্রিভিউ</button>
          </div>` : ''}
      </div>
    </div></div>`;
  }

  if (c.activeModal === 'closeMonth' && c.currentRole === 'admin') {
    return `<div class="modal-overlay" role="dialog" aria-modal="true"><div class="modal-card">
      <div class="modal-header"><h2 class="modal-title">মাস ক্লোজ ও নতুন মাস শুরু</h2><button type="button" class="icon-btn js-close-modal">${ICONS.close}</button></div>
      <form id="close-month-form" class="modal-body">
        <div class="alert-banner alert-emerald"><strong>${escapeHtml(c.ledger.currentMonth)}</strong> হিস্ট্রিতে সেভ হয়ে জের নতুন মাসে যাবে।</div>
        <div class="card-box" style="padding:8px 14px;">${c.memberStats.map((r) => `
          <div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid rgba(148,163,184,.1);font-size:.84rem;">
            <span>${escapeHtml(r.member.name)}</span>
            <span class="font-num ${r.status === 'receive' ? 'c-emerald' : r.status === 'pay' ? 'c-rose' : 'c-slate'}">${r.status === 'receive' ? `পাবে ৳${formatMoney(r.balance)}` : r.status === 'pay' ? `দিবে ৳${formatMoney(Math.abs(r.balance))}` : '৳ 0'}</span>
          </div>`).join('')}</div>
        <div class="field-group"><label class="field-label">নতুন মাসের নাম</label><input id="cm-next-month" class="field-input" required placeholder="যেমন: ডিসেম্বর ২০২৬" /></div>
        <div style="display:flex;justify-content:flex-end;gap:10px;"><button type="button" class="btn btn-muted js-close-modal">বাতিল</button><button type="submit" class="btn btn-teal">মাস ক্লোজ করুন</button></div>
      </form>
    </div></div>`;
  }

  if (c.activeModal === 'tutorial') {
    const vid = c.tutorialConfig?.youtubeId || '';
    const vTitle = c.tutorialConfig?.title || 'অ্যাপ ব্যবহারের সম্পূর্ণ গাইডলাইন';
    return `<div class="modal-overlay" role="dialog"><div class="modal-card tutorial-modal-card"><div class="modal-header"><strong>${escapeHtml(vTitle)}</strong><button type="button" class="icon-btn js-close-modal">${ICONS.close}</button></div><div class="modal-body">${/^[A-Za-z0-9_-]{11}$/.test(vid) ? `<div class="video-frame-wrap"><iframe src="https://www.youtube.com/embed/${vid}?rel=0&playsinline=1&modestbranding=1&enablejsapi=1" title="${escapeHtml(vTitle)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div><p style="font-size:.78rem;color:#94a3b8;margin:4px 0 0;text-align:center;">অ্যাপের ভেতরেই ভিডিও দেখুন — আপনার YouTube ভিউ অটোমেটিক কাউন্ট হবে।</p>` : `<p style="color:#94a3b8;text-align:center;margin:16px 0;">এখনো কোনো গাইডলাইন ভিডিও সেট করা হয়নি।</p>`}</div></div></div>`;
  }

  if (c.activeModal === 'superAdmin') {
    const errHtml = c.superAdminError ? `<div class="alert-banner alert-rose">${escapeHtml(c.superAdminError)}</div>` : '';
    const vid = c.tutorialConfig?.youtubeId || '';
    if (!c.superAdminUser) {
      return `<div class="modal-overlay" role="dialog"><div class="modal-card"><div class="modal-header"><strong>সুপার অ্যাডমিন লগইন</strong><button type="button" class="icon-btn js-close-modal">${ICONS.close}</button></div><form id="super-admin-login-form" class="modal-body">${errHtml}<p style="font-size:.8rem;color:#94a3b8;margin:0;">শুধুমাত্র অ্যাপের মূল মালিক (Super Admin) টিউটোরিয়াল ভিডিও পরিবর্তন করতে পারবেন।</p><label class="field-label">সুপার অ্যাডমিন জিমেইল<input id="sa-email" type="email" class="field-input" required autocomplete="email" placeholder="example@gmail.com" /></label><label class="field-label">পাসওয়ার্ড<input id="sa-pass" type="password" class="field-input" required autocomplete="current-password" placeholder="গোপন পাসওয়ার্ড" /></label><button type="submit" class="btn btn-teal" style="width:100%;" ${c.superAdminBusy ? 'disabled' : ''}>${c.superAdminBusy ? 'যাচাই হচ্ছে...' : 'সুরক্ষিত লগইন করুন'}</button></form></div></div>`;
    }
    return `<div class="modal-overlay" role="dialog"><div class="modal-card"><div class="modal-header"><strong>সুপার অ্যাডমিন — ভিডিও সেটআপ</strong><button type="button" class="icon-btn js-close-modal">${ICONS.close}</button></div><form id="super-admin-tutorial-form" class="modal-body">${errHtml}<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;border-radius:10px;background:rgba(20,184,166,0.1);border:1px solid rgba(20,184,166,0.28);font-size:.78rem;"><span class="c-teal">${escapeHtml(c.superAdminUser.email || 'Super Admin')}</span><button type="button" id="btn-sa-logout" class="link-btn c-rose" style="font-weight:700;">লগআউট</button></div>${vid ? `<div style="border-radius:10px;overflow:hidden;border:1px solid rgba(148,163,184,.2);"><img src="https://i.ytimg.com/vi/${vid}/hqdefault.jpg" alt="Current video" style="width:100%;aspect-ratio:16/9;object-fit:cover;display:block;" /></div>` : ''}<label class="field-label">YouTube ভিডিও লিংক বা iframe কোড<textarea id="sa-yt-url" rows="2" class="field-input" required placeholder="https://youtu.be/... অথবা <iframe ...>">${vid ? `https://youtu.be/${vid}` : ''}</textarea></label><label class="field-label">ভিডিও শিরোনাম (ঐচ্ছিক)<input id="sa-yt-title" class="field-input" value="${escapeHtml(c.tutorialConfig?.title || '')}" placeholder="যেমন: অ্যাপ ব্যবহারের সম্পূর্ণ নিয়ম" /></label><div style="display:flex;gap:8px;flex-wrap:wrap;"><button type="submit" class="btn btn-teal" style="flex:1;" ${c.superAdminBusy ? 'disabled' : ''}>${c.superAdminBusy ? 'সেভ হচ্ছে...' : 'ভিডিও সেভ ও পাবলিশ'}</button>${vid ? `<button type="button" id="btn-remove-tutorial" class="btn btn-muted">ভিডিও সরান</button>` : ''}</div></form></div></div>`;
  }

  return '';
}
