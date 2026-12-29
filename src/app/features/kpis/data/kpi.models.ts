import { UserReference } from '../../admin/admin.models';

/** Feature 08 API shapes (lawms_api Application/DTOs/Kpis). */

export interface KpiPerson { user: UserReference; jobTitleEn: string | null; jobTitleAr: string | null; available: boolean; awayUntil: string | null; inactive: boolean; }
export interface KpiPeriod { from: string; to: string; preset: string; }
/** `value` null ⇒ N/A; `fewRecords` when the base is under the minimum (Q19). */
export interface KpiRate { value: number | null; base: number; fewRecords: boolean; }
export interface KpiMedian { median: number | null; average: number | null; base: number; }
export type LoadLevel = 'light' | 'moderate' | 'high';

// ── workload ──
export interface OpenTaskCounts { total: number; simple: number; moderate: number; complex: number; todo: number; inProgress: number; inReview: number; }
export interface WorkloadRow {
  person: KpiPerson; openTasks: OpenTaskCounts; onHold: number; scheduled: number; overdue: number; dueSoon: number; ownedItems: number;
  pendingReviews: number; pendingRoutings: number; remainingHours: number; withoutEstimate: number; loadPoints: number; capacity: number;
  loadPercent: number; loadLevel: LoadLevel;
}
export interface WorkloadTeam { asOf: string; capacityPoints: number; rows: WorkloadRow[]; }
export interface WorkloadTask {
  id: string; reference: string; title: string; status: string; priority: string; complexity: string; dueDate: string | null; overdue: boolean;
  workItemReference: string | null; estimatedHours: number | null; actualHours: number | null; version: number;
}
export interface WorkloadItem { id: string; reference: string; title: string; status: string; priority: string; dueDate: string | null; }
export interface WorkloadReview { kind: string; reference: string; titleEn: string; titleAr: string; link: string; openedAtUtc: string; }
export interface PersonWorkload {
  summary: WorkloadRow; openTasks: WorkloadTask[]; onHold: WorkloadTask[]; ownedItems: WorkloadItem[]; reviews: WorkloadReview[]; canRedistribute: boolean;
}
export interface RedistributeChange { taskId: string; assigneeId: string | null; version: number; confirmAddToWorkItem?: boolean; }
export interface RedistributeRefusal { taskId: string; reason: string; }
export interface RedistributeResult { reassigned: number; refused: RedistributeRefusal[]; }

// ── performance ──
export interface PerformanceKpis {
  assigned: number; completed: number; completionRate: KpiRate; onTimeRate: KpiRate; extended: number; withoutDeadline: number; excused: number;
  overdueNow: number; completionDays: KpiMedian; reviewTurnaroundHours: KpiMedian; pendingReviewsNow: number; oldestPendingReviewHours: number | null;
  firstPassRate: KpiRate; avgRework: number | null; routingResponseHours: KpiMedian; routingOnTimeRate: KpiRate; itemsClosed: number;
  itemsOnTimeRate: KpiRate; effortAccuracy: KpiRate; hoursLogged: number; quality: KpiMedian; selfGap: number | null;
}
export interface PerformanceRow { person: KpiPerson; kpis: PerformanceKpis; }
export interface PerformanceTeam { period: KpiPeriod; rows: PerformanceRow[]; teamMedians: Record<string, number>; }
export interface PersonPerformance { period: KpiPeriod; person: KpiPerson; kpis: PerformanceKpis; isSelf: boolean; teamMedians: Record<string, number>; }
export interface TrendPoint {
  month: string; assigned: number; completed: number; onTimeRate: number | null; completionDaysMedian: number | null; reviewHoursMedian: number | null; quality: number | null;
}
export interface PerformanceTrend { months: TrendPoint[]; }
export interface PerformanceRecord {
  kind: string; reference: string | null; title: string | null; link: string | null; occurredOn: string; outcome: string | null; onTime: boolean | null;
  dueDate: string | null; value: number | null;
}
export interface KpiDefinition {
  code: string; group: string; nameEn: string; nameAr: string; definitionEn: string; definitionAr: string; direction: 'higher' | 'lower' | 'neutral';
  unit: 'count' | 'percent' | 'days' | 'hours' | 'score'; available: boolean; target: number | null; warnMargin: number | null;
}
export interface KpiOption { value: string; labelEn: string; labelAr: string; }
export interface KpiDefinitions {
  kpis: KpiDefinition[]; periods: KpiOption[]; defaultPeriod: string; minRecords: number; goodRatePercent: number; warnRatePercent: number;
  capacityPoints: number; lightBelowPercent: number; highAbovePercent: number; dueSoonDays: number; loadLevels: KpiOption[];
  evaluationCriteria: KpiOption[]; delayReasons: KpiOption[]; canViewTeam: boolean; canViewWorkload: boolean; canViewDashboard: boolean; canEvaluate: boolean;
}

// ── dashboard ──
export interface DashboardTile { code: string; value: number | null; tone: string; link: string | null; }
export interface DashboardTrendPoint { month: string; assigned: number; completed: number; }
export interface DashboardCategory { categoryId: string | null; labelEn: string; labelAr: string; active: number; }
export interface DashboardOverdue {
  taskId: string; reference: string; title: string; assignee: UserReference | null; dueDate: string; daysLate: number; escalationLevel: number; delayReason: string | null;
}
export interface Dashboard {
  period: KpiPeriod; tiles: DashboardTile[]; trend: DashboardTrendPoint[]; byCategory: DashboardCategory[]; overdue: DashboardOverdue[]; overdueTotal: number;
}

