import { initializeApp } from 'firebase/app';
import { get, getDatabase, onValue, ref, remove, set } from 'firebase/database';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import type { BazarEntry, ClosedMemberSummary, LedgerData, Member, MemberStat, MonthHistory, Role, AuthConfig, TutorialConfig } from './types.ts';

const firebaseConfig = {
  apiKey: 'AIzaSyB9I6hpSjl1Yr89TntJnN_DJMSiybMFuRw',
  authDomain: 'match-calculation-dd369.firebaseapp.com',
  projectId: 'match-calculation-dd369',
  storageBucket: 'match-calculation-dd369.firebasestorage.app',
  messagingSenderId: '213400837527',
  appId: '1:213400837527:web:0ac911d8adbf8d0ed8b8d2',
  measurementId: 'G-59G93E98HV',
  databaseURL: 'https://match-calculation-dd369-default-rtdb.firebaseio.com',
};

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);
export const ledgerRef = ref(db, 'mess_hisab/ledger');
export const authRef = ref(db, 'mess_hisab/auth');

export function escapeHtml(raw: string): string {
  return raw.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

export function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatMoney(amount: number): string {
  const r = Math.round(amount * 100) / 100;
  return r.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(r) ? 0 : 2, maximumFractionDigits: 2 });
}

export function formatDateBn(dateStr: string): string {
  const p = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(p.getTime())) return dateStr;
  try {
    return new Intl.DateTimeFormat('bn-BD', { day: 'numeric', month: 'short', year: 'numeric' }).format(p);
  } catch { return dateStr; }
}

function safeNum(v: unknown, fb = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fb;
}

function safeTime(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) return n;
    const p = Date.parse(v);
    if (Number.isFinite(p)) return p;
  }
  return Date.now();
}

function normList<T>(raw: unknown): T[] {
  if (Array.isArray(raw)) return raw.filter((x): x is T => x !== null && x !== undefined);
  if (raw && typeof raw === 'object') return Object.values(raw).filter((x): x is T => x !== null && x !== undefined);
  return [];
}

function normEntry(e: Record<string, unknown>): BazarEntry {
  return {
    id: String(e.id || uid('b')),
    date: String(e.date || todayIso()),
    items: String(e.items ?? e.description ?? ''),
    amount: safeNum(e.amount, 0),
    memberId: String(e.memberId ?? e.payerId ?? ''),
    splitMemberIds: normList<string>(e.splitMemberIds).map(String),
    addedByRole: (e.addedByRole === 'editor' ? 'editor' : 'admin') as Role,
    addedByName: String(e.addedByName || 'Admin'),
    createdAt: safeTime(e.createdAt),
  };
}

export function normalizeLedger(raw: unknown): LedgerData {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const members = normList<Member>(obj.members).map((m) => ({
    id: String(m.id || uid('m')),
    name: String(m.name || 'নামহীন'),
    active: m.active !== false,
    previousBalance: safeNum(m.previousBalance, 0),
    createdAt: safeTime(m.createdAt),
  }));
  const entries = normList<Record<string, unknown>>(obj.entries).map(normEntry).sort((a, b) => a.createdAt - b.createdAt);
  const adjustments = normList<Record<string, unknown>>(obj.adjustments).map((a) => ({
    id: String(a.id || uid('adj')),
    memberId: String(a.memberId || ''),
    type: (a.type === 'charge' ? 'charge' : 'discount') as 'discount' | 'charge',
    amount: safeNum(a.amount, 0),
    note: String(a.note || ''),
    targetMemberIds: normList<string>(a.targetMemberIds).map(String),
    createdAt: safeTime(a.createdAt),
  })).filter((a) => a.memberId && a.amount > 0);
  const mMap = new Map(members.map((m) => [m.id, m.name]));
  const history = normList<MonthHistory>(obj.history).map((h) => {
    const hEntries = normList<Record<string, unknown>>(h.entries).map(normEntry);
    const rawSum = normList<ClosedMemberSummary>(h.memberSummaries);
    const allZeroDep = hEntries.length > 0 && rawSum.every((x) => safeNum(x.deposited, 0) === 0);
    return {
      id: String(h.id || uid('h')),
      monthName: String(h.monthName || 'পূর্বের মাস'),
      closedAt: safeTime(h.closedAt),
      totalBazar: safeNum(h.totalBazar, 0) || hEntries.reduce((s, e) => s + e.amount, 0),
      entryCount: safeNum(h.entryCount, 0) || hEntries.length,
      memberSummaries: rawSum.map((ms) => {
        const memberId = String(ms.memberId || '');
        const previousBalance = safeNum(ms.previousBalance, 0);
        const share = safeNum(ms.share, 0);
        const deposited = allZeroDep ? hEntries.filter((e) => e.memberId === memberId).reduce((s, e) => s + e.amount, 0) : safeNum(ms.deposited, 0);
        const endingBalance = allZeroDep ? previousBalance + deposited - share : safeNum(ms.endingBalance, 0);
        return { memberId, name: String(ms.name || mMap.get(memberId) || 'সদস্য'), previousBalance, deposited, share, endingBalance };
      }),
      entries: hEntries,
    };
  }).sort((a, b) => b.closedAt - a.closedAt);
  return {
    messName: typeof obj.messName === 'string' && obj.messName.trim() ? obj.messName : 'SFT মেস হিসাব',
    currentMonth: typeof obj.currentMonth === 'string' && obj.currentMonth.trim() ? obj.currentMonth : 'চলতি মাস',
    members, entries, adjustments, history,
  };
}

