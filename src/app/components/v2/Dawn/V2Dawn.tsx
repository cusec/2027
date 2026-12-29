import { useTranslations } from "next-intl";
import { analyticsAttributes } from "@/lib/analytics/events";
import { Link } from "@/i18n/navigation";
import V2CdPlayer from "./V2CdPlayer";
import V2Hotels from "./V2Hotels";
import V2Polaroid from "./V2Polaroid";

export default function V2Dawn() {
	const t = useTranslations("V2.dawn");

	const stats = [1, 2, 3, 4] as const;
	const tags = [1, 2, 3] as const;
	const aboutStats = [1, 2, 3, 4] as const;
	const knowPoints = [1, 2, 3, 4] as const;

	return (
		<section className="v2-section v2-dawn v2-reveal" id="conference">
			<div className="v2-container">
				{/* --- top row: polaroid · stats · CD player --- */}
				<div className="v2-dawn__top">
					<V2Polaroid
						src="/assets/v2/photos/cam_0.webp"
						caption={t("photo-1-caption")}
						tilt={-3}
						className="v2-dawn__photo-1"
					/>

					<div className="v2-dawn__stats-group">
						<ul className="v2-dawn__stats">
							{stats.map((n) => (
								<li key={n} className="v2-stat">
									<span className="v2-stat__value v2-pixel">
										{t(`stat-${n}-value`)}
									</span>
									<span className="v2-stat__label">{t(`stat-${n}-label`)}</span>
								</li>
							))}
						</ul>

						<Link
							className="v2-btn v2-btn--primary"
							href="/tickets"
							{...analyticsAttributes("ticket_cta_clicked", { location: "dawn", destination: "tickets" })}
						>
							{t("stats-cta")}
						</Link>
					</div>

					<V2CdPlayer />
				</div>

				<div className="v2-dawn__grid">
					<article className="v2-card v2-glass v2-dawn__about">
						<p className="v2-card__eyebrow">{t("about-eyebrow")}</p>
						<h2 className="v2-card__title">{t("about-title")}</h2>
						<p className="v2-card__body">{t("about-body")}</p>

						<ul className="v2-dawn__tags">
							{tags.map((n) => (
								<li key={n}>
									<span className="v2-tag v2-pixel">{t(`about-tag-${n}`)}</span>
									<span>{t(`about-tag-${n}-body`)}</span>
								</li>
							))}
						</ul>

						<p className="v2-dawn__about-stats-label v2-pixel">
							{t("about-stats-label")}
						</p>
						<ul className="v2-dawn__about-stats">
							{aboutStats.map((n) => (
								<li key={n}>
									<span className="v2-pixel">{t(`about-stat-${n}-value`)}</span>
									<span>{t(`about-stat-${n}-label`)}</span>
								</li>
							))}
						</ul>
					</article>

					<article className="v2-card v2-glass v2-dawn__who">
						<p className="v2-card__eyebrow">{t("who-eyebrow")}</p>
						<h2 className="v2-card__title">{t("who-title")}</h2>
						<p className="v2-card__body">{t("who-body")}</p>
					</article>

					<V2Polaroid
						src="/assets/v2/photos/cam_3.webp"
						caption={t("photo-2-caption")}
						tilt={3}
						className="v2-dawn__photo-2"
					/>

						<article className="v2-card v2-glass v2-dawn__know">
						<p className="v2-card__eyebrow">{t("know-eyebrow")}</p>
						<ul className="v2-dawn__know-list">
							{knowPoints.map((n) => (
								<li key={n}>
									<span>{t(`know-${n}`)}</span>
								</li>
							))}
						</ul>
					</article>
				</div>
				<article className="v2-card v2-glass v2-dawn__venue" id="venue" aria-labelledby="venue-title">
					<div className="v2-dawn__venue-copy">
						<p className="v2-card__eyebrow">{t("venue-eyebrow")}</p>
						<h2 className="v2-card__title" id="venue-title">Centre Mont-Royal</h2>
						<p className="v2-card__body">{t("venue-dates")}</p>
						<address className="v2-card__body">
							{t("venue-street")}<br />
							Montréal, QC H3A 3R8
						</address>
						<a
							className="v2-btn v2-btn--primary"
							href="https://www.google.com/maps/dir/?api=1&destination=Centre+Mont-Royal%2C+2200+Rue+Mansfield%2C+Montr%C3%A9al"
						>
							{t("venue-directions")}
						</a>
					</div>
					<figure className="v2-dawn__venue-photo">
						<img src="/assets/v2/photos/centre-mont-royal.webp" alt={t("venue-photo-alt")} width={1080} height={1260} loading="lazy" decoding="async" />
						<figcaption>
							<a href="https://commons.wikimedia.org/wiki/File:Centre_Mont-Royal.jpg">{t("venue-photo-credit")}</a>
						</figcaption>
					</figure>
				</article>
				<V2Hotels />
			</div>
		</section>
	);
}
