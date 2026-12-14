export const SCHEDULE_EDIT_LIMITS = {
  startTime: 5,
  endTime: 5,
  titleEn: 240,
  titleFr: 240,
  locationEn: 240,
  locationFr: 240,
} as const;

export type ScheduleEditField = keyof typeof SCHEDULE_EDIT_LIMITS;
export type ScheduleEditFields = Partial<Record<ScheduleEditField, string>>;

export const SCHEDULE_EDIT_FIELDS = Object.keys(SCHEDULE_EDIT_LIMITS) as ScheduleEditField[];
