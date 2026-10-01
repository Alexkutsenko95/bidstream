import type { ZodType } from 'zod';
import { ApiError, NetworkError } from '../api/client';

export type FieldErrors = Partial<Record<string, string>>;

/** Runs the same schema the API runs, and returns the first message per field. */
export function validate<T>(
  schema: ZodType<T>,
  input: unknown,
): { data: T; errors: null } | { data: null; errors: FieldErrors } {
  const result = schema.safeParse(input);
  if (result.success) return { data: result.data, errors: null };
  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const path = issue.path.join('.');
    errors[path] ??= issue.message;
  }
  return { data: null, errors };
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError || error instanceof NetworkError) return error.message;
  return 'Something went wrong. Please try again.';
}