export function calculateAll(ledger: LedgerData) {
  const memberMap = new Map<string, string>();
  const spent = new Map<string, number>(), share = new Map<string, number>(), cnt = new Map<string, number>();
  for (const m of ledger.members) { memberMap.set(m.id, m.name); spent.set(m.id, 0); share.set(m.id, 0); cnt.set(m.id, 0); }
  let grandTotal = 0;
  for (const e of ledger.entries) {
    grandTotal += e.amount;
    spent.set(e.memberId, (spent.get(e.memberId) ?? 0) + e.amount);
    cnt.set(e.memberId, (cnt.get(e.memberId) ?? 0) + 1);
    const valid = e.splitMemberIds.filter((id) => memberMap.has(id));
    const splits = valid.length ? valid : ledger.members.map((m) => m.id);
    const per = splits.length ? e.amount / splits.length : 0;
    for (const id of splits) share.set(id, (share.get(id) ?? 0) + per);
  }
  const adjNet = new Map<string, number>();
  for (const a of ledger.adjustments ?? []) {
    if (!memberMap.has(a.memberId) || a.amount <= 0) continue;
    const targets = (a.targetMemberIds ?? []).filter((id) => id !== a.memberId && memberMap.has(id));
    if (!targets.length) continue;
    const per = a.amount / targets.length;
    if (a.type === 'discount') {
      share.set(a.memberId, (share.get(a.memberId) ?? 0) - a.amount);
      adjNet.set(a.memberId, (adjNet.get(a.memberId) ?? 0) + a.amount);
      for (const tid of targets) { share.set(tid, (share.get(tid) ?? 0) + per); adjNet.set(tid, (adjNet.get(tid) ?? 0) - per); }
    } else {
      share.set(a.memberId, (share.get(a.memberId) ?? 0) + a.amount);
      adjNet.set(a.memberId, (adjNet.get(a.memberId) ?? 0) - a.amount);
      for (const tid of targets) { share.set(tid, (share.get(tid) ?? 0) - per); adjNet.set(tid, (adjNet.get(tid) ?? 0) + per); }
    }
  }
  let receiveCount = 0, payCount = 0, totalReceive = 0, totalPay = 0;
  const memberStats: MemberStat[] = ledger.members.map((member) => {
    const totalSpent = spent.get(member.id) ?? 0;
    const sh = share.get(member.id) ?? 0;
    const entryCount = cnt.get(member.id) ?? 0;
    const balance = member.previousBalance + totalSpent - sh;
    let status: MemberStat['status'] = 'settled';
    if (balance > 0.5) { status = 'receive'; receiveCount++; totalReceive += balance; }
    else if (balance < -0.5) { status = 'pay'; payCount++; totalPay += Math.abs(balance); }
    return { member, totalSpent, entryCount, share: sh, balance, status, adjDelta: adjNet.get(member.id) ?? 0 };
  });
  return {
    grandTotal, activeCount: ledger.members.filter((m) => m.active).length,
    memberStats, receiveCount, payCount, totalReceive, totalPay, memberMap,
  };
}

