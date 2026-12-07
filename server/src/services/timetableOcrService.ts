import os from 'node:os';
import { createWorker } from 'tesseract.js';
import type { Period, SchoolClass, Section, Subject, WorkingDay } from '@schoolflow/shared';

export interface ParsedTimetableRow {
  temp_id: string;
  source_file: string;
  day_of_week: number;
  day_name: string;
  period_number: number;
  raw_line: string;
  detected_class_text: string;
  detected_section_text: string;
  detected_subject_text: string;
  matched_class_id: string | null;
  matched_section_id: string | null;
  matched_subject_id: string | null;
  confidence: number;
}

const DAY_PATTERNS: Array<{ dayOfWeek: number; dayName: string; regex: RegExp }> = [
  { dayOfWeek: 1, dayName: 'Monday', regex: /\b(mon|monday)\b/i },
  { dayOfWeek: 2, dayName: 'Tuesday', regex: /\b(tue|tues|tuesday)\b/i },
  { dayOfWeek: 3, dayName: 'Wednesday', regex: /\b(wed|wednesday)\b/i },
  { dayOfWeek: 4, dayName: 'Thursday', regex: /\b(thu|thur|thurs|thursday)\b/i },
  { dayOfWeek: 5, dayName: 'Friday', regex: /\b(fri|friday)\b/i },
  { dayOfWeek: 6, dayName: 'Saturday', regex: /\b(sat|saturday)\b/i },
  { dayOfWeek: 0, dayName: 'Sunday', regex: /\b(sun|sunday)\b/i },
];

export async function runImageOcr(imageBuffer: Buffer): Promise<{ text: string; confidence: number }> {
  const worker = await createWorker('eng', undefined, {
    cachePath: os.tmpdir(),
  });
  try {
    const result = await worker.recognize(imageBuffer);
    return {
      text: result.data.text ?? '',
      confidence: Math.round(result.data.confidence ?? 0),
    };
  } finally {
    await worker.terminate();
  }
}

