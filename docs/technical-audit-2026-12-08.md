# JobPilot Technical Audit

**Date:** 2026-12-08  
**Scope:** React/TypeScript frontend and Django/DRF backend, including uncommitted Resume Studio work  
**Method:** Static code review, end-to-end workflow tracing, existing automated tests, migration checks, production build, browser smoke check, and selected live local API checks

## Executive summary

JobPilot is substantially more than a job-board mock. Authentication, private profiles, resume upload/parsing, live multi-provider discovery, deterministic matching, match history, saved-application tracking, persistent streamed chat, and ownership checks have real implementations and meaningful backend tests.

It is not yet a unified AI career platform. The assistant is a generic LLM chat: it sends no career system prompt, profile, resume, or job context. AI match explanations have a provider-response contract bug that makes real AI attempts unavailable. The current machine cannot complete real AI requests for any account: Groq is unconfigured and the configured Ollama model is not installed. Resume generation has a promising but incomplete backend-only implementation in uncommitted files; there is no Resume Studio UI, section regeneration, document export, generated-version selection, or application integration. Application tracking exists, but application preparation and confirmed submission do not.

The highest-risk repository issue is that two private resume PDFs are tracked under `backend_django/private_media/`. They should be removed from source control and their exposure in Git history assessed before any public sharing or deployment.

No implementation code was changed during this audit. Existing modified and untracked backend files were preserved.

## 1. Current architecture

### Repository layout

- Frontend: `Job_Pilot_Frontend`, React 19, TypeScript, Vite 8, Tailwind CSS 4, custom CSS, no router/state-library dependency.
- Backend in this workspace: `../AISearch/backend_django`, Django 5.2.19, DRF, SimpleJWT, SQLite locally, PostgreSQL configuration, Gunicorn/WhiteNoise Docker image.
- The backend Git root is `../AISearch`; the frontend is a separate Git repository.
- The frontend currently contains Figma Make deployment tooling. No Azure Static Web Apps configuration or GitHub Actions workflow is present in tracked files.

### Backend modules

| Module | Responsibility |
| --- | --- |
| `apps.accounts` | Email registration/login, JWT access/refresh rotation, HttpOnly cookies, Google OIDC with state/nonce/PKCE |
| `apps.profiles` | User-owned candidate profile and preferences |
| `apps.resumes` | Private PDF/DOCX storage, validation, text extraction, conservative structured parsing, primary resume, generated-resume records |
| `apps.jobs`, `services`, `sources`, `parsers` | Arbeitnow, Remotive, Jobicy, and optional Adzuna discovery; normalization, filtering, caching, deduplication |
| `apps.matching` | Deterministic scores/ranking, recommendations, persisted history, optional LLM explanations |
| `apps.applications` | Saved job snapshots, status history, notes, filters, duplicate handling |
| `apps.ai` | Ollama/Groq providers, server-side routing, JSON/SSE chat, persistent conversations/messages |

### Frontend modules

- `src/app/App.tsx`: routing, page composition, nearly all non-chat UI and feature orchestration.
- `src/app/page.ts`: custom browser-history and legacy-hash routing.
- `src/services/api/client.ts`: memory-only access token, refresh cookie flow, CSRF bootstrap, JSON/multipart requests, one-request refresh retry, SSE transport.
- `src/features/auth`: authentication API contracts.
- `src/features/profile`: profile and uploaded-resume API contracts.
- `src/features/jobs`: discovery, matching, recommendations, and saved-application API contracts.
- `src/features/ai`: streamed chat, conversation management, Markdown-like rendering.
- `src/styles`: global and page-specific styling.

### Data and external-service boundaries

- SQLite is the default local database; every business-owned record reviewed is user-scoped.
- Uploaded originals use private filesystem storage locally or a prepared private Azure Blob backend.
- There is no persistent global job catalogue. Discovered jobs are normalized snapshots; saved applications and match records retain their own snapshots.
- AI routing is server-controlled: staff/superusers and configured user IDs use Ollama; other users use the configured default, currently Groq. No cross-provider fallback occurs.
- Job providers are read-only discovery integrations. No application-submission adapter exists.

## 2. Verification performed

