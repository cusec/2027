"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { CONFERENCE_DAYS, SCHEDULE_COLOURS } from "@/lib/schedule";
import { SCHEDULE_EDIT_LIMITS, SCHEDULE_PLACEMENTS, type ScheduleEditFields } from "@/lib/scheduleEditFields";
import { saveScheduleEvent, type ScheduleSaveState } from "./actions";

const initialState: ScheduleSaveState = { status: "idle" };

export default function ScheduleEventForm({ id, initialRevision, initialFields, defaults, day, onSaved, onCancel }: {
  id?: string;
  initialRevision: number;
  initialFields?: ScheduleEditFields;
  defaults: ScheduleEditFields;
  day: string;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations("V2.scheduleAdmin");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [fields, setFields] = useState(initialFields ?? (id ? {} : { day, placement: "hall", color: "accent", vip: "false" }));
  const [state, action, pending] = useActionState(async (_previous: ScheduleSaveState, form: FormData) => {
    const result = await saveScheduleEvent(form);
    if (result.status === "saved") onSaved();
    return result;
  }, initialState);

  function select(field: "day" | "color" | "placement" | "vip", options: readonly string[]) {
    const label = (option: string) => t(`options.${field}.${option}`);
    const fallback = defaults[field];
    return (
      <label>
        {t(field)}
        <select name={field} value={fields[field] || (fallback ? "" : field === "vip" ? "false" : options[0])} onChange={event => setFields({ ...fields, [field]: event.target.value })}>
          {fallback && <option value="">{t("original", { value: label(fallback) })}</option>}
          {options.map(option => <option value={option} key={option}>{label(option)}</option>)}
        </select>
      </label>
    );
  }

  return (
    <form action={action} className="v2-schedule-admin__form">
      <input type="hidden" name="id" value={id ?? ""} />
      <input type="hidden" name="revision" value={initialRevision} />
      {(!id || confirmDelete) && <input type="hidden" name="operation" value={confirmDelete ? "delete" : "create"} />}
      <fieldset disabled={pending} className="v2-campaign__form">
        {select("day", CONFERENCE_DAYS.map(entry => entry.slug))}
        {select("color", SCHEDULE_COLOURS)}
        {select("placement", SCHEDULE_PLACEMENTS)}
        {select("vip", ["true", "false"])}
        {(["startTime", "endTime", "titleEn", "titleFr", "locationEn", "locationFr"] as const).map(field => (
          <label key={field}>
            {t(field)}
            <input
              name={field}
              value={fields[field] ?? ""}
              maxLength={SCHEDULE_EDIT_LIMITS[field]}
              placeholder={defaults[field]}
              required={!id && (field === "startTime" || field === "endTime" || field === "titleEn")}
              onChange={event => setFields({ ...fields, [field]: event.target.value })}
            />
          </label>
        ))}
        {(["descriptionEn", "descriptionFr"] as const).map(field => (
          <label key={field}>
            {t(field)}
            <textarea name={field} rows={3} maxLength={SCHEDULE_EDIT_LIMITS[field]} value={fields[field] ?? ""}
              placeholder={defaults[field]} onChange={event => setFields({ ...fields, [field]: event.target.value })} />
          </label>
        ))}
        <div className="v2-schedule-admin__toolbar v2-schedule-admin__actions">
          {confirmDelete ? <>
            <p>{t("confirmDelete")}</p>
            <button className="v2-btn v2-schedule-admin__delete" type="submit" formNoValidate>{t("delete")}</button>
            <button className="v2-btn v2-btn--outline" type="button" onClick={() => setConfirmDelete(false)}>{t("keep")}</button>
          </> : <>
            <button className="v2-btn v2-btn--primary" type="submit">{t(pending ? "saving" : "save")}</button>
            <button className="v2-btn v2-btn--outline" type="button" onClick={onCancel}>{t("cancel")}</button>
            {id && <button className="v2-btn v2-schedule-admin__delete" type="button" onClick={() => setConfirmDelete(true)}>{t("delete")}</button>}
          </>}
        </div>
      </fieldset>
      {state.status !== "idle" && state.status !== "saved" && <p role="alert" className="v2-campaign__error">{t(state.status)}</p>}
    </form>
  );
}
