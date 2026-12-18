export function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object'
    && error !== null
    && 'code' in error
    && (error as { code: unknown }).code === 11000;
}

export function isValidationError(error: unknown): boolean {
  return error instanceof Error && error.name === 'ValidationError';
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : '';
}

export function nodeErrorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}