| Check | Result |
| --- | --- |
| Backend test suite | **154 tests passed** in 233.011 seconds; no failures |
| Django system check during tests/startup | Passed |
| `makemigrations --check --dry-run` | No model changes detected |
| Local migration state | All migrations applied, including `matching.0001` and uncommitted `resumes.0003_generatedresume` |
| `npx tsc --noEmit` | Passed with no TypeScript errors |
| `npm run build` | Passed; 342.25 kB JS and 82.94 kB CSS entry assets |
| Vite diagnostics | Future native-config warnings for `__dirname` and JSON import attributes; build still succeeds |
| Backend health | `GET /health` returned `{"status":"ok"}` |
| Live job discovery | `GET /jobs/search?keywords=python&max_pages=1` returned HTTP 200, 61 jobs, no provider warnings |
| Unauthenticated browser smoke | Login rendered fully with no console errors while the backend was running |
| AI runtime configuration | Groq key absent; Ollama reachable but has `qwen3.5:4b`, not configured `llama3.2` |
| Google OAuth runtime configuration | Not configured locally; live Google login not verified |

Not verified: authenticated browser E2E with real credentials, live Groq responses, live Ollama generation using the configured model, live Google consent flow, PostgreSQL execution, Azure Blob operations, Docker image/Compose startup, Azure deployment, email delivery, or real external application submission. Provider tests use mocks and prove code behavior, not external availability.

## 3. Feature-status table

Statuses refer to the complete intended product workflow, not merely the existence of an endpoint or page.

| Feature | Status | Evidence and gap |
| --- | --- | --- |
| Email registration and JWT login/refresh/logout | Complete | Backend tests cover CSRF, rotation, blacklist, cookie/body transports; frontend uses memory access tokens and HttpOnly refresh cookies |
| Google OAuth | Partially implemented | OIDC state/nonce/PKCE implementation and mocked tests exist; local configuration is absent and live flow is unverified |
| Password recovery | Not implemented | Login explicitly reports that recovery is unavailable |
| Candidate profile API | Complete | User-owned CRUD, nested validation, preferences, salary validation, ownership tests |
| Candidate profile editor | Partially implemented | Real API integration, but phone, full experience/education records, and language proficiency are not fully editable |
| Onboarding | Complete | Registration, optional upload, profile and preference drafts use real APIs |
| Multiple resume upload and primary selection | Complete | PDF/DOCX validation, private storage, primary uniqueness, frontend upload/primary workflows |
| Resume text extraction | Complete | Real PDF/DOCX extraction with corruption, page, and expanded-size limits |
| Structured resume parsing quality | Partially implemented | Conservative section/label parser handles narrow layouts; common multi-line bullets, dates, project data, and unlabeled names are often missed |
| Parsed-data correction and profile suggestion application | Partially implemented | Backend and tests exist; frontend has no correction or apply-suggestions controls |
| Original resume download/delete/retry | Partially implemented | Backend and ownership tests exist; Documents UI does not expose them |
| Public multi-provider job discovery | Complete | Four provider adapters (Adzuna optional), live local search succeeded |
| Job details and deep links | Partially implemented | Real details work from discovery; direct deep links depend on session cache or a heuristic provider search |
| Deterministic job matching | Complete | Shared scorer, owned candidate data, persistence/reuse, bulk/rank/saved-job endpoints and tests |
| Matching score correctness across formats | Partially implemented | Salary abbreviations/currency, employment-type variants, and date-derived experience can produce misleading scores |
| Recommendations and match history | Complete | Global rank-before-pagination, cache, filters, detail/refresh, frontend pages and backend tests |
| AI match explanations | Partially implemented | Deterministic fallback works, but real provider output uses `response` while semantic code reads `text` |
| Saved-application creation and duplicates | Complete | Snapshots, normalized URL/provider duplicate handling, filters, ownership tests, frontend save/list |
| Application status, notes, and history | Partially implemented | Backend is functional and tested; frontend only lists and analyzes saved jobs |
| Application preparation package | Not implemented | No tailored answer/cover-letter workflow or review model |
| Actual job submission and confirmation | Not implemented | No submission adapters, submission state machine, confirmation evidence, or manual-handoff tracking |
| Persistent multi-turn chat | Complete | Owned conversations/messages, bounded server history, rename/delete, frontend history |
| Chat JSON/SSE transport | Complete | Real Ollama/Groq clients, SSE deltas/completion, interrupted streams do not save partial assistant messages |
| Career-aware assistant context | Not implemented | No career system prompt, profile, resume, selected job, or application context |
| Assistant job/resume/application tools | Not implemented | `task_type` only accepts `chat`; no structured task workflows |
| AI provider routing and consent enforcement | Complete | Server-side routing, no client provider override/fallback, external consent checks and tests |
| AI runtime availability | Partially implemented | Code is real; current local Groq/Ollama configuration cannot serve requests |
| Tailored resume generation API | Partially implemented | Uncommitted backend creates grounded structured versions with tests; no frontend consumer |
| Resume review/edit/delete | Partially implemented | Backend generated-detail PATCH/DELETE exists; no Studio editor UI |
| Section regeneration | Not implemented | Only whole-document generation exists |
| Resume duplication and primary generated version | Not implemented | No duplicate/primary operations for generated versions |
| PDF/DOCX generated-resume export | Not implemented | Original upload download only; generated content has no renderer/exporter |
| Generated resume in applications | Not implemented | `JobApplication.resume` references only original `Resume`, not `GeneratedResume` |
| Cover letters | Not implemented | No backend model/service/endpoint or real frontend workflow |
| Automation and external integrations | Not implemented | Frontend accurately labels them unavailable rather than simulating behavior |
| Backend automated tests | Complete | 154 passing tests across all major apps; gaps remain for identified bugs |
| Frontend automated tests | Not implemented | No test runner, test files, or test script |
| Production deployment | Needs investigation | Backend is container-prepared but undeployed; frontend has Figma static deploy config, no verified Azure SWA setup |
| Privacy policy and terms | Not implemented | Routes explicitly contain placeholder content |
## 4. Implemented functionality worth preserving

