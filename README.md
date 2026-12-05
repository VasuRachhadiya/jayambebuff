# JAY AMBE BUFF (JOB WORK) — Delivery Challan Manager

Secure, responsive Next.js App Router web application for **JAY AMBE BUFF (JOB WORK)** to create, manage, edit, preview, download, and share Delivery Challans as exact A4 PDFs matching `Delivery_Challan_1_03-12-2026.pdf`.

## Features

- **Exact Vector PDF Replica (`pdf-lib` + Roboto):** Pixel-accurate A4 layout (`#4C1E0D` brand bars, `#808080` table rules, Roboto Regular/Bold typography, always rendered in light/print format regardless of UI Dark Mode).
- **Single-Owner Authentication:** No public sign-up route. Passwords hashed with `bcryptjs` (cost 12), HTTP-only persistent multi-device session cookies, and double-submit + origin CSRF protection.
  - Initial seeded owner: `Vasu` / `Vasu@1234` (update anytime from **Account Settings**).
- **Atomic Challan Numbering & IST Dates:** PostgreSQL `challan_no_seq` guarantees strictly ascending, unique `Challan No.` values that are never repeated even after edits or deletions and remain locked during editing. Creation dates auto-generate in `DD-MM-YYYY` (`Asia/Kolkata`).
- **Multi-Device Realtime Sync:** Supports Supabase Realtime WebSocket subscriptions (`postgres_changes`) when configured, plus `BroadcastChannel` and lightweight background sync checks across all PostgreSQL backends.
- **Mobile & Desktop Sharing:** Web Share API (`navigator.share` with generated PDF `File`) for direct WhatsApp sharing on mobile, with a download + WhatsApp Web fallback on desktop.
- **Google Drive Backup Adapter:** Clean `PdfBackupAdapter` interface in `src/lib/storage/backup-adapter.ts` ready for future Google Drive backup credentials.

## Environment Variables

Copy `.env.example` to `.env.local` and configure:

```env
DATABASE_URL=postgresql://user:password@host:5432/dbname?sslmode=require
SESSION_SECRET=your-long-random-secret

# Optional: enable Supabase Realtime WebSockets
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
```

Database tables, `challan_no_seq`, and the initial owner account are initialized automatically on first boot.
