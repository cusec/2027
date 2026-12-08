import { NextResponse } from "next/server";
import { isPublicScheduleEnabled } from "@/lib/scheduleVisibility";
import connectMongoDB from "@/lib/mongodb";
import { Day } from "@/lib/models";
import isAdmin from "@/lib/isAdmin";
import { logAdminAction } from "@/lib/adminAuditLogger";
import { auth0 } from "@/lib/auth0";
import type { ScheduleItem } from "@/lib/interface";
import { SCHEDULE_COLOURS, SCHEDULE_TRACKS, scheduleInterval, scheduleTracksOverlap } from "@/lib/schedule";

function validateEvent(event: ScheduleItem) {
  if (!event.startTime || !event.endTime || !event.title || !event.track) {
    return "Event must have startTime, endTime, title, and track";
  }
  if (!SCHEDULE_TRACKS.includes(event.track)) {
    return "Track must be " + SCHEDULE_TRACKS.join(", ");
  }
  if (event.color && !SCHEDULE_COLOURS.includes(event.color)) {
    return "Color must be " + SCHEDULE_COLOURS.join(", ");
  }
  if (!scheduleInterval(event.startTime, event.endTime)) {
    return "Event must have a valid start and end time";
  }
}

type TimedEvent = Pick<ScheduleItem, "startTime" | "endTime" | "track">;

function eventsOverlap(first: TimedEvent, second: TimedEvent) {
  const a = scheduleInterval(first.startTime, first.endTime);
  const b = scheduleInterval(second.startTime, second.endTime);
  return Boolean(a && b && a.start < b.end && b.start < a.end &&
    scheduleTracksOverlap(first.track, second.track));
}

export async function GET() {
  if (!isPublicScheduleEnabled() && !(await isAdmin())) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  await connectMongoDB();
  const days = await Day.find({});
  return NextResponse.json(days);
}

export async function POST(request: Request) {
  try {
    // Check if user is admin
    const adminStatus = await isAdmin();
    if (!adminStatus) {
      return NextResponse.json(
        { error: "Unauthorized - Admin access required" },
        { status: 403 }
      );
    }

    // Get admin email
    const session = await auth0.getSession();
    const adminEmail = session?.user?.email || "unknown";

    await connectMongoDB();

    const body = await request.json();
    const { dayId, event } = body;

    if (!dayId || !event) {
      return NextResponse.json(
        { error: "Missing required fields: dayId and event" },
        { status: 400 }
      );
    }

    const error = validateEvent(event);
    if (error) return NextResponse.json({ error }, { status: 400 });

    // Find the day and add the event
    const day = await Day.findById(dayId);
    if (!day) {
      return NextResponse.json({ error: "Day not found" }, { status: 404 });
    }

    const hasOverlap = day.schedule.some((existing: TimedEvent) => eventsOverlap(existing, event));

    if (hasOverlap) {
      return NextResponse.json(
        {
          error: `A track covered by ${event.track} already has an event during this time slot.`,
        },
        { status: 409 }
      );
    }

    // Add the event to the schedule
    day.schedule.push(event);
    await day.save();

    // Log the admin action
    await logAdminAction({
      adminEmail,
      action: "CREATE_SCHEDULE_EVENT",
      resourceType: "scheduleItem",
      resourceId: day._id.toString(),
      details: {
        eventTitle: event.title,
        dayDate: day.date,
        startTime: event.startTime,
        endTime: event.endTime,
      },
      newData: event,
      request,
    });

    return NextResponse.json(
      { message: "Event added successfully", day },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error adding event:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  try {
    // Check if user is admin
    const adminStatus = await isAdmin();
    if (!adminStatus) {
      return NextResponse.json(
        { error: "Unauthorized - Admin access required" },
        { status: 403 }
      );
    }

    // Get admin email
    const session = await auth0.getSession();
    const adminEmail = session?.user?.email || "unknown";

    await connectMongoDB();

    const body = await request.json();
    const { dayId, eventId, event } = body;

    if (!dayId || !eventId || !event) {
      return NextResponse.json(
        { error: "Missing required fields: dayId, eventId, and event" },
        { status: 400 }
      );
    }

    const error = validateEvent(event);
    if (error) return NextResponse.json({ error }, { status: 400 });

    // Find the day
    const day = await Day.findById(dayId);
    if (!day) {
      return NextResponse.json({ error: "Day not found" }, { status: 404 });
    }

    // Find and update the event
    const eventIndex = day.schedule.findIndex(
      (e: { _id: { toString: () => string } }) => e._id.toString() === eventId
    );
    if (eventIndex === -1) {
      return NextResponse.json({ error: "Event not found" }, { status: 404 });
    }

    const hasOverlap = day.schedule.some((existing: TimedEvent, index: number) =>
      index !== eventIndex && eventsOverlap(existing, event)
    );

    if (hasOverlap) {
      return NextResponse.json(
        {
          error: `A track covered by ${event.track} already has an event during this time slot.`,
        },
        { status: 409 }
      );
    }

    const oldEvent = { ...day.schedule[eventIndex] };

    // Update the event
    day.schedule[eventIndex] = {
      ...day.schedule[eventIndex],
      startTime: event.startTime,
      endTime: event.endTime,
      title: event.title,
      location: event.location,
      description: event.description,
      detailedDescription: event.detailedDescription,
      track: event.track,
      color: event.color,
    };

    await day.save();

    // Log the admin action
    await logAdminAction({
      adminEmail,
      action: "UPDATE_SCHEDULE_EVENT",
      resourceType: "scheduleItem",
      resourceId: day._id.toString(),
      details: {
        eventTitle: event.title,
        dayDate: day.date,
        eventId,
      },
      previousData: oldEvent,
      newData: event,
      request,
    });

    return NextResponse.json(
      { message: "Event updated successfully", day },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error updating event:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    // Check if user is admin
    const adminStatus = await isAdmin();
    if (!adminStatus) {
      return NextResponse.json(
        { error: "Unauthorized - Admin access required" },
        { status: 403 }
      );
    }

    // Get admin email
    const session = await auth0.getSession();
    const adminEmail = session?.user?.email || "unknown";

    await connectMongoDB();

    const body = await request.json();
    const { dayId, eventId } = body;

    if (!dayId || !eventId) {
      return NextResponse.json(
        { error: "Missing required fields: dayId and eventId" },
        { status: 400 }
      );
    }

    // Find the day
    const day = await Day.findById(dayId);
    if (!day) {
      return NextResponse.json({ error: "Day not found" }, { status: 404 });
    }

    // Find the event index
    const eventIndex = day.schedule.findIndex(
      (e: { _id: { toString: () => string } }) => e._id.toString() === eventId
    );
    if (eventIndex === -1) {
      return NextResponse.json({ error: "Event not found" }, { status: 404 });
    }

    const deletedEvent = { ...day.schedule[eventIndex] };

    // Remove the event from the schedule
    day.schedule.splice(eventIndex, 1);
    await day.save();

    // Log the admin action
    await logAdminAction({
      adminEmail,
      action: "DELETE_SCHEDULE_EVENT",
      resourceType: "scheduleItem",
      resourceId: day._id.toString(),
      details: {
        eventTitle: deletedEvent.title,
        dayDate: day.date,
        eventId,
      },
      previousData: deletedEvent,
      request,
    });

    return NextResponse.json(
      { message: "Event deleted successfully", day },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error deleting event:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
