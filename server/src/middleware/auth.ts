import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { createClient } from '@supabase/supabase-js';
import type { RoleCode, User } from '@schoolflow/shared';
import { config } from '../config.js';
import { getDb } from '../db/index.js';

export interface AuthenticatedUser extends Omit<User, 'school_id'> {
  school_id: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
  isPlatformSuperAdmin?: boolean;
  activeAcademicYearId?: string;
}

export interface JwtPayload {
  sub: string;
  school_id: string | null;
  role_code: RoleCode;
}

export function signAppToken(user: User): string {
  const payload: JwtPayload = {
    sub: user.id,
    school_id: user.school_id,
    role_code: user.role_code,
  };
  return jwt.sign(payload, config.jwtSecret, { expiresIn: '7d' });
}

export async function authenticate(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : (req.query.token as string | undefined);
    if (!token) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const db = await getDb();
    let user: User | null = null;

    // Try app JWT first
    try {
      const decoded = jwt.verify(token, config.jwtSecret) as JwtPayload;
      user = await db.getUserById(decoded.sub);
    } catch {
      // Fallback: if Supabase mode is active, verify Supabase Auth JWT
      if (config.dataProvider === 'supabase' && config.supabaseUrl && config.supabaseServiceRoleKey) {
        const sb = createClient(config.supabaseUrl, config.supabaseServiceRoleKey);
        const { data, error } = await sb.auth.getUser(token);
        if (!error && data.user) {
          user = await db.getUserByAuthId(data.user.id);
        }
      }
    }

    if (!user || !user.is_active) {
      res.status(401).json({ error: 'Invalid or inactive session.' });
      return;
    }

    // Super Admin can optionally impersonate any school workspace via X-Impersonate-School-Id
    const impersonateId = req.headers['x-impersonate-school-id'] as string | undefined;
    if (user.role_code === 'super_admin') {
      req.isPlatformSuperAdmin = true;
      if (impersonateId) {
        const targetSchool = await db.getSchoolById(impersonateId);
        if (!targetSchool) {
          res.status(404).json({ error: 'Target school not found.' });
          return;
        }
        user = { ...user, school_id: targetSchool.id };
      }
    }

    req.user = { ...user, school_id: user.school_id ?? '' };
    if (req.user.school_id) {
      const years = await db.list<{ id: string; is_active: boolean }>('academic_years', req.user.school_id);
      const headerYearId = req.headers['x-academic-year-id'] as string | undefined;
      const queryYearId = req.query.academic_year_id as string | undefined;
      const requestedYearId = headerYearId || queryYearId;
      if (requestedYearId) {
        const belongsToSchool = years.some((y) => y.id === requestedYearId);
        if (!belongsToSchool) {
          res.status(403).json({ error: 'Forbidden: Academic year does not belong to your school.' });
          return;
        }
        req.activeAcademicYearId = requestedYearId;
      } else {
        const activeYear = years.find((y) => y.is_active) ?? years[0];
        req.activeAcademicYearId = activeYear?.id;
      }
    }

    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...roles: RoleCode[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.user.role_code === 'super_admin') {
      next();
      return;
    }
    if (!roles.includes(req.user.role_code)) {
      res.status(403).json({ error: `Forbidden: requires role ${roles.join(' or ')}.` });
      return;
    }
    next();
  };
}

export async function checkSchoolSubscriptionAccess(schoolId: string): Promise<{
  allowed: boolean;
  status: 'trial' | 'active' | 'expired' | 'suspended';
  billingCycle?: 'trial' | 'monthly' | 'annual';
  planName?: string;
  trialEndsAt?: string;
  currentPeriodEnd?: string;
  daysRemaining?: number;
  message?: string;
}> {
  const db = await getDb();
  const sub = await db.getSchoolSubscription(schoolId);
  if (!sub) {
    return { allowed: true, status: 'trial', billingCycle: 'trial', planName: '7-Day Free Trial', daysRemaining: 7 };
  }
  if (sub.status === 'suspended') {
    return {
      allowed: false,
      status: 'suspended',
      billingCycle: sub.billing_cycle,
      planName: sub.plan_name,
      daysRemaining: 0,
      message: 'This school workspace is currently suspended. Contact platform support.',
    };
  }
  const nowMs = Date.now();
  if (sub.status === 'trial') {
    const trialEndMs = Date.parse(sub.trial_ends_at);
    const daysRemaining = Number.isNaN(trialEndMs) ? 7 : Math.max(0, Math.ceil((trialEndMs - nowMs) / 86400_000));
    if (!Number.isNaN(trialEndMs) && nowMs > trialEndMs) {
      await db.upsertSchoolSubscription({ school_id: schoolId, status: 'expired' });
      return {
        allowed: false,
        status: 'expired',
        billingCycle: sub.billing_cycle,
        planName: sub.plan_name,
        trialEndsAt: sub.trial_ends_at,
        currentPeriodEnd: sub.current_period_end,
        daysRemaining: 0,
        message: 'Your 7-day free trial has ended. Please activate a Monthly or Full-Year subscription plan to continue.',
      };
    }
    return {
      allowed: true,
      status: 'trial',
      billingCycle: sub.billing_cycle,
      planName: sub.plan_name,
      trialEndsAt: sub.trial_ends_at,
      currentPeriodEnd: sub.current_period_end,
      daysRemaining,
    };
  }
  if (sub.status === 'active') {
    const periodEndMs = Date.parse(sub.current_period_end);
    const daysRemaining = Number.isNaN(periodEndMs) ? 30 : Math.max(0, Math.ceil((periodEndMs - nowMs) / 86400_000));
    if (!Number.isNaN(periodEndMs) && nowMs > periodEndMs) {
      await db.upsertSchoolSubscription({ school_id: schoolId, status: 'expired' });
      return {
        allowed: false,
        status: 'expired',
        billingCycle: sub.billing_cycle,
        planName: sub.plan_name,
        trialEndsAt: sub.trial_ends_at,
        currentPeriodEnd: sub.current_period_end,
        daysRemaining: 0,
        message: 'Your subscription period has ended. Please renew your Monthly or Full-Year plan to continue.',
      };
    }
    return {
      allowed: true,
      status: 'active',
      billingCycle: sub.billing_cycle,
      planName: sub.plan_name,
      trialEndsAt: sub.trial_ends_at,
      currentPeriodEnd: sub.current_period_end,
      daysRemaining,
    };
  }
  return {
    allowed: false,
    status: 'expired',
    billingCycle: sub.billing_cycle,
    planName: sub.plan_name,
    trialEndsAt: sub.trial_ends_at,
    currentPeriodEnd: sub.current_period_end,
    daysRemaining: 0,
    message: 'Your 7-day free trial or subscription has expired. Please contact platform support to activate a Monthly or Full-Year plan.',
  };
}

export async function requireActiveSubscription(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!req.user.school_id) {
      res.status(400).json({ error: 'School context required. Super Admin must pass X-Impersonate-School-Id header for school-scoped endpoints.' });
      return;
    }
    if (req.user.role_code === 'super_admin') {
      next();
      return;
    }
    const access = await checkSchoolSubscriptionAccess(req.user.school_id);
    if (!access.allowed) {
      res.status(access.status === 'suspended' ? 403 : 402).json({
        error: access.message,
        code: access.status === 'suspended' ? 'SCHOOL_SUSPENDED' : 'SUBSCRIPTION_EXPIRED',
      });
      return;
    }
    next();
  } catch (err) {
    next(err);
  }
}
