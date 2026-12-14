import { apiClient } from "../../services/api/client";

export interface GeneratedPersonalInformation {
  full_name: string;
  email: string;
  phone: string;
  location: string;
}

export interface GeneratedExperience {
  company: string;
  position: string;
  start_date: string;
  end_date: string;
  responsibilities: string[];
  achievements: string[];
}

export interface GeneratedProject {
  name: string;
  description: string;
  technologies: string[];
  contributions: string[];
}

export interface GeneratedEducation {
  institution: string;
  degree: string;
  field_of_study: string;
  start_date: string;
  end_date: string;
  details: string[];
}

export interface GeneratedResumeContent {
  personal_information: GeneratedPersonalInformation;
  professional_title: string;
  professional_summary: string;
  technical_skills: string[];
  work_experience: GeneratedExperience[];
  projects: GeneratedProject[];
  education: GeneratedEducation[];
  certifications: string[];
  languages: string[];
}

export interface GeneratedResume {
  id: number;
  source_resume_id: number;
  target_job_id: number | null;
  target_position: string;
  job_description: string;
  additional_instructions: string;
  content: GeneratedResumeContent;
  changes_summary: string;
  warnings: string[];
  created_at: string;
  updated_at: string;
}

export interface GenerateResumeRequest {
  source_resume_id: number;
  target_position?: string;
  target_job_id?: number;
  job_description?: string;
  additional_instructions?: string;
  external_ai_consent?: boolean;
}

export interface UpdateGeneratedResumeRequest {
  target_position?: string;
  job_description?: string;
  additional_instructions?: string;
  content?: GeneratedResumeContent;
}

export function listGeneratedResumes() {
  return apiClient.get<GeneratedResume[]>("/api/resumes/generated/");
}

export function getGeneratedResume(id: number) {
  return apiClient.get<GeneratedResume>(`/api/resumes/generated/${id}/`);
}

export function generateResume(request: GenerateResumeRequest) {
  return apiClient.post<GeneratedResume>("/api/resumes/generate/", request);
}

export function updateGeneratedResume(id: number, request: UpdateGeneratedResumeRequest) {
  return apiClient.patch<GeneratedResume>(`/api/resumes/generated/${id}/`, request);
}

export function deleteGeneratedResume(id: number) {
  return apiClient.delete(`/api/resumes/generated/${id}/`);
}
