import type { Metadata } from "next";
import { notFound } from "@/i18n/navigation";
import { isPublicScheduleEnabled } from "@/lib/scheduleVisibility";
import { getTranslations } from "next-intl/server";
import V2SchedulePage from "@/app/components/v2/Schedule/V2SchedulePage";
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

  return <V2SchedulePage locale={locale} day={query.day} mobileLayout="vertical" />;
}
