// Fields that must never leave the server (MC-TSP-04 statement 3).
export const SENSITIVE_FIELDS = [
  'password',
  'resetPasswordToken',
  'resetPasswordExpires',
  'resetPasswordLastSentAt',
] as const;

const sensitive = new Set<string>(SENSITIVE_FIELDS);

// Used as the Express "json replacer", so it applies to every res.json() call.
export const dropSensitiveFields = (key: string, value: unknown) =>
  sensitive.has(key) ? undefined : value;

// What one user may see of another user's profile. Contact details are left out.
const PUBLIC_PROFILE_FIELDS = [
  '_id', 'name', 'userType', 'photoUrl', 'bio', 'location', 'createdAt',
  'profession', 'specialty', 'higherEducation',
  'school', 'currentInstitute', 'fieldOfStudy',
  'companyName', 'companyType', 'position',
  'instituteName', 'instituteType',
];

export const toPublicProfile = (user: Record<string, any>) =>
  Object.fromEntries(
    PUBLIC_PROFILE_FIELDS.filter((field) => user[field] !== undefined).map((field) => [field, user[field]])
  );
