"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { SCHEDULE_EDIT_FIELDS, SCHEDULE_EDIT_LIMITS, type ScheduleEditFields } from "@/lib/scheduleEditFields";
import { saveScheduleEvent, type ScheduleSaveState } from "./actions";

const initialState: ScheduleSaveState = { status: "idle" };

export default function ScheduleEventForm({ id, initialRevision, initialFields, defaults }: {
  id: string;
  initialRevision: number;
  initialFields?: ScheduleEditFields;
  defaults: ScheduleEditFields;
}) {
  const t = useTranslations("V2.scheduleAdmin");
  const [revision, setRevision] = useState(initialRevision);
  const [fields, setFields] = useState(initialFields ?? {});
  const [state, action, pending] = useActionState(async (_previous: ScheduleSaveState, form: FormData) => {
    const result = await saveScheduleEvent(form);
    if (result.status === "saved") setRevision(result.revision);
    return result;
  }, initialState);
  const saved = state.status === "saved";

  return (
    <form action={action} className="v2-schedule-admin__form">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="revision" value={revision} />
      <fieldset disabled={pending} className="v2-campaign__form">
        {SCHEDULE_EDIT_FIELDS.map(field => (
          <label key={field}>
            {t(field)}
            <input
              name={field}
              value={fields[field] ?? ""}
              maxLength={SCHEDULE_EDIT_LIMITS[field]}
              placeholder={defaults[field]}
              onChange={event => setFields({ ...fields, [field]: event.target.value })}
            />
          </label>
        ))}
        <button className="v2-btn v2-btn--primary" type="submit">{t(pending ? "saving" : "save")}</button>
      </fieldset>
      {state.status !== "idle" && (
        <p role={saved ? "status" : "alert"} className={saved ? "v2-campaign__success" : "v2-campaign__error"}>
          {t(state.status)}
        </p>
      )}
    </form>
  );
}
