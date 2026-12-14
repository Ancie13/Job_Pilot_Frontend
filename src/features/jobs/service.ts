import { apiClient } from "../../services/api/client";
import type {
  AnalyzeJobRequest,
  BulkAnalyzeJobsRequest,
  JobSnapshot,
  MatchListResponse,
  MatchResult,
  PagedResponse,
  RecommendationsResponse,
  RankedJob,
  SavedApplication,
} from "./matching.types";

export interface MatchOptions {
  include_ai?: boolean;
  external_ai_consent?: boolean;
  resume_id?: number;
}

export function searchJobs(keywords: string[]) {
  return searchJobsWithMetadata(keywords).then((result) => result.jobs);
}

export async function searchJobsWithMetadata(keywords: string[]) {
  const query = new URLSearchParams();
  keywords
    .map((term) => term.trim())
    .filter(Boolean)
    .forEach((term) => query.append("keywords", term));
  const queryString = query.toString();
  const suffix = queryString ? `?${queryString}` : "";
  const result = await apiClient.getWithHeaders<JobSnapshot[]>(`/jobs/search${suffix}`);
  const warnings = result.headers?.get("X-Job-Search-Warnings")?.split(",").filter(Boolean) ?? [];
  return { jobs: result.data, warnings };
}

export function analyzeJob(job: JobSnapshot, options: MatchOptions = {}) {
  const request: AnalyzeJobRequest = { job, ...options };
  return apiClient.post<MatchResult>("/api/matching/jobs/", request);
}

export function analyzeJobs(jobs: JobSnapshot[]) {
  if (jobs.length > 20) throw new Error("You can analyze up to 20 jobs at a time.");
  const request: BulkAnalyzeJobsRequest = { jobs };
  return apiClient.post<{ count: number; results: MatchResult[] }>(
    "/api/matching/jobs/bulk/",
    request,
  );
}

export function analyzeApplication(id: number, options: MatchOptions = {}) {
  return apiClient.post<MatchResult>(`/api/matching/applications/${id}/`, options);
}

export function getMatch(id: number) {
  return apiClient.get<MatchResult>(`/api/matching/${id}/`);
}

export function refreshMatch(id: number, options: MatchOptions = {}) {
  return apiClient.post<MatchResult>(`/api/matching/${id}/refresh/`, options);
}

export function getMatchHistory(filters: Record<string, string | number | undefined>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== "") query.set(key, String(value));
  }
  const queryString = query.toString();
  return apiClient.get<MatchListResponse>(`/api/matching/${queryString ? `?${queryString}` : ""}`);
}

export function rankJobs(jobs: JobSnapshot[]) {
  if (jobs.length > 100) throw new Error("You can rank up to 100 jobs per request.");
  return apiClient.post<{ count: number; minimum_relevance_score: number; results: RankedJob[] }>(
    "/api/matching/jobs/rank/",
    { jobs },
  );
}

export function getRecommendations(page = 1, refresh = false) {
  const query = new URLSearchParams({ page: String(page) });
  if (refresh) query.set("refresh", "true");
  return apiClient.get<RecommendationsResponse>(
    `/api/matching/recommendations/?${query.toString()}`,
  );
}

export function getApplications(page = 1, pageSize = 20) {
  return apiClient.get<PagedResponse<SavedApplication>>(
    `/api/applications/?page=${page}&page_size=${pageSize}`,
  );
}

export function saveApplication(job: JobSnapshot) {
  return apiClient.post<SavedApplication>("/api/applications/", job);
}

export interface ApplicationNote {
  id: number;
  body: string;
  created_at: string;
}

export interface ApplicationHistoryEntry {
  id: number;
  previous_status: string;
  new_status: string;
  note: string;
  changed_at: string;
}

export interface ApplicationDetail extends SavedApplication {
  description: string;
  external_url: string;
  contact_name: string;
  contact_email: string;
  contact_phone: string;
  status_history: ApplicationHistoryEntry[];
  personal_notes: ApplicationNote[];
  created_at: string;
}

export interface UpdateApplicationRequest {
  application_date?: string | null;
  interview_at?: string | null;
  application_source?: string;
  external_url?: string;
  contact_name?: string;
  contact_email?: string;
  contact_phone?: string;
}

export function getApplication(id: number) {
  return apiClient.get<ApplicationDetail>(`/api/applications/${id}/`);
}

export function updateApplication(id: number, patch: UpdateApplicationRequest) {
  return apiClient.patch<ApplicationDetail>(`/api/applications/${id}/`, patch);
}

