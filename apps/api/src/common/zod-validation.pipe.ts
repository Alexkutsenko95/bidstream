import { BadRequestException, type PipeTransform } from '@nestjs/common';
import { ErrorCode } from '@bidstream/shared';
import type { ZodType } from 'zod';

/** Validates with the same schema the web client uses, so both sides agree on what is valid. */
export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw new BadRequestException({
        code: ErrorCode.ValidationFailed,
        message: 'Request validation failed',
        details: result.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }
    return result.data;
  }
}
