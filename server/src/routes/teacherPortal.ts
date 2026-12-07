import { Router } from 'express';
import type { ProxyAssignment, Teacher, TimetableEntry } from '@schoolflow/shared';
import { getDb } from '../db/index.js';
import { authenticate, type AuthenticatedRequest } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

async function resolveCurrentTeacher(schoolId: string, userId: string, teacherId?: string | null): Promise<Teacher | null> {
  const db = await getDb();
  const teachers = await db.listTeachersEnriched(schoolId);
  if (teacherId) {
    const found = teachers.find((t) => t.id === teacherId);
    if (found) return found;
  }
  return teachers.find((t) => t.user_id === userId) ?? null;
}

router.get('/schedule', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = await getDb();
    const schoolId = req.user!.school_id;
    const yearId = req.activeAcademicYearId;
    const requestedTeacherId = (req.query.teacher_id as string | undefined) ?? req.user!.teacher_id;
    const dateStr = (req.query.date as string) || new Date().toISOString().slice(0, 10);
    const [y, m, d] = dateStr.split('-').map(Number);
    const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay();

    const teacher = await resolveCurrentTeacher(schoolId, req.user!.id, requestedTeacherId);
    if (!teacher) {
      return void res.json({ teacher: null, weeklyEntries: [], todayRegular: [], todayProxies: [], proxyHistory: [] });
    }

    const version = yearId ? await db.getPublishedOrLatestVersion(schoolId, yearId) : null;
    const weeklyEntries = version
      ? await db.list<TimetableEntry>('timetable_entries', schoolId, {
          version_id: version.id,
          teacher_id: teacher.id,
        })
      : [];

    const todayRegular = weeklyEntries.filter((e) => e.day_of_week === dayOfWeek);
    const allProxies = await db.list<ProxyAssignment>('proxy_assignments', schoolId, {
      proxy_teacher_id: teacher.id,
    });
    const todayProxies = allProxies.filter((p) => p.proxy_date === dateStr && p.status === 'assigned');

    res.json({
      teacher,
      date: dateStr,
      dayOfWeek,
      version,
      weeklyEntries,
      todayRegular,
      todayProxies,
      proxyHistory: allProxies,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
