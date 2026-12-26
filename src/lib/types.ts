export type Status = 'lobby' | 'forming' | 'talk' | 'between' | 'break' | 'ended';
export type Mode = 'thematic' | 'random' | 'complementary' | 'mixed';
export type PState = 'active' | 'break' | 'left';

export interface Profile { first_name: string; last_name: string; company: string; interests: string[]; wants: string }
export interface Person extends Profile { id: string }

export interface SessionInfo {
  id: string; code: string; name: string; date: string; description: string; primary: string; accent: string;
  planned_rounds: number; max: number; controller: string; consent: string; policy_url: string; logo_rev: string | null;
  status: Status; registration_open: boolean; ends_at: string | null; paused_left: number | null;
  message: string | null; message_at: string | null; round_no: number; count: number;
}

export interface MyGroup { id: string; no: number; animal: number; size: number; ready_count: number; ready: boolean; question: string | null; members: Person[] }
export interface SyncState {
  now: string; session: SessionInfo;
  me: Person & { state: PState; rated: boolean; subscribed: boolean };
  group: MyGroup | null;
  summary: { rounds: number; people: Person[] } | null;
}
export interface ScreenState { now: string; session: SessionInfo; groups: { no: number; animal: number; size: number; ready: number }[] }

export interface Config {
  name: string; date: string; description: string; planned_rounds: number; round_minutes: number;
  group_pref: number; group_min: number; group_max: number; mode: Mode; max_participants: number; primary: string; accent: string;
  controller: string; consent: string; policy_url: string;
}
export interface AdminPerson extends Person { state: PState; demo: boolean; manual: boolean; online: boolean; joined_at: string }
export interface Round {
  id: string; no: number; status: 'forming' | 'talk' | 'done'; question: string | null; started_at: string | null; ended_at: string | null;
  groups: { id: string; no: number; animal: number; members: { id: string; ready: boolean }[] }[];
}
export interface DraftGroup { animal: number; members: { id: string; locked?: boolean }[] }
export interface AdminState {
  now: string; session: SessionInfo; config: Config; draft: DraftGroup[] | null; participants: AdminPerson[]; rounds: Round[];
  feedback: { rating: number; comment: string }[]; subscriptions: number;
}
export interface SessionRow { id: string; code: string; config: Config; status: Status; created_at: string; ended_at: string | null; count: number; rounds: number }
