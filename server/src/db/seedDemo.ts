import bcrypt from 'bcryptjs';
import { generateSchoolTimetable } from '@schoolflow/shared';
import type {
  Break,
  Classroom,
  Period,
  School,
  SchoolClass,
  Section,
  Subject,
  SubjectRequirement,
  Teacher,
  WorkingDay,
} from '@schoolflow/shared';
import type { DatabaseAdapter } from './adapter.js';
import { bootstrapNewSchoolDefaults } from './bootstrapSchool.js';
import { ensureSupabaseAuthUser, syncPublicUserToSupabaseAuth } from './supabaseAuth.js';

export async function ensurePlatformDefaults(db: DatabaseAdapter): Promise<void> {
  const existingPlans = await db.listSubscriptionPlans();
  if (existingPlans.length === 0) {
    await db.upsertSubscriptionPlan({
      code: 'trial_7d',
      name: '7-Day Free Trial',
      billing_cycle: 'trial',
      duration_days: 7,
      price_amount: 0,
      currency: 'INR',
      max_teachers: 200,
      max_classes: 100,
      description: 'Automatic 7-day full-feature trial for new schools',
      is_active: true,
    });
    await db.upsertSubscriptionPlan({
      code: 'monthly_pro',
      name: 'Monthly School Plan',
      billing_cycle: 'monthly',
      duration_days: 30,
      price_amount: 1999,
      currency: 'INR',
      max_teachers: 300,
      max_classes: 150,
      description: 'Monthly recurring subscription for full school timetable & proxy management',
      is_active: true,
    });
    await db.upsertSubscriptionPlan({
      code: 'annual_pro',
      name: 'Full-Year Annual Plan',
      billing_cycle: 'annual',
      duration_days: 365,
      price_amount: 15000,
      currency: 'INR',
      max_teachers: 500,
      max_classes: 250,
      description: 'Full academic year subscription with priority onboarding',
      is_active: true,
    });
  }

  const superEmail = (process.env.SUPER_ADMIN_EMAIL?.trim() || 'superadmin@schoolflow.io').toLowerCase();
  const superPassword = process.env.SUPER_ADMIN_PASSWORD?.trim() || 'SuperAdmin@1234';
  const existingSuper = await db.getUserByEmail(superEmail);
  if (!existingSuper) {
    const superRoleId = await db.getRoleIdByCode('super_admin');
    const superPwHash = await bcrypt.hash(superPassword, 10);
    const authUserId = await ensureSupabaseAuthUser({
      email: superEmail,
      password: superPassword,
      full_name: 'Platform Super Admin',
      role_code: 'super_admin',
      school_id: null,
      providerName: db.providerName,
    });
    await db.createUser({
      school_id: null,
      role_id: superRoleId,
      role_code: 'super_admin',
      email: superEmail,
      full_name: 'Platform Super Admin',
      password_hash: superPwHash,
      auth_user_id: authUserId,
      is_active: true,
    });
  } else if (!existingSuper.auth_user_id) {
    await syncPublicUserToSupabaseAuth(db, existingSuper, superPassword);
  }
}

