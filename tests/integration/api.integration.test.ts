import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { SqliteAdapter } from '../../server/src/db/sqliteAdapter.js';
import { setDbForTesting } from '../../server/src/db/index.js';
import { seedDemoIfEmpty } from '../../server/src/db/seedDemo.js';
import { createApp } from '../../server/src/index.js';

let app: ReturnType<typeof createApp>;
let db: SqliteAdapter;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  db = new SqliteAdapter(':memory:');
  await db.init();
  await seedDemoIfEmpty(db);
  setDbForTesting(db);
  app = createApp();
});

afterAll(async () => {
  await db.close();
});

describe('SchoolFlow End-to-End API Integration Tests', () => {
  it('enforces multi-school tenant isolation between Oakridge and Horizon', async () => {
    const oakLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'principal@oakridge.edu', password: 'Demo@1234', school_code: 'oakridge' });
    expect(oakLogin.status).toBe(200);
    const oakToken = oakLogin.body.token;

    const horLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'principal@horizon.edu', password: 'Demo@1234', school_code: 'horizon' });
    expect(horLogin.status).toBe(200);
    const horToken = horLogin.body.token;

    const oakTeachers = await request(app).get('/api/teachers').set('Authorization', `Bearer ${oakToken}`);
    const horTeachers = await request(app).get('/api/teachers').set('Authorization', `Bearer ${horToken}`);

    expect(oakTeachers.status).toBe(200);
    expect(horTeachers.status).toBe(200);
    expect(oakTeachers.body.length).toBeGreaterThanOrEqual(10);
    expect(horTeachers.body).toHaveLength(0);

    // Horizon cannot access or delete Oakridge's teacher ID
    const targetTeacherId = oakTeachers.body[0].id;
    const crossUpdate = await request(app)
      .put(`/api/teachers/${targetTeacherId}`)
      .set('Authorization', `Bearer ${horToken}`)
      .send({ full_name: 'Hacked' });
    expect(crossUpdate.status).toBe(404);
  });

  it('supports configuring availability, generating timetable, detecting manual clash, and global multi-absence proxy workflow', async () => {
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'principal@oakridge.edu', password: 'Demo@1234', school_code: 'oakridge' });
    const token = login.body.token;

    const teachersRes = await request(app).get('/api/teachers').set('Authorization', `Bearer ${token}`);
    const teachers = teachersRes.body as Array<{ id: string; full_name: string; subject_ids: string[] }>;
    const tAnanya = teachers.find((t) => t.full_name.includes('Ananya'))!;
    const tVikram = teachers.find((t) => t.full_name.includes('Vikram'))!;

    // 1. Set Teacher Availability
    const availRes = await request(app)
      .put('/api/teachers/availability')
      .set('Authorization', `Bearer ${token}`)
      .send({
        teacher_id: tAnanya.id,
        entries: [{ day_of_week: 5, period_number: 7, availability_status: 'unavailable', notes: 'Faculty meeting' }],
      });
    expect(availRes.status).toBe(200);

    // 2. Generate Timetable
    const genRes = await request(app)
      .post('/api/timetables/generate')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Integration Test Timetable' });
    expect(genRes.status).toBe(201);
    expect(genRes.body.version.generation_summary.hard_constraint_violations).toBe(0);
    const versionId = genRes.body.version.id;
    const entries = genRes.body.entries as Array<{
      id: string;
      section_id: string;
      day_of_week: number;
      period_number: number;
      teacher_id: string;
      subject_id: string;
    }>;

    // Ensure Ananya wasn't placed in Day 5 Period 7
    expect(entries.some((e) => e.teacher_id === tAnanya.id && e.day_of_week === 5 && e.period_number === 7)).toBe(false);

    // 3. Teacher Clash detection in Manual Editor
    const someEntry = entries.find((e) => e.teacher_id === tAnanya.id)!;
    const otherSectionEntry = entries.find(
      (e) => e.section_id !== someEntry.section_id && e.day_of_week === someEntry.day_of_week && e.period_number === someEntry.period_number,
    )!;
    const clashRes = await request(app)
      .put(`/api/timetables/versions/${versionId}/entries`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        section_id: otherSectionEntry.section_id,
        day_of_week: someEntry.day_of_week,
        period_number: someEntry.period_number,
        subject_id: someEntry.subject_id,
        teacher_id: tAnanya.id,
        force_save: false,
      });
    expect(clashRes.status).toBe(409);

    // Publish this timetable version
    const pubRes = await request(app)
      .post(`/api/timetables/versions/${versionId}/publish`)
      .set('Authorization', `Bearer ${token}`);
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.status).toBe('published');

    // 4. Multiple Teacher Absences on Monday (2026-12-07 is a Monday)
    const abs1 = await request(app)
      .post('/api/proxies/absences')
      .set('Authorization', `Bearer ${token}`)
      .send({ teacher_id: tAnanya.id, absence_date: '2026-12-07', absence_type: 'full_day', reason: 'Medical' });
    expect(abs1.status).toBe(201);

    const abs2 = await request(app)
      .post('/api/proxies/absences')
      .set('Authorization', `Bearer ${token}`)
      .send({ teacher_id: tVikram.id, absence_date: '2026-12-07', absence_type: 'full_day', reason: 'Workshop' });
    expect(abs2.status).toBe(201);

    const assignments = abs2.body.assignments as Array<{
      id: string;
      period_number: number;
      proxy_teacher_id: string | null;
      status: string;
    }>;
    expect(assignments.length).toBeGreaterThan(0);

    // Approve first pending proxy
    const firstPending = assignments.find((a) => a.status === 'pending' && a.proxy_teacher_id);
    if (firstPending) {
      const assignRes = await request(app)
        .post(`/api/proxies/assignments/${firstPending.id}/assign`)
        .set('Authorization', `Bearer ${token}`)
        .send({ proxy_teacher_id: firstPending.proxy_teacher_id, is_manual_override: false });
      expect(assignRes.status).toBe(200);
      expect(assignRes.body.status).toBe('assigned');

      // Verify original timetable remains completely unchanged
      const pubAfter = await request(app).get('/api/timetables/published').set('Authorization', `Bearer ${token}`);
      expect(pubAfter.body.entries.some((e: { teacher_id: string }) => e.teacher_id === tAnanya.id)).toBe(true);
    }

    // 5. Verify Report Exports (JSON, CSV, XLSX, PDF)
    const csvRes = await request(app).get('/api/reports/complete_school?format=csv').set('Authorization', `Bearer ${token}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');

    const xlsxRes = await request(app).get('/api/reports/teacher_workload?format=xlsx').set('Authorization', `Bearer ${token}`);
    expect(xlsxRes.status).toBe(200);

    const pdfRes = await request(app).get('/api/reports/daily_proxy?format=pdf').set('Authorization', `Bearer ${token}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
  });

  it('allows registering a brand new independent school from scratch without hardcoded defaults', async () => {
    const reg = await request(app)
      .post('/api/auth/register-school')
      .send({
        school_name: 'Evergreen Montessori',
        school_code: 'evergreen',
        city: 'Mysuru',
        principal_name: 'Ms. Asha Menon',
        email: 'asha@evergreen.edu',
        password: 'Password@123',
        academic_year_name: '2026-27 Custom',
      });
    expect(reg.status).toBe(201);
    expect(reg.body.school.code).toBe('evergreen');
    expect(reg.body.token).toBeTruthy();

    const customClass = await request(app)
      .post('/api/structure/classes')
      .set('Authorization', `Bearer ${reg.body.token}`)
      .send({ name: 'Montessori Casa', code: 'CASA', display_order: 1 });
    expect(customClass.status).toBe(201);
    expect(customClass.body.name).toBe('Montessori Casa');
  });

  it('enforces Super Admin secrecy, 7-day trial expiration, Monthly/Annual activation, cross-school activity monitoring, and teacher timetable image import for proxy use', async () => {
    // 1. Register a brand new school (gets automatic 7-day trial)
    const reg = await request(app)
      .post('/api/auth/register-school')
      .send({
        school_name: 'Sunrise Academy',
        school_code: 'sunrise',
        city: 'Jaipur',
        principal_name: 'Dr. Kavita Joshi',
        email: 'principal@sunrise.edu',
        password: 'Password@123',
      });
    expect(reg.status).toBe(201);
    const sunriseToken = reg.body.token as string;
    const sunriseId = reg.body.school.id as string;

    // 2. Principal cannot access Super Admin routes
    const forbidden = await request(app)
      .get('/api/super-admin/schools')
      .set('Authorization', `Bearer ${sunriseToken}`);
    expect(forbidden.status).toBe(403);

    // 3. Principal creates a teacher & imports old timetable via OCR text/image endpoint, then marks absent for proxy
    const tCreate = await request(app)
      .post('/api/teachers')
      .set('Authorization', `Bearer ${sunriseToken}`)
      .send({ employee_id: 'SUN-1', full_name: 'Mr. Raghav', email: 'raghav@sunrise.edu' });
    expect(tCreate.status).toBe(201);
    const tRaghavId = tCreate.body.id as string;

    const tSub = await request(app)
      .post('/api/teachers')
      .set('Authorization', `Bearer ${sunriseToken}`)
      .send({ employee_id: 'SUN-2', full_name: 'Ms. Priya', email: 'priya@sunrise.edu' });
    expect(tSub.status).toBe(201);

    const parseRes = await request(app)
      .post('/api/timetables/import-image/parse')
      .set('Authorization', `Bearer ${sunriseToken}`)
      .field('raw_text', 'Monday P1 Grade 10 A Physics\nMonday P2 Grade 10 B Physics');
    expect(parseRes.status).toBe(200);
    expect(parseRes.body.extractedRows).toHaveLength(2);

    const commitRes = await request(app)
      .post('/api/timetables/import-image/commit')
      .set('Authorization', `Bearer ${sunriseToken}`)
      .send({
        teacher_id: tRaghavId,
        publish_immediately: true,
        auto_create_missing: true,
        entries: parseRes.body.extractedRows.map((r: { day_of_week: number; period_number: number; detected_class_text: string; detected_section_text: string; detected_subject_text: string }) => ({
          day_of_week: r.day_of_week,
          period_number: r.period_number,
          class_name: r.detected_class_text,
          section_name: r.detected_section_text,
          subject_name: r.detected_subject_text,
        })),
      });
    expect(commitRes.status).toBe(201);
    expect(commitRes.body.importedCount).toBe(2);

    // Mark Mr. Raghav absent on Monday (2026-12-07) -> proxy engine immediately uses imported timetable!
    const absRes = await request(app)
      .post('/api/proxies/absences')
      .set('Authorization', `Bearer ${sunriseToken}`)
      .send({ teacher_id: tRaghavId, absence_date: '2026-12-07', absence_type: 'full_day', reason: 'Leave' });
    expect(absRes.status).toBe(201);
    expect(absRes.body.assignments).toHaveLength(2);
    expect(absRes.body.assignments[0].proxy_teacher_id).toBe(tSub.body.id);

    // 4. Super Admin logs in, inspects cross-school Principal activity, expires trial -> school blocked (402), then activates Annual plan -> restored!
    const saLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'superadmin@schoolflow.io', password: 'SuperAdmin@1234' });
    expect(saLogin.status).toBe(200);
    expect(saLogin.body.user.role_code).toBe('super_admin');
    const saToken = saLogin.body.token as string;

    const activityRes = await request(app)
      .get(`/api/super-admin/activity?school_id=${sunriseId}`)
      .set('Authorization', `Bearer ${saToken}`);
    expect(activityRes.status).toBe(200);
    expect(activityRes.body.some((l: { action: string }) => l.action === 'TIMETABLE_IMAGE_IMPORTED')).toBe(true);

    // Expire Sunrise's 7-day trial
    const expireRes = await request(app)
      .put(`/api/super-admin/schools/${sunriseId}/subscription`)
      .set('Authorization', `Bearer ${saToken}`)
      .send({ billing_cycle: 'trial', status: 'expired', duration_days: 1, notes: 'Trial ended' });
    expect(expireRes.status).toBe(200);

    const blockedRes = await request(app)
      .get('/api/teachers')
      .set('Authorization', `Bearer ${sunriseToken}`);
    expect(blockedRes.status).toBe(402);

    // Activate Full-Year Annual Plan with payment
    const activateAnnual = await request(app)
      .put(`/api/super-admin/schools/${sunriseId}/subscription`)
      .set('Authorization', `Bearer ${saToken}`)
      .send({
        billing_cycle: 'annual',
        status: 'active',
        duration_days: 365,
        record_payment: { amount: 15000, currency: 'INR', payment_method: 'bank_transfer', reference_no: 'TXN-991' },
      });
    expect(activateAnnual.status).toBe(200);
    expect(activateAnnual.body.status).toBe('active');

    const restoredRes = await request(app)
      .get('/api/teachers')
      .set('Authorization', `Bearer ${sunriseToken}`);
    expect(restoredRes.status).toBe(200);
  });

  it('locks login after 3 failed attempts, hides school directory from schools, blocks foreign academic_year_id, and exposes trial daysRemaining to Principal', async () => {
    // Register a new school
    const reg = await request(app)
      .post('/api/auth/register-school')
      .send({
        school_name: 'Lotus High',
        school_code: 'lotus',
        city: 'Delhi',
        principal_name: 'Mr. Arvind',
        email: 'principal@lotus.edu',
        password: 'Lotus@123',
      });
    expect(reg.status).toBe(201);
    expect(reg.body.subscriptionAccess.status).toBe('trial');
    expect(reg.body.subscriptionAccess.daysRemaining).toBe(7);
    const lotusToken = reg.body.token as string;
    const lotusYearId = reg.body.activeAcademicYear.id as string;

    // Principal sees trial info via /auth/me until a plan is purchased
    const meRes = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${lotusToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.subscriptionAccess.status).toBe('trial');
    expect(meRes.body.subscriptionAccess.daysRemaining).toBe(7);

    // Public schools directory must not be accessible to schools
    const dirUnauth = await request(app).get('/api/auth/schools-directory');
    expect(dirUnauth.status).toBe(401);
    const dirPrincipal = await request(app).get('/api/auth/schools-directory').set('Authorization', `Bearer ${lotusToken}`);
    expect(dirPrincipal.status).toBe(403);

    // Oakridge cannot pass Lotus's academic_year_id header
    const oakLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'principal@oakridge.edu', password: 'Demo@1234', school_code: 'oakridge' });
    const crossYear = await request(app)
      .get('/api/structure/classes')
      .set('Authorization', `Bearer ${oakLogin.body.token}`)
      .set('X-Academic-Year-Id', lotusYearId);
    expect(crossYear.status).toBe(403);

    // 3 failed login attempts lock the account
    const f1 = await request(app)
      .post('/api/auth/login')
      .send({ email: 'principal@lotus.edu', password: 'Wrong1', school_code: 'lotus' });
    expect(f1.status).toBe(401);
    expect(f1.body.attemptsRemaining).toBe(2);

    const f2 = await request(app)
      .post('/api/auth/login')
      .send({ email: 'principal@lotus.edu', password: 'Wrong2', school_code: 'lotus' });
    expect(f2.status).toBe(401);
    expect(f2.body.attemptsRemaining).toBe(1);

    const f3 = await request(app)
      .post('/api/auth/login')
      .send({ email: 'principal@lotus.edu', password: 'Wrong3', school_code: 'lotus' });
    expect(f3.status).toBe(423);
    expect(f3.body.code).toBe('ACCOUNT_LOCKED');

    // Even valid password is blocked while locked
    const whileLocked = await request(app)
      .post('/api/auth/login')
      .send({ email: 'principal@lotus.edu', password: 'Lotus@123', school_code: 'lotus' });
    expect(whileLocked.status).toBe(423);

    // Super Admin unlocks the account -> login succeeds again
    const saLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'superadmin@schoolflow.io', password: 'SuperAdmin@1234' });
    const unlockRes = await request(app)
      .patch(`/api/super-admin/users/${reg.body.user.id}`)
      .set('Authorization', `Bearer ${saLogin.body.token}`)
      .send({ school_id: reg.body.school.id, unlock: true });
    expect(unlockRes.status).toBe(200);

    const afterUnlock = await request(app)
      .post('/api/auth/login')
      .send({ email: 'principal@lotus.edu', password: 'Lotus@123', school_code: 'lotus' });
    expect(afterUnlock.status).toBe(200);
  });
});
