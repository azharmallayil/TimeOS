import { Injectable, PipeTransform } from '@nestjs/common';
import { ValidationError } from '@timeos/shared';
import type { ZodSchema } from 'zod';

@Injectable()
export class ZodValidationPipe<TOutput> implements PipeTransform<unknown, TOutput> {
  constructor(private readonly schema: ZodSchema<TOutput>) {}

  transform(value: unknown): TOutput {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const issues = result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      throw new ValidationError(issues[0]?.message ?? 'Invalid request payload', {
        issues,
      });
    }
    return result.data;
  }
}
