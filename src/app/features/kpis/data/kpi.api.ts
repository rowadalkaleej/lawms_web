import { HttpClient, HttpParams, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, shareReplay } from 'rxjs';
import { API_BASE_URL } from '../../../core/http/api-base-url';
import { PagedResult } from '../../work-items/data/work-item.models';
import {
  AssignCandidate, CapacityRequest, CategoryKpis, Dashboard, DelayExcuseState, EvaluationRequest, KpiDefinitions, KpiHistoryCount, KpiSettings,
  KpiSettingsRequest, KpiTarget, KpiTargetInput, OverviewKpis, PerformanceRecord, PerformanceTeam, PerformanceTrend, PeriodQuery, PersonCapacity,
  PersonPerformance, PersonWorkload, RedistributeChange, RedistributeResult, RoutingReport, LetterReport, RunningTimer, TaskEvaluation, TimeEntry, TimeEntryList,
  TimeEntryRequest, WorkloadForecast, WorkloadRow, WorkloadTeam,
} from './kpi.models';

/** A downloaded file: the bytes and the name the API gave it. */
export interface DownloadedFile { blob: Blob; fileName: string; }

export function periodParams(q: PeriodQuery, p = new HttpParams()): HttpParams {
  if (q.preset === 'custom' && q.from && q.to) return p.set('from', q.from).set('to', q.to);
  return p.set('preset', q.preset);
}

