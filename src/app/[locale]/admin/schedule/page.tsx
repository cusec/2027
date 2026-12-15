import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { auth0 } from "@/lib/auth0";
import { CONFERENCE_DAYS } from "@/lib/schedule";
import { listScheduleEdits } from "@/lib/scheduleEdits";
import { isPublicScheduleEnabled } from "@/lib/scheduleVisibility";
import { getPathname, Link, notFound } from "@/i18n/navigation";
import V2Scene from "@/app/components/v2/Scene/V2Scene";
import { applyScheduleEdit, getProgramDay, listCustomScheduleEvents } from "@/app/components/v2/Schedule/scheduleProgram";
import ScheduleCalendarEditor from "./ScheduleCalendarEditor";

export const metadata: Metadata = { title: "Schedule editor", robots: { index: false, follow: false } };

export default async function ScheduleAdminPage({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ day?: string }>;
}) {
  const [{ locale }, query, session, t] = await Promise.all([
    params,
    searchParams,
    auth0.getSession(),
    getTranslations("V2.scheduleAdmin"),
  ]);
  const user = session?.user;
  if (user && !user["cusec/roles"]?.includes("Admin")) notFound();

  const day = CONFERENCE_DAYS.find(entry => entry.slug === query.day) ?? CONFERENCE_DAYS[0];
  const label = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC", weekday: "long", month: "long", day: "numeric",
  });
  const rows = user ? await Promise.all([
    getTranslations({ locale: "en-CA", namespace: "V2.schedule.program" }),
    getTranslations({ locale: "fr-CA", namespace: "V2.schedule.program" }),
    listScheduleEdits(),
  ]).then(([en, fr, edits]) => {
    const translate = locale === "fr-CA" ? fr : en;
    const builtIn = CONFERENCE_DAYS.flatMap(originalDay => {
      const english = getProgramDay(originalDay.slug, en).events;
      const french = getProgramDay(originalDay.slug, fr).events;
      return english.flatMap((event, index) => {
        const edit = edits[event.programId];
        if (edit?.deleted || (edit?.fields.day || originalDay.slug) !== day.slug) return [];
        const translated = french[index];
        return [{
          event: applyScheduleEdit(locale === "fr-CA" ? translated : event, edit?.fields, locale, translate),
          edit,
          defaults: {
            day: originalDay.slug, placement: event.placement, color: event.color, vip: String(Boolean(event.vip)),
            startTime: event.startTime, endTime: event.endTime,
            titleEn: event.title, titleFr: translated.title,
            locationEn: event.location, locationFr: translated.location,
          },
        }];
      });
    });
    const custom = listCustomScheduleEvents(edits, locale, translate)
      .filter(row => row.day === day.slug)
      .map(({ event }) => ({ event, edit: edits[event.programId], defaults: {} }));
    return [...builtIn, ...custom];
  }).catch((error: unknown) => {
    console.error("Could not load the schedule editor", error);
    return null;
  }) : null;

  return (
    <main className="v2 v2-admin v2-campaign">
      <V2Scene>
        <div className="v2-admin__wrap v2-schedule-admin__wrap">
          <section className="v2-glass v2-admin__panel">
            <Link className="v2-admin__back" href="/admin">{t("back")}</Link>
            <h1 className="v2-pixel v2-admin__title">{t("title")}</h1>
            <p className="v2-admin__intro">{t("intro")}</p>
            {!user ? (
              <a className="v2-btn v2-btn--primary" href={`/auth/login?returnTo=${encodeURIComponent(getPathname({ locale, href: { pathname: "/admin/schedule", query: { day: day.slug } } }))}`}>
                {t("signIn")}
              </a>
            ) : rows ? (
              <>
                <nav className="v2-schedule-admin__days" aria-label={t("days")}>
                  {CONFERENCE_DAYS.map(entry => (
                    <Link
                      key={entry.slug}
                      className="v2-btn"
                      aria-current={entry.slug === day.slug ? "date" : undefined}
                      href={{ pathname: "/admin/schedule", query: { day: entry.slug } }}
                    >
                      {label.format(new Date(entry.date + "T12:00:00Z"))}
                    </Link>
                  ))}
                </nav>
                {isPublicScheduleEnabled() && (
                  <Link href={{ pathname: "/schedule", query: { day: day.slug } }}>{t("view")}</Link>
                )}
                <p className="v2-campaign__note">{t("instructions")}</p>
                <ScheduleCalendarEditor key={day.slug} day={day.slug} rows={rows} />
              </>
            ) : <p role="alert">{t("loadError")}</p>}
          </section>
        </div>
      </V2Scene>
    </main>
  );
}
