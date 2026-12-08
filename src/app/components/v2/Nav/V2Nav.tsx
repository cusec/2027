import { isPublicScheduleEnabled } from "@/lib/scheduleVisibility";
import V2NavClient from "./V2NavClient";

export default function V2Nav() {
	return <V2NavClient scheduleEnabled={isPublicScheduleEnabled()} />;
}
