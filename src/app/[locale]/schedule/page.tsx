import type { Metadata } from "next";
import { notFound } from "@/i18n/navigation";
import { isPublicScheduleEnabled } from "@/lib/scheduleVisibility";
import { getTranslations } from "next-intl/server";
import V2Footer from "@/app/components/v2/Footer/V2Footer";
import V2Nav from "@/app/components/v2/Nav/V2Nav";
import V2Scene from "@/app/components/v2/Scene/V2Scene";
import V2Schedule from "@/app/components/v2/Schedule/V2Schedule";
import V2Scrollbar from "@/app/components/v2/Scrollbar/V2Scrollbar";
import { alternatesFor } from "@/lib/seo";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ day?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  if (!isPublicScheduleEnabled()) notFound();
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "V2.schedule" });
  return {
    title: t("title"),
    description: t("subline"),
    alternates: alternatesFor(locale, "/schedule"),
  };
}

export default async function SchedulePage({ params, searchParams }: Props) {
  if (!isPublicScheduleEnabled()) notFound();
  const [{ locale }, query] = await Promise.all([params, searchParams]);

  return (
    <div className="v2 v2-schedule-page" id="top">
      <V2Nav />
      <V2Scrollbar />
      <V2Scene>
        <V2Schedule locale={locale} requestedDay={query.day} />
      </V2Scene>
      <V2Footer />
    </div>
  );
}
