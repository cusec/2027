"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { State } from "country-state-city";
import { INSTITUTIONS, institutionMatchesProvince } from "@/lib/institutions";
import { ATTENDEE_TYPE_OPTIONS, TECH_AREA_OPTIONS, optionLabel } from "@/lib/ticketWizardOptions";
import { audienceSources, defaultDraft, newsletterImportMaxLength, type AudienceSource, type DeliveryChannel, type Draft, type Filters } from "@/lib/delegateEmail/contracts";

const endpoint = "/api/admin/delegate-email";
const outcomeStates = ["pending", "sending", "accepted", "delivered", "bounced", "complained", "skipped", "failed", "review"];
const countries = State.getStatesOfCountry("CA");

interface List {
  items: { _id: string; subject: string; status: string; updatedAt: string }[];
  available: boolean;
  broadcastAvailable: boolean;
  gmailAvailable: boolean;
  testMode: "disabled" | "simulated" | "email";
  testRecipients: string[];
  sender: { from: string; replyTo: string } | null;
}
interface Preview {
  digest: string;
  emails: string[];
  page: number;
  pages: number;
  sendable: number;
  matched: number;
  reasons: { unknownTicket: number; noConsent: number; suppressed: number };
  accounts: number;
  confirmedAccounts: number;
}
interface NewsletterImportResult {
  added: number;
  skipped: number;
  invalid: number;
}
interface Saved extends Draft {
  id: string;
  revision: number;
  tested: boolean;
  held: boolean;
  channel: DeliveryChannel;
  audienceCount: number;
  broadcastId?: string;
  broadcastIssue?: string;
  dispatchStarted: boolean;
  status: string;
  counts: Record<string, number>;
  outcomes: { _id: string; email: string; status: string; reason?: string; providerId?: string }[];
  page: number;
  pages: number;
  resumeAt?: string;
}

async function api<T>(body?: Record<string, unknown>, id?: string, page = 1): Promise<T> {
  const response = await fetch(id ? `${endpoint}?id=${id}&page=${page}` : endpoint, body ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  } : { cache: "no-store" });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "operation-failed");
  return data;
}

