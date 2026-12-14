import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Page } from "../../app/page";
import { ApiError } from "../../services/api/client";
import type { SavedApplication } from "../jobs/matching.types";
import { getApplications } from "../jobs/service";
import { getResumes } from "../profile/resume.service";
import type { ResumeRecord } from "../profile/resume.service";
import {
  deleteGeneratedResume,
  generateResume,
  listGeneratedResumes,
  updateGeneratedResume,
} from "./service";
import type {
  GenerateResumeRequest,
  GeneratedEducation,
  GeneratedExperience,
  GeneratedProject,
  GeneratedResume,
  GeneratedResumeContent,
} from "./service";

const weakPhrases = [
  "responsible for",
  "worked on",
  "helped with",
  "duties included",
  "assisted with",
];

function errorMessage(reason: unknown, fallback: string) {
  if (reason instanceof ApiError) {
    const payload = reason.payload;
    if (payload && typeof payload === "object") {
      const detail = (payload as { detail?: unknown }).detail;
      if (typeof detail === "string" && detail) return detail;
      const error = (payload as { error?: unknown }).error;
      if (error && typeof error === "object") {
        const providerDetail = (error as { detail?: unknown }).detail;
        if (typeof providerDetail === "string" && providerDetail) return providerDetail;
      }
    }
    return reason.message || fallback;
  }
  if (reason instanceof Error) return reason.message || fallback;
  return fallback;
}

function dateRange(start: string, end: string) {
  return [start.trim(), end.trim()].filter(Boolean).join(" – ");
}

function listText(items: string[]) {
  return items.join("\n");
}

function textList(value: string) {
  return value.split("\n");
}

function cleanList(items: string[]) {
  return items.map((item) => item.trim()).filter(Boolean);
}

function emptyContent(): GeneratedResumeContent {
  return {
    personal_information: { full_name: "", email: "", phone: "", location: "" },
    professional_title: "",
    professional_summary: "",
    technical_skills: [],
    work_experience: [],
    projects: [],
    education: [],
    certifications: [],
    languages: [],
  };
}

function asContent(value: GeneratedResumeContent | null | undefined): GeneratedResumeContent {
  const fallback = emptyContent();
  if (!value) return fallback;
  const person = value.personal_information ?? fallback.personal_information;
  return {
    personal_information: {
      full_name: person.full_name ?? "",
      email: person.email ?? "",
      phone: person.phone ?? "",
      location: person.location ?? "",
    },
    professional_title: value.professional_title ?? "",
    professional_summary: value.professional_summary ?? "",
    technical_skills: Array.isArray(value.technical_skills) ? value.technical_skills : [],
    work_experience: Array.isArray(value.work_experience)
      ? value.work_experience.map((item) => ({
          company: item.company ?? "",
          position: item.position ?? "",
          start_date: item.start_date ?? "",
          end_date: item.end_date ?? "",
          responsibilities: Array.isArray(item.responsibilities) ? item.responsibilities : [],
          achievements: Array.isArray(item.achievements) ? item.achievements : [],
        }))
      : [],
    projects: Array.isArray(value.projects)
      ? value.projects.map((item) => ({
          name: item.name ?? "",
          description: item.description ?? "",
          technologies: Array.isArray(item.technologies) ? item.technologies : [],
          contributions: Array.isArray(item.contributions) ? item.contributions : [],
        }))
      : [],
    education: Array.isArray(value.education)
      ? value.education.map((item) => ({
          institution: item.institution ?? "",
          degree: item.degree ?? "",
          field_of_study: item.field_of_study ?? "",
          start_date: item.start_date ?? "",
          end_date: item.end_date ?? "",
          details: Array.isArray(item.details) ? item.details : [],
        }))
      : [],
    certifications: Array.isArray(value.certifications) ? value.certifications : [],
    languages: Array.isArray(value.languages) ? value.languages : [],
  };
}

function cloneContent(value: GeneratedResumeContent): GeneratedResumeContent {
  const content = asContent(value);
  return {
    ...content,
    personal_information: { ...content.personal_information },
    technical_skills: [...content.technical_skills],
    work_experience: content.work_experience.map((item) => ({
      ...item,
      responsibilities: [...item.responsibilities],
      achievements: [...item.achievements],
    })),
    projects: content.projects.map((item) => ({
      ...item,
      technologies: [...item.technologies],
      contributions: [...item.contributions],
    })),
    education: content.education.map((item) => ({ ...item, details: [...item.details] })),
    certifications: [...content.certifications],
    languages: [...content.languages],
  };
}

