const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isEmail(value: string): boolean {
  return EMAIL_PATTERN.test(value);
}

export function isUserType(value: unknown): value is 'job_seeker' | 'employer' {
  return value === 'job_seeker' || value === 'employer';
}

export function isAdminRole(value: unknown): value is 'admin' | 'superadmin' {
  return value === 'admin' || value === 'superadmin';
}

export function queryString(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map((item) => String(item)).join(',');
  return undefined;
}
