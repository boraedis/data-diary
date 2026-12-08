import { SleepTimesTrendChart } from "@/components/charts/sleep-charts";
import { getSleepNightsData } from "@/lib/charts";

export const dynamic = "force-dynamic";

// The chart component owns the page shell, same as /charts/sleep-trend:
// the Days filter and the chart share state, and formatter props can't
// cross the server/client boundary.
export default async function Page() {
  const data = await getSleepNightsData();
  return <SleepTimesTrendChart data={data} />;
}