export async function seedDemoIfEmpty(db: DatabaseAdapter): Promise<{ seeded: boolean }> {
  await ensurePlatformDefaults(db);

  const existingSchools = await db.listSchools();
  if (existingSchools.length > 0) {
    return { seeded: false };
  }

  const principalRoleId = await db.getRoleIdByCode('principal');
  const adminRoleId = await db.getRoleIdByCode('timetable_admin');
  const teacherRoleId = await db.getRoleIdByCode('teacher');
  const pwHash = await bcrypt.hash('Demo@1234', 10);

  // ========================================================
  // SCHOOL 1: Oakridge International Academy (Full Demo)
  // ========================================================
  const school1 = await db.createSchool({
    name: 'Oakridge International Academy',
    code: 'oakridge',
    address: '42 Maple Avenue, Knowledge Park',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    phone: '+91 80 4123 8900',
    email: 'office@oakridge.edu',
    website: 'https://oakridge.edu',
    principal_name: 'Dr. Meera Nair',
    logo_url: '',
    timezone: 'Asia/Kolkata',
    is_active: true,
  });

  const principal1 = await db.createUser({
    school_id: school1.id,
    role_id: principalRoleId,
    role_code: 'principal',
    email: 'principal@oakridge.edu',
    full_name: 'Dr. Meera Nair',
    password_hash: pwHash,
    is_active: true,
  });

  await db.createUser({
    school_id: school1.id,
    role_id: adminRoleId,
    role_code: 'timetable_admin',
    email: 'admin@oakridge.edu',
    full_name: 'Rohan Deshmukh',
    password_hash: pwHash,
    is_active: true,
  });

  const { academicYear: ay1, categories: cats1 } = await bootstrapNewSchoolDefaults(db, school1, {
    name: 'Session A (Current)',
    start_date: '2026-06-01',
    end_date: '2027-04-30',
  });

  // Enable Mon-Fri (5 days x 7 periods = 35 slots/week)
  const wds = await db.list<WorkingDay>('working_days', school1.id, { academic_year_id: ay1.id });
  for (const wd of wds) {
    if (wd.day_of_week >= 1 && wd.day_of_week <= 5) {
      await db.update('working_days', school1.id, wd.id, { is_working: true, schedule_type: 'regular' });
    }
  }

  // Periods (7 teaching periods + morning assembly)
  const periodDefs = [
    { period_number: 1, name: 'Period 1', start_time: '08:30', end_time: '09:15', duration_minutes: 45, session_type: 'teaching' },
    { period_number: 2, name: 'Period 2', start_time: '09:15', end_time: '10:00', duration_minutes: 45, session_type: 'teaching' },
    { period_number: 3, name: 'Period 3', start_time: '10:15', end_time: '11:00', duration_minutes: 45, session_type: 'teaching' },
    { period_number: 4, name: 'Period 4', start_time: '11:00', end_time: '11:45', duration_minutes: 45, session_type: 'teaching' },
    { period_number: 5, name: 'Period 5', start_time: '12:25', end_time: '13:10', duration_minutes: 45, session_type: 'teaching' },
    { period_number: 6, name: 'Period 6', start_time: '13:10', end_time: '13:55', duration_minutes: 45, session_type: 'teaching' },
    { period_number: 7, name: 'Period 7', start_time: '13:55', end_time: '14:40', duration_minutes: 45, session_type: 'teaching' },
  ];
  const periods = await db.insertMany<Period>(
    'periods',
    periodDefs.map((p) => ({ ...p, school_id: school1.id, academic_year_id: ay1.id, is_active: true })),
  );

  // Breaks
  const breaks = await db.insertMany<Break>('breaks', [
    {
      school_id: school1.id,
      academic_year_id: ay1.id,
      name: 'Morning Assembly',
      break_type: 'assembly',
      start_time: '08:05',
      end_time: '08:30',
      after_period_number: 0,
      applicable_days: [1, 2, 3, 4, 5],
      applicable_class_ids: [],
      is_active: true,
    },
    {
      school_id: school1.id,
      academic_year_id: ay1.id,
      name: 'Short Break',
      break_type: 'short_break',
      start_time: '10:00',
      end_time: '10:15',
      after_period_number: 2,
      applicable_days: [1, 2, 3, 4, 5],
      applicable_class_ids: [],
      is_active: true,
    },
    {
      school_id: school1.id,
      academic_year_id: ay1.id,
      name: 'Lunch Recess',
      break_type: 'lunch',
      start_time: '11:45',
      end_time: '12:25',
      after_period_number: 4,
      applicable_days: [1, 2, 3, 4, 5],
      applicable_class_ids: [],
      is_active: true,
    },
  ]);

  // Classrooms & Labs
  const rooms = await db.insertMany<Classroom>('classrooms', [
    { school_id: school1.id, name: 'Room 101', code: 'R101', room_type: 'classroom', capacity: 40, floor: '1st', building: 'Main', is_active: true },
    { school_id: school1.id, name: 'Room 102', code: 'R102', room_type: 'classroom', capacity: 40, floor: '1st', building: 'Main', is_active: true },
    { school_id: school1.id, name: 'Room 201', code: 'R201', room_type: 'classroom', capacity: 40, floor: '2nd', building: 'Main', is_active: true },
    { school_id: school1.id, name: 'Room 202', code: 'R202', room_type: 'classroom', capacity: 40, floor: '2nd', building: 'Main', is_active: true },
    { school_id: school1.id, name: 'Science Lab A', code: 'LAB-SCI', room_type: 'laboratory', capacity: 36, floor: '2nd', building: 'STEM Wing', is_active: true },
    { school_id: school1.id, name: 'Computer Lab 1', code: 'LAB-CS1', room_type: 'computer_lab', capacity: 40, floor: '1st', building: 'STEM Wing', is_active: true },
    { school_id: school1.id, name: 'Sports Ground', code: 'GND-1', room_type: 'ground', capacity: 120, floor: 'Ground', building: 'Campus', is_active: true },
  ]);

  // Classes & Sections
  const cls8 = await db.insert<SchoolClass>('classes', {
    school_id: school1.id,
    academic_year_id: ay1.id,
    name: 'Grade 8',
    code: 'G8',
    display_order: 8,
    level_group: 'Middle School',
    is_active: true,
  });
  const cls9 = await db.insert<SchoolClass>('classes', {
    school_id: school1.id,
    academic_year_id: ay1.id,
    name: 'Grade 9',
    code: 'G9',
    display_order: 9,
    level_group: 'High School',
    is_active: true,
  });

  const sections = await db.insertMany<Section>('sections', [
    { school_id: school1.id, academic_year_id: ay1.id, class_id: cls8.id, name: 'A', default_classroom_id: rooms[0].id, student_count: 34, is_active: true },
    { school_id: school1.id, academic_year_id: ay1.id, class_id: cls8.id, name: 'B', default_classroom_id: rooms[1].id, student_count: 33, is_active: true },
    { school_id: school1.id, academic_year_id: ay1.id, class_id: cls9.id, name: 'A', default_classroom_id: rooms[2].id, student_count: 35, is_active: true },
    { school_id: school1.id, academic_year_id: ay1.id, class_id: cls9.id, name: 'B', default_classroom_id: rooms[3].id, student_count: 32, is_active: true },
  ]);

  // Subjects
  const subjects = await db.insertMany<Subject>('subjects', [
    { school_id: school1.id, academic_year_id: ay1.id, name: 'Mathematics', code: 'MATH', subject_type: 'theory', requires_lab: false, preferred_room_type: 'classroom', default_period_preference: 'single', is_compulsory: true, difficulty_level: 3, preferred_time_slot: 'morning', color_hex: '#2563EB', is_active: true },
    { school_id: school1.id, academic_year_id: ay1.id, name: 'English', code: 'ENG', subject_type: 'theory', requires_lab: false, preferred_room_type: 'classroom', default_period_preference: 'single', is_compulsory: true, difficulty_level: 2, preferred_time_slot: 'any', color_hex: '#0284C7', is_active: true },
    { school_id: school1.id, academic_year_id: ay1.id, name: 'Science', code: 'SCI', subject_type: 'both', requires_lab: true, preferred_room_type: 'laboratory', default_period_preference: 'either', is_compulsory: true, difficulty_level: 3, preferred_time_slot: 'morning', color_hex: '#16A34A', is_active: true },
    { school_id: school1.id, academic_year_id: ay1.id, name: 'Social Studies', code: 'SOC', subject_type: 'theory', requires_lab: false, preferred_room_type: 'classroom', default_period_preference: 'single', is_compulsory: true, difficulty_level: 2, preferred_time_slot: 'any', color_hex: '#D97706', is_active: true },
    { school_id: school1.id, academic_year_id: ay1.id, name: 'Computer Science', code: 'CS', subject_type: 'practical', requires_lab: true, preferred_room_type: 'computer_lab', default_period_preference: 'double', is_compulsory: true, difficulty_level: 2, preferred_time_slot: 'midday', color_hex: '#7C3AED', is_active: true },
    { school_id: school1.id, academic_year_id: ay1.id, name: 'Physical Education', code: 'PE', subject_type: 'sports', requires_lab: false, preferred_room_type: 'ground', default_period_preference: 'single', is_compulsory: true, difficulty_level: 1, preferred_time_slot: 'afternoon', color_hex: '#0D9488', is_active: true },
    { school_id: school1.id, academic_year_id: ay1.id, name: 'Art & Design', code: 'ART', subject_type: 'activity', requires_lab: false, preferred_room_type: 'activity_room', default_period_preference: 'single', is_compulsory: true, difficulty_level: 1, preferred_time_slot: 'afternoon', color_hex: '#DB2777', is_active: true },
  ]);

  const catByCode = new Map(cats1.map((c) => [c.code, c.id]));
  const subByCode = new Map(subjects.map((s) => [s.code, s.id]));

  // Teachers (10 teachers covering all subjects + Activity + PE fallback)
  const teacherSpecs = [
    { emp: 'OAK-T01', name: 'Ananya Sharma', email: 'ananya@oakridge.edu', cat: 'subject_teacher', desig: 'Senior Math Teacher', subs: ['MATH'], maxDay: 6, maxWeek: 24 },
    { emp: 'OAK-T02', name: 'Vikram Menon', email: 'vikram@oakridge.edu', cat: 'subject_teacher', desig: 'Mathematics Teacher', subs: ['MATH', 'CS'], maxDay: 6, maxWeek: 24 },
    { emp: 'OAK-T03', name: 'Priya Krishnan', email: 'priya@oakridge.edu', cat: 'class_teacher', desig: 'English Lead', subs: ['ENG'], maxDay: 6, maxWeek: 24 },
    { emp: 'OAK-T04', name: 'David Thomas', email: 'david@oakridge.edu', cat: 'subject_teacher', desig: 'English & Humanities', subs: ['ENG', 'SOC'], maxDay: 6, maxWeek: 24 },
    { emp: 'OAK-T05', name: 'Dr. Kavita Rao', email: 'kavita@oakridge.edu', cat: 'lab_teacher', desig: 'Science Head', subs: ['SCI'], maxDay: 6, maxWeek: 24 },
    { emp: 'OAK-T06', name: 'Suresh Iyer', email: 'suresh@oakridge.edu', cat: 'subject_teacher', desig: 'Science Teacher', subs: ['SCI', 'MATH'], maxDay: 6, maxWeek: 24 },
    { emp: 'OAK-T07', name: 'Neha Kulkarni', email: 'neha@oakridge.edu', cat: 'subject_teacher', desig: 'Social Studies Teacher', subs: ['SOC'], maxDay: 6, maxWeek: 24 },
    { emp: 'OAK-T08', name: 'Arjun Verma', email: 'arjun@oakridge.edu', cat: 'lab_teacher', desig: 'CS Instructor', subs: ['CS'], maxDay: 6, maxWeek: 22 },
    { emp: 'OAK-T09', name: 'Coach Rajesh Singh', email: 'rajesh@oakridge.edu', cat: 'pe_teacher', desig: 'PE & Athletics Coach', subs: ['PE'], maxDay: 6, maxWeek: 22 },
    { emp: 'OAK-T10', name: 'Meenakshi Kapoor', email: 'meenakshi@oakridge.edu', cat: 'activity_teacher', desig: 'Art & Activity Mentor', subs: ['ART'], maxDay: 6, maxWeek: 22 },
  ];

  const createdTeachers: Teacher[] = [];
  for (const spec of teacherSpecs) {
    const tUser = await db.createUser({
      school_id: school1.id,
      role_id: teacherRoleId,
      role_code: 'teacher',
      email: spec.email,
      full_name: spec.name,
      password_hash: pwHash,
      is_active: true,
    });
    const t = await db.insert<Teacher>('teachers', {
      school_id: school1.id,
      category_id: catByCode.get(spec.cat) ?? null,
      user_id: tUser.id,
      employee_id: spec.emp,
      full_name: spec.name,
      email: spec.email,
      phone: '+91 98450 00000',
      designation: spec.desig,
      max_periods_per_day: spec.maxDay,
      max_periods_per_week: spec.maxWeek,
      max_consecutive_periods: 3,
      max_proxy_per_day: 2,
      special_responsibilities: '',
      is_part_time: false,
      is_active: true,
    });
    await db.updateUser(school1.id, tUser.id, { teacher_id: t.id });
    await db.setTeacherRelations(
      school1.id,
      ay1.id,
      t.id,
      spec.subs.map((c) => subByCode.get(c)!),
      [],
    );
    createdTeachers.push(t);
  }

  // Weekly subject requirements per class (sum = 33 out of 35 slots -> leaves 2 slots or exact 35)
  // 7+6+6+5+4+4+3 = 35 periods/week! Exact full schedule!
  const weeklyMatrix: Array<[string, number, boolean, number]> = [
    ['MATH', 7, false, 0],
    ['ENG', 6, false, 0],
    ['SCI', 6, true, 1],
    ['SOC', 5, false, 0],
    ['CS', 4, true, 1],
    ['PE', 4, false, 0],
    ['ART', 3, false, 0],
  ];

  const reqRows: Array<Omit<SubjectRequirement, 'id'>> = [];
  for (const cls of [cls8, cls9]) {
    for (const [subCode, count, dbl, dblCount] of weeklyMatrix) {
      reqRows.push({
        school_id: school1.id,
        academic_year_id: ay1.id,
        class_id: cls.id,
        section_id: null,
        subject_id: subByCode.get(subCode)!,
        periods_per_week: count,
        requires_double_period: dbl,
        double_periods_per_week: dblCount,
        requires_lab: subCode === 'SCI' || subCode === 'CS',
        is_compulsory: true,
      });
    }
  }
  const savedReqs = await db.insertMany<SubjectRequirement>('subject_requirements', reqRows);

  // Generate and publish initial timetable for Oakridge so proxy & portal work immediately!
  const enrichedTeachers = await db.listTeachersEnriched(school1.id, ay1.id);
  const workingDaysNow = await db.list<WorkingDay>('working_days', school1.id, { academic_year_id: ay1.id });
  const genResult = generateSchoolTimetable({
    schoolId: school1.id,
    academicYearId: ay1.id,
    versionId: 'pending',
    workingDays: workingDaysNow,
    periods,
    breaks,
    classes: [cls8, cls9],
    sections,
    classrooms: rooms,
    subjects,
    requirements: savedReqs,
    teachers: enrichedTeachers,
    availability: [],
  });

  const saved = await db.saveTimetableVersionWithEntries({
    schoolId: school1.id,
    academicYearId: ay1.id,
    name: 'Master Timetable v1',
    createdBy: principal1.id,
    summary: genResult.summary,
    entries: genResult.entries,
  });
  await db.publishTimetableVersion(school1.id, ay1.id, saved.version.id, principal1.id);

  // ========================================================
  // SCHOOL 2: Horizon Public School (Tenant Isolation Demo)
  // ========================================================
  const school2 = await db.createSchool({
    name: 'Horizon Public School',
    code: 'horizon',
    address: '108 Lakeview Road',
    city: 'Pune',
    state: 'Maharashtra',
    country: 'India',
    phone: '+91 20 2555 0199',
    email: 'principal@horizon.edu',
    website: 'https://horizon.edu',
    principal_name: 'Mr. Sanjay Patil',
    logo_url: '',
    timezone: 'Asia/Kolkata',
    is_active: true,
  });

  await db.createUser({
    school_id: school2.id,
    role_id: principalRoleId,
    role_code: 'principal',
    email: 'principal@horizon.edu',
    full_name: 'Mr. Sanjay Patil',
    password_hash: pwHash,
    is_active: true,
  });

  await bootstrapNewSchoolDefaults(db, school2, {
    name: 'Academic Term 1',
    start_date: '2026-04-01',
    end_date: '2027-03-31',
  });

  return { seeded: true };
}
