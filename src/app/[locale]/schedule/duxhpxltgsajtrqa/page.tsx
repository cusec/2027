import type { Metadata } from "next";
import V2SchedulePage from "@/app/components/v2/Schedule/V2SchedulePage";
import { notFound } from "@/i18n/navigation";
import { isPublicScheduleEnabled } from "@/lib/scheduleVisibility";

export const metadata: Metadata = {
  title: "Schedule preview",
  robots: { index: false, follow: false },
};

export default async function SchedulePreview({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ day?: string }>;
}) {
  if (process.env.NODE_ENV !== "development" || !isPublicScheduleEnabled()) notFound();

  const [{ locale }, { day }] = await Promise.all([params, searchParams]);
  return <V2SchedulePage locale={locale} day={day} mobileLayout="vertical" schedulePath="/schedule/duxhpxltgsajtrqa" />;
}