### Authentication and authorization

- Email is the custom user model's unique login field; passwords use Django validators and hashing.
- Access JWTs remain in frontend memory. Refresh tokens rotate, are blacklisted, and use an HttpOnly cookie scoped to `/api/auth/`.
- Registration, login, refresh, and logout have explicit CSRF protection. Credentialed CORS is origin-restricted.
- Google OIDC uses a backend authorization-code exchange, single-use server state, browser state cookie, nonce, S256 PKCE, verified ID-token signatures/claims, and no JWT in redirect URLs.
- Protected object lookups consistently include `user=request.user`; tests cover cross-user resume, application, match, conversation, and profile access.

### Profile and resumes

- Profiles are separate from credentials and support positions, skills, technologies, structured experience/education/languages, work/employment preferences, location, and salary.
- Uploading a resume does not silently mutate the profile. Applying suggestions is an explicit backend operation that preserves populated scalars and deduplicates merged values.
- Resume signatures/containers, size, PDF encryption/page count, and DOCX expanded size are checked. Failed parsing retains the original and exposes a generic retryable state.
- Originals are downloaded through authenticated, private, no-store responses rather than public URLs. The database enforces one primary original per user.

### Discovery and matching

- Provider failures are isolated; complete failure returns 503 and partial failure is surfaced in a response header and the UI.
- Search bounds page count/results, normalizes provider payloads, removes HTML to text, deduplicates identities/URLs and some cross-provider duplicates, and caches responses.
- Matching always computes deterministic scores before optional AI. Unknown categories are excluded and weights renormalized rather than treating missing information as zero.
- Match records retain job/candidate fingerprints, component details, algorithm version, AI status, and recalculation lineage. Equivalent results can be reused.
- AI matching minimizes candidate fields, redacts email/phone-like strings, treats source text as untrusted, validates JSON, and cannot change the numeric score or deterministic missing-skill list.
- Recommendations rank the complete discovered result before pagination. Frontend Discover ranks in batches of 100 without creating history rows.

### Applications and chat

- Applications preserve job snapshots, enforce duplicates, support owned resume references, notes, status history, and query filters.
- Chat persists user messages before provider calls and assistant messages only after JSON success or completed SSE. Interrupted streams do not save partial assistant output.
- Saved conversations use server-side history rather than trusting client-provided history; context is limited to 30 messages and 30,000 characters.
- The frontend supports creating, selecting, renaming, deleting, streaming, stopping, and copying chat responses without injecting raw HTML.

## 5. Incomplete functionality and broken workflows

### Priority A — Generative AI assistant

`apps.ai.views._messages_for_request()` returns only prior user/assistant messages and the new user message. There is no system prompt or career-context builder. Consequently:

