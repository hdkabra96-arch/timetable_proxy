import React, { createContext, useContext, useEffect, useState } from 'react';
import type { AcademicYear, School, User } from '@schoolflow/shared';
import {
  apiRequest,
  getAuthToken,
  getImpersonateSchoolId,
  setAuthToken,
  setImpersonateSchoolId,
  setStoredAcademicYearId,
} from './api';
import { supabase } from './supabase';

export interface SubscriptionAccess {
  allowed: boolean;
  status: 'trial' | 'active' | 'expired' | 'suspended';
  billingCycle?: 'trial' | 'monthly' | 'annual';
  planName?: string;
  trialEndsAt?: string;
  currentPeriodEnd?: string;
  daysRemaining?: number;
  message?: string;
}

interface AuthState {
  user: User | null;
  school: School | null;
  academicYears: AcademicYear[];
  activeAcademicYear: AcademicYear | null;
  subscriptionAccess: SubscriptionAccess | null;
  storageProvider: 'supabase' | 'local' | null;
  impersonatingSchoolId: string | null;
  loading: boolean;
  login: (payload: { email: string; password: string; school_code?: string }) => Promise<User>;
  registerSchool: (payload: Record<string, unknown>) => Promise<void>;
  logout: () => void;
  refreshMe: () => Promise<void>;
  selectAcademicYear: (yearId: string) => Promise<void>;
  impersonateSchool: (schoolId: string | null) => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [school, setSchool] = useState<School | null>(null);
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [activeAcademicYear, setActiveAcademicYear] = useState<AcademicYear | null>(null);
  const [subscriptionAccess, setSubscriptionAccess] = useState<SubscriptionAccess | null>(null);
  const [storageProvider, setStorageProvider] = useState<'supabase' | 'local' | null>(null);
  const [impersonatingSchoolId, setImpersonatingSchoolId] = useState<string | null>(getImpersonateSchoolId());
  const [loading, setLoading] = useState(true);

  const refreshMe = async () => {
    const token = getAuthToken();
    if (!token) {
      setUser(null);
      setSchool(null);
      setAcademicYears([]);
      setActiveAcademicYear(null);
      setSubscriptionAccess(null);
      setLoading(false);
      return;
    }
    try {
      const data = await apiRequest<{
        user: User;
        school: School | null;
        academicYears: AcademicYear[];
        activeAcademicYear: AcademicYear | null;
        subscriptionAccess?: SubscriptionAccess;
        storageProvider: 'supabase' | 'local';
      }>('/auth/me');
      setUser(data.user);
      setSchool(data.school);
      setAcademicYears(data.academicYears ?? []);
      setActiveAcademicYear(data.activeAcademicYear ?? null);
      setSubscriptionAccess(data.subscriptionAccess ?? { allowed: true, status: 'active' });
      setStorageProvider(data.storageProvider);
      if (data.activeAcademicYear) {
        setStoredAcademicYearId(data.activeAcademicYear.id);
      } else {
        setStoredAcademicYearId(null);
      }
    } catch {
      setAuthToken(null);
      setImpersonateSchoolId(null);
      setUser(null);
      setSchool(null);
      setSubscriptionAccess(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refreshMe();
  }, []);

  const login = async (payload: { email: string; password: string; school_code?: string }) => {
    setImpersonateSchoolId(null);
    setImpersonatingSchoolId(null);
    const res = await apiRequest<{
      token: string;
      supabaseSession?: { access_token: string; refresh_token: string; user_id: string } | null;
      user: User;
      school: School | null;
      activeAcademicYear: AcademicYear | null;
    }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setAuthToken(res.token);
    if (supabase && res.supabaseSession) {
      await supabase.auth.setSession({
        access_token: res.supabaseSession.access_token,
        refresh_token: res.supabaseSession.refresh_token,
      }).catch(() => undefined);
    }
    if (res.activeAcademicYear) setStoredAcademicYearId(res.activeAcademicYear.id);
    else setStoredAcademicYearId(null);
    await refreshMe();
    return res.user;
  };

  const registerSchool = async (payload: Record<string, unknown>) => {
    setImpersonateSchoolId(null);
    setImpersonatingSchoolId(null);
    const res = await apiRequest<{
      token: string;
      supabaseSession?: { access_token: string; refresh_token: string; user_id: string } | null;
      activeAcademicYear: AcademicYear | null;
    }>('/auth/register-school', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setAuthToken(res.token);
    if (supabase && res.supabaseSession) {
      await supabase.auth.setSession({
        access_token: res.supabaseSession.access_token,
        refresh_token: res.supabaseSession.refresh_token,
      }).catch(() => undefined);
    }
    if (res.activeAcademicYear) setStoredAcademicYearId(res.activeAcademicYear.id);
    await refreshMe();
  };

  const logout = () => {
    void supabase?.auth.signOut().catch(() => undefined);
    setAuthToken(null);
    setStoredAcademicYearId(null);
    setImpersonateSchoolId(null);
    setImpersonatingSchoolId(null);
    setUser(null);
    setSchool(null);
    setAcademicYears([]);
    setActiveAcademicYear(null);
    setSubscriptionAccess(null);
  };

  const selectAcademicYear = async (yearId: string) => {
    setStoredAcademicYearId(yearId);
    await refreshMe();
  };

  const impersonateSchool = async (schoolId: string | null) => {
    setImpersonateSchoolId(schoolId);
    setImpersonatingSchoolId(schoolId);
    setStoredAcademicYearId(null);
    await refreshMe();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        school,
        academicYears,
        activeAcademicYear,
        subscriptionAccess,
        storageProvider,
        impersonatingSchoolId,
        loading,
        login,
        registerSchool,
        logout,
        refreshMe,
        selectAcademicYear,
        impersonateSchool,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
