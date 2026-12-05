import type { ChallanDTO } from "@/lib/types";

export interface BackupResult {
  synced: boolean;
  provider: "none" | "google-drive";
  externalFileId: string | null;
  message: string;
}

/**
 * Clean storage adapter interface for future Google Drive PDF backup integration.
 * Currently challan records live in PostgreSQL and PDFs are generated on the fly.
 */
export interface PdfBackupAdapter {
  readonly name: string;
  isConfigured(): boolean;
  uploadChallanPdf(
    challan: ChallanDTO,
    filename: string,
    pdfBytes?: Uint8Array
  ): Promise<BackupResult>;
  deleteChallanPdf(externalFileId: string): Promise<void>;
}

/**
 * Placeholder Google Drive adapter — ready to be wired with OAuth2 / Service Account
 * credentials (`GOOGLE_DRIVE_CLIENT_EMAIL`, `GOOGLE_DRIVE_PRIVATE_KEY`, `GOOGLE_DRIVE_FOLDER_ID`)
 * without modifying challan routes or UI components.
 */
export class GoogleDriveBackupPlaceholderAdapter implements PdfBackupAdapter {
  readonly name = "google-drive";

  isConfigured(): boolean {
    return Boolean(
      process.env.GOOGLE_DRIVE_FOLDER_ID &&
        process.env.GOOGLE_DRIVE_CLIENT_EMAIL &&
        process.env.GOOGLE_DRIVE_PRIVATE_KEY
    );
  }

  async uploadChallanPdf(
    challan: ChallanDTO,
    filename: string
  ): Promise<BackupResult> {
    if (!this.isConfigured()) {
      return {
        synced: false,
        provider: "none",
        externalFileId: challan.driveFileId ?? null,
        message: `Google Drive backup adapter ready (not configured). Skipped upload for ${filename}.`,
      };
    }

    // Future hook: authenticate with Google Drive API v3 and upload/update PDF bytes
    return {
      synced: false,
      provider: "google-drive",
      externalFileId: challan.driveFileId ?? null,
      message: `Google Drive upload hook invoked for ${filename}.`,
    };
  }

  async deleteChallanPdf(externalFileId: string): Promise<void> {
    if (!this.isConfigured() || !externalFileId) return;
    // Future hook: files.delete({ fileId: externalFileId })
  }
}

let activeAdapter: PdfBackupAdapter = new GoogleDriveBackupPlaceholderAdapter();

export function getPdfBackupAdapter(): PdfBackupAdapter {
  return activeAdapter;
}

export function setPdfBackupAdapter(adapter: PdfBackupAdapter): void {
  activeAdapter = adapter;
}