- Career questions work only to the generic capability of the selected model.
- The model cannot know the user's professional profile, resume, preferences, selected vacancy, or applications unless the user pastes them into chat.
- Job-description analysis, resume improvement, job-specific recommendations, and application preparation are prompt suggestions, not grounded product capabilities.
- The welcome message says “personal career copilot,” but the consent dialog more accurately states that profile/CV data is not attached.

Provider code is genuine and relatively careful, but the local runtime is not operational. Groq has no key and Ollama's configured model is missing. Also, AI matching's `explain_with_ai()` calls `result.get("text", "")`, while both real providers and `AIService.chat()` return `response`. Valid real responses therefore fail JSON parsing and produce `ai_status="unavailable"`; tests use fake `text` responses and miss this integration mismatch.

Additional limitations:

- Character limits are not model-aware token limits and do not include a future career-context budget.
- Conversation lists and message retrieval are unpaginated.
- Concurrent requests in one conversation can interleave without per-conversation ordering/version controls.
- Unexpected provider exceptions are not normalized; an empty provider stream can save an empty assistant message.
- The frontend allows opening/deleting conversations during streaming. Completion then replaces the currently visible thread with the original conversation, creating a conversation-switching race.
- Consent is remembered in component state and sent on subsequent messages although the checkbox wording refers to “this chat message.” The consent scope should be explicit and consistent.

### Priority B — Resume Studio

The uncommitted backend work is a useful vertical beginning, not a completed Resume Studio:

- `GeneratedResume` links a user, original resume, optional saved-job snapshot, target position/description, instructions, structured content, summary, warnings, and timestamps.
- Whole-resume generation uses the existing AI router, requires external consent where applicable, validates strict JSON, retries invalid output once, and creates no row on failure.
- Grounding restores source identities/dates, filters unsupported known skills/certifications/languages/projects, and filters some unsupported numeric claims.
- Tests cover ownership, consent, source preservation, retries, provider errors, basic CRUD, and some fabricated model output.

Missing pieces are substantial:

- No frontend service, page, structured editor, job selector, generation progress, warnings/changes presentation, or application selection.
- No section-level regeneration, duplication, generated-primary selection, generated-version download, PDF/DOCX rendering, or export tests.
- `JobApplication.resume` cannot reference a generated version.
- Deleting a source cascades to all generated versions, which may be undesirable for an application record and must be an explicit product choice.
- Generation is synchronous and can consume two provider timeouts within one web request/Gunicorn worker.

The grounding heuristic does **not** prove factual accuracy. It cannot reliably detect fabricated responsibilities, non-numeric achievements, companies/roles hidden in unstructured raw text, synonyms, or unsupported claims without a recognized skill/number. Index-based alignment can associate generated bullets with the wrong source job. Personal information comes only from parsed source data, not the verified profile. The existing warning to review is necessary but is not a substitute for stronger source-span/evidence mapping and user confirmation.

### Priority C — One-click application

No code prepares or submits an application. The current “Applications” page is a saved-job list with matching and external-listing links. Backend status changes are manual tracking operations, not evidence of submission.

There is no:

- application preparation/review model;
- recommended original or generated resume selection;
- cover-letter generation/editing/export;
- verified answer store or missing-information prompt;
- platform capability registry or submission adapter;
- handoff state such as `requires_user_action`;
- submission attempt, confirmation timestamp/reference, screenshot/receipt, or `unknown` outcome state;
- protection against falsely converting an attempted submission into `applied`.

Arbeitnow, Remotive, Jobicy, and Adzuna are currently used only for discovery. Their presence does not imply an application API. Platform-specific submission support remains a feasibility investigation, not an implementation assumption.

## 6. Bugs and technical problems

### Critical / high priority

| ID | Problem | Evidence and impact |
| --- | --- | --- |
| B-01 | Private resumes are tracked in Git | `backend_django/private_media/resumes/7/...pdf` and `.../8/...pdf` appear in `git ls-files`; personal documents may be exposed to everyone with repository/history access |
| B-02 | Real AI is unavailable in the current environment | Groq key absent; Ollama configured for `llama3.2`, while only `qwen3.5:4b` is installed; all user-facing AI workflows fail despite passing mocks |
| B-03 | AI matching reads the wrong response field | `apps/matching/semantic.py` expects `text`; `apps/ai/providers/{ollama,groq}.py` return `response`; real semantic analysis falls back as unavailable |
| B-04 | Assistant has no career grounding | No system prompt or profile/resume/job context in `apps.ai`; the central product differentiator is absent |
| B-05 | Generated-resume factual guarantees are insufficient | Prompt rules plus keyword/number filtering cannot establish that every generated responsibility or achievement is source-supported |
| B-06 | No truthful submission state model | Existing status tracking can record `applied`, but there is no separate preparation/submission/confirmation state to support the requested Apply workflow safely |