export function refsForMess(messId: string) {
  if (messId === 'sft') return { ledgerRef: ref(db, 'mess_hisab/ledger'), authRef: ref(db, 'mess_hisab/auth') };
  return { ledgerRef: ref(db, 'mess_accounts/' + messId + '/ledger'), authRef: ref(db, 'mess_accounts/' + messId + '/auth') };
}
export function cleanUserKey(u: string): string {
  return encodeURIComponent(u.trim().toLowerCase()).replace(/\./g, '%2E');
}
export function extractMessId(raw: string): string {
  let s = raw.trim();
  if (!s) return '';
  const m = s.match(/[?&#]mess=([^&#]+)/i);
  if (m) s = decodeURIComponent(m[1]);
  return s.replace(/[.#$\[\]/\s]/g, '');
}
export function getShareUrl(messId: string): string {
  return window.location.origin + window.location.pathname + '?mess=' + encodeURIComponent(messId);
}
export function defaultMessLedger(messName: string): LedgerData {
  const mn = ['জানুয়ারি','ফেব্রুয়ারি','মার্চ','এপ্রিল','মে','জুন','জুলাই','আগস্ট','সেপ্টেম্বর','অক্টোবর','নভেম্বর','ডিসেম্বর'];
  const d = new Date();
  return { messName: messName.trim() || 'মেস হিসাব', currentMonth: mn[d.getMonth()] + ' ' + d.getFullYear(), members: [], entries: [], adjustments: [], history: [] };
}
export async function checkMessExists(messId: string): Promise<boolean> {
  if (!messId) return false;
  const r = refsForMess(messId);
  const [a, l] = await Promise.all([get(r.authRef), get(r.ledgerRef)]);
  return a.exists() || l.exists();
}
export async function isUsernameTaken(username: string, currentMessId?: string): Promise<boolean> {
  const k = cleanUserKey(username);
  if (!k) return true;
  const idx = await get(ref(db, 'mess_usernames/' + k));
  if (idx.exists()) {
    const v = idx.val() as { messId?: string };
    if (v?.messId && v.messId !== currentMessId) return true;
  }
  if (currentMessId !== 'sft') {
    const leg = await get(ref(db, 'mess_hisab/auth'));
    if (leg.exists()) {
      const a = leg.val() as AuthConfig;
      const ul = username.trim().toLowerCase();
      if (a.adminUsername?.trim().toLowerCase() === ul || a.editorUsername?.trim().toLowerCase() === ul) return true;
    }
  }
  return false;
}
export async function setUsernameIndex(oldU: string, newU: string, messId: string, role: Role): Promise<void> {
  const ok = oldU ? cleanUserKey(oldU) : '';
  const nk = newU ? cleanUserKey(newU) : '';
  if (ok && ok !== nk) await remove(ref(db, 'mess_usernames/' + ok));
  if (nk) await set(ref(db, 'mess_usernames/' + nk), { messId, role });
}
export async function resolveMessLogin(
  username: string,
  password: string,
  verifyFn: (p: string, h: string) => Promise<boolean>
): Promise<{ messId: string; role: Role; authConfig: AuthConfig } | null> {
  const u = username.trim();
  if (!u || !password) return null;
  const idx = await get(ref(db, 'mess_usernames/' + cleanUserKey(u)));
  if (idx.exists()) {
    const { messId } = idx.val() as { messId: string };
    const snap = await get(refsForMess(messId).authRef);
    if (snap.exists()) {
      const a = snap.val() as AuthConfig;
      if (u === a.adminUsername && (await verifyFn(password, a.adminPassHash))) return { messId, role: 'admin', authConfig: a };
      if (a.editorUsername && a.editorPassHash && u === a.editorUsername && (await verifyFn(password, a.editorPassHash))) return { messId, role: 'editor', authConfig: a };
    }
  }
  const leg = await get(ref(db, 'mess_hisab/auth'));
  if (leg.exists()) {
    const a = leg.val() as AuthConfig;
    if (u === a.adminUsername && (await verifyFn(password, a.adminPassHash))) {
      await setUsernameIndex('', a.adminUsername, 'sft', 'admin');
      if (a.editorUsername) await setUsernameIndex('', a.editorUsername, 'sft', 'editor');
      return { messId: 'sft', role: 'admin', authConfig: a };
    }
    if (a.editorUsername && a.editorPassHash && u === a.editorUsername && (await verifyFn(password, a.editorPassHash))) {
      await setUsernameIndex('', a.adminUsername, 'sft', 'admin');
      await setUsernameIndex('', a.editorUsername, 'sft', 'editor');
      return { messId: 'sft', role: 'editor', authConfig: a };
    }
  }
  return null;
}

export const auth = getAuth(app);
export const tutorialRef = ref(db, 'app_config/tutorial');

export function extractYouTubeId(raw: string): string {
  const s = (raw || '').trim();
  if (!s) return '';
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const patterns = [
    /(?:youtube\.com\/watch\?(?:.*&)?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([A-Za-z0-9_-]{11})/,
    /src=["']https?:\/\/(?:www\.)?(?:youtube\.com|youtube-nocookie\.com)\/embed\/([A-Za-z0-9_-]{11})/
  ];
  for (const re of patterns) {
    const m = s.match(re);
    if (m && /^[A-Za-z0-9_-]{11}$/.test(m[1])) return m[1];
  }
  return '';
}

export function subscribeTutorialConfig(cb: (cfg: TutorialConfig | null) => void): () => void {
  return onValue(tutorialRef, (snap) => {
    const v = snap.val();
    if (v && typeof v.youtubeId === 'string' && /^[A-Za-z0-9_-]{11}$/.test(v.youtubeId)) {
      cb({
        youtubeId: v.youtubeId,
        title: typeof v.title === 'string' ? v.title.trim() : '',
        updatedAt: typeof v.updatedAt === 'number' ? v.updatedAt : Date.now(),
      });
    } else {
      cb(null);
    }
  }, () => cb(null));
}

export async function saveTutorialConfig(cfg: TutorialConfig | null): Promise<void> {
  if (!cfg) { await remove(tutorialRef); return; }
  await set(tutorialRef, cfg);
}

export function watchSuperAdmin(cb: (u: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

export async function loginSuperAdmin(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function logoutSuperAdmin(): Promise<void> {
  await signOut(auth);
}
