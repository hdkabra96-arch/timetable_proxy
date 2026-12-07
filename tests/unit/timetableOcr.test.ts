import { describe, expect, it } from 'vitest';
import { parseTimetableTextToEntries } from '../../server/src/services/timetableOcrService.js';
import type { Period, SchoolClass, Section, Subject, WorkingDay } from '@schoolflow/shared';

describe('parseTimetableTextToEntries', () => {
  const classes: SchoolClass[] = [
    { id: 'c8', school_id: 's1', academic_year_id: 'ay1', name: 'Grade 8', code: 'G8', display_order: 8, level_group: 'Middle', is_active: true },
    { id: 'c9', school_id: 's1', academic_year_id: 'ay1', name: 'Grade 9', code: 'G9', display_order: 9, level_group: 'High', is_active: true },
  ];
  const sections: Section[] = [
    { id: 's8a', school_id: 's1', academic_year_id: 'ay1', class_id: 'c8', name: 'A', student_count: 30, is_active: true },
    { id: 's9b', school_id: 's1', academic_year_id: 'ay1', class_id: 'c9', name: 'B', student_count: 30, is_active: true },
  ];
  const subjects: Subject[] = [
    { id: 'subM', school_id: 's1', academic_year_id: 'ay1', name: 'Mathematics', code: 'MATH', subject_type: 'theory', requires_lab: false, preferred_room_type: 'classroom', default_period_preference: 'single', is_compulsory: true, difficulty_level: 3, preferred_time_slot: 'any', color_hex: '#2563EB', is_active: true },
    { id: 'subS', school_id: 's1', academic_year_id: 'ay1', name: 'Science', code: 'SCI', subject_type: 'both', requires_lab: false, preferred_room_type: 'classroom', default_period_preference: 'single', is_compulsory: true, difficulty_level: 3, preferred_time_slot: 'any', color_hex: '#16A34A', is_active: true },
  ];
  const periods: Period[] = [
    { id: 'p1', school_id: 's1', academic_year_id: 'ay1', period_number: 1, name: 'Period 1', start_time: '08:30', end_time: '09:15', duration_minutes: 45, session_type: 'teaching', is_active: true },
    { id: 'p2', school_id: 's1', academic_year_id: 'ay1', period_number: 2, name: 'Period 2', start_time: '09:15', end_time: '10:00', duration_minutes: 45, session_type: 'teaching', is_active: true },
  ];
  const workingDays: WorkingDay[] = [
    { id: 'wd1', school_id: 's1', academic_year_id: 'ay1', day_of_week: 1, day_name: 'Monday', is_working: true, schedule_type: 'regular' },
    { id: 'wd2', school_id: 's1', academic_year_id: 'ay1', day_of_week: 2, day_name: 'Tuesday', is_working: true, schedule_type: 'regular' },
  ];

  it('parses both grid-row and line-by-line OCR timetable text and matches school entities', () => {
    const rawText = [
      'Monday | 8A Mathematics | Free | 9B Science',
      'Tuesday P2 Grade 8 A Mathematics',
    ].join('\n');

    const rows = parseTimetableTextToEntries({
      rawText,
      sourceFile: 'teacher_scan.png',
      ocrConfidence: 92,
      classes,
      sections,
      subjects,
      periods,
      workingDays,
    });

    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ day_of_week: 1, period_number: 1, matched_class_id: 'c8', matched_section_id: 's8a', matched_subject_id: 'subM' });
    expect(rows[1]).toMatchObject({ day_of_week: 1, period_number: 3, matched_class_id: 'c9', matched_section_id: 's9b', matched_subject_id: 'subS' });
    expect(rows[2]).toMatchObject({ day_of_week: 2, period_number: 2, matched_class_id: 'c8', matched_section_id: 's8a', matched_subject_id: 'subM' });
  });
});