### Medium priority

| ID | Problem | Evidence and impact |
| --- | --- | --- |
| B-07 | Chat conversation-switch race | Stream callbacks and final `getConversation()` update shared `messages` even if the user opened another conversation during generation |
| B-08 | Expensive/public endpoints have no throttling | DRF has no throttle configuration; registration/login, public aggregated search, parsing, matching, and AI calls can be abused or exhaust provider quotas |
| B-09 | Salary matching misreads common values | `70k` becomes numeric 70, and candidate/job currencies are not checked before overlap scoring; frontend filters/sorts repeat the same unit-blind parsing |
| B-10 | Employment matching misses provider variants | Profile values such as `full-time` are compared directly with provider values such as `full_time`/`permanent`, causing false zero scores |
| B-11 | Experience scoring is shallow | Years are recognized only from explicit “N years” text, not employment dates; merely having any experience record can yield a default senior-role score |
| B-12 | Resume parsing is too layout-dependent | Experience extraction mainly recognizes one-line `Title at Company | dates`; descriptions/bullets are discarded and many normal resumes produce empty structured records |
| B-13 | Core backend capabilities are unreachable in UI | Status/history/notes, resume corrections/suggestions/download/delete/retry, and all generated-resume endpoints have no frontend controls |
| B-14 | Blocking external/CPU work runs in request workers | Search, PDF parsing, matching search, resume generation, and non-streamed AI hold workers; generation can perform two full model attempts |
| B-15 | Search caches are process-local | Default local-memory Django cache and Remotive process cache do not coordinate across production workers; cache stampedes and inconsistent results remain possible |
| B-16 | Cross-provider deduplication can become quadratic | Each job may be compared with every previous job using `SequenceMatcher` over normalized descriptions |
| B-17 | Documentation is stale/contradictory | README says matching migration is unapplied and recommendations/search use one page in places; code/local DB use migrations and multi-page ranking |
| B-18 | No frontend test safety net | There is no automated coverage for refresh races, stream cancellation, routing, application workflows, or API contract changes |

### Lower priority / product correctness

- `MatchDetailPage` renders a literal `? Match History` back label.
- Documents shows raw extracted text rather than a structured correction workflow; its subtitle mentions cover letters that do not exist.
- Upload onboarding says “Drop your CV here” but implements file browsing, not drag-and-drop.
- Dashboard aggregates only the first 100 applications/matches; some labels disclose this, but it is not a complete account-level metric.
- Job deep-link recovery searches provider data using a source ID and text hints; providers need not support source-ID search, so valid links can appear expired after session storage is lost.
- Google sign-in remains visible when OAuth is not configured and leads to a backend 503 response rather than a proactive configuration state.
- The large `App.tsx` mixes routing, icons, business rules, forms, API orchestration, and page rendering. This raises regression risk and makes isolated testing difficult.
- Both npm and pnpm lockfiles are maintained without a documented single package-manager policy; Vite also warns about future config-loader compatibility.
## 7. Security and privacy assessment

### Strong existing controls

- JWT access tokens are not persisted in browser storage; refresh cookies are HttpOnly and rotate with blacklist enforcement.
- CSRF protection protects cookie-based unsafe authentication operations, and production cookie Secure defaults follow `DEBUG=0`.
- OAuth redirect URIs are server-configured; state, nonce, PKCE, issuer, audience, expiry, verified email, and callback host/path are checked.
- Ownership filtering is consistent and tested across private resources. Unknown/foreign IDs generally return 404 rather than exposing data.
- Resume storage has no public URL, uploads are validated, and downloads use private no-store attachments.
- Clients cannot select an AI provider or elevate themselves to local/admin routing. There is no silent fallback from Ollama to Groq.
- External AI consent is enforced before chat, AI matching, and resume generation for externally routed users. AI matching deliberately excludes raw CV/contact data.

### Concerns and required actions