export function parseTimetableTextToEntries(params: {
  rawText: string;
  sourceFile: string;
  ocrConfidence: number;
  classes: SchoolClass[];
  sections: Section[];
  subjects: Subject[];
  periods: Period[];
  workingDays: WorkingDay[];
}): ParsedTimetableRow[] {
  const lines = params.rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const rows: ParsedTimetableRow[] = [];
  let currentDayOfWeek: number | null = null;
  let currentDayName = 'Monday';

  const findMatchedSubject = (chunk: string): Subject | undefined => {
    const lower = chunk.toLowerCase();
    // Exact code or name first, then substring
    return (
      params.subjects.find((s) => new RegExp(`\\b${escapeRegex(s.code)}\\b`, 'i').test(chunk)) ??
      params.subjects.find((s) => lower.includes(s.name.toLowerCase()))
    );
  };

  const findMatchedClassAndSection = (chunk: string): {
    cls?: SchoolClass;
    sec?: Section;
    classText: string;
    secText: string;
  } => {
    let matchedCls: SchoolClass | undefined;
    let matchedSec: Section | undefined;

    for (const c of params.classes) {
      if (
        chunk.toLowerCase().includes(c.name.toLowerCase()) ||
        new RegExp(`\\b${escapeRegex(c.code)}\\b`, 'i').test(chunk)
      ) {
        matchedCls = c;
        break;
      }
    }

    // Try matching compact patterns like "8A", "9-B", "Grade 8 A", "Class 10 B"
    const compactMatch = chunk.match(/\b(?:grade|class|std)?\s*(\d{1,2})\s*[-– ]?\s*([A-Z])\b/i);
    if (!matchedCls && compactMatch) {
      const num = compactMatch[1];
      matchedCls = params.classes.find(
        (c) => c.name.includes(num) || c.code.toUpperCase() === `G${num}` || c.code === num,
      );
    }

    if (matchedCls) {
      const clsSections = params.sections.filter((s) => s.class_id === matchedCls!.id);
      if (compactMatch) {
        matchedSec = clsSections.find((s) => s.name.toUpperCase() === compactMatch[2].toUpperCase());
      }
      if (!matchedSec) {
        matchedSec = clsSections.find((s) => new RegExp(`\\b(?:sec(?:tion)?\\s*)?${escapeRegex(s.name)}\\b`, 'i').test(chunk));
      }
      if (!matchedSec && clsSections.length === 1) {
        matchedSec = clsSections[0];
      }
    }

    return {
      cls: matchedCls,
      sec: matchedSec,
      classText: matchedCls?.name ?? (compactMatch ? `Class ${compactMatch[1]}` : ''),
      secText: matchedSec?.name ?? (compactMatch ? compactMatch[2].toUpperCase() : ''),
    };
  };

  const detectPeriodNumber = (chunk: string): number | null => {
    const pMatch = chunk.match(/\b(?:period|per|p)\s*[-:#]?\s*(\d{1,2})\b/i);
    if (pMatch) return Number(pMatch[1]);

    const timeMatch = chunk.match(/\b(\d{1,2}:\d{2})\b/);
    if (timeMatch) {
      const hhmm = timeMatch[1].padStart(5, '0');
      const found = params.periods.find((p) => p.start_time.startsWith(hhmm));
      if (found) return found.period_number;
    }

    const leadingNum = chunk.match(/^(\d{1,2})\s*[.):|\-]/);
    if (leadingNum) return Number(leadingNum[1]);
    return null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Detect day marker on this line
    let lineDay: { dayOfWeek: number; dayName: string } | null = null;
    for (const dp of DAY_PATTERNS) {
      if (dp.regex.test(line)) {
        lineDay = { dayOfWeek: dp.dayOfWeek, dayName: dp.dayName };
        currentDayOfWeek = dp.dayOfWeek;
        currentDayName = dp.dayName;
        break;
      }
    }

    // Check if line contains multiple pipe/tab/comma-separated period slots on a day row (grid table format)
    // e.g. "Monday | 8A Math | Free | 9B Math | ..."
    const segments = line.split(/\s*\|\s*|\t+|(?:\s{3,})/).filter(Boolean);
    if (lineDay && segments.length >= 3) {
      // Grid row format: segment 0 is Day, segments 1..N are Periods 1..N
      for (let segIdx = 1; segIdx < segments.length; segIdx++) {
        const cellText = segments[segIdx].trim();
        if (!cellText || /^(free|break|recess|lunch|-|—|nil|none)$/i.test(cellText)) continue;

        const subj = findMatchedSubject(cellText);
        const cs = findMatchedClassAndSection(cellText);
        rows.push({
          temp_id: `${params.sourceFile}-${i}-${segIdx}`,
          source_file: params.sourceFile,
          day_of_week: lineDay.dayOfWeek,
          day_name: lineDay.dayName,
          period_number: segIdx,
          raw_line: cellText,
          detected_class_text: cs.classText || cellText,
          detected_section_text: cs.secText || 'A',
          detected_subject_text: subj?.name ?? extractSubjectGuess(cellText),
          matched_class_id: cs.cls?.id ?? null,
          matched_section_id: cs.sec?.id ?? null,
          matched_subject_id: subj?.id ?? null,
          confidence: params.ocrConfidence,
        });
      }
      continue;
    }

    // Line-by-line format: e.g. "Mon P1 Grade 8 A Mathematics" or "Period 2: 9B Science"
    const periodNum = detectPeriodNumber(line);
    if (periodNum !== null && periodNum >= 1 && periodNum <= 20) {
      if (/^(free|break|recess|lunch)/i.test(line)) continue;
      const dayOfWeek = lineDay?.dayOfWeek ?? currentDayOfWeek ?? 1;
      const dayName =
        lineDay?.dayName ??
        params.workingDays.find((d) => d.day_of_week === dayOfWeek)?.day_name ??
        currentDayName;
      const subj = findMatchedSubject(line);
      const cs = findMatchedClassAndSection(line);

      if (subj || cs.cls || cs.classText) {
        rows.push({
          temp_id: `${params.sourceFile}-${i}`,
          source_file: params.sourceFile,
          day_of_week: dayOfWeek,
          day_name: dayName,
          period_number: periodNum,
          raw_line: line,
          detected_class_text: cs.classText || 'Unmatched Class',
          detected_section_text: cs.secText || 'A',
          detected_subject_text: subj?.name ?? extractSubjectGuess(line),
          matched_class_id: cs.cls?.id ?? null,
          matched_section_id: cs.sec?.id ?? null,
          matched_subject_id: subj?.id ?? null,
          confidence: params.ocrConfidence,
        });
      }
    }
  }

  return rows;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractSubjectGuess(text: string): string {
  const cleaned = text
    .replace(/\b(mon|monday|tue|tuesday|wed|wednesday|thu|thursday|fri|friday|sat|saturday|sun|sunday)\b/gi, '')
    .replace(/\b(?:period|per|p)\s*[-:#]?\s*\d{1,2}\b/gi, '')
    .replace(/\b(?:grade|class|std)?\s*\d{1,2}\s*[-– ]?\s*[A-Z]\b/gi, '')
    .replace(/\d{1,2}:\d{2}/g, '')
    .replace(/[|:\-–]/g, ' ')
    .trim();
  return cleaned || 'Subject';
}
