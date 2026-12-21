import { z } from "zod";
import dotenv from "dotenv";

dotenv.config();

export const jobSearchSchema = z.object({
  searchText: z.string().max(100).optional(),
  hospital: z.string().max(100).optional(),
  location: z.string().max(100).optional(),
  type: z.enum(["Full-time", "Part-time", "Contract", "Internship"]).optional(),
  salary: z.string().max(30).optional(),
  status: z.enum(["OPEN", "CLOSED"]).optional(),
}).strict();

export const profileUpdateSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  // Accepted for compatibility with profile clients/tests, but removed before
  // updates and never persisted through this route.
  password: z.string().max(256).optional(),
  resetPasswordToken: z.string().max(256).optional(),
  resetPasswordExpires: z.union([z.string(), z.date()]).optional(),
  age: z.union([z.coerce.number().min(0).max(120), z.literal("")]).optional(),
  bio: z.string().max(500).optional(),
  firstName: z.string().min(1).max(100).optional(),
  lastName: z.string().min(1).max(100).optional(),
  contactNumber: z.string().max(30).optional(),
  address: z.string().max(300).optional(),
  location: z.string().max(300).optional(),
  school: z.string().max(200).optional(),
  fieldOfStudy: z.string().max(200).optional(),
  field_of_study: z.string().max(200).optional(),
  currentInstitute: z.string().max(200).optional(),
  higherEducation: z.enum(["yes", "no"]).optional(),
  photoUrl: z.string().url().max(2048).optional(),
}).strict();

export const storageUrlSchema = z.string().url().refine((url) => {
  const parsed = new URL(url);
  let approvedHost = process.env.APPROVED_STORAGE_HOST;
  if (!approvedHost && process.env.SUPABASE_URL) {
    approvedHost = new URL(process.env.SUPABASE_URL).hostname;
  }
  return parsed.protocol === "https:" && !!approvedHost && parsed.hostname === approvedHost;
}, "Invalid storage URL");

export const doctorCvSchema = z.object({
  resumeRawUrl: storageUrlSchema,
  yourName: z.string().min(1).max(200),
  professionalTitle: z.string().max(200).optional(),
  currentLocation: z.string().max(200).optional(),
  careerSummary: z.string().max(5000).optional(),
  contactPhone: z.string().max(30).optional(),
  contactEmail: z.string().email().max(254).optional(),
  medicalDegree: z.string().max(200).optional(),
  university: z.string().max(200).optional(),
  specialization: z.string().max(200).optional(),
  experience: z.string().max(500).optional(),
  medicalLicenseNumber: z.string().max(100).optional(),
  medicalLicenseIssuer: z.string().max(200).optional(),
  jobTitle: z.string().max(200).optional(),
  hospitalInstitution: z.string().max(200).optional(),
  employmentPeriod: z.string().max(100).optional(),
  certificationInput: z.union([z.string().max(5000), z.array(z.string().max(500))]).optional(),
  userId: z.string().min(1).max(100).optional(),
}).strict();

export const medicalCvSchema = z.object({
  userId: z.string().min(1).max(100),
  data: z.object({
    resumeRawUrl: storageUrlSchema,
  }).passthrough(),
  templateId: z.string().max(100).optional(),
}).strict();

export const applicationStatusSchema = z.object({
  status: z.enum(["applied", "phone-screen", "interview-scheduled", "in-review", "final-interview", "offer", "rejected", "withdrawn"]),
  recruiterFeedback: z.string().max(2000).optional(),
}).strict();
