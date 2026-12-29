import { useFormatter, useTranslations } from "next-intl";

const hotels = [
	{
		id: "best-western",
		name: "Best Western Ville-Marie",
		address: "3407 rue Peel, Montréal, QC H3A 1W7",
		rates: [140, 150, 160],
		bookingUrl: "https://www.bestwestern.com/en_US/book/hotel-rooms.67012.html?groupId=F43CS5G8",
	},
	{
		id: "marriott",
		name: "Marriott Residence Inn Montréal Centre-ville / Downtown",
		address: "2045 rue Peel, Montréal, QC H3A 1T6",
		rates: [196, 225, 274],
		bookingUrl: "https://www.marriott.com/event-reservations/reservation-link.mi?id=1797626892421&key=CORP&app=resvlink",
	},
] as const;

const occupancies = ["one-two", "three", "four"] as const;

export default function V2Hotels() {
	const t = useTranslations("V2.hotels");
	const format = useFormatter();

	return (
		<section className="v2-dawn__hotels" id="hotels" aria-labelledby="hotels-title">
			<h2 className="v2-heading-pill v2-dawn__hotels-title" id="hotels-title">{t("heading")}</h2>
			<div className="v2-dawn__hotel-grid">
				{hotels.map((hotel) => (
					<article className="v2-card v2-glass v2-dawn__hotel" key={hotel.id}>
						<h3 className="v2-card__title">{hotel.name}</h3>
						<p className="v2-card__body">{hotel.address}</p>
						<p className="v2-card__body">{t(`${hotel.id}-details`)}</p>
						<div className="v2-dawn__hotel-rates">
							<h4>{t(hotel.id === "best-western" ? "rates-before-tax" : "rates")}</h4>
							<dl>
								{occupancies.map((occupancy, index) => (
									<div key={occupancy}>
										<dt>{t(occupancy)}</dt>
										<dd>{format.number(hotel.rates[index], {
											style: "currency",
											currency: "CAD",
											currencyDisplay: "narrowSymbol",
											maximumFractionDigits: 0,
										})}</dd>
									</div>
								))}
							</dl>
						</div>
						{hotel.id === "best-western" && (
							<p className="v2-card__body"><strong>{t("best-western-deadline")}</strong></p>
						)}
						<a className="v2-btn v2-btn--primary" href={hotel.bookingUrl}>
							{t(`${hotel.id}-book`)}
						</a>
					</article>
				))}
			</div>
		</section>
	);
}
