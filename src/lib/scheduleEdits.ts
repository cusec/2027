import "server-only";
import { model, models, Schema, type Model } from "mongoose";
import { unstable_cache } from "next/cache";
import connectMongoDB, { DB_NAME } from "./mongodb";
import { SCHEDULE_EDIT_FIELDS, type ScheduleEdit, type ScheduleEditFields } from "./scheduleEditFields";

type ScheduleEditRecord = ScheduleEdit & { _id: string };

const schema = new Schema<ScheduleEditRecord>({
  _id: { type: String, required: true },
  revision: { type: Number, required: true },
  fields: Object.fromEntries(SCHEDULE_EDIT_FIELDS.map(field => [field, String])),
  deleted: Boolean,
}, { versionKey: false });

const ScheduleEdit = (models.ScheduleEdit as Model<ScheduleEditRecord> | undefined)
  ?? model<ScheduleEditRecord>("ScheduleEdit", schema);

export async function listScheduleEdits() {
  await connectMongoDB();
  const rows = await ScheduleEdit.find({}).maxTimeMS(3000).lean();
  return Object.fromEntries(rows.map(row => [row._id, row]));
}

export const getPublicScheduleEdits = unstable_cache(listScheduleEdits, ["schedule-edits", DB_NAME], {
  tags: ["schedule-edits"],
  revalidate: 60,
});

export async function writeScheduleEdit(id: string, revision: number, fields: ScheduleEditFields, deleted = false) {
  await connectMongoDB();
  try {
    const result = await ScheduleEdit.updateOne(
      { _id: id, revision, deleted: { $ne: true } },
      { $set: { fields, deleted }, $inc: { revision: 1 } },
      { upsert: revision === 0, runValidators: true },
    );
    return result.matchedCount === 1 || result.upsertedCount === 1;
  } catch (error) {
    // Two admins can both open a session before it has a saved edit.
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) return false;
    throw error;
  }
}