function sanitizeContent(value: GeneratedResumeContent): GeneratedResumeContent {
  return {
    personal_information: {
      full_name: value.personal_information.full_name.trim(),
      email: value.personal_information.email.trim(),
      phone: value.personal_information.phone.trim(),
      location: value.personal_information.location.trim(),
    },
    professional_title: value.professional_title.trim(),
    professional_summary: value.professional_summary.trim(),
    technical_skills: cleanList(value.technical_skills),
    work_experience: value.work_experience.map((item) => ({
      company: item.company.trim(),
      position: item.position.trim(),
      start_date: item.start_date.trim(),
      end_date: item.end_date.trim(),
      responsibilities: cleanList(item.responsibilities),
      achievements: cleanList(item.achievements),
    })),
    projects: value.projects.map((item) => ({
      name: item.name.trim(),
      description: item.description.trim(),
      technologies: cleanList(item.technologies),
      contributions: cleanList(item.contributions),
    })),
    education: value.education.map((item) => ({
      institution: item.institution.trim(),
      degree: item.degree.trim(),
      field_of_study: item.field_of_study.trim(),
      start_date: item.start_date.trim(),
      end_date: item.end_date.trim(),
      details: cleanList(item.details),
    })),
    certifications: cleanList(value.certifications),
    languages: cleanList(value.languages),
  };
}

interface ContentCheck {
  id: string;
  title: string;
  detail: string;
}

function contentChecks(resume: GeneratedResume): ContentCheck[] {
  const content = asContent(resume.content);
  const checks: ContentCheck[] = [];
  const person = content.personal_information;

  if (!person.email.trim() || !person.phone.trim()) {
    checks.push({
      id: "contact",
      title: "Contact details may be incomplete",
      detail: "Recruiters and ATS parsers expect an email address and phone number near the top.",
    });
  }
  if (!person.location.trim()) {
    checks.push({
      id: "location",
      title: "No location listed",
      detail: "Add a city or “Remote” so location-based filters do not discard the resume.",
    });
  }
  if (!content.professional_summary.trim()) {
    checks.push({
      id: "summary-empty",
      title: "Summary is empty",
      detail: "A short summary helps a recruiter connect your background to the target role.",
    });
  } else if (content.professional_summary.trim().length < 80) {
    checks.push({
      id: "summary-short",
      title: "Summary is very short",
      detail: "Consider 2–3 sentences focused on the target role, using only facts from your CV.",
    });
  }

  const bullets = content.work_experience.flatMap((item) => [
    ...item.responsibilities,
    ...item.achievements,
  ]);
  const weak = bullets.filter((bullet) =>
    weakPhrases.some((phrase) => bullet.toLowerCase().includes(phrase)),
  );
  if (weak.length) {
    checks.push({
      id: "weak-bullets",
      title: `${weak.length} bullet${weak.length === 1 ? "" : "s"} use passive phrasing`,
      detail: "Replace phrases such as “responsible for” with an action and the result you delivered.",
    });
  }
  const longBullets = bullets.filter((bullet) => bullet.length > 240);
  if (longBullets.length) {
    checks.push({
      id: "long-bullets",
      title: `${longBullets.length} bullet${longBullets.length === 1 ? "" : "s"} are very long`,
      detail: "Shorten long bullets so they scan quickly and survive narrow ATS text exports.",
    });
  }
  if (!content.technical_skills.length) {
    checks.push({
      id: "skills-empty",
      title: "No technical skills listed",
      detail: "Add only skills that appear in your original CV so the tailored resume stays accurate.",
    });
  }
  if (!content.work_experience.length) {
    checks.push({
      id: "experience-empty",
      title: "No work experience listed",
      detail: "The backend preserved only experience found in your parsed CV. Check the source CV if this is unexpected.",
    });
  }
  if (
    resume.target_position.trim() &&
    content.professional_title.trim().toLowerCase() !==
      resume.target_position.trim().toLowerCase()
  ) {
    checks.push({
      id: "title-mismatch",
      title: "Professional title differs from the target position",
      detail: "Keep the headline aligned with the role you are applying for unless you intentionally changed it.",
    });
  }
  return checks.slice(0, 6);
}

