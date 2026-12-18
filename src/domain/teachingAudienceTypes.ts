export const TEACHING_AUDIENCES_KEY = "bi-university-teaching-audiences-v1";
export type TeachingAudienceKind = "subgroup" | "stream";
export interface AudienceMember { accountId: string; accountRevision: number; groupId: string }
export interface TeachingAudience {
  id: string;
  revision: number;
  kind: TeachingAudienceKind;
  name: string;
  groupIds: string[];
  members: AudienceMember[];
  startsOn: string;
  endsOn: string;
  status: "active" | "archived";
}
export interface TeachingAudienceEvent {
  id: string; actorId: string; actorRevision: number; occurredAt: string;
  action: "create" | "update" | "archive"; reason: string;
  before: TeachingAudience | null; after: TeachingAudience;
}
export interface TeachingAudiencesDocument { version: 1; revision: number; audiences: TeachingAudience[]; history: TeachingAudienceEvent[] }
export interface AudienceContext { actorId: string; actorRevision: number; accountsRevision: number; groupsRevision: number; expectedRevision: number }
export interface AudienceDraft { kind: TeachingAudienceKind; name: string; groupIds: string[]; memberIds: string[]; startsOn: string; endsOn: string; reason: string }
export type AudienceCommand = AudienceContext & (
  { type: "save"; audienceId?: string; audienceRevision?: number; draft: AudienceDraft }
  | { type: "archive"; audienceId: string; audienceRevision: number; reason: string }
);
