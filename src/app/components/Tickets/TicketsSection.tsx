"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import TicketCard, { type PassType } from "./TicketCard";
import type { TicketType, TicketWidgetConfig } from "@/lib/ticketTailor";

const PASS_TYPES: PassType[] = ["student", "professional", "one-day"];

function passTypeOf(name: string): PassType {
  if (/^one day ticket$/i.test(name.trim())) return "one-day";
  return /professional|professionnel/i.test(name) ? "professional" : "student";
}

const isVip = (name: string) => /\bvip\b/i.test(name);

interface TicketsSectionProps {
  tickets: TicketType[];
  widgetConfig: TicketWidgetConfig;
  purchasedTicketName?: string | null;
  onBuy?: (ticket: TicketType) => void;
}

export default function TicketsSection({
  tickets,
  widgetConfig,
  purchasedTicketName = null,
  onBuy,
}: TicketsSectionProps) {
  const t = useTranslations("V2.passes");
  const checkoutConfigured = Boolean(widgetConfig.boxOfficeName && widgetConfig.eventUrl);

  const groups = useMemo(
    () =>
      PASS_TYPES.flatMap((passType) => {
        const mine = tickets.filter((ticket) => passTypeOf(ticket.name) === passType);
        const base = mine.find((ticket) => !isVip(ticket.name));
        const vip = mine.find((ticket) => isVip(ticket.name)) ?? null;
        if (base) return [{ passType, base, vip }];
        return vip ? [{ passType, base: vip, vip: null }] : [];
      }),
    [tickets]
  );

  const [passType, setPassType] = useState<PassType>(groups[0]?.passType ?? "student");
  const group = groups.find((g) => g.passType === passType) ?? groups[0];
  if (!group) return null;

  const owns = (ticket: TicketType | null) =>
    !!ticket &&
    !!purchasedTicketName &&
    purchasedTicketName.toLowerCase().includes(ticket.name.toLowerCase());

  return (
    <div className="tickets-section">
      {groups.length > 1 && (
        <div className="ticket-toggle" role="group" aria-label={t("toggle-label")}>
          {groups.map((g) => (
            <button
              key={g.passType}
              type="button"
              className={`ticket-toggle__option${g.passType === group.passType ? " is-on" : ""}`}
              aria-pressed={g.passType === group.passType}
              onClick={() => setPassType(g.passType)}
            >
              {t(`toggle-${g.passType}`)}
            </button>
          ))}
        </div>
      )}

      <div className="v2-passes__grid">
        <TicketCard
          key={group.base.id}
          ticket={group.base}
          vip={group.vip}
          passType={group.passType}
          checkoutConfigured={checkoutConfigured}
          purchased={owns(group.base) || owns(group.vip)}
          onBuy={onBuy}
        />
      </div>
    </div>
  );
}