1. **Tracked personal documents (critical):** stop tracking `private_media`, add it to the backend ignore rules, and assess Git history/remotes. History rewriting or other destructive Git cleanup requires explicit owner approval and coordination. Do not merely delete the working files and assume exposure is resolved.
2. **No abuse controls:** add DRF throttles, especially for login/registration, public discovery, AI, generation, upload/parse, and ranking. Use user- and IP-aware policies and return safe 429 responses. Add provider quota monitoring before production.
3. **Consent scope:** make consent duration and exact data categories visible. Resume generation sends raw source-resume text and parsed data, unlike minimized AI matching. Do not reuse chat consent implicitly for resume generation or vice versa.
4. **Account enumeration:** duplicate registration returns a specific existing-email error and login has no rate limit. Keep useful validation but consider uniform abuse-safe responses and monitoring.
5. **Production transport:** production still requires exact allowed hosts/origins, strong independent Django/JWT secrets, HTTPS, appropriate SameSite/cookie domains, forwarded-protocol validation, and a deliberate HSTS/SSL-redirect rollout. Current defaults alone are not a deployment checklist.
6. **Local Ollama exposure:** keep the unauthenticated Ollama port on loopback. The documented Azure-to-desktop bridge is not implemented and must not be replaced with a public unauthenticated tunnel.
7. **Legal/retention:** privacy/terms are placeholders. Before external AI processing or production upload storage, define retention/deletion, provider disclosure, and user consent text with the product owner.
8. **Generated content:** prompt-injection warnings are good, but source/job/instruction text remains untrusted. Maintain structured JSON output validation and never let model text directly trigger submission or other side effects.

No `.env` contents were inspected or copied into this report. Runtime configuration checks reported only boolean presence and non-secret provider/model values.

## 8. Performance and scalability concerns

- Public discovery performs several sequential pages per provider inside a synchronous web request. Cache hits help, but cold searches can approach external timeouts and consume a worker.
- Local-memory caches are per process. A shared production cache is needed for consistent search/recommendation reuse and better provider-rate protection.
- Cross-source similarity comparison is potentially O(n²), with expensive description comparisons. Candidate bucketing by normalized title/company/location before similarity checks is the smallest effective improvement.
- PDF text extraction and structured parsing are synchronous; large valid documents can occupy a worker. Move parsing to a bounded background job when deployment infrastructure supports it.
- Whole-resume generation can invoke the provider twice and hold a worker beyond normal request expectations. A persisted generation job with polling/SSE status is preferable before high usage.
- Bulk matching performs repeated history/reuse queries per job despite sharing candidate data. Batch prefetch existing fingerprints/matches.
- Conversation, message, resume, and generated-resume list endpoints are unpaginated. Add bounds before long-lived accounts accumulate large histories.
- Dashboard and discovery repeatedly load/rank broad datasets in the browser. Preserve backend ranking and add measured request cancellation/deduplication where useful.
- `App.tsx` is a maintainability/performance risk rather than an immediate bundle failure. Split by feature as features are touched; do not begin a wholesale rewrite.

## 9. Recommended implementation order

### Phase 0 — Protect data and establish a clean baseline

1. Preserve the existing uncommitted Resume Studio files; do not overwrite them with a new design.
2. With owner approval, remove private media from tracking/history as appropriate and add ignore rules. Assess any remote exposure.
3. Record the baseline in this report and update stale README migration/page-count statements.
4. Establish one frontend package manager and add CI for Django tests, migration checks, TypeScript, frontend tests, and production build.

### Phase 1 — Focused critical fixes

1. Fix the AI provider `response`/`text` contract and add a regression test using the real `AIService` response shape.
2. Configure a working local model or install the configured one; separately configure Groq for externally routed users. Keep routing unchanged.
3. Fix chat conversation-switch/stream races and reject empty completed assistant output. Add frontend stream tests.
4. Add throttling and safe error handling around expensive/public endpoints.
5. Correct salary units/currency compatibility and employment-type normalization before relying more heavily on match scores.
6. Expose existing application status/history/notes and original-resume operations so current backend value is reachable.

### Phase 2 — Career-aware assistant

1. Add a dedicated assistant context service outside views. Start with a concise career system prompt and verified profile fields.
2. Add explicit user-selected context: primary/parsed resume, job description/saved job, and application. Do not silently attach every private document.
3. Define per-context consent and redaction. External requests should describe exactly what leaves the server.
4. Add token-aware budgeting, context truncation metadata, model-failure handling, and conversation ordering tests.
5. Add structured task modes for job analysis, resume critique, interview preparation, and application preparation while preserving normal multi-turn chat.

