"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { analyticsAttributes } from "@/lib/analytics/events";
import { trackEvent } from "@/lib/analytics/client";

const PADS = [1, 2, 3, 4, 5] as const;

/* Retained FAQ slots and ticket/hotel link wiring for future announcements.
const DISABLED_PADS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
const DISABLED_TICKETS_URL = "https://www.tickettailor.com/events/cusec";
*/
export default function V2Faq({ scheduleEnabled }: { scheduleEnabled: boolean }) {
	const t = useTranslations("V2.faq");
	// exactly one pad open at a time; clicking the open one closes it
	const [openPad, setOpenPad] = useState<number | null>(1);

	// shared rich-text tags so the answers can carry bold, lists and links
	const tags = {
		p: (chunks: ReactNode) => <p>{chunks}</p>,
		b: (chunks: ReactNode) => <strong>{chunks}</strong>,
		ul: (chunks: ReactNode) => <ul className="v2-pad__list">{chunks}</ul>,
		li: (chunks: ReactNode) => <li>{chunks}</li>,
		venue: (chunks: ReactNode) => <a href="#venue">{chunks}</a>,
		schedule: (chunks: ReactNode) => <Link href="/schedule">{chunks}</Link>,
		speakers: (chunks: ReactNode) => <Link href="/speakers">{chunks}</Link>,
		sponsors: (chunks: ReactNode) => <Link href="/sponsors">{chunks}</Link>,
		tickets: (chunks: ReactNode) => <Link href="/tickets">{chunks}</Link>,
		email: (chunks: ReactNode) => (
			<a
				href="mailto:info@cusec.net"
				{...analyticsAttributes("contact_clicked", {
					purpose: "faq",
					location: "faq",
				})}
			>
				{chunks}
			</a>
		),
	};

	return (
		<section className="v2-section v2-faq v2-reveal" id="faq">
			<div className="v2-container">
				<div className="v2-faq__head">
					<h2 className="v2-heading-pill">{t("heading")}</h2>
				</div>

				<div className="v2-faq__pond">
					{PADS.map((n) => {
						const isOpen = openPad === n;
						const showLineupOnly = n === 2 && !scheduleEnabled;
						return (
							<div
								key={n}
								className={`v2-pad v2-pad--${n}${isOpen ? " is-open" : ""}`}
							>
								<button
									type="button"
									className="v2-pad__q"
									aria-expanded={isOpen}
									aria-controls={`v2-faq-a-${n}`}
									onClick={() => {
										if (!isOpen) {
											// only an open counts - closing is not a signal
											trackEvent("faq_opened", { faq_id: `faq_${n}`, page: "landing" });
										}
										setOpenPad(isOpen ? null : n);
									}}
								>
									{t(showLineupOnly ? "q2-lineup" : `q${n}`)}
									<span className="v2-pad__toggle" aria-hidden="true" />
								</button>

								{/* 0fr -> 1fr on the wrapper reveals the answer without
								    reflowing its text - see sponsors-faq.css */}
								<div className="v2-pad__a" id={`v2-faq-a-${n}`} role="region">
									<div className="v2-pad__body">{t.rich(showLineupOnly ? "a2-lineup" : `a${n}`, tags)}</div>
								</div>
							</div>
						);
					})}
				</div>
			</div>
		</section>
	);
}
