"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath, updateTag } from "next/cache";
import { getProgramTimes } from "@/app/components/v2/Schedule/scheduleProgram";
import { auth0 } from "@/lib/auth0";
import { logAdminAction } from "@/lib/adminAuditLogger";
import { CONFERENCE_DAYS, SCHEDULE_COLOURS, scheduleInterval } from "@/lib/schedule";
import { CUSTOM_EVENT_ID, SCHEDULE_EDIT_FIELDS, SCHEDULE_EDIT_LIMITS, SCHEDULE_PLACEMENTS, type ScheduleEditFields } from "@/lib/scheduleEditFields";
import { writeScheduleEdit } from "@/lib/scheduleEdits";

export type ScheduleSaveState =
  | { status: "idle" | "invalid" | "forbidden" | "conflict" | "error" }
  | { status: "saved"; revision: number };

export async function saveScheduleEvent(form: FormData): Promise<ScheduleSaveState> {
  const session = await auth0.getSession();
  if (!session?.user?.email || !session.user["cusec/roles"]?.includes("Admin")) {
    return { status: "forbidden" };
  }

  const operation = form.get("operation");
  const creating = operation === "create";
  const deleting = operation === "delete";
  const id = creating ? `custom-${randomUUID()}` : form.get("id");
  const version = form.get("revision");
  if (typeof id !== "string" || typeof version !== "string" || !/^\d+$/.test(version)) {
    return { status: "invalid" };
  }
  const times = getProgramTimes(id);
  const revision = Number(version);
  const custom = CUSTOM_EVENT_ID.test(id);
  if ((!times && !custom) || (custom && (creating !== (revision === 0))) ||
      !Number.isSafeInteger(revision) || revision >= Number.MAX_SAFE_INTEGER) {
    return { status: "invalid" };
  }

  const fields: ScheduleEditFields = {};
  if (!deleting) {
    for (const field of SCHEDULE_EDIT_FIELDS) {
      const raw = form.get(field) ?? "";
      if (typeof raw !== "string" || raw.length > SCHEDULE_EDIT_LIMITS[field] ||
          (!field.startsWith("description") && /[\r\n]/.test(raw))) {
        return { status: "invalid" };
      }
      fields[field] = raw.trim();
    }
    if (!scheduleInterval(fields.startTime || times?.startTime || "", fields.endTime || times?.endTime || "") ||
        (custom && (!fields.titleEn || !fields.day || !fields.color || !fields.placement)) ||
        (fields.day && !CONFERENCE_DAYS.some(day => day.slug === fields.day)) ||
        (fields.color && !SCHEDULE_COLOURS.some(color => color === fields.color)) ||
        (fields.placement && !SCHEDULE_PLACEMENTS.some(slot => slot === fields.placement)) ||
        (fields.vip && fields.vip !== "true" && fields.vip !== "false")) {
      return { status: "invalid" };
    }
  }

  try {
    if (!(await writeScheduleEdit(id, revision, fields, deleting))) return { status: "conflict" };
    updateTag("schedule-edits");
    revalidatePath("/[locale]/schedule", "page");
    revalidatePath("/[locale]/admin/schedule", "page");
    await logAdminAction({
      adminEmail: session.user.email,
      action: deleting ? "DELETE_SCHEDULE_EVENT" : creating ? "CREATE_SCHEDULE_EVENT" : "UPDATE_SCHEDULE_EVENT",
      resourceType: "scheduleItem",
      resourceId: id,
      newData: fields,
    });
    return { status: "saved", revision: revision + 1 };
  } catch (error) {
    console.error("Schedule save failed:", error);
    return { status: "error" };
  }
}
