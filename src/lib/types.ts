export interface ChallanItemDTO {
  id: string;
  rowIndex: number;
  itemName: string;
  itemDescription: string;
  pcNo: string; // e.g. "R-2274"
  quantity: number;
}

export interface ChallanDTO {
  id: string;
  challanNo: number;
  challanDate: string; // DD-MM-YYYY
  partyName: string;
  partyAddress: string;
  vehicleNumber: string;
  partyChallanNo: string;
  totalQuantity: number;
  driveFileId: string | null;
  driveSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
  items: ChallanItemDTO[];
}

export interface PartySuggestion {
  partyName: string;
  partyAddress: string;
}

export interface ChallanSuggestions {
  parties: PartySuggestion[];
  partyAddresses: string[];
  vehicles: string[];
  partyChallanNos: string[];
  itemNames: string[];
  itemDescriptions: string[];
  pcDigits: string[];
  quantities: string[];
}

export interface SessionInfoDTO {
  id: string;
  deviceLabel: string;
  userAgent: string;
  createdAt: string;
  lastSeenAt: string;
  isCurrent: boolean;
}

export interface OwnerProfileDTO {
  id: string;
  username: string;
  activeSessions: SessionInfoDTO[];
}
