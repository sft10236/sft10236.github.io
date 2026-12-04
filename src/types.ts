export type Role = 'admin' | 'editor';
export type AdminTab = 'members' | 'passwords' | 'settings';
export type ModalKind = 'auth' | 'register' | 'share' | 'bazar' | 'admin' | 'closeMonth' | 'tutorial' | 'superAdmin' | null;

export interface Member {
  id: string;
  name: string;
  active: boolean;
  previousBalance: number;
  createdAt: number;
}

export interface BazarEntry {
  id: string;
  date: string;
  items: string;
  amount: number;
  memberId: string;
  splitMemberIds: string[];
  addedByRole: Role;
  addedByName: string;
  createdAt: number;
}

export interface ClosedMemberSummary {
  memberId: string;
  name: string;
  previousBalance: number;
  deposited: number;
  share: number;
  endingBalance: number;
}

export interface MonthHistory {
  id: string;
  monthName: string;
  closedAt: number;
  totalBazar: number;
  entryCount: number;
  memberSummaries: ClosedMemberSummary[];
  entries: BazarEntry[];
}

export interface Adjustment {
  id: string;
  memberId: string;
  type: 'discount' | 'charge';
  amount: number;
  note: string;
  targetMemberIds: string[];
  createdAt: number;
}

export interface LedgerData {
  messName: string;
  currentMonth: string;
  members: Member[];
  entries: BazarEntry[];
  history: MonthHistory[];
  adjustments?: Adjustment[];
}

export interface AuthConfig {
  adminUsername: string;
  adminPassHash: string;
  editorUsername: string;
  editorPassHash: string;
}

export interface MemberStat {
  member: Member;
  totalSpent: number;
  entryCount: number;
  share: number;
  balance: number;
  status: 'receive' | 'pay' | 'settled';
  adjDelta?: number;
}

export interface TutorialConfig {
  youtubeId: string;
  title: string;
  updatedAt: number;
}