export default function DelegateEmailAdmin() {
  const t = useTranslations("V2.delegateEmail");
  const locale = useLocale();
  const [list, setList] = useState<List | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [draft, setDraft] = useState<Draft>(defaultDraft);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [schoolSearch, setSchoolSearch] = useState("");
  const [channel, setChannel] = useState<DeliveryChannel | "">("");
  const [confirm, setConfirm] = useState(false);
  const [showHtml, setShowHtml] = useState(false);
  const [newTestEmail, setNewTestEmail] = useState("");
  const [testEmail, setTestEmail] = useState("");
  const [suppress, setSuppress] = useState("");
  const [newsletterContacts, setNewsletterContacts] = useState("");
  const [newsletterConsent, setNewsletterConsent] = useState(false);
  const [newsletterResult, setNewsletterResult] = useState<NewsletterImportResult | null>(null);
  const newsletterFile = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const audienceDialog = useRef<HTMLDialogElement>(null);
  const audienceContent = useRef<HTMLDivElement>(null);

  const updateList = useCallback(async () => setList(await api<List>()), []);
  useEffect(() => { updateList().catch(() => setError("operation-failed")); }, [updateList]);

  const editable = !saved || saved.status === "draft";
  const selectedTestEmail = list?.testRecipients.includes(testEmail) ? testEmail : "";
  const audienceSource = draft.purpose === "logistics" ? "delegates" : draft.filters.source ?? "delegates";
  const canTest = saved && !dirty && editable && selectedTestEmail && list?.testMode !== "disabled";
  const review = preview && preview.sendable > 0 && saved && !dirty;
  const needsTest = Boolean(channel && channel !== "gmail" && !saved?.tested);
  const replyToNeedsDirect = Boolean(draft.replyTo?.trim() && channel && channel !== "direct");
  const broadcastUsesCid = channel === "broadcast" && /\bcid:/i.test(draft.html);
  const hasChannels = list?.available || list?.broadcastAvailable || list?.gmailAvailable;
  const search = schoolSearch.trim().toLocaleLowerCase(locale);
  const schools = INSTITUTIONS.filter(school => institutionMatchesProvince(school.value, draft.filters.province));
  const visibleSchools = schools.filter(school => school.name.toLocaleLowerCase(locale).includes(search));
  const errorMessage = error && (t.has(`errors.${error}`) ? t(`errors.${error}`) : t("errors.operation-failed"));
  const clearReview = () => { setPreview(null); setConfirm(false); };
  const updateDraft = (patch: Partial<Draft>) => {
    setDraft(current => ({ ...current, ...patch }));
    setDirty(true);
    clearReview();
  };
  const filter = <K extends keyof Filters>(key: K, value: Filters[K]) => {
    updateDraft({ filters: { ...draft.filters, [key]: value } });
  };
  const load = async (id: string, page = 1) => {
    const data = await api<Saved>(undefined, id, page);
    setSaved(data);
    setDraft({ subject: data.subject, replyTo: data.replyTo, html: data.html, plain: data.plain, purpose: data.purpose, filters: data.filters });
    setDirty(false);
    setChannel("");
    setSchoolSearch("");
    clearReview();
  };
  const run = async (work: () => Promise<unknown>, result?: string) => {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await work();
      if (result) setSuccess(result);
    } catch (problem) {
      const code = problem instanceof Error ? problem.message : "operation-failed";
      setError(code);
      setConfirm(false);
      if (code === "audience-changed") setPreview(null);
    } finally {
      setBusy(false);
    }
  };
  const loadAudiencePreview = (page = 1, digest?: string) => run(async () => {
    if (digest === undefined) clearReview();
    const result = await api<Preview>({ action: "preview", draft, page, digest });
    setPreview(result);
    if (audienceContent.current) audienceContent.current.scrollTop = 0;
  });
  const reset = (copy: Draft) => {
    setSaved(null);
    setChannel("");
    setDraft(copy);
    setSchoolSearch("");
    setDirty(Boolean(copy.subject));
    clearReview();
  };

  return <div className="v2-email" aria-busy={busy}>
    <p className="v2-admin__intro">{t("intro")}</p>
    {list && !hasChannels && <p role="status">{t("channelsDisabled")}</p>}
    {list?.testMode === "simulated" && <p role="status">{t("fake")}</p>}
    {list?.sender && <p>{list.available
      ? t("sender", list.sender)
      : t("senderFrom", { from: list.sender.from })}</p>}
    {errorMessage && <p role="alert">{errorMessage}</p>}
    {success && <p role="status">{t(success)}</p>}

    <section className="v2-campaign__section">
      <h2>{t("campaigns")}</h2>
      <div className="v2-email__actions">
        <button type="button" disabled={busy || dirty} onClick={() => reset(defaultDraft)}>{t("new")}</button>
        {saved && <button type="button" disabled={busy || dirty} onClick={() => reset({ ...draft, subject: `${draft.subject} (${t("copy")})` })}>{t("duplicate")}</button>}
        {dirty && <button type="button" disabled={busy} onClick={() => void run(() => saved ? load(saved.id) : Promise.resolve(reset(defaultDraft)))}>{t("discard")}</button>}
        <label>{t("open")} <select value={saved?.id ?? ""} disabled={busy || dirty} onChange={event => {
          const id = event.target.value;
          if (id) void run(() => load(id));
        }}>
          <option value="">{t("choose")}</option>
          {list?.items.map(item => <option key={item._id} value={item._id}>{item.subject} · {t(`status.${item.status}`)}</option>)}
        </select></label>
      </div>
    </section>

    {editable ? <>
      <section className="v2-campaign__section">
        <h2>{t("compose")}</h2>
        <div className="v2-email__fields">
          <label>{t("purpose")} <select value={draft.purpose} disabled={busy} onChange={event => {
            const purpose = event.target.value as Draft["purpose"];
            updateDraft({ purpose, filters: { ...draft.filters, ticket: purpose === "logistics" ? "confirmed" : draft.filters.ticket } });
          }}><option value="promotion">{t("promotion")}</option><option value="logistics">{t("logistics")}</option></select></label>
          <label>{t("replyTo")} <input type="email" maxLength={254} value={draft.replyTo ?? ""} placeholder={list?.sender?.replyTo ?? "chair@cusec.net"} disabled={busy} onChange={event => updateDraft({ replyTo: event.target.value })} /></label>
          <p>{t("replyToHelp")}</p>
          <label>{t("subject")} <input maxLength={200} value={draft.subject} disabled={busy} onChange={event => updateDraft({ subject: event.target.value })} /></label>
        </div>
        <p>{t("variables")}</p>
        <div className="v2-email__fields">
          <label>{t("html")} <textarea rows={9} maxLength={100000} value={draft.html} disabled={busy} onChange={event => updateDraft({ html: event.target.value })} /></label>
          <label>{t("plain")} <textarea rows={9} maxLength={40000} value={draft.plain} disabled={busy} onChange={event => updateDraft({ plain: event.target.value })} /></label>
        </div>
        <div className="v2-email__actions">
          <button type="button" disabled={busy} onClick={() => setShowHtml(!showHtml)}>{t(showHtml ? "hidePreview" : "showPreview")}</button>
          <button type="button" disabled={busy || !draft.subject.trim() || !draft.html.trim() || !draft.plain.trim()} onClick={() => void run(async () => {
            const result = await api<{ id: string }>({ action: "save", id: saved?.id, revision: saved?.revision, draft });
            await Promise.all([load(result.id), updateList()]);
          }, "saved")}>{t("save")}</button>
        </div>
        {showHtml && <iframe
          title={t("showPreview")}
          sandbox=""
          referrerPolicy="no-referrer"
          srcDoc={`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">${draft.html.replaceAll("{{greeting}}", "Hi Alex,").replaceAll("{{firstName}}", "Alex")}`}
        />}
      </section>

      <section className="v2-campaign__section">
        <h2>{t("testRecipients")}</h2>
        <p>{t("testRecipientHelp")}</p>
        {list?.testMode === "disabled" && <p>{t("testDisabled")}</p>}
        <form className="v2-email__actions" onSubmit={event => {
          event.preventDefault();
          void run(async () => {
            await api({ action: "add-test-recipient", email: newTestEmail });
            await updateList();
            setNewTestEmail("");
          }, "testRecipientAdded");
        }}>
          <label>{t("email")} <input type="email" required maxLength={254} value={newTestEmail}
            onChange={event => setNewTestEmail(event.target.value)} /></label>
          <button type="submit" disabled={busy}>{t("addTestRecipient")}</button>
        </form>
        <div className="v2-email__actions">
          <label>{t("testTo")} <select value={selectedTestEmail} disabled={busy}
            onChange={event => setTestEmail(event.target.value)}>
            <option value="">{t("chooseTestRecipient")}</option>
            {list?.testRecipients.map(email => <option key={email} value={email}>{email}</option>)}
          </select></label>
          <button type="button" disabled={busy || !selectedTestEmail} onClick={() => void run(async () => {
            await api({ action: "remove-test-recipient", email: selectedTestEmail });
            setTestEmail("");
            await updateList();
          }, "testRecipientRemoved")}>{t("removeTestRecipient")}</button>
          <button type="button" disabled={busy || !canTest} onClick={() => {
            if (!saved || !selectedTestEmail) return;
            void run(async () => {
              const result = await api<{ simulated: boolean }>({
                action: "test", id: saved.id, revision: saved.revision, email: selectedTestEmail,
              });
              if (!result.simulated) await load(saved.id);
              setSuccess(result.simulated ? "testSimulated" : "tested");
            });
          }}>{t("test")}</button>
        </div>
      </section>

      <section className="v2-campaign__section">
        <h2>{t("newsletterContacts")}</h2>
        <p>{t("newsletterImportHelp")}</p>
        <fieldset className="v2-email__filters" disabled={busy}>
          <div className="v2-email__fields">
            <label>{t("newsletterFile")} <input ref={newsletterFile} type="file" accept=".csv,.txt,text/csv,text/plain" onChange={event => {
              const file = event.target.files?.[0];
              if (!file) return;
              void run(async () => {
                setNewsletterResult(null);
                setNewsletterConsent(false);
                setNewsletterContacts("");
                if (file.size > newsletterImportMaxLength) {
                  event.target.value = "";
                  throw new Error("newsletter-import-limit");
                }
                setNewsletterContacts(await file.text());
              });
            }} /></label>
            <label>{t("newsletterAddresses")} <textarea rows={4} maxLength={newsletterImportMaxLength} value={newsletterContacts} onChange={event => {
              setNewsletterContacts(event.target.value);
              setNewsletterConsent(false);
              setNewsletterResult(null);
              if (newsletterFile.current) newsletterFile.current.value = "";
            }} /></label>
          </div>
          <div className="v2-email__actions">
            <label><input type="checkbox" checked={newsletterConsent} onChange={event => setNewsletterConsent(event.target.checked)} /> {t("newsletterConsent")}</label>
            <button type="button" disabled={!newsletterConsent || !newsletterContacts.trim()} onClick={() => {
              void run(async () => {
                clearReview();
                const result = await api<NewsletterImportResult>({ action: "import-newsletter", contacts: newsletterContacts, consentConfirmed: newsletterConsent });
                setNewsletterResult(result);
                setNewsletterContacts("");
                setNewsletterConsent(false);
                if (newsletterFile.current) newsletterFile.current.value = "";
              });
            }}>{t("newsletterImport")}</button>
          </div>
          {newsletterResult && <p role="status">{t("newsletterImported", { ...newsletterResult })}</p>}
        </fieldset>
      </section>

      <section className="v2-campaign__section">
        <h2>{t("audience")}</h2>
        {draft.purpose === "promotion" && <div className="v2-email__actions">
          <label>{t("audienceSource")} <select disabled={busy || !editable} value={audienceSource} onChange={event => filter("source", event.target.value as AudienceSource)}>
            {audienceSources.map(source => <option key={source} value={source}>{t(`audienceSources.${source}`)}</option>)}
          </select></label>
          {audienceSource === "both" && <p>{t("combinedAudienceHelp")}</p>}
        </div>}
        {audienceSource !== "newsletter" && <fieldset className="v2-email__filters" disabled={busy}>
          <div className="v2-email__fields v2-email__audience-fields">
            <label>{t("ticket")} <select value={draft.filters.ticket} disabled={draft.purpose === "logistics"} onChange={event => filter("ticket", event.target.value as Filters["ticket"])}>
              {(["all", "confirmed", "prospective"] as const).map(value => <option key={value} value={value}>{t(value)}</option>)}
            </select></label>
            <label>{t("province")} <select value={draft.filters.province} onChange={event => {
              const province = event.target.value;
              const schools = draft.filters.schools.filter(school => institutionMatchesProvince(school, province));
              setSchoolSearch("");
              updateDraft({ filters: { ...draft.filters, province, schools } });
            }}>
              <option value="">{t("any")}</option>
              {countries.map(state => <option key={state.isoCode} value={state.isoCode}>{state.name}</option>)}
            </select></label>
            <fieldset className="v2-email__schools">
              <legend>{t("schools")}</legend>
              <div className="v2-email__actions">
                <label>{t("searchSchools")} <input type="search" value={schoolSearch} onChange={event => setSchoolSearch(event.target.value)} /></label>
                {draft.filters.schools.length > 0 && <button type="button" onClick={() => filter("schools", [])}>{t("clearSchools")}</button>}
                <span aria-live="polite">{draft.filters.schools.length
                  ? t("schoolsSelected", { count: draft.filters.schools.length })
                  : t("anySchool")}</span>
              </div>
              {visibleSchools.length ? <ul className="v2-email__school-list">
                {visibleSchools.map(school => <li key={school.value}>
                  <label><input type="checkbox" checked={draft.filters.schools.includes(school.value)} onChange={event => {
                    const selected = draft.filters.schools.filter(value => institutionMatchesProvince(value, draft.filters.province));
                    filter("schools", event.target.checked ? [...selected, school.value] : selected.filter(value => value !== school.value));
                  }} /> {school.name}</label>
                </li>)}
              </ul> : <p>{t(schools.length ? "noSchoolsMatch" : "noSchoolsInProvince")}</p>}
            </fieldset>
            <label>{t("attendeeTypes")} <select multiple size={5} value={draft.filters.attendeeTypes} onChange={event => filter("attendeeTypes", Array.from(event.target.selectedOptions, option => option.value))}>
              {ATTENDEE_TYPE_OPTIONS.map(option => <option key={option.value} value={option.value}>{optionLabel(option, locale)}</option>)}
            </select></label>
            <label>{t("interests")} <select multiple size={5} value={draft.filters.interests} onChange={event => filter("interests", Array.from(event.target.selectedOptions, option => option.value))}>
              {TECH_AREA_OPTIONS.map(option => <option key={option.value} value={option.value}>{optionLabel(option, locale)}</option>)}
            </select></label>
          </div>
          <div className="v2-email__actions">
            {(["headDelegate", "resume", "resumeRoast"] as const).map(value => <label key={value}>
              <input type="checkbox" checked={draft.filters[value]} onChange={event => filter(value, event.target.checked)} /> {t(value)}
            </label>)}
          </div>
          <p>{t("filterHelp")}</p>
        </fieldset>}
        <div className="v2-email__actions">
          <button type="button" aria-haspopup="dialog" aria-disabled={busy} onClick={() => {
            if (busy) return;
            audienceDialog.current?.showModal();
            void loadAudiencePreview();
          }}>{t("preview")}</button>
        </div>
        <dialog ref={audienceDialog} className="v2-email__preview-dialog" aria-labelledby="delegate-email-preview-title" onClick={event => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}>
          <header className="v2-email__preview-header">
            <h3 id="delegate-email-preview-title">{t("recipientPreview")}</h3>
            <button type="button" onClick={() => audienceDialog.current?.close()}>{t("closeRecipientPreview")}</button>
          </header>
          <div ref={audienceContent} className="v2-email__preview-content" tabIndex={0} role="region" aria-labelledby="delegate-email-preview-title">
            {busy && <p role="status">{t("loadingRecipientPreview")}</p>}
            {errorMessage && <div role="alert">
              <p>{errorMessage}</p>
              <button type="button" disabled={busy} onClick={() => void loadAudiencePreview()}>{t("refreshRecipientPreview")}</button>
            </div>}
            {preview && <>
              <p><strong>{t("summary", { matched: preview.matched, sendable: preview.sendable })}</strong></p>
              <p>{t("skipSummary", preview.reasons)}</p>
              {audienceSource !== "newsletter" && <p>{t("accountCoverage", { accounts: preview.accounts, confirmedAccounts: preview.confirmedAccounts })}</p>}
              {preview.emails.length > 0
                ? <ul className="v2-email__recipient-list">{preview.emails.map(email => <li key={email}>{email}</li>)}</ul>
                : <p>{t("emptyRecipientPreview")}</p>}
            </>}
          </div>
          {preview && preview.pages > 1 && <footer className="v2-email__preview-pagination">
            <button type="button" aria-disabled={busy || preview.page <= 1} onClick={() => {
              if (!busy && preview.page > 1) void loadAudiencePreview(preview.page - 1, preview.digest);
            }}>{t("previousPage")}</button>
            <span role="status">{t("page", { page: preview.page, total: preview.pages })}</span>
            <button type="button" aria-disabled={busy || preview.page >= preview.pages} onClick={() => {
              if (!busy && preview.page < preview.pages) void loadAudiencePreview(preview.page + 1, preview.digest);
            }}>{t("nextPage")}</button>
          </footer>}
        </dialog>
        {preview && <div className="v2-email__review" aria-live="polite">
          <p>{t("summary", { matched: preview.matched, sendable: preview.sendable })}</p>
          {review && <>
            <div className="v2-email__actions">
              <label>{t("channel")} <select value={channel} disabled={busy} onChange={event => {
                setChannel(event.target.value as DeliveryChannel | "");
                setConfirm(false);
              }}>
                <option value="">{t("chooseChannel")}</option>
                {draft.purpose === "promotion" && <option value="broadcast" disabled={!list?.broadcastAvailable}>{t("channels.broadcast")}</option>}
                <option value="gmail" disabled={!list?.gmailAvailable}>{t("channels.gmail")}</option>
                {list?.available && <option value="direct">{t("channels.direct")}</option>}
              </select></label>
            </div>
            {draft.purpose === "promotion" && list && !list.broadcastAvailable && <p>{t("errors.broadcast-disabled")}</p>}
            {broadcastUsesCid && <p>{t("errors.broadcast-draft")}</p>}
            {draft.replyTo && <p>{t("replyToReview", { email: draft.replyTo })}</p>}
            {replyToNeedsDirect && <p>{t("errors.reply-to-direct")}</p>}
            {needsTest && <p>{t("errors.test-required")}</p>}
            {channel && !needsTest && !broadcastUsesCid && !replyToNeedsDirect && <div className="v2-email__actions">
              <label><input type="checkbox" checked={confirm} onChange={event => setConfirm(event.target.checked)} /> {
                t(channel === "gmail" ? "exportApproval" : "approval", { count: preview.sendable, subject: draft.subject })
              }</label>
              <button type="button" disabled={busy || !confirm} onClick={() => void run(async () => {
                await api({ action: "queue", id: saved.id, revision: saved.revision, digest: preview.digest, channel });
                await Promise.all([load(saved.id), updateList()]);
              }, channel === "gmail" ? "gmailPrepared" : "queued")}>{t(channel === "gmail" ? "prepareGmail" : channel === "broadcast" ? "queueBroadcast" : "queue")}</button>
            </div>}
          </>}
        </div>}
      </section>
    </> : saved && <section className="v2-campaign__section">
      <h2>{saved.subject}</h2>
      {saved.replyTo && <p>{t("replyToReview", { email: saved.replyTo })}</p>}
      <p>{t(`channels.${saved.channel}`)} · {t(`status.${saved.status}`)}</p>
      {saved.channel !== "direct" && <p>{t("approvedAudience", { count: saved.audienceCount })}</p>}
      {saved.broadcastIssue && t.has(`reason.${saved.broadcastIssue}`) && <p>{t(`reason.${saved.broadcastIssue}`)}</p>}
      {saved.broadcastId && <p>{t("broadcastReference")} <code>{saved.broadcastId}</code> · <a href="https://resend.com/broadcasts" target="_blank" rel="noreferrer">{t("openResend")}</a></p>}
      {saved.channel === "gmail" && <div>
        <p>{t("gmailInstructions")}</p>
        <label>{t("gmailBody")} <textarea readOnly rows={6} value={
          saved.plain.replaceAll("{{greeting}}", "Hi @FirstName,").replaceAll("{{firstName}}", "@FirstName")
        } /></label>
      </div>}
      {saved.held && <p>{t("legacyQueueHeld")}</p>}
      {saved.status === "queued" && saved.resumeAt && new Date(saved.resumeAt).getTime() > Date.now() &&
        <p>{t("rateLimited", { date: new Date(saved.resumeAt).toLocaleString(locale) })}</p>}
      {saved.channel === "direct" && <ul className="v2-email__counts">
        {outcomeStates.map(status => <li key={status}>{t(`status.${status}`)} <strong>{saved.counts[status] ?? 0}</strong></li>)}
      </ul>}
      <div className="v2-email__actions">
        <button type="button" disabled={busy} onClick={() => void run(async () => { await Promise.all([load(saved.id), updateList()]); })}>{t("refresh")}</button>
        {saved.channel === "gmail" && saved.status === "exported" && list?.gmailAvailable && <>
          <button type="button" disabled={busy} onClick={() => void run(async () => {
            const { csv } = await api<{ csv: string }>({ action: "gmail-download", id: saved.id });
            const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
            const link = document.createElement("a");
            link.href = url;
            link.download = `cusec-gmail-${saved.id}.csv`;
            link.click();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
          }, "gmailDownloaded")}>{t("downloadGmail")}</button>
          <a href="https://mail.google.com/" target="_blank" rel="noreferrer">{t("openGmail")}</a>
        </>}
        {saved.status === "queued" && !saved.dispatchStarted && <button type="button" disabled={busy} onClick={() => void run(async () => {
          await api({ action: "cancel", id: saved.id });
          await Promise.all([load(saved.id), updateList()]);
        })}>{t("cancel")}</button>}

      </div>
      {saved.outcomes.length > 0 && <details><summary>{t("outcomes")}</summary>
        <ul>{saved.outcomes.map(row => <li key={row._id}>
          {row.email} · {t(`status.${row.status}`)}
          {row.reason && t.has(`reason.${row.reason}`) ? ` · ${t(`reason.${row.reason}`)}` : ""}
          {row.providerId && <> · <code>{row.providerId}</code></>}
        </li>)}</ul>
        {saved.pages > 1 && <div className="v2-email__actions">
          <button type="button" disabled={busy || saved.page <= 1} onClick={() => void run(() => load(saved.id, saved.page - 1))}>{t("previousPage")}</button>
          <span>{t("page", { page: saved.page, total: saved.pages })}</span>
          <button type="button" disabled={busy || saved.page >= saved.pages} onClick={() => void run(() => load(saved.id, saved.page + 1))}>{t("nextPage")}</button>
        </div>}
      </details>}
    </section>}

    <section className="v2-campaign__section">
      <h2>{t("suppression")}</h2>
      <form className="v2-email__actions" onSubmit={event => {
        event.preventDefault();
        void run(async () => {
          await api({ action: "suppress", email: suppress });
          setSuppress("");
          clearReview();
        }, "suppressed");
      }}>
        <label>{t("email")} <input type="email" required value={suppress} onChange={event => setSuppress(event.target.value)} /></label>
        <button type="submit" disabled={busy}>{t("suppress")}</button>
      </form>
    </section>
  </div>;
}
