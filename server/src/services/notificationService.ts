import type { Notification, User } from '@schoolflow/shared';
import type { DatabaseAdapter } from '../db/adapter.js';

export async function notifyTeacherByTeacherId(
  db: DatabaseAdapter,
  params: {
    schoolId: string;
    teacherId: string;
    title: string;
    message: string;
    notificationType: Notification['notification_type'];
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  const users = await db.listUsersBySchool(params.schoolId);
  const matched = users.find((u: User) => u.teacher_id === params.teacherId && u.is_active);
  if (!matched) return;

  await db.createNotification({
    school_id: params.schoolId,
    user_id: matched.id,
    title: params.title,
    message: params.message,
    notification_type: params.notificationType,
    metadata: params.metadata ?? {},
  });
}

export async function notifySchoolAdmins(
  db: DatabaseAdapter,
  params: {
    schoolId: string;
    title: string;
    message: string;
    notificationType: Notification['notification_type'];
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  const users = await db.listUsersBySchool(params.schoolId);
  const admins = users.filter((u) => (u.role_code === 'principal' || u.role_code === 'timetable_admin') && u.is_active);
  for (const admin of admins) {
    await db.createNotification({
      school_id: params.schoolId,
      user_id: admin.id,
      title: params.title,
      message: params.message,
      notification_type: params.notificationType,
      metadata: params.metadata ?? {},
    });
  }
}
