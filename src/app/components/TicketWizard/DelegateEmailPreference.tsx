"use client";

import { useEffect, useId, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

export default function DelegateEmailPreference() {
  const t = useTranslations("V2.delegateEmail.preferences");
  const locale = useLocale();
  const id = useId();
  const [subscribed, setSubscribed] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const abort = new AbortController();
    fetch("/api/delegate-email/preferences", { signal: abort.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (data) setSubscribed(data.subscribed); })
      .catch(() => {});
    return () => abort.abort();
  }, []);

  if (subscribed === null) return null;
  return <section className="v2-email-preference" aria-labelledby={id}>
    <h2 id={id}>{t("title")}</h2>
    <p>{subscribed ? t("subscribed") : t("description")} <Link href="/privacy-policy">{t("privacy")}</Link></p>
    <button className="v2-btn v2-btn--primary" type="button" disabled={busy} onClick={async () => {
      setBusy(true);
      setFailed(false);
      try {
        const response = await fetch("/api/delegate-email/preferences", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ subscribed: !subscribed, locale }),
        });
        if (!response.ok) throw new Error("Email preference update failed");
        const data = await response.json();
        setSubscribed(data.subscribed);
        if (data.subscribed === subscribed) setFailed(true);
      } catch {
        setFailed(true);
      } finally {
        setBusy(false);
      }
    }}>{t(subscribed ? "unsubscribe" : "subscribe")}</button>
    {failed && <p role="alert">{t("failure")}</p>}
  </section>;
}