/** Typed client for /api/workload, /api/performance, /api/dashboard, /api/kpi-* and the per-task KPI calls (feature 08, 05-api). */
@Injectable({ providedIn: 'root' })
export class KpiApi {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);
  private definitions$: Observable<KpiDefinitions> | null = null;

  /** Cached for the session; settings and targets saves drop it. */
  definitions(): Observable<KpiDefinitions> {
    this.definitions$ ??= this.http.get<KpiDefinitions>(`${this.base}/performance/definitions`).pipe(shareReplay({ bufferSize: 1, refCount: false }));
    return this.definitions$;
  }
  dropDefinitions(): void { this.definitions$ = null; }

  // ── workload ──
  workload(): Observable<WorkloadTeam> { return this.http.get<WorkloadTeam>(`${this.base}/workload`); }
  myWorkload(): Observable<WorkloadRow> { return this.http.get<WorkloadRow>(`${this.base}/workload/me`); }
  person(userId: string): Observable<PersonWorkload> { return this.http.get<PersonWorkload>(`${this.base}/workload/${userId}`); }
  redistribute(changes: RedistributeChange[]): Observable<RedistributeResult> {
    return this.http.post<RedistributeResult>(`${this.base}/workload/redistribute`, { changes });
  }
  forecast(weeks = 4): Observable<WorkloadForecast> { return this.http.get<WorkloadForecast>(`${this.base}/workload/forecast`, { params: { weeks } }); }
  candidates(q: { taskId?: string; workItemId?: string }): Observable<AssignCandidate[]> {
    let p = new HttpParams();
    if (q.taskId) p = p.set('taskId', q.taskId);
    if (q.workItemId) p = p.set('workItemId', q.workItemId);
    return this.http.get<AssignCandidate[]>(`${this.base}/workload/candidates`, { params: p });
  }
  capacity(userId: string): Observable<PersonCapacity | null> {
    return this.http.get<PersonCapacity>(`${this.base}/workload/${userId}/capacity`, { observe: 'response' }).pipe(map((r) => (r.status === 204 ? null : r.body)));
  }
  setCapacity(userId: string, body: CapacityRequest): Observable<PersonCapacity> { return this.http.put<PersonCapacity>(`${this.base}/workload/${userId}/capacity`, body); }
  clearCapacity(userId: string): Observable<void> { return this.http.delete<void>(`${this.base}/workload/${userId}/capacity`); }

  // ── performance ──
  me(q: PeriodQuery): Observable<PersonPerformance> { return this.http.get<PersonPerformance>(`${this.base}/performance/me`, { params: periodParams(q) }); }
  team(q: PeriodQuery): Observable<PerformanceTeam> { return this.http.get<PerformanceTeam>(`${this.base}/performance/team`, { params: periodParams(q) }); }
  personPerformance(userId: string, q: PeriodQuery): Observable<PersonPerformance> {
    return this.http.get<PersonPerformance>(`${this.base}/performance/${userId}`, { params: periodParams(q) });
  }
  trend(userId: string, months = 6): Observable<PerformanceTrend> { return this.http.get<PerformanceTrend>(`${this.base}/performance/${userId}/trend`, { params: { months } }); }
  records(userId: string, kpi: string, q: PeriodQuery, page = 1): Observable<PagedResult<PerformanceRecord>> {
    return this.http.get<PagedResult<PerformanceRecord>>(`${this.base}/performance/${userId}/records`, { params: periodParams(q).set('kpi', kpi).set('page', page) });
  }
  teamRoutings(q: PeriodQuery): Observable<RoutingReport> { return this.http.get<RoutingReport>(`${this.base}/performance/team/routings`, { params: periodParams(q) }); }
  teamLetters(q: PeriodQuery): Observable<LetterReport> { return this.http.get<LetterReport>(`${this.base}/performance/team/letters`, { params: periodParams(q) }); }
  myRoutings(q: PeriodQuery): Observable<RoutingReport> { return this.http.get<RoutingReport>(`${this.base}/performance/me/routings`, { params: periodParams(q) }); }
  summaryGenerated(userId: string, from: string, to: string): Observable<void> {
    return this.http.post<void>(`${this.base}/performance/${userId}/summary-generated`, { from, to });
  }

  // ── dashboard ──
  dashboard(q: PeriodQuery, categoryId?: string | null, userId?: string | null): Observable<Dashboard> {
    let p = periodParams(q);
    if (categoryId) p = p.set('categoryId', categoryId);
    if (userId) p = p.set('userId', userId);
    return this.http.get<Dashboard>(`${this.base}/dashboard`, { params: p });
  }
  categories(q: PeriodQuery): Observable<CategoryKpis> { return this.http.get<CategoryKpis>(`${this.base}/dashboard/categories`, { params: periodParams(q) }); }
  overview(): Observable<OverviewKpis> { return this.http.get<OverviewKpis>(`${this.base}/overview/kpis`); }

  // ── settings and targets ──
  settings(): Observable<KpiSettings> { return this.http.get<KpiSettings>(`${this.base}/kpi-settings`); }
  saveSettings(body: KpiSettingsRequest): Observable<KpiSettings> { return this.http.put<KpiSettings>(`${this.base}/kpi-settings`, body); }
  targets(): Observable<KpiTarget[]> { return this.http.get<KpiTarget[]>(`${this.base}/kpi-targets`); }
  saveTargets(targets: KpiTargetInput[]): Observable<KpiTarget[]> { return this.http.put<KpiTarget[]>(`${this.base}/kpi-targets`, { targets }); }
  historyCount(q: { workItemId?: string; taskId?: string }): Observable<KpiHistoryCount> {
    return this.http.get<KpiHistoryCount>(`${this.base}/kpi-history/count`, { params: q.workItemId ? { workItemId: q.workItemId } : { taskId: q.taskId ?? '' } });
  }

  // ── X6 export: the page's own endpoint with ?format=xlsx ──
  export(path: 'workload' | 'performance/team' | 'dashboard' | `performance/${string}/records`, params: HttpParams, lang: string): Observable<DownloadedFile> {
    return this.http.get(`${this.base}/${path}`, { params: params.set('format', 'xlsx').set('lang', lang), responseType: 'blob', observe: 'response' })
      .pipe(map((r: HttpResponse<Blob>) => ({ blob: r.body ?? new Blob(), fileName: fileNameOf(r.headers.get('content-disposition')) ?? 'export.xlsx' })));
  }

  // ── per task (X11, X12, Q22, X13) ──
  private task(id: string, path: string): string { return `${this.base}/tasks/${id}/${path}`; }
  excuse(taskId: string): Observable<DelayExcuseState> { return this.http.get<DelayExcuseState>(this.task(taskId, 'delay-excuse')); }
  requestExcuse(taskId: string, reasonKind: string, reason: string): Observable<DelayExcuseState> {
    return this.http.post<DelayExcuseState>(this.task(taskId, 'delay-excuse'), { reasonKind, reason });
  }
  decideExcuse(taskId: string, approve: boolean, note: string | null): Observable<DelayExcuseState> {
    return this.http.post<DelayExcuseState>(this.task(taskId, 'delay-excuse/decision'), { approve, note });
  }
  timeEntries(taskId: string): Observable<TimeEntryList> { return this.http.get<TimeEntryList>(this.task(taskId, 'time-entries')); }
  addTime(taskId: string, body: TimeEntryRequest): Observable<TimeEntry> { return this.http.post<TimeEntry>(this.task(taskId, 'time-entries'), body); }
  editTime(taskId: string, entryId: string, body: TimeEntryRequest): Observable<TimeEntry> {
    return this.http.patch<TimeEntry>(this.task(taskId, `time-entries/${entryId}`), body);
  }
  removeTime(taskId: string, entryId: string): Observable<void> { return this.http.delete<void>(this.task(taskId, `time-entries/${entryId}`)); }
  startTimer(taskId: string): Observable<TimeEntry> { return this.http.post<TimeEntry>(this.task(taskId, 'timer/start'), {}); }
  stopTimer(taskId: string): Observable<TimeEntry> { return this.http.post<TimeEntry>(this.task(taskId, 'timer/stop'), {}); }
  myTimer(): Observable<RunningTimer | null> {
    return this.http.get<RunningTimer>(`${this.base}/me/timer`, { observe: 'response' }).pipe(map((r) => (r.status === 204 ? null : r.body)));
  }
  evaluation(taskId: string): Observable<TaskEvaluation> { return this.http.get<TaskEvaluation>(this.task(taskId, 'evaluation')); }
  evaluate(taskId: string, body: EvaluationRequest): Observable<TaskEvaluation> { return this.http.put<TaskEvaluation>(this.task(taskId, 'evaluation'), body); }
  removeEvaluation(taskId: string, reason: string | null): Observable<void> { return this.http.delete<void>(this.task(taskId, 'evaluation'), { body: { reason } }); }
  assessSelf(taskId: string, body: EvaluationRequest): Observable<TaskEvaluation> { return this.http.put<TaskEvaluation>(this.task(taskId, 'self-assessment'), body); }
}

/** File name from `Content-Disposition` (RFC 6266 `filename*` first). */
export function fileNameOf(header: string | null): string | null {
  if (!header) return null;
  const star = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (star) return decodeURIComponent(star[1]);
  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain ? plain[1] : null;
}

/** Saves a downloaded file through a temporary link. */
export function saveFile(file: DownloadedFile, doc: Document = document): void {
  const url = URL.createObjectURL(file.blob);
  const a = doc.createElement('a');
  a.href = url;
  a.download = file.fileName;
  doc.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
