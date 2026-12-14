import V2Footer from "../Footer/V2Footer";
import V2Nav from "../Nav/V2Nav";
import V2Scene from "../Scene/V2Scene";
import V2Scrollbar from "../Scrollbar/V2Scrollbar";
import V2Schedule from "./V2Schedule";

export default function V2SchedulePage({ locale, day, mobileLayout, schedulePath }: {
  locale: string;
  day?: string;
  mobileLayout?: "horizontal" | "vertical";
  schedulePath?: string;
}) {
  return (
    <div className="v2 v2-schedule-page" id="top">
      <V2Nav />
      <V2Scrollbar />
      <V2Scene>
        <V2Schedule locale={locale} requestedDay={day} mobileLayout={mobileLayout} schedulePath={schedulePath} />
      </V2Scene>
      <V2Footer />
    </div>
  );
}
