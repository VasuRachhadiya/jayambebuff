import { redirect } from "next/navigation";
import { getCurrentOwner } from "@/lib/auth/session";
import {
  getChallanSuggestions,
  getChallansSyncVersion,
  getNextChallanNumberPreview,
  listChallans,
} from "@/lib/db/challans";
import { DashboardClient } from "@/components/DashboardClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const owner = await getCurrentOwner();
  if (!owner) {
    redirect("/login");
  }

  const [challans, suggestions, nextChallanNoPreview, sync] = await Promise.all(
    [
      listChallans(),
      getChallanSuggestions(),
      getNextChallanNumberPreview(),
      getChallansSyncVersion(),
    ]
  );

  return (
    <DashboardClient
      ownerUsername={owner.username}
      initialChallans={challans}
      initialSuggestions={suggestions}
      initialNextChallanNoPreview={nextChallanNoPreview}
      initialSync={sync}
    />
  );
}
