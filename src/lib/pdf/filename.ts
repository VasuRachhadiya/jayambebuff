import type { ChallanDTO } from "@/lib/types";

export function getChallanPdfFilename(
  challan: Pick<ChallanDTO, "challanNo" | "challanDate">
): string {
  const safeDate = challan.challanDate.replace(/[^0-9-]/g, "");
  return `Delivery_Challan_${challan.challanNo}_${safeDate}.pdf`;
}
