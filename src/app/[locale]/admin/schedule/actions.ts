"use server";

import { revalidatePath, updateTag } from "next/cache";
import { getProgramTimes } from "@/app/components/v2/Schedule/scheduleProgram";
import { auth0 } from "@/lib/auth0";
import { logAdminAction } from "@/lib/adminAuditLogger";
import { scheduleInterval } from "@/lib/schedule";
import { SCHEDULE_EDIT_FIELDS, SCHEDULE_EDIT_LIMITS, type ScheduleEditFields } from "@/lib/scheduleEditFields";
import { writeScheduleEdit } from "@/lib/scheduleEdits";

export type ScheduleSaveState =
  | { status: "idle" | "invalid" | "forbidden" | "conflict" | "error" }
  | { status: "saved"; revision: number };

export async function saveScheduleEvent(form: FormData): Promise<ScheduleSaveState> {
  const session = await auth0.getSession();
  if (!session?.user?.email || !session.user["cusec/roles"]?.includes("Admin")) {
    return { status: "forbidden" };
  }

  const id = form.get("id");
  const version = form.get("revision");
  if (typeof id !== "string" || typeof version !== "string" || !/^\d+$/.test(version)) {
    return { status: "invalid" };
  }
  const times = getProgramTimes(id);
  const revision = Number(version);
  if (!times || !Number.isSafeInteger(revision) || revision >= Number.MAX_SAFE_INTEGER) {
    return { status: "invalid" };
  }

  const fields: ScheduleEditFields = {};
  for (const field of SCHEDULE_EDIT_FIELDS) {
    const raw = form.get(field);
    if (typeof raw !== "string" || raw.length > SCHEDULE_EDIT_LIMITS[field] || /[\r\n]/.test(raw)) {
      return { status: "invalid" };
    }
    fields[field] = raw.trim();
  }
  if (!scheduleInterval(fields.startTime || times.startTime, fields.endTime || times.endTime)) {
    return { status: "invalid" };
  }

  try {
    if (!(await writeScheduleEdit(id, revision, fields))) return { status: "conflict" };
    await logAdminAction({
      adminEmail: session.user.email,
      action: "UPDATE_SCHEDULE_EVENT",
      resourceType: "scheduleItem",
      resourceId: id,
      newData: fields,
    });
    updateTag("schedule-edits");
    revalidatePath("/[locale]/schedule", "page");
    revalidatePath("/[locale]/admin/schedule", "page");
    return { status: "saved", revision: revision + 1 };
  } catch (error) {
    console.error("Schedule save failed:", error);
    return { status: "error" };
  }
}