// ── settings ──
export interface KpiSettings {
  capacityPoints: number; weightSimple: number; weightModerate: number; weightComplex: number; lightBelowPercent: number; highAbovePercent: number;
  dueSoonDays: number; minRecords: number; goodRatePercent: number; warnRatePercent: number; defaultPeriod: string; evaluationEditDays: number;
  overdueAlertCount: number; digestEnabled: boolean; backfilledAtUtc: string | null; updatedAtUtc: string | null;
}
export type KpiSettingsRequest = Omit<KpiSettings, 'backfilledAtUtc'>;
export interface KpiHistoryCount { facts: number; people: number; }
export type KpiHistoryChoice = 'keep' | 'remove';

// ── added features ──
export interface CapacityRequest { capacityPoints: number; reason: string; validUntil: string | null; }
export interface PersonCapacity { userId: string; capacityPoints: number; reason: string; validUntil: string | null; sharedCapacity: number; }
export interface KpiTarget { kpiCode: string; target: number; direction: string; warnMargin: number; updatedAtUtc: string; }
export interface KpiTargetInput { kpiCode: string; target: number | null; warnMargin: number; }
export interface ForecastCell { weekStart: string; points: number; capacity: number; level: LoadLevel; }
export interface ForecastRow { person: KpiPerson; weeks: ForecastCell[]; undatedPoints: number; overduePoints: number; }
export interface WorkloadForecast { weekStarts: string[]; rows: ForecastRow[]; }
export interface AssignCandidate { person: KpiPerson; loadPercent: number; loadLevel: LoadLevel; onItem: boolean; }
export interface CategoryKpiRow {
  kind: string; id: string | null; labelEn: string; labelAr: string; completed: number; onTimeRate: KpiRate; completionDaysMedian: number | null;
  reviewHoursMedian: number | null; openNow: number;
}
export interface CategoryKpis { period: KpiPeriod; categories: CategoryKpiRow[]; taskTypes: CategoryKpiRow[]; }
export interface RoutingReportRow {
  person: KpiPerson; answered: number; returned: number; acknowledgeHours: KpiMedian; responseHours: KpiMedian; onTimeRate: KpiRate;
  returnedRate: KpiRate; openNow: number; overdueNow: number; byPurpose: Record<string, number>;
}
export interface RoutingReport { period: KpiPeriod; rows: RoutingReportRow[]; }
/** Letter steps of one person, or of the team (`person` null): totals and working hours, never a letter's name (feature 10). */
export interface LetterReportRow {
  person: KpiPerson | null; started: number; startHours: KpiMedian; answered: number; answerHours: KpiMedian; onTimeRate: KpiRate;
  decisions: number; decisionHours: KpiMedian; approved: number; returns: number; sent: number; sendHours: KpiMedian; deadlineChanges: number; reopened: number; overdueNow: number;
}
export interface LetterReport { period: KpiPeriod; team: LetterReportRow; rows: LetterReportRow[]; }
export interface OverviewTeam { overloaded: number; overdueTotal: number; reviewsWaiting: number; }
export interface OverviewKpis { load: WorkloadRow; dueSoon: number; dueSoonDays: number; onTimeRate: KpiRate; onTimeTarget: number | null; reviewsWaiting: number; team: OverviewTeam | null;
  /** Feature 09: the viewer's draft and in-approval reports (null without reports.read). */
  myReportsInPreparation?: number | null; }

// ── per task ──
export interface DelayExcuse {
  reasonKind: string; reason: string; requestedBy: UserReference | null; requestedAtUtc: string; decision: string | null; decidedBy: UserReference | null;
  decidedAtUtc: string | null; note: string | null; canDecide: boolean;
}
export interface DelayExcuseState { late: boolean; canRequest: boolean; excuse: DelayExcuse | null; }
export interface TimeEntryRequest { workDate: string; minutes: number; note: string | null; }
export interface TimeEntry {
  id: string; user: UserReference | null; workDate: string; minutes: number | null; startedAtUtc: string | null; note: string | null; source: string; canEdit: boolean;
}
export interface TimeEntryList { entries: TimeEntry[]; totalMinutes: number; estimatedHours: number | null; canLog: boolean; }
export interface RunningTimer { entryId: string; taskId: string; reference: string; startedAtUtc: string; }
export interface EvaluationScores { accuracy: number; completeness: number; timeliness: number; professionalism: number; responsiveness: number; }
export interface EvaluationRequest extends EvaluationScores { note: string | null; }
export interface EvaluationScoresDto extends EvaluationScores { average: number; note: string | null; atUtc: string; }
export interface TaskEvaluation {
  evaluator: UserReference | null; evaluation: EvaluationScoresDto | null; self: EvaluationScoresDto | null; hasEvaluation: boolean; hasSelf: boolean;
  canEvaluate: boolean; canEdit: boolean; canRemove: boolean; canAssessSelf: boolean; selfAssessUntil: string | null;
}
export const CRITERIA = ['accuracy', 'completeness', 'timeliness', 'professionalism', 'responsiveness'] as const;
export type Criterion = (typeof CRITERIA)[number];

/** Period filter shared by the dashboard and performance pages (kept in the URL). */
export interface PeriodQuery { preset: string; from?: string | null; to?: string | null; }