### Phase 3 — Resume Studio vertical slices

1. **Generation UI:** source/job selection, instructions, consent, progress, result editor, changes/warnings, independent saved version.
2. **Truth controls:** improve source parsing and map every generated record/bullet to source evidence. Prefer omission plus a missing-information question over unsupported prose. Add adversarial fabrication tests.
3. **Version operations:** section regeneration, duplication, delete, generated-primary selection, source/target lineage, and safe deletion semantics.
4. **Export:** one shared ATS-friendly document model rendered to simple DOCX and PDF, with no complex tables/graphics; verify actual extracted text from generated files.
5. **Application integration:** add an owned generated-resume reference without breaking the existing original-resume API contract.

ReportLab is a reasonable focused PDF dependency; `python-docx` already exists for DOCX. This avoids a heavy browser-rendering dependency and keeps ATS output deterministic.

### Phase 4 — Application preparation and truthful submission

1. Implement preparation first: resume recommendation, optional cover letter, verified-answer fields, missing-information prompts, review/edit, and a saved preparation snapshot.
2. Introduce separate preparation and submission state machines. Include `not_started`, `requires_user_action`, `ready`, `submitting`, `submitted`, `failed`, and `unknown` only where semantically needed.
3. Provide an honest manual handoff for ordinary external postings: open the original application page, retain the prepared package, and let the user confirm submission afterward. Never auto-mark `applied` on click alone.
4. Build a platform capability registry and investigate documented APIs, partner integrations, email submission, and permitted browser-assisted workflows per platform.
5. Add only confirmed integrations. Respect authentication, terms, rate limits, anti-bot controls, and CAPTCHAs; never bypass them. A browser extension/assistant is a later product decision requiring explicit UX/security review, not a hidden scraper.
6. Record attempt timestamps, method, confirmation details, and uncertainty. Reconcile external confirmation before changing the user-facing application status to `applied`.

### Phase 5 — Product hardening and deployment

- Add frontend unit/integration/E2E coverage and continue splitting pages/services by feature.
- Add PostgreSQL migration/test runs, Azure Blob integration tests, shared caching/background work where justified, and deployment smoke tests.
- Add and verify Azure Static Web Apps SPA fallback and deployment configuration, or update the documented deployment target if Figma static hosting is now intentional.
- Complete real privacy/terms, password recovery, monitoring, logging, backup/retention, and provider quota strategy.

## 10. End-to-end workflow trace summary

| Workflow | Frontend | Backend | Data/result | Audit conclusion |
| --- | --- | --- | --- | --- |
| Register/login | Forms and Google controls in `App.tsx`; API client manages CSRF/Bearer/cookies | `accounts` views, JWT blacklist, Google OIDC | Custom user, OAuth identity/state, refresh blacklist | Real and tested; Google local setup absent |
| Upload/profile | Onboarding, Profile, Documents | Private upload, parsers, profile suggestions | `Resume`, `CandidateProfile`, private file | Real; correction/suggestion UI missing |
| Discover/job details | Search/filter/sort/paginate, session-selected job | Async provider aggregation, normalize/dedupe/cache | Normalized transient `Job` snapshots | Real live results; deep-link recovery heuristic |
| Match/recommend | Rank, analyze, AI consent, history/detail | Deterministic scorer, optional AI, history reuse | `JobMatch` with snapshots/fingerprints | Deterministic path strong; real AI explanation broken |
| Save/track application | Save and list/analyze only | Snapshot CRUD, duplicates, status/history/notes | `JobApplication`, history, notes | Tracking backend real; UI partial; no submission |
| AI chat | Conversation CRUD, streaming/stop | Provider routing, history bounds, SSE, persistence | `Conversation`, `ChatMessage` | Real generic chat, not career-aware |
| Generate tailored resume | No consumer | Uncommitted strict generation/grounding/CRUD | `GeneratedResume` | Partial backend vertical slice only |
| Apply to job | Original-listing link only | None | None | Not implemented |

## Audit conclusion

The best strategy is to preserve the existing architecture and finish vertical workflows rather than rewrite. The immediate blockers are sensitive files in Git, nonfunctional local AI configuration, the semantic response-key bug, missing career context, and unreachable existing UI capabilities. Resume Studio should extend the current uncommitted backend work, and application submission must be designed around explicit confirmation and manual handoff before any platform automation is attempted.