function resumePlainText(resume: GeneratedResume) {
  const content = asContent(resume.content);
  const person = content.personal_information;
  const lines: string[] = [];
  lines.push(person.full_name || content.professional_title || resume.target_position);
  if (content.professional_title) lines.push(content.professional_title);
  const contact = [person.email, person.phone, person.location].filter(Boolean);
  if (contact.length) lines.push(contact.join(" · "));
  if (content.professional_summary) lines.push("", "SUMMARY", content.professional_summary);
  if (content.technical_skills.length)
    lines.push("", "SKILLS", content.technical_skills.join(", "));
  if (content.work_experience.length) {
    lines.push("", "EXPERIENCE");
    for (const item of content.work_experience) {
      lines.push("", [item.position, item.company].filter(Boolean).join(" · "));
      const dates = dateRange(item.start_date, item.end_date);
      if (dates) lines.push(dates);
      for (const bullet of [...item.responsibilities, ...item.achievements]) {
        lines.push(`- ${bullet}`);
      }
    }
  }
  if (content.projects.length) {
    lines.push("", "PROJECTS");
    for (const item of content.projects) {
      lines.push("", item.name);
      if (item.description) lines.push(item.description);
      if (item.technologies.length) lines.push(`Technologies: ${item.technologies.join(", ")}`);
      for (const bullet of item.contributions) lines.push(`- ${bullet}`);
    }
  }
  if (content.education.length) {
    lines.push("", "EDUCATION");
    for (const item of content.education) {
      const dates = dateRange(item.start_date, item.end_date);
      lines.push(
        "",
        [item.degree, item.field_of_study].filter(Boolean).join(", ") || item.institution,
        item.institution,
      );
      if (dates) lines.push(dates);
      for (const detail of item.details) lines.push(`- ${detail}`);
    }
  }
  if (content.certifications.length)
    lines.push("", "CERTIFICATIONS", ...content.certifications.map((item) => `- ${item}`));
  if (content.languages.length)
    lines.push("", "LANGUAGES", content.languages.join(", "));
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function StudioField({
  label,
  value,
  onChange,
  placeholder,
  multiline = false,
  wide = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  wide?: boolean;
}) {
  return (
    <label className={`field${wide ? " resume-editor-wide" : ""}`}>
      <span>{label}</span>
      {multiline ? (
        <textarea
          value={value}
          placeholder={placeholder}
          rows={4}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          value={value}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </label>
  );
}

function ResumePreview({ resume }: { resume: GeneratedResume }) {
  const content = asContent(resume.content);
  const person = content.personal_information;
  const contact = [person.email, person.phone, person.location].filter(Boolean);
  return (
    <article className="resume-paper">
      <header>
        <h2>{person.full_name || "Your name"}</h2>
        {content.professional_title && <p className="resume-paper-title">{content.professional_title}</p>}
        {contact.length > 0 && <p className="resume-paper-contact">{contact.join(" · ")}</p>}
      </header>
      {content.professional_summary && (
        <section>
          <h4>Summary</h4>
          <p>{content.professional_summary}</p>
        </section>
      )}
      {content.technical_skills.length > 0 && (
        <section>
          <h4>Skills</h4>
          <div className="resume-paper-tags">
            {content.technical_skills.map((skill, index) => (
              <span key={`${skill}-${index}`}>{skill}</span>
            ))}
          </div>
        </section>
      )}
      {content.work_experience.length > 0 && (
        <section>
          <h4>Experience</h4>
          {content.work_experience.map((item, index) => (
            <div className="resume-paper-entry" key={`experience-${index}`}>
              <div className="resume-paper-entry-head">
                <b>{[item.position, item.company].filter(Boolean).join(" · ") || "Role"}</b>
                {dateRange(item.start_date, item.end_date) && (
                  <small>{dateRange(item.start_date, item.end_date)}</small>
                )}
              </div>
              {item.responsibilities.length > 0 && (
                <ul>
                  {item.responsibilities.map((bullet, bulletIndex) => (
                    <li key={`responsibility-${bulletIndex}`}>{bullet}</li>
                  ))}
                </ul>
              )}
              {item.achievements.length > 0 && (
                <ul className="resume-paper-achievements">
                  {item.achievements.map((bullet, bulletIndex) => (
                    <li key={`achievement-${bulletIndex}`}>{bullet}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </section>
      )}
      {content.projects.length > 0 && (
        <section>
          <h4>Projects</h4>
          {content.projects.map((item, index) => (
            <div className="resume-paper-entry" key={`project-${index}`}>
              <div className="resume-paper-entry-head">
                <b>{item.name || "Project"}</b>
              </div>
              {item.description && <p>{item.description}</p>}
              {item.technologies.length > 0 && (
                <p className="resume-paper-tech">{item.technologies.join(" · ")}</p>
              )}
              {item.contributions.length > 0 && (
                <ul>
                  {item.contributions.map((bullet, bulletIndex) => (
                    <li key={`contribution-${bulletIndex}`}>{bullet}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </section>
      )}
      {content.education.length > 0 && (
        <section>
          <h4>Education</h4>
          {content.education.map((item, index) => (
            <div className="resume-paper-entry" key={`education-${index}`}>
              <div className="resume-paper-entry-head">
                <b>
                  {[item.degree, item.field_of_study].filter(Boolean).join(", ") ||
                    item.institution ||
                    "Education"}
                </b>
                {dateRange(item.start_date, item.end_date) && (
                  <small>{dateRange(item.start_date, item.end_date)}</small>
                )}
              </div>
              {item.institution && <p>{item.institution}</p>}
              {item.details.length > 0 && (
                <ul>
                  {item.details.map((detail, detailIndex) => (
                    <li key={`detail-${detailIndex}`}>{detail}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </section>
      )}
      {(content.certifications.length > 0 || content.languages.length > 0) && (
        <section className="resume-paper-columns">
          {content.certifications.length > 0 && (
            <div>
              <h4>Certifications</h4>
              <ul>
                {content.certifications.map((item, index) => (
                  <li key={`certification-${index}`}>{item}</li>
                ))}
              </ul>
            </div>
          )}
          {content.languages.length > 0 && (
            <div>
              <h4>Languages</h4>
              <ul>
                {content.languages.map((item, index) => (
                  <li key={`language-${index}`}>{item}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </article>
  );
}

function ResumeEditor({
  content,
  onChange,
}: {
  content: GeneratedResumeContent;
  onChange: (content: GeneratedResumeContent) => void;
}) {
  const update = (patch: Partial<GeneratedResumeContent>) => onChange({ ...content, ...patch });
  const updatePerson = (patch: Partial<GeneratedResumeContent["personal_information"]>) =>
    onChange({
      ...content,
      personal_information: { ...content.personal_information, ...patch },
    });
  const updateExperience = (index: number, patch: Partial<GeneratedExperience>) =>
    onChange({
      ...content,
      work_experience: content.work_experience.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    });
  const updateProject = (index: number, patch: Partial<GeneratedProject>) =>
    onChange({
      ...content,
      projects: content.projects.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    });
  const updateEducation = (index: number, patch: Partial<GeneratedEducation>) =>
    onChange({
      ...content,
      education: content.education.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    });

  return (
    <div className="resume-editor">
      <p className="resume-editor-note">
        Saved changes replace this generated version. Only add facts that are supported by your
        original CV, and review the wording before using it.
      </p>
      <section className="resume-editor-section">
        <h4>Personal information</h4>
        <div className="resume-editor-grid">
          <StudioField
            label="Full name"
            value={content.personal_information.full_name}
            onChange={(value) => updatePerson({ full_name: value })}
          />
          <StudioField
            label="Email"
            value={content.personal_information.email}
            onChange={(value) => updatePerson({ email: value })}
          />
          <StudioField
            label="Phone"
            value={content.personal_information.phone}
            onChange={(value) => updatePerson({ phone: value })}
          />
          <StudioField
            label="Location"
            value={content.personal_information.location}
            onChange={(value) => updatePerson({ location: value })}
          />
        </div>
        <StudioField
          label="Professional title"
          value={content.professional_title}
          onChange={(value) => update({ professional_title: value })}
          wide
        />
        <StudioField
          label="Professional summary"
          value={content.professional_summary}
          onChange={(value) => update({ professional_summary: value })}
          multiline
          wide
        />
      </section>

      <section className="resume-editor-section">
        <h4>Skills</h4>
        <StudioField
          label="Technical skills (one per line)"
          value={listText(content.technical_skills)}
          onChange={(value) => update({ technical_skills: textList(value) })}
          multiline
          wide
        />
      </section>

      <section className="resume-editor-section">
        <div className="resume-editor-section-head">
          <h4>Experience</h4>
          <button
            type="button"
            className="secondary"
            onClick={() =>
              update({
                work_experience: [
                  ...content.work_experience,
                  {
                    company: "",
                    position: "",
                    start_date: "",
                    end_date: "",
                    responsibilities: [],
                    achievements: [],
                  },
                ],
              })
            }
          >
            Add experience
          </button>
        </div>
        {content.work_experience.map((item, index) => (
          <div className="resume-editor-item" key={`experience-${index}`}>
            <div className="resume-editor-item-head">
              <b>Experience {index + 1}</b>
              <button
                type="button"
                className="text-button"
                onClick={() =>
                  update({
                    work_experience: content.work_experience.filter(
                      (_, itemIndex) => itemIndex !== index,
                    ),
                  })
                }
              >
                Remove
              </button>
            </div>
            <div className="resume-editor-grid">
              <StudioField
                label="Position"
                value={item.position}
                onChange={(value) => updateExperience(index, { position: value })}
              />
              <StudioField
                label="Company"
                value={item.company}
                onChange={(value) => updateExperience(index, { company: value })}
              />
              <StudioField
                label="Start date"
                value={item.start_date}
                onChange={(value) => updateExperience(index, { start_date: value })}
              />
              <StudioField
                label="End date"
                value={item.end_date}
                onChange={(value) => updateExperience(index, { end_date: value })}
              />
            </div>
            <StudioField
              label="Responsibilities (one per line)"
              value={listText(item.responsibilities)}
              onChange={(value) => updateExperience(index, { responsibilities: textList(value) })}
              multiline
              wide
            />
            <StudioField
              label="Achievements (one per line)"
              value={listText(item.achievements)}
              onChange={(value) => updateExperience(index, { achievements: textList(value) })}
              multiline
              wide
            />
          </div>
        ))}
      </section>

      <section className="resume-editor-section">
        <div className="resume-editor-section-head">
          <h4>Projects</h4>
          <button
            type="button"
            className="secondary"
            onClick={() =>
              update({
                projects: [
                  ...content.projects,
                  { name: "", description: "", technologies: [], contributions: [] },
                ],
              })
            }
          >
            Add project
          </button>
        </div>
        {content.projects.map((item, index) => (
          <div className="resume-editor-item" key={`project-${index}`}>
            <div className="resume-editor-item-head">
              <b>Project {index + 1}</b>
              <button
                type="button"
                className="text-button"
                onClick={() =>
                  update({
                    projects: content.projects.filter((_, itemIndex) => itemIndex !== index),
                  })
                }
              >
                Remove
              </button>
            </div>
            <div className="resume-editor-grid">
              <StudioField
                label="Project name"
                value={item.name}
                onChange={(value) => updateProject(index, { name: value })}
              />
              <StudioField
                label="Technologies (comma separated)"
                value={item.technologies.join(", ")}
                onChange={(value) =>
                  updateProject(index, {
                    technologies: value.split(",").map((part) => part.trimStart()),
                  })
                }
              />
            </div>
            <StudioField
              label="Description"
              value={item.description}
              onChange={(value) => updateProject(index, { description: value })}
              multiline
              wide
            />
            <StudioField
              label="Contributions (one per line)"
              value={listText(item.contributions)}
              onChange={(value) => updateProject(index, { contributions: textList(value) })}
              multiline
              wide
            />
          </div>
        ))}
      </section>

      <section className="resume-editor-section">
        <div className="resume-editor-section-head">
          <h4>Education</h4>
          <button
            type="button"
            className="secondary"
            onClick={() =>
              update({
                education: [
                  ...content.education,
                  {
                    institution: "",
                    degree: "",
                    field_of_study: "",
                    start_date: "",
                    end_date: "",
                    details: [],
                  },
                ],
              })
            }
          >
            Add education
          </button>
        </div>
        {content.education.map((item, index) => (
          <div className="resume-editor-item" key={`education-${index}`}>
            <div className="resume-editor-item-head">
              <b>Education {index + 1}</b>
              <button
                type="button"
                className="text-button"
                onClick={() =>
                  update({
                    education: content.education.filter(
                      (_, itemIndex) => itemIndex !== index,
                    ),
                  })
                }
              >
                Remove
              </button>
            </div>
            <div className="resume-editor-grid">
              <StudioField
                label="Institution"
                value={item.institution}
                onChange={(value) => updateEducation(index, { institution: value })}
              />
              <StudioField
                label="Degree"
                value={item.degree}
                onChange={(value) => updateEducation(index, { degree: value })}
              />
              <StudioField
                label="Field of study"
                value={item.field_of_study}
                onChange={(value) => updateEducation(index, { field_of_study: value })}
              />
              <StudioField
                label="Start date"
                value={item.start_date}
                onChange={(value) => updateEducation(index, { start_date: value })}
              />
              <StudioField
                label="End date"
                value={item.end_date}
                onChange={(value) => updateEducation(index, { end_date: value })}
              />
            </div>
            <StudioField
              label="Details (one per line)"
              value={listText(item.details)}
              onChange={(value) => updateEducation(index, { details: textList(value) })}
              multiline
              wide
            />
          </div>
        ))}
      </section>

      <section className="resume-editor-section">
        <h4>Additional</h4>
        <div className="resume-editor-grid">
          <StudioField
            label="Certifications (one per line)"
            value={listText(content.certifications)}
            onChange={(value) => update({ certifications: textList(value) })}
            multiline
          />
          <StudioField
            label="Languages (one per line)"
            value={listText(content.languages)}
            onChange={(value) => update({ languages: textList(value) })}
            multiline
          />
        </div>
      </section>
    </div>
  );
}

export function ResumeStudio({
  go,
  onShowCvFiles,
}: {
  go: (page: Page) => void;
  onShowCvFiles: () => void;
}) {
  const [sources, setSources] = useState<ResumeRecord[]>([]);
  const [generated, setGenerated] = useState<GeneratedResume[]>([]);
  const [jobs, setJobs] = useState<SavedApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [sourceResumeId, setSourceResumeId] = useState("");
  const [targetJobId, setTargetJobId] = useState("");
  const [targetPosition, setTargetPosition] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [additionalInstructions, setAdditionalInstructions] = useState("");
  const [externalConsent, setExternalConsent] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [formError, setFormError] = useState("");
  const [formMessage, setFormMessage] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<GeneratedResume | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<GeneratedResumeContent | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saveMessage, setSaveMessage] = useState("");
  const [copyMessage, setCopyMessage] = useState("");
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const generatingRef = useRef(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");
    Promise.all([getResumes(), listGeneratedResumes(), getApplications(1, 100)])
      .then(([resumeItems, generatedItems, applicationPage]) => {
        if (!active) return;
        setSources(resumeItems);
        setGenerated(generatedItems);
        setJobs(applicationPage.results);
        const firstParsed = resumeItems.find((item) => item.parse_status === "completed");
        if (firstParsed) setSourceResumeId(String(firstParsed.id));
        if (generatedItems.length) {
          const first = generatedItems[0];
          setSelectedId(first.id);
          setDetail(first);
        }
      })
      .catch((reason) => {
        if (active) setLoadError(errorMessage(reason, "Could not load Resume Studio."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const parsedSources = sources.filter((resume) => resume.parse_status === "completed");
  const selectedJob = jobs.find((job) => String(job.id) === targetJobId);
  const checks = useMemo(() => (detail ? contentChecks(detail) : []), [detail]);
  const sourceFilename = (id: number) =>
    sources.find((resume) => resume.id === id)?.original_filename ?? `CV #${id}`;
  const detailTargetJob = jobs.find((job) => job.id === detail?.target_job_id);

  const selectVersion = (resume: GeneratedResume) => {
    setSelectedId(resume.id);
    setDetail(resume);
    setEditing(false);
    setDraft(null);
    setSaveError("");
    setSaveMessage("");
    setCopyMessage("");
    setDeleteConfirmId(null);
  };

  const reloadGenerated = async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [resumeItems, generatedItems, applicationPage] = await Promise.all([
        getResumes(),
        listGeneratedResumes(),
        getApplications(1, 100),
      ]);
      setSources(resumeItems);
      setGenerated(generatedItems);
      setJobs(applicationPage.results);
      const stillThere = detail
        ? generatedItems.find((item) => item.id === detail.id)
        : undefined;
      const next = stillThere ?? generatedItems[0] ?? null;
      setDetail(next);
      setSelectedId(next?.id ?? null);
    } catch (reason) {
      setLoadError(errorMessage(reason, "Could not reload Resume Studio."));
    } finally {
      setLoading(false);
    }
  };

  const submitGeneration = async (event: FormEvent) => {
    event.preventDefault();
    if (generatingRef.current) return;
    const sourceId = Number(sourceResumeId);
    if (!sourceId) {
      setFormError("Choose a parsed CV to use as the source.");
      return;
    }
    if (!targetPosition.trim() && !targetJobId) {
      setFormError("Choose a saved job or enter a target position.");
      return;
    }
    const request: GenerateResumeRequest = {
      source_resume_id: sourceId,
      external_ai_consent: externalConsent,
    };
    if (targetJobId) request.target_job_id = Number(targetJobId);
    if (targetPosition.trim()) request.target_position = targetPosition.trim();
    if (jobDescription.trim()) request.job_description = jobDescription.trim();
    if (additionalInstructions.trim())
      request.additional_instructions = additionalInstructions.trim();

    generatingRef.current = true;
    setGenerating(true);
    setFormError("");
    setFormMessage("");
    try {
      const created = await generateResume(request);
      setGenerated((previous) => [created, ...previous.filter((item) => item.id !== created.id)]);
      setSelectedId(created.id);
      setDetail(created);
      setEditing(false);
      setDraft(null);
      setSaveError("");
      setSaveMessage("");
      setFormMessage(
        `Generated a tailored version for ${created.target_position}. Review the warnings and edit it before using it.`,
      );
    } catch (reason) {
      setFormError(errorMessage(reason, "Could not generate this resume version."));
    } finally {
      generatingRef.current = false;
      setGenerating(false);
    }
  };

  const startEditing = () => {
    if (!detail) return;
    setDraft(cloneContent(detail.content));
    setEditing(true);
    setSaveError("");
    setSaveMessage("");
  };

  const saveDraft = async () => {
    if (!detail || !draft) return;
    setSaveError("");
    setSaveMessage("");
    if (!draft.professional_title.trim()) {
      setSaveError("Add a professional title before saving.");
      return;
    }
    if (draft.projects.some((project) => !project.name.trim())) {
      setSaveError("Every project needs a name before saving.");
      return;
    }
    setSaving(true);
    try {
      const updated = await updateGeneratedResume(detail.id, {
        content: sanitizeContent(draft),
      });
      setDetail(updated);
      setGenerated((previous) =>
        previous.map((item) => (item.id === updated.id ? updated : item)),
      );
      setDraft(cloneContent(updated.content));
      setEditing(false);
      setSaveMessage("Changes saved to this generated version.");
    } catch (reason) {
      setSaveError(errorMessage(reason, "Could not save these changes."));
    } finally {
      setSaving(false);
    }
  };

  const removeVersion = async (id: number) => {
    if (deleting) return;
    setDeleting(true);
    setSaveError("");
    setSaveMessage("");
    try {
      await deleteGeneratedResume(id);
      const remaining = generated.filter((item) => item.id !== id);
      setGenerated(remaining);
      if (selectedId === id) {
        const next = remaining[0] ?? null;
        setSelectedId(next?.id ?? null);
        setDetail(next);
      }
      setDeleteConfirmId(null);
      setEditing(false);
      setDraft(null);
      setFormMessage("Generated version deleted.");
    } catch (reason) {
      setSaveError(errorMessage(reason, "Could not delete this generated version."));
    } finally {
      setDeleting(false);
    }
  };

  const copyResume = async () => {
    if (!detail) return;
    setCopyMessage("");
    try {
      await navigator.clipboard.writeText(resumePlainText(detail));
      setCopyMessage("Resume text copied to the clipboard.");
    } catch {
      setCopyMessage("Could not copy automatically. Select the preview text and copy it manually.");
    }
  };

  return (
    <div className="resume-studio">
      {loadError ? (
        <div className="card matching-empty" role="alert">
          {loadError}
          <button className="secondary" onClick={() => void reloadGenerated()}>
            Try again
          </button>
        </div>
      ) : loading ? (
        <div className="card matching-empty" role="status">
          Loading Resume Studio…
        </div>
      ) : (
        <>
          <section className="card resume-studio-builder">
            <div className="card-title">
              <div>
                <h3>Generate a tailored version</h3>
                <p>
                  The backend rewrites your parsed CV for a target role. It keeps your original CV
                  unchanged and only preserves facts supported by it.
                </p>
              </div>
            </div>
            {parsedSources.length === 0 ? (
              <div className="resume-studio-inline-empty">
                <p>
                  Resume generation needs a CV that has finished parsing. Upload a PDF or DOCX and
                  wait for parsing to complete.
                </p>
                <button className="secondary" onClick={onShowCvFiles}>
                  Go to CV files
                </button>
              </div>
            ) : (
              <form className="resume-studio-form" onSubmit={(event) => void submitGeneration(event)}>
                <div className="resume-editor-grid">
                  <label className="field">
                    <span>Source CV</span>
                    <select
                      value={sourceResumeId}
                      onChange={(event) => setSourceResumeId(event.target.value)}
                      disabled={generating}
                    >
                      <option value="">Choose a parsed CV</option>
                      {parsedSources.map((resume) => (
                        <option value={resume.id} key={resume.id}>
                          {resume.original_filename}
                          {resume.is_primary ? " (primary)" : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>Saved job (optional)</span>
                    <select
                      value={targetJobId}
                      onChange={(event) => {
                        setTargetJobId(event.target.value);
                        const job = jobs.find((item) => String(item.id) === event.target.value);
                        if (job && !targetPosition.trim()) setTargetPosition(job.title);
                      }}
                      disabled={generating}
                    >
                      <option value="">No saved job</option>
                      {jobs.map((job) => (
                        <option value={job.id} key={job.id}>
                          {job.title} · {job.company || "Unknown company"}
                        </option>
                      ))}
                    </select>
                  </label>
                  <StudioField
                    label="Target position"
                    value={targetPosition}
                    onChange={setTargetPosition}
                    placeholder={selectedJob?.title ?? "e.g. Senior Backend Engineer"}
                    wide
                  />
                  <StudioField
                    label="Job description (optional)"
                    value={jobDescription}
                    onChange={setJobDescription}
                    placeholder={
                      selectedJob
                        ? "Leave blank to use the saved job's stored description."
                        : "Paste the job description here for a closer match."
                    }
                    multiline
                    wide
                  />
                  <StudioField
                    label="Additional instructions (optional)"
                    value={additionalInstructions}
                    onChange={setAdditionalInstructions}
                    placeholder="e.g. Emphasise backend work and keep it to one page."
                    multiline
                    wide
                  />
                </div>
                <label className="resume-studio-consent">
                  <input
                    type="checkbox"
                    checked={externalConsent}
                    onChange={(event) => setExternalConsent(event.target.checked)}
                    disabled={generating}
                  />
                  <span>
                    Allow JobPilot to send this CV and job description to an external AI provider
                    when the backend is configured to use one.
                  </span>
                </label>
                {formError && (
                  <p className="resume-studio-error" role="alert">
                    {formError}
                  </p>
                )}
                {formMessage && (
                  <p className="resume-studio-success" role="status">
                    {formMessage}
                  </p>
                )}
                <div className="resume-studio-form-actions">
                  {selectedJob && (
                    <p>
                      Uses the saved job “{selectedJob.title}” at{" "}
                      {selectedJob.company || "an unknown company"}.
                    </p>
                  )}
                  <button className="primary" type="submit" disabled={generating}>
                    {generating ? "Generating tailored resume…" : "Generate resume"}
                  </button>
                </div>
                {generating && (
                  <div className="resume-studio-progress" role="status">
                    <span />
                    <p>
                      The backend is generating and checking the resume. This can take a little
                      while; you can leave this page open.
                    </p>
                  </div>
                )}
              </form>
            )}
          </section>

          <div className="resume-studio-layout">
            <div className="resume-studio-main">
              <section className="card resume-studio-versions">
                <div className="card-title">
                  <div>
                    <h3>Generated versions</h3>
                    <p>Saved versions are private to your account.</p>
                  </div>
                  <span className="pill">{generated.length}</span>
                </div>
                {generated.length === 0 ? (
                  <div className="resume-studio-inline-empty">
                    <p>
                      No generated versions yet. Pick a parsed CV and a target role above to create
                      the first one.
                    </p>
                  </div>
                ) : (
                  <div className="resume-version-list">
                    {generated.map((resume) => {
                      const job = jobs.find((item) => item.id === resume.target_job_id);
                      return (
                        <button
                          type="button"
                          className={`resume-version${selectedId === resume.id ? " active" : ""}`}
                          key={resume.id}
                          onClick={() => selectVersion(resume)}
                          aria-pressed={selectedId === resume.id}
                          disabled={saving || deleting}
                        >
                          <span>
                            <b>{resume.target_position}</b>
                            <small>
                              {job
                                ? `${job.title} · ${job.company || "Unknown company"}`
                                : "No saved job attached"}
                            </small>
                          </span>
                          <span className="resume-version-meta">
                            <small>{new Date(resume.created_at).toLocaleDateString()}</small>
                            {resume.warnings.length > 0 && (
                              <em>
                                {resume.warnings.length} warning
                                {resume.warnings.length === 1 ? "" : "s"}
                              </em>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {detail ? (
                <section className="card resume-studio-detail">
                  <div className="card-title">
                    <div>
                      <h3>{detail.target_position}</h3>
                      <p>
                        Source: {sourceFilename(detail.source_resume_id)} · Updated{" "}
                        {new Date(detail.updated_at).toLocaleString()}
                      </p>
                    </div>
                    <div className="resume-studio-detail-actions">
                      {editing ? (
                        <>
                          <button
                            className="secondary"
                            type="button"
                            disabled={saving}
                            onClick={() => {
                              setEditing(false);
                              setDraft(null);
                              setSaveError("");
                            }}
                          >
                            Cancel
                          </button>
                          <button
                            className="primary"
                            type="button"
                            disabled={saving}
                            onClick={() => void saveDraft()}
                          >
                            {saving ? "Saving…" : "Save changes"}
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            className="secondary"
                            type="button"
                            onClick={() => {
                              void copyResume();
                            }}
                          >
                            Copy text
                          </button>
                          <button className="secondary" type="button" onClick={startEditing}>
                            Edit content
                          </button>
                          <button
                            className="secondary"
                            type="button"
                            onClick={() => setDeleteConfirmId(detail.id)}
                          >
                            Delete
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  {saveError && (
                    <p className="resume-studio-error" role="alert">
                      {saveError}
                    </p>
                  )}
                  {saveMessage && (
                    <p className="resume-studio-success" role="status">
                      {saveMessage}
                    </p>
                  )}
                  {copyMessage && (
                    <p className="resume-studio-success" role="status">
                      {copyMessage}
                    </p>
                  )}
                  {deleteConfirmId === detail.id && (
                    <div className="resume-studio-delete">
                      <p>Delete this generated version? This cannot be undone.</p>
                      <button
                        className="secondary"
                        type="button"
                        onClick={() => setDeleteConfirmId(null)}
                        disabled={deleting}
                      >
                        Cancel
                      </button>
                      <button
                        className="secondary"
                        type="button"
                        onClick={() => void removeVersion(detail.id)}
                        disabled={deleting}
                      >
                        {deleting ? "Deleting…" : "Delete version"}
                      </button>
                    </div>
                  )}
                  <div className="resume-studio-detail-body">
                    {editing && draft ? (
                      <ResumeEditor content={draft} onChange={setDraft} />
                    ) : (
                      <ResumePreview resume={detail} />
                    )}
                  </div>
                </section>
              ) : (
                <div className="card matching-empty">
                  Select a generated version to preview and edit it.
                </div>
              )}
            </div>

            <aside className="resume-studio-side">
              {detail ? (
                <>
                  <section className="card resume-studio-panel">
                    <h4>Backend warnings</h4>
                    {detail.warnings.length ? (
                      <ul className="resume-review-list">
                        {detail.warnings.map((warning, index) => (
                          <li key={`${index}-${warning}`}>{warning}</li>
                        ))}
                      </ul>
                    ) : (
                      <p>The backend reported no grounding warnings for this version.</p>
                    )}
                  </section>

                  {detail.changes_summary && (
                    <section className="card resume-studio-panel">
                      <h4>What changed</h4>
                      <p>{detail.changes_summary}</p>
                    </section>
                  )}

                  <section className="card resume-studio-panel">
                    <h4>Content checks</h4>
                    {checks.length ? (
                      <ul className="resume-review-list">
                        {checks.map((check) => (
                          <li key={check.id}>
                            <b>{check.title}</b>
                            <span>{check.detail}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p>No content issues were detected by the local checks.</p>
                    )}
                    <small>
                      These checks inspect the generated content itself. JobPilot does not provide
                      an ATS score.
                    </small>
                  </section>

                  <section className="card resume-studio-panel">
                    <h4>Version details</h4>
                    <dl className="resume-studio-meta">
                      <div>
                        <dt>Target role</dt>
                        <dd>{detail.target_position}</dd>
                      </div>
                      <div>
                        <dt>Saved job</dt>
                        <dd>
                          {detailTargetJob
                            ? `${detailTargetJob.title} · ${detailTargetJob.company || "Unknown company"}`
                            : "None"}
                        </dd>
                      </div>
                      <div>
                        <dt>Source CV</dt>
                        <dd>{sourceFilename(detail.source_resume_id)}</dd>
                      </div>
                      <div>
                        <dt>Created</dt>
                        <dd>{new Date(detail.created_at).toLocaleString()}</dd>
                      </div>
                    </dl>
                  </section>
                </>
              ) : null}

              <section className="card resume-studio-panel resume-studio-panel-note">
                <h4>Version selection</h4>
                <p>
                  Generated versions are saved to your history, but the backend does not yet
                  expose an endpoint to mark one as primary or attach it to applications. Use your
                  uploaded CV for matching and application preparation.
                </p>
              </section>

              <section className="card resume-studio-panel resume-studio-panel-note">
                <h4>Download and export</h4>
                <p>
                  The backend has no generated-resume download endpoint yet, so JobPilot does not
                  show a fake download button. You can review, edit, and copy the generated text
                  here.
                </p>
              </section>

              <button className="secondary resume-studio-link" onClick={() => go("applications")}>
                Open saved applications
              </button>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
