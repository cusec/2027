import type { Metadata } from "next";
import NextLink from "next/link";
import { getTranslations } from "next-intl/server";
import { auth0 } from "@/lib/auth0";
import { Link, getPathname } from "@/i18n/navigation";
import V2Scene from "@/app/components/v2/Scene/V2Scene";
import DelegateEmailAdmin from "./DelegateEmailAdmin";

export const metadata: Metadata = { title: "Delegate Email", robots: { index: false, follow: false } };

export default async function DelegateEmailPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations("V2.delegateEmail");
  const session = await auth0.getSession();
  const admin = session?.user?.["cusec/roles"]?.includes("Admin");

  return <main className="v2 v2-admin v2-campaign">
    <V2Scene>
      <div className="v2-admin__wrap">
        <div className="v2-glass v2-admin__panel">
          <Link className="v2-admin__back" href="/admin">{t("back")}</Link>
          <h1 className="v2-pixel v2-admin__title">{t("title")}</h1>
          {admin ? <>
            <section className="v2-campaign__section">
              <h2>{t("wrappedTitle")}</h2>
              <p>{t("wrappedDescription")}</p>
              <div className="v2-email__actions">
                <NextLink prefetch={false} download href="/api/admin/wrapped-broadcast?file=contacts">{t("wrappedContacts")}</NextLink>
                <NextLink prefetch={false} download href="/api/admin/wrapped-broadcast?file=html">{t("wrappedHtml")}</NextLink>
                <NextLink prefetch={false} download href="/api/admin/wrapped-broadcast?file=plain">{t("wrappedPlain")}</NextLink>
                <NextLink prefetch={false} download href="/api/admin/wrapped-broadcast?file=subject">{t("wrappedSubject")}</NextLink>
                <NextLink prefetch={false} download="wrapped-summary.json" href="/api/admin/wrapped-broadcast?file=summary">{t("wrappedSummary")}</NextLink>
              </div>
            </section>
            <DelegateEmailAdmin />
          </> : session?.user ? <p>{t("restricted")}</p> :
            <a className="v2-btn v2-btn--primary" href={`/auth/login?returnTo=${encodeURIComponent(getPathname({ locale, href: "/admin/delegate-email" }))}`}>{t("signIn")}</a>}
        </div>
      </div>
    </V2Scene>
  </main>;
}
