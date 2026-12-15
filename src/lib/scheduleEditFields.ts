export const SCHEDULE_PLACEMENTS = [
  "hall", "career", "rbc", "rbcOverlay", "midday", "registration", "foyerEvents",
  "headshots", "photoBooth", "eveningBreak", "eveningHall", "eveningFoyer", "offsite",
] as const;

export const SCHEDULE_EDIT_LIMITS = {
  startTime: 5,
  endTime: 5,
  titleEn: 240,
  titleFr: 240,
  locationEn: 240,
  locationFr: 240,
  day: 12,
  color: 12,
  placement: 20,
  vip: 5,
  descriptionEn: 4000,
  descriptionFr: 4000,
} as const;

export type ScheduleEditField = keyof typeof SCHEDULE_EDIT_LIMITS;
export type ScheduleEditFields = Partial<Record<ScheduleEditField, string>>;
export type ScheduleEdit = { revision: number; fields: ScheduleEditFields; deleted?: boolean };

export const SCHEDULE_EDIT_FIELDS = Object.keys(SCHEDULE_EDIT_LIMITS) as ScheduleEditField[];
export const CUSTOM_EVENT_ID = /^custom-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
