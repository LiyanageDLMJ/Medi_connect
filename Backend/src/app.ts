import express from "express";
import cors from "cors";
import router from "./Routes/PhysicianRoutes/BasicRoutes";
import CvDocRouter from "./Routes/PhysicianRoutes/CvDoctorRoutes";
import RecuiterJobPost from "./Routes/RecuiterRoutes/JobPostRoutes";
import JobSearch from "./Routes/PhysicianRoutes/JobSearchRoutes";
import jobApplicationRoutes from "./Routes/PhysicianRoutes/jobApplicationRoutes";
import chatUploadRoutes from './Routes/ChatUploadRoutes';
import profilePhotoRoutes from './Routes/ProfilePhotoRoutes';
import DegreeApplicationRoutes from "./Routes/PhysicianRoutes/degreeApplicationRoutes";
import viewDegreeApplicationRoutes from "./Routes/EducationRoutes/ViewDegreeApplicationRoutes";
import degreeListingRoutes from './Routes/EducationRoutes/DegreeListingRoutes';
import higherEducationRoutes from './Routes/EducationRoutes/higherEducationRoutes';
import jobApplicationContolByRecuiterRoutes from './Routes/RecuiterRoutes/jobApplicationcontolByRecuiterRoutes';
import path from "path";
import LoginRegisterRoutes from "./Routes/LoginRegisterRoutes";
import userListRoutes from "./Routes/UserListRoutes";
import recruiterCandidateRoutes from "./Routes/RecuiterRoutes/CandidateRoutes";
import medicalCvRoutes from "./Routes/MedicalStudentRoutes/medicalCvRoutes";
import fileRoutes from "./Routes/FileRoutes";
import { getConfig } from "./Config/env";
import { errorHandler, notFound } from "./middleware/errorHandler";
import { requireHttps, securityHeaders } from "./middleware/security";
import { requireAuth } from "./middleware/requireAuth";
import { apiLimiter, authLimiter } from "./middleware/rateLimiters";
import { dropSensitiveFields } from "./utils/sensitiveFields";

const app = express();

// C-04 response protection. These run before every route.
if (getConfig().trustProxy) app.set("trust proxy", 1);
app.set("json replacer", dropSensitiveFields);
app.use(securityHeaders);
app.use(requireHttps);

app.use(cors({
  origin: [getConfig().frontendUrl],
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

// Middleware to parse JSON (C-05: tight body cap; files go through Multer)
app.use(express.json({ limit: '1mb' }));

// Middleware for parsing URL-encoded data
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

app.use("/auth", authLimiter, LoginRegisterRoutes);
// Degree listing images are public catalogue content, shown by the frontend on another origin
app.use('/image', (_req, res, next) => {
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  next();
}, express.static(path.join(__dirname, "../image")));

// Routes below need a session token. Public routes go above.
app.use(requireAuth);
// C-05: 100 requests per 15 minutes per verified user across all API routes.
app.use(apiLimiter);

app.use("/api", router);
app.use("/CvdoctorUpdate", CvDocRouter);
app.use("/JobPost", RecuiterJobPost);
app.use("/JobSearch", JobSearch);
app.use("/JobApplication", jobApplicationRoutes);
app.use('/profile', require('./Routes/ProfileRoutes').default);
app.use('/profile-photo', profilePhotoRoutes);
app.use('/chat', chatUploadRoutes);
app.use('/messages', require('./Routes/MessageRoutes').default);
app.use('/users', userListRoutes);
app.use("/degrees", degreeListingRoutes);
app.use("/higherDegrees", higherEducationRoutes);
app.use('/degreeApplications', DegreeApplicationRoutes);
app.use('/viewDegreeApplications', viewDegreeApplicationRoutes);
app.use('/jobApplicationControl', jobApplicationContolByRecuiterRoutes);
app.use('/api/recruiter/candidates', recruiterCandidateRoutes);
// Uploaded CVs and chat files: signed-in, authorized downloads only
app.use('/files', fileRoutes);
app.use('/medicalStudentCv', medicalCvRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
