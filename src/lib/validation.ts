// Validation constants synchronized verbatim with firebase-blueprint.json
export const VALIDATION_LIMITS = {
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  TICKET_CODE_REGEX: /^[A-Z0-9-]+$/,
  DEPT_CODE_REGEX: /^[A-Z0-9]+$/,
  DATE_REGEX: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  DEPARTMENT_NAME_MAX: 60,
  DEPARTMENT_CODE_MAX: 10,
  FLOOR_MAX: 30,
  LEAD_DOCTOR_MAX: 60,
  TICKET_CODE_MAX: 16,
  DEPARTMENT_ID_MAX: 64,
  ASSIGNED_ROOM_MAX: 30,
  PATIENT_NAME_MAX: 80,
  PATIENT_PHONE_MAX: 30,
  SYMPTOM_CATEGORY_MAX: 80,
  TRIAGE_NOTES_MAX: 400,
  APPOINTMENT_SLOT_MAX: 40,
  SLOT_LABEL_MAX: 20,
  REASON_MAX: 200,
} as const;

export function sanitizeString(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function isValidIdString(id: string, maxLen = 128): boolean {
  return id.length >= 1 && id.length <= maxLen && VALIDATION_LIMITS.ID_REGEX.test(id);
}

export function isValidDateStr(dateStr: string): boolean {
  return dateStr.length === 10 && VALIDATION_LIMITS.DATE_REGEX.test(dateStr);
}
