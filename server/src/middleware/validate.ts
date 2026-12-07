import type { NextFunction, Request, Response } from 'express';
import type { ZodSchema } from 'zod';

export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const details = parsed.error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      }));
      const summary = details
        .map((d) => (d.path ? `${d.path.replace(/_/g, ' ')}: ${d.message}` : d.message))
        .join('; ');
      res.status(400).json({
        error: summary || 'Validation failed',
        details,
      });
      return;
    }
    req.body = parsed.data;
    next();
  };
}
