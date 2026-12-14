import { useEffect, useState } from "react";
import {
  confirmApplicationSubmission,
  getApplicationAutomationAttempts,
  getApplicationAutomationStatus,
  retryApplicationAutomation,
  reviewApplicationAutomation,
  startApplicationAutomation,
  updateApplicationAutomationReview,
} from "../jobs/service";
import type {
  ApplicationAttempt,
  AutomationReviewResponse,
  AutomationStatusResponse,
  ConfirmSubmissionResponse,
} from "../jobs/service";
import { getResumes } from "../profile/resume.service";
import type { ResumeRecord } from "../profile/resume.service";
import { ApiError } from "../../services/api/client";
import type { SavedApplication } from "../jobs/matching.types";

type AutomationStage = "loading" | "idle" | "preparing" | "review" | "submitting" | "completed" | "failed";

type PreparedAnswer = {
  id: number;
  question: string;
  answer: string;
  field_name: string;
  field_type: string;
  is_required: boolean;
  is_answered: boolean;
  source: string;
  confidence: string;
};

function readString(value: unknown, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function readBoolean(value: unknown, fallback = false) {
  return typeof value === "boolean" ? value : fallback;
}

function readAnswer(value: Record<string, unknown>, index: number): PreparedAnswer {
  return {
    id: typeof value.id === "number" ? value.id : -index - 1,
    question: readString(value.question),
    answer: readString(value.answer),
    field_name: readString(value.field_name),
    field_type: readString(value.field_type),
    is_required: readBoolean(value.is_required),
    is_answered: readBoolean(value.is_answered),
    source: readString(value.source),
    confidence: readString(value.confidence),
  };
}

function errorMessage(reason: unknown, fallback: string) {
  if (!(reason instanceof ApiError)) return fallback;
  if (reason.status === 0) return "Could not reach the backend. Check your connection and try again.";
  if (reason.status === 401) return "Your session expired. Sign in again to continue.";
  if (reason.status === 403) return reason.message || "This action requires explicit authorization.";
  if (reason.status === 404) return "This application could not be found.";
  if (reason.status >= 500) return "The backend could not complete this request. Try again later.";
  return reason.message || fallback;
}

export function ApplicationAutomation({
  application,
  onComplete,
}: {
  application: SavedApplication;
  onComplete?: (applicationId: number) => void;
}) {
  const [stage, setStage] = useState<AutomationStage>("loading");
  const [review, setReview] = useState<AutomationReviewResponse | null>(null);
  const [answers, setAnswers] = useState<PreparedAnswer[]>([]);
  const [resumes, setResumes] = useState<ResumeRecord[]>([]);
  const [selectedResumeId, setSelectedResumeId] = useState("");
  const [consent, setConsent] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const [coverLetterDraft, setCoverLetterDraft] = useState("");
  const [editingCoverLetter, setEditingCoverLetter] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [confirmResult, setConfirmResult] = useState<ConfirmSubmissionResponse | null>(null);
  const [statusInfo, setStatusInfo] = useState<AutomationStatusResponse | null>(null);
  const [attempts, setAttempts] = useState<ApplicationAttempt[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    setStage("loading");
    setError("");

    getResumes()
      .then((items) => {
        if (active) setResumes(items.filter((item) => item.parse_status === "completed"));
      })
      .catch(() => undefined);

    getApplicationAutomationStatus(application.id)
      .then(async (status) => {
        if (!active) return;
        setStatusInfo(status);
        if (status.automation_status === "submitted") {
          setStage("completed");
          setMessage("This application was already submitted through JobPilot.");
          return;
        }
        if (status.automation_status === "failed") {
          setStage("failed");
          setError(status.failure_reason || "The previous application preparation failed.");
          return;
        }
        if (status.automation_status === "none" || status.automation_status === "draft") {
          setStage("idle");
          return;
        }
        await loadReview(application.id, active);
      })
      .catch((reason) => {
        if (!active) return;
        setStage("idle");
        setError(errorMessage(reason, "Could not load the application preparation state."));
      });

    return () => {
      active = false;
    };
  }, [application.id]);

  async function loadReview(id: number, isActive = true) {
    try {
      const data = await reviewApplicationAutomation(id);
      if (!isActive) return;
      setReview(data);
      setAnswers((data.prepared_answers ?? []).map(readAnswer));
      setCoverLetterDraft(data.cover_letter ?? "");
      if (data.automation_status === "ready_to_submit" || data.automation_status === "awaiting_confirmation") {
        setStage("review");
      } else if (data.automation_status === "submitted") {
        setStage("completed");
      } else if (data.automation_status === "failed" || data.automation_status === "preparing") {
        setStage("failed");
        setError(
          data.automation_status === "preparing"
            ? "Preparation was interrupted before it finished. Try again to rebuild the application package."
            : "Application preparation failed. You can try again.",
        );
      } else {
        setStage("review");
      }
    } catch (reason) {
      if (!isActive) return;
      setStage("failed");
      setError(errorMessage(reason, "Could not load the prepared application."));
    }
  };

  const start = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    setWarnings([]);
    setStage("preparing");
    try {
      const result = await startApplicationAutomation(application.id, {
        external_ai_consent: consent,
        ...(selectedResumeId ? { resume_id: Number(selectedResumeId) } : {}),
      });
      if (result.status === "failed") {
        setStage("failed");
        setError(result.error || "Application preparation failed.");
        return;
      }
      if (result.package?.warnings?.length) setWarnings(result.package.warnings);
      if (result.status === "already_processed") {
        setMessage(result.message || "This application has already been processed.");
      }
      await loadReview(application.id);
    } catch (reason) {
      setStage("failed");
      setError(errorMessage(reason, "Could not prepare this application."));
    } finally {
      setBusy(false);
    }
  };

  const updateReview = async () => {
    if (!review) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const data = await updateApplicationAutomationReview(application.id, {
        cover_letter: coverLetterDraft,
        prepared_answers: answers.map((answer) => ({
          question: answer.question,
          field_name: answer.field_name,
          field_type: answer.field_type,
          answer: answer.answer,
          source: answer.source,
          confidence: answer.confidence,
          is_required: answer.is_required,
          is_answered: Boolean(answer.answer.trim()),
        })),
      });
      setReview(data);
      setAnswers((data.prepared_answers ?? []).map(readAnswer));
      setCoverLetterDraft(data.cover_letter ?? coverLetterDraft);
      setEditingCoverLetter(false);
      setMessage("Application review saved.");
    } catch (reason) {
      setError(errorMessage(reason, "Could not save the application review."));
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!authorized) return;
    setStage("submitting");
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await confirmApplicationSubmission(application.id, { authorized: true });
      if (result.status === "submitted") {
        setConfirmResult(result);
        setStage("completed");
        setMessage("JobPilot recorded this application as submitted.");
        onComplete?.(application.id);
        void loadAttempts();
      } else {
        setStage("review");
        setError(result.status || "The application was not submitted.");
      }
    } catch (reason) {
      setStage("review");
      setError(errorMessage(reason, "Could not submit this application."));
    } finally {
      setBusy(false);
    }
  };

  const loadAttempts = async () => {
    try {
      setAttempts(await getApplicationAutomationAttempts(application.id));
    } catch {
      // Attempt history is supplementary; the review remains usable without it.
    }
  };

  const retry = async () => {
    setBusy(true);
    setError("");
    setStage("preparing");
    try {
      if (statusInfo?.automation_status === "preparing") {
        await start();
        return;
      }
      try {
        await retryApplicationAutomation(application.id);
      } catch (reason) {
        // A stale/incomplete state can still be rebuilt by restarting preparation.
        if (!(reason instanceof ApiError) || reason.status !== 400) throw reason;
      }
      await start();
    } catch (reason) {
      setStage("failed");
      setError(errorMessage(reason, "Could not retry application preparation."));
    } finally {
      setBusy(false);
    }
  };

  const requiredMissing = answers.filter((answer) => answer.is_required && !answer.answer.trim());
  const canSubmit = !requiredMissing.length && authorized && !busy;

  return (
    <section className="card application-automation">
      <div className="card-title">
        <div>
          <h3>Application preparation</h3>
          <p>
            JobPilot prepares a cover letter and answers from your profile and CV. Review everything
            before submitting.
          </p>
        </div>
        {statusInfo?.automation_status && statusInfo.automation_status !== "none" && (
          <span className="automation-status-pill">{statusInfo.automation_status.replace(/_/g, " ")}</span>
        )}
      </div>

      {stage === "loading" && <p className="matching-empty">Checking application preparation…</p>}

      {stage === "idle" && (
        <div className="automation-intro">
          <p>
            Choose an optional resume and whether external AI may draft the cover letter. Without AI
            consent, JobPilot still prepares your profile-based answers.
          </p>
          <label className="automation-field">
            Resume
            <select
              value={selectedResumeId}
              onChange={(event) => setSelectedResumeId(event.target.value)}
              disabled={busy}
            >
              <option value="">Use my primary CV</option>
              {resumes.map((resume) => (
                <option key={resume.id} value={resume.id}>
                  {resume.original_filename}
                  {resume.is_primary ? " (primary)" : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="automation-consent">
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
              disabled={busy}
            />
            <span>
              Allow the configured external AI provider to draft a cover letter and motivation answer
              using my profile and selected CV. The prepared package stays editable.
            </span>
          </label>
          {resumes.length === 0 && (
            <p className="automation-hint">
              No successfully parsed CV is available. Upload one in Documents for the best prepared
              answers.
            </p>
          )}
          <button className="primary" onClick={() => void start()} disabled={busy}>
            Prepare application
          </button>
        </div>
      )}

      {stage === "preparing" && (
        <div className="automation-progress" role="status">
          <p>Preparing your application package…</p>
          <p className="automation-hint">
            This can take a moment while JobPilot reviews the job and your profile.
          </p>
        </div>
      )}

      {stage === "review" && review && (
        <div className="automation-review">
          <div className="review-header">
            <h4>{review.title || application.title}</h4>
            <p>{review.company || application.company || "Company not listed"}</p>
          </div>

          {warnings.length > 0 && (
            <div className="automation-warnings">
              {warnings.map((warning, index) => (
                <p key={`${index}-${warning}`}>{warning}</p>
              ))}
            </div>
          )}

          <div className="review-section">
            <h5>Cover letter</h5>
            {editingCoverLetter ? (
              <textarea
                value={coverLetterDraft}
                onChange={(event) => setCoverLetterDraft(event.target.value)}
                rows={8}
                className="review-textarea"
                aria-label="Cover letter"
              />
            ) : (
              <p className="review-cover-letter">
                {coverLetterDraft || "No cover letter was generated. Add one before submitting if the employer expects it."}
              </p>
            )}
            <div className="review-actions">
              {editingCoverLetter ? (
                <>
                  <button
                    className="secondary"
                    type="button"
                    onClick={() => {
                      setCoverLetterDraft(review.cover_letter ?? "");
                      setEditingCoverLetter(false);
                    }}
                  >
                    Cancel
                  </button>
                  <button className="secondary" type="button" onClick={() => void updateReview()} disabled={busy}>
                    Save cover letter
                  </button>
                </>
              ) : (
                <button
                  className="secondary"
                  type="button"
                  onClick={() => setEditingCoverLetter(true)}
                  disabled={busy}
                >
                  Edit cover letter
                </button>
              )}
            </div>
          </div>

          <div className="review-section">
            <h5>Prepared answers</h5>
            {answers.length === 0 ? (
              <p className="review-empty">No application questions were prepared.</p>
            ) : (
              <div className="answer-list">
                {answers.map((answer) => (
                  <div key={answer.id} className="answer-item">
                    <label htmlFor={`answer-${application.id}-${answer.id}`}>
                      {answer.question || answer.field_name}
                      {answer.is_required && <span className="required"> *</span>}
                    </label>
                    <textarea
                      id={`answer-${application.id}-${answer.id}`}
                      value={answer.answer}
                      onChange={(event) => {
                        const value = event.target.value;
                        setAnswers((current) =>
                          current.map((item) =>
                            item.id === answer.id
                              ? { ...item, answer: value, is_answered: Boolean(value.trim()) }
                              : item,
                          ),
                        );
                      }}
                      rows={2}
                      className="review-answer-textarea"
                      disabled={busy}
                    />
                    <div className="answer-meta">
                      <span className="source">{answer.source || "profile"}</span>
                      {answer.confidence && <span className="confidence">{answer.confidence}</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {Array.isArray(review.missing_information) && review.missing_information.length > 0 && (
            <div className="automation-warnings">
              <h5>Missing information</h5>
              {review.missing_information.map((item, index) => (
                <p key={index}>
                  {readString(item.question) || readString(item.field) || `Item ${index + 1}`}
                  {readString(item.reason) ? `: ${readString(item.reason)}` : ""}
                </p>
              ))}
            </div>
          )}

          {requiredMissing.length > 0 && (
            <p className="automation-error" role="alert">
              Required fields still need answers:{" "}
              {requiredMissing.map((answer) => answer.question || answer.field_name).join(", ")}.
            </p>
          )}

          <div className="review-actions">
            <button className="secondary" type="button" onClick={() => void updateReview()} disabled={busy}>
              Save changes
            </button>
          </div>

          <div className="automation-submit-panel">
            <label className="automation-consent">
              <input
                type="checkbox"
                checked={authorized}
                onChange={(event) => setAuthorized(event.target.checked)}
                disabled={busy}
              />
              <span>
                I have reviewed the prepared application and authorize JobPilot to record it as
                submitted. I understand that employer sites may still require me to finish the
                application manually.
              </span>
            </label>
            <button className="primary" type="button" onClick={() => void submit()} disabled={!canSubmit}>
              {busy ? "Submitting…" : "Submit application"}
            </button>
          </div>
        </div>
      )}

      {stage === "submitting" && (
        <div className="automation-submitting" role="status">
          <p>Recording your submission…</p>
        </div>
      )}

      {stage === "completed" && (
        <div className="automation-completed">
          <h4>Application recorded</h4>
          <p>
            {review?.title || statusInfo?.title || application.title} at{" "}
            {review?.company || statusInfo?.company || application.company || "the employer"} is marked
            as submitted in your applications.
          </p>
          {confirmResult?.manual_handoff && (
            <div className="automation-handoff">
              <p>
                This employer requires manual completion. Open the original application page to finish
                any remaining steps.
              </p>
              {(confirmResult.external_url || application.url) && (
                <a
                  href={confirmResult.external_url || application.url}
                  target="_blank"
                  rel="noreferrer"
                  className="primary"
                >
                  Open application page
                </a>
              )}
            </div>
          )}
          {(confirmResult || statusInfo) && (
            <p className="automation-hint">
              Method: {confirmResult?.method || statusInfo?.automation_method || "manual"} · Platform:{" "}
              {confirmResult?.platform || statusInfo?.platform || "other"}
            </p>
          )}
          <button className="secondary" type="button" onClick={() => void loadAttempts()}>
            View submission attempts
          </button>
        </div>
      )}

      {stage === "failed" && (
        <div className="automation-failed">
          <h4>Application preparation failed</h4>
          <p role="alert">{error || "The application could not be prepared."}</p>
          <button className="secondary" type="button" onClick={() => void retry()} disabled={busy}>
            Try again
          </button>
        </div>
      )}

      {error && stage !== "failed" && (
        <p className="automation-error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="automation-message" role="status">
          {message}
        </p>
      )}

      {attempts.length > 0 && (
        <div className="automation-attempts">
          <h5>Submission attempts</h5>
          <ul>
            {attempts.map((attempt) => (
              <li key={attempt.id}>
                <span>{attempt.status}</span> · {attempt.method} ({attempt.platform || "other"})
                {attempt.completed_at && (
                  <small> · {new Date(attempt.completed_at).toLocaleString()}</small>
                )}
                {attempt.error_message && <p>{attempt.error_message}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
