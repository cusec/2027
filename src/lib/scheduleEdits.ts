import "server-only";
import { model, models, Schema, type Model } from "mongoose";
import { unstable_cache } from "next/cache";
import connectMongoDB, { DB_NAME } from "./mongodb";
import type { ScheduleEditFields } from "./scheduleEditFields";

type ScheduleEditRecord = {
  _id: string;
  revision: number;
  fields: ScheduleEditFields;
};

const schema = new Schema<ScheduleEditRecord>({
  _id: { type: String, required: true },
  revision: { type: Number, required: true },
  fields: {
    startTime: String,
    endTime: String,
    titleEn: String,
    titleFr: String,
    locationEn: String,
    locationFr: String,
  },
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

export async function writeScheduleEdit(id: string, revision: number, fields: ScheduleEditFields) {
  await connectMongoDB();
  try {
    const result = await ScheduleEdit.updateOne(
      { _id: id, revision },
      { $set: { fields }, $inc: { revision: 1 } },
      { upsert: revision === 0, runValidators: true },
    );
    return result.matchedCount === 1 || result.upsertedCount === 1;
  } catch (error) {
    // Two admins can both open a session before it has a saved edit.
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) return false;
    throw error;
  }
}
