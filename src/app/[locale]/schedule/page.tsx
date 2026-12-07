import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import V2Footer from "@/app/components/v2/Footer/V2Footer";
import V2Nav from "@/app/components/v2/Nav/V2Nav";
import V2Scene from "@/app/components/v2/Scene/V2Scene";
import V2Schedule from "@/app/components/v2/Schedule/V2Schedule";
import V2Scrollbar from "@/app/components/v2/Scrollbar/V2Scrollbar";
import type { Day } from "@/lib/interface";
import { CONFERENCE_DAYS } from "@/lib/schedule";
import { alternatesFor } from "@/lib/seo";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ day?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "V2.schedule" });
  return {
    title: t("title"),
    description: t("subline"),
    alternates: alternatesFor(locale, "/schedule"),
  };
}

type ScheduleDay = Pick<Day, "timestamp" | "schedule">;

async function loadSchedule(): Promise<ScheduleDay[]> {
  const [{ default: connectMongoDB }, { Day }] = await Promise.all([
    import("@/lib/mongodb"),
    import("@/lib/models"),
  ]);
  await connectMongoDB();
  return Day.find({ timestamp: { $in: CONFERENCE_DAYS.map(day => day.timestamp) } })
    .select("timestamp schedule")
    .lean<ScheduleDay[]>();
}

export default async function SchedulePage({ params, searchParams }: Props) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  const days = await loadSchedule().catch(() => []);

  return (
    <div className="v2 v2-schedule-page" id="top">
      <V2Nav />
      <V2Scrollbar />
      <V2Scene>
        <V2Schedule locale={locale} requestedDay={query.day} days={days} />
      </V2Scene>
      <V2Footer />
    </div>
  );
}
