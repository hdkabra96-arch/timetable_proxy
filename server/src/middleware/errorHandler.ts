import type { NextFunction, Request, Response } from 'express';

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  const message = err instanceof Error ? err.message : 'Internal server error';
  const status =
    message.includes('not found')
      ? 404
      : message.includes('UNIQUE') || message.includes('duplicate') || message.includes('already')
      ? 409
      : message.includes('Cannot') || message.includes('Validation') || message.includes('Invalid')
      ? 400
      : 500;

  if (status === 500) {
    console.error('[SchoolFlow API Error]', err);
  }
  res.status(status).json({ error: message });
}