export function updateApplicationStatus(
  id: number,
  status: SavedApplication["status"],
  note = "",
) {
  return apiClient.post<ApplicationDetail>(`/api/applications/${id}/status/`, { status, note });
}

export interface AddApplicationNoteRequest {
  body: string;
}

export function addApplicationNote(id: number, body: AddApplicationNoteRequest) {
  return apiClient.post<ApplicationNote>(`/api/applications/${id}/notes/`, body);
}

export function getApplicationHistory(id: number) {
  return apiClient.get<ApplicationHistoryEntry[]>(`/api/applications/${id}/history/`);
}

export interface StartAutomationRequest {
  resume_id?: number | null;
  external_ai_consent?: boolean;
  platform?: string;
  method?: string;
}

export interface AutomationPackage {
  job_info: Record<string, unknown>;
  user_info: Record<string, unknown>;
  resume_selection: Record<string, unknown>;
  cover_letter: string;
  prepared_answers: Array<Record<string, unknown>>;
  missing_information: Array<Record<string, unknown>>;
  warnings: string[];
}

export interface AutomationStartResponse {
  status: string;
  application_id: number;
  automation_status?: string;
  package?: AutomationPackage;
  attempt_id?: number;
  error?: string;
  message?: string;
}

export function startApplicationAutomation(
  id: number,
  options: StartAutomationRequest = {}
) {
  return apiClient.post<AutomationStartResponse>(
    `/api/applications/${id}/automation/start/`,
    options,
  );
}

export interface AutomationReviewResponse {
  status: string;
  application_id: number;
  automation_status: string;
  title: string;
  company: string;
  cover_letter: string;
  prepared_answers: Array<Record<string, unknown>>;
  missing_information: Array<Record<string, unknown>>;
  selected_resume_id: number | null;
  submission_confirmation: Record<string, unknown>;
}

export function reviewApplicationAutomation(id: number) {
  return apiClient.get<AutomationReviewResponse>(
    `/api/applications/${id}/automation/review/`
  );
}

export interface UpdateAutomationReviewRequest {
  cover_letter?: string;
  prepared_answers?: Array<Record<string, unknown>>;
  missing_information?: Array<Record<string, unknown>>;
}

export function updateApplicationAutomationReview(
  id: number,
  updates: UpdateAutomationReviewRequest
) {
  return apiClient.patch<AutomationReviewResponse>(
    `/api/applications/${id}/automation/review/`,
    updates,
  );
}

export interface ConfirmSubmissionRequest {
  authorized?: boolean;
}

export interface ConfirmSubmissionResponse {
  status: string;
  application_id: number;
  confirmation: Record<string, unknown>;
  method: string;
  platform: string;
  manual_handoff: boolean;
  external_url: string | null;
}

export function confirmApplicationSubmission(
  id: number,
  options: ConfirmSubmissionRequest = {}
) {
  return apiClient.post<ConfirmSubmissionResponse>(
    `/api/applications/${id}/automation/confirm/`,
    options,
  );
}

export function retryApplicationAutomation(id: number) {
  return apiClient.post<{ status: string; application_id: number; attempt_id: number }>(
    `/api/applications/${id}/automation/retry/`,
    {},
  );
}

export interface AutomationStatusResponse {
  status: string;
  application_id: number;
  title: string;
  company: string;
  automation_status: string;
  automation_method: string;
  platform: string;
  status_history: Array<Record<string, unknown>>;
  submission_confirmation: Record<string, unknown>;
  failure_reason: string;
  submitted_at: string | null;
}

export function getApplicationAutomationStatus(id: number) {
  return apiClient.get<AutomationStatusResponse>(
    `/api/applications/${id}/automation/status/`
  );
}

export interface ApplicationAttempt {
  id: number;
  status: string;
  method: string;
  platform: string;
  external_url: string;
  confirmation_reference: string | null;
  confirmation_details: Record<string, unknown>;
  error_message: string;
  started_at: string;
  completed_at: string | null;
}

export function getApplicationAutomationAttempts(id: number) {
  return apiClient.get<ApplicationAttempt[]>(
    `/api/applications/${id}/automation/attempts/`
  );
}

export interface ApplicationAnswer {
  id: number;
  question: string;
  answer: string;
  field_name: string;
  field_type: string;
  is_required: boolean;
  is_answered: boolean;
  source: string;
  confidence: string;
  created_at: string;
  updated_at: string;
}

export function getApplicationAutomationAnswers(id: number) {
  return apiClient.get<ApplicationAnswer[]>(
    `/api/applications/${id}/automation/answers/`
  );
}
