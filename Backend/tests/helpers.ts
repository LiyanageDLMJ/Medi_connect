import os from 'os';
import jwt from 'jsonwebtoken';
import mongoose, { Types } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import User from '../src/models/UserModel';
import Doctor from '../src/models/DoctorModel';
import Recruiter from '../src/models/RecruiterModel';
import EducationalInstitute from '../src/models/EducationalInstituteModel';
import Job from '../src/models/Job';
import JobApplication from '../src/models/JobApplication';
import AuditLog from '../src/models/AuditLog';

let server: MongoMemoryReplSet;

// A real MongoDB that lives in memory and is thrown away after the tests
export const startDatabase = async () => {
  server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  // The MongoDB driver loads 'os' with a dynamic import, which Jest blocks, so it is passed in here
  await mongoose.connect(server.getUri(), { runtimeAdapters: { os } });
  await AuditLog.createCollection();
};
export const clearDatabase = () => mongoose.connection.dropDatabase();
export const stopDatabase = async () => {
  await mongoose.disconnect();
  await server?.stop();
};

export const tokenFor = (user: { _id: unknown; userType?: unknown }, options: jwt.SignOptions = { expiresIn: '1h' }) =>
  jwt.sign({ id: String(user._id), userType: user.userType }, process.env.JWT_SECRET as string, options);

export const bearer = (user: { _id: unknown; userType?: unknown }) => `Bearer ${tokenFor(user)}`;

export const HASH = '$2b$10$not.a.real.hash.only.used.to.look.for.leaks';
export const RESET_TOKEN = 'reset-token-that-must-not-leak';

let count = 0;
// The models are untyped, so the results are returned as any
export const createDoctor = (fields = {}): Promise<any> =>
  Doctor.create({
    name: 'Test Doctor', email: `doctor${++count}@example.com`, password: HASH, resetPasswordToken: RESET_TOKEN,
    resetPasswordExpires: new Date(), age: 40, profession: 'Physician', specialty: 'Cardiology',
    location: 'Colombo', higherEducation: 'yes', ...fields,
  });
export const createRecruiter = (): Promise<any> =>
  Recruiter.create({
    email: `recruiter${++count}@example.com`, password: HASH, companyName: 'Test Hospital',
    companyType: 'hospital', position: 'HR', contactNumber: '0110000000',
  });
export const createInstitute = (): Promise<any> =>
  EducationalInstitute.create({
    name: `Institute ${++count}`, instituteName: `Institute ${count}`, email: `institute${count}@example.com`,
    password: HASH, instituteType: 'medical_college', accreditation: 'UGC', establishedYear: 1990,
  });
export const createJob = (recruiterId: unknown) =>
  Job.create({
    jobId: String(++count), recruiterId: String(recruiterId), title: 'Doctor', department: 'Cardiology',
    jobType: 'Full-Time', hospitalName: 'Test Hospital', location: 'Colombo', description: 'x',
    requirements: 'x', applicationDeadline: new Date(),
  });
export const createApplication = (userId: unknown, jobId: unknown, cv: string) =>
  JobApplication.create({
    jobId: jobId as Types.ObjectId, userId: userId as Types.ObjectId, name: 'Test Doctor',
    email: 'doctor@example.com', phone: '0770000000', experience: '5', cv,
  });

export { User };
