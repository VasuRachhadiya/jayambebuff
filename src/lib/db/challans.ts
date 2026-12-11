import crypto from "crypto";
import { getPool } from "./pool";
import { ensureDatabaseInitialized } from "./init";
import { hasPostgresConfig } from "@/lib/storage/backend";
import {
  getChallansBlobSyncMeta,
  getOrSeedChallansDoc,
  mutateChallansDoc,
} from "@/lib/storage/blob-store";
import type {
  ChallanDTO,
  ChallanItemDTO,
  ChallanSuggestions,
  PartySuggestion,
} from "@/lib/types";

export function formatChallanDateIST(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(date);

  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  return `${day}-${month}-${year}`;
}

interface RawChallanRow {
  id: string;
  challan_no: number;
  challan_date: string;
  party_name: string;
  party_address: string;
  vehicle_number: string;
  party_challan_no: string;
  total_quantity: number;
  drive_file_id: string | null;
  drive_synced_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface RawItemRow {
  id: string;
  challan_id: string;
  row_index: number;
  item_name: string;
  item_description: string;
  pc_no: string;
  quantity: number;
}

function mapChallan(
  row: RawChallanRow,
  items: RawItemRow[]
): ChallanDTO {
  const mappedItems: ChallanItemDTO[] = items
    .sort((a, b) => a.row_index - b.row_index)
    .map((item) => ({
      id: item.id,
      rowIndex: item.row_index,
      itemName: item.item_name,
      itemDescription: item.item_description,
      pcNo: item.pc_no,
      quantity: item.quantity,
    }));

  return {
    id: row.id,
    challanNo: row.challan_no,
    challanDate: row.challan_date,
    partyName: row.party_name,
    partyAddress: row.party_address,
    vehicleNumber: row.vehicle_number,
    partyChallanNo: row.party_challan_no,
    totalQuantity: row.total_quantity,
    driveFileId: row.drive_file_id,
    driveSyncedAt: row.drive_synced_at
      ? row.drive_synced_at.toISOString()
      : null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    items: mappedItems,
  };
}

export async function listChallans(filters?: {
  search?: string;
  date?: string;
}): Promise<ChallanDTO[]> {
  if (!hasPostgresConfig()) {
    const doc = await getOrSeedChallansDoc();
    const search = filters?.search?.trim().toLowerCase() ?? "";
    const date = filters?.date?.trim() ?? "";

    return [...doc.challans]
      .filter((c) => {
        if (date && c.challanDate !== date) return false;
        if (!search) return true;
        return (
          String(c.challanNo).includes(search) ||
          c.partyName.toLowerCase().includes(search) ||
          c.partyChallanNo.toLowerCase().includes(search) ||
          c.vehicleNumber.toLowerCase().includes(search)
        );
      })
      .sort((a, b) => b.challanNo - a.challanNo);
  }

  await ensureDatabaseInitialized();
  const pool = getPool();

  const whereClauses: string[] = [];
  const params: unknown[] = [];

  if (filters?.search?.trim()) {
    const q = `%${filters.search.trim()}%`;
    params.push(q);
    whereClauses.push(
      `(CAST(c.challan_no AS TEXT) ILIKE $${params.length} OR c.party_name ILIKE $${params.length} OR c.party_challan_no ILIKE $${params.length} OR c.vehicle_number ILIKE $${params.length})`
    );
  }

  if (filters?.date?.trim()) {
    params.push(filters.date.trim());
    whereClauses.push(`c.challan_date = $${params.length}`);
  }

  const whereSql =
    whereClauses.length > 0 ? `WHERE ${whereClauses.join(" AND ")}` : "";

  const challansRes = await pool.query<RawChallanRow>(
    `SELECT c.*
     FROM challans c
     ${whereSql}
     ORDER BY c.challan_no DESC`,
    params
  );

  if (challansRes.rows.length === 0) return [];

  const challanIds = challansRes.rows.map((r) => r.id);
  const itemsRes = await pool.query<RawItemRow>(
    `SELECT *
     FROM challan_items
     WHERE challan_id = ANY($1::text[])
     ORDER BY row_index ASC`,
    [challanIds]
  );

  const itemsByChallan = new Map<string, RawItemRow[]>();
  for (const item of itemsRes.rows) {
    const list = itemsByChallan.get(item.challan_id) ?? [];
    list.push(item);
    itemsByChallan.set(item.challan_id, list);
  }

  return challansRes.rows.map((c) =>
    mapChallan(c, itemsByChallan.get(c.id) ?? [])
  );
}

export async function getChallanById(id: string): Promise<ChallanDTO | null> {
  if (!hasPostgresConfig()) {
    const doc = await getOrSeedChallansDoc();
    return doc.challans.find((c) => c.id === id) ?? null;
  }

  await ensureDatabaseInitialized();
  const pool = getPool();
  const challanRes = await pool.query<RawChallanRow>(
    `SELECT * FROM challans WHERE id = $1 LIMIT 1`,
    [id]
  );
  const row = challanRes.rows[0];
  if (!row) return null;

  const itemsRes = await pool.query<RawItemRow>(
    `SELECT * FROM challan_items WHERE challan_id = $1 ORDER BY row_index ASC`,
    [id]
  );

  return mapChallan(row, itemsRes.rows);
}

export interface CreateChallanPayload {
  challanDate?: string;
  partyName: string;
  partyAddress: string;
  vehicleNumber: string;
  partyChallanNo: string;
  items: Array<{
    itemName: string;
    itemDescription: string;
    pcDigits: string;
    quantity: number;
  }>;
}

function getNextAvailableChallanNo(challans: ChallanDTO[]): number {
  const used = new Set(challans.map((c) => c.challanNo));
  let n = 1;
  while (used.has(n)) n++;
  return n;
}

export async function createChallan(
  payload: CreateChallanPayload
): Promise<ChallanDTO> {
  const challanId = crypto.randomUUID();
  const challanDate = payload.challanDate?.trim() || formatChallanDateIST();
  const totalQuantity = payload.items.reduce((sum, i) => sum + i.quantity, 0);

  if (!hasPostgresConfig()) {
    const now = new Date().toISOString();
    return mutateChallansDoc((doc) => {
      const assignedNo = getNextAvailableChallanNo(doc.challans);
      const newChallan: ChallanDTO = {
        id: challanId,
        challanNo: assignedNo,
        challanDate,
        partyName: payload.partyName,
        partyAddress: payload.partyAddress,
        vehicleNumber: payload.vehicleNumber,
        partyChallanNo: payload.partyChallanNo,
        totalQuantity,
        driveFileId: null,
        driveSyncedAt: null,
        createdAt: now,
        updatedAt: now,
        items: payload.items.map((item, idx) => ({
          id: crypto.randomUUID(),
          rowIndex: idx + 1,
          itemName: item.itemName,
          itemDescription: item.itemDescription,
          pcNo: `R-${item.pcDigits}`,
          quantity: item.quantity,
        })),
      };

      const nextList = [newChallan, ...doc.challans];
      return {
        next: {
          nextChallanNo: getNextAvailableChallanNo(nextList),
          challans: nextList,
        },
        result: newChallan,
      };
    });
  }

  await ensureDatabaseInitialized();
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(948271)");

    const nextRes = await client.query<{ next_no: number }>(`
      SELECT n AS next_no
      FROM generate_series(1, COALESCE((SELECT MAX(challan_no) FROM challans), 0) + 1) AS n
      WHERE NOT EXISTS (SELECT 1 FROM challans c WHERE c.challan_no = n)
      ORDER BY n ASC
      LIMIT 1
    `);
    const nextNo = Number(nextRes.rows[0]?.next_no ?? 1);

    const insertRes = await client.query<RawChallanRow>(
      `INSERT INTO challans (
        id, challan_no, challan_date, party_name, party_address,
        vehicle_number, party_challan_no, total_quantity
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *`,
      [
        challanId,
        nextNo,
        challanDate,
        payload.partyName,
        payload.partyAddress,
        payload.vehicleNumber,
        payload.partyChallanNo,
        totalQuantity,
      ]
    );

    const createdRow = insertRes.rows[0];
    const insertedItems: RawItemRow[] = [];

    for (let idx = 0; idx < payload.items.length; idx++) {
      const item = payload.items[idx];
      const itemId = crypto.randomUUID();
      const formattedPcNo = `R-${item.pcDigits}`;
      const itemRes = await client.query<RawItemRow>(
        `INSERT INTO challan_items (
          id, challan_id, row_index, item_name, item_description, pc_no, quantity
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING *`,
        [
          itemId,
          challanId,
          idx + 1,
          item.itemName,
          item.itemDescription,
          formattedPcNo,
          item.quantity,
        ]
      );
      insertedItems.push(itemRes.rows[0]);
    }

    await client.query("COMMIT");
    return mapChallan(createdRow, insertedItems);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export interface UpdateChallanPayload extends CreateChallanPayload {
  challanDate?: string;
}

export async function updateChallan(
  id: string,
  payload: UpdateChallanPayload
): Promise<ChallanDTO | null> {
  const totalQuantity = payload.items.reduce((sum, i) => sum + i.quantity, 0);

  if (!hasPostgresConfig()) {
    const now = new Date().toISOString();
    return mutateChallansDoc((doc) => {
      const idx = doc.challans.findIndex((c) => c.id === id);
      if (idx === -1) {
        return { next: doc, result: null };
      }

      const existing = doc.challans[idx];
      const updated: ChallanDTO = {
        ...existing,
        // challanNo is strictly locked
        challanDate: payload.challanDate ?? existing.challanDate,
        partyName: payload.partyName,
        partyAddress: payload.partyAddress,
        vehicleNumber: payload.vehicleNumber,
        partyChallanNo: payload.partyChallanNo,
        totalQuantity,
        updatedAt: now,
        items: payload.items.map((item, i) => ({
          id: crypto.randomUUID(),
          rowIndex: i + 1,
          itemName: item.itemName,
          itemDescription: item.itemDescription,
          pcNo: `R-${item.pcDigits}`,
          quantity: item.quantity,
        })),
      };

      const nextList = [...doc.challans];
      nextList[idx] = updated;
      return {
        next: { ...doc, challans: nextList },
        result: updated,
      };
    });
  }

  await ensureDatabaseInitialized();
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const existingRes = await client.query<RawChallanRow>(
      `SELECT * FROM challans WHERE id = $1 FOR UPDATE`,
      [id]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      await client.query("ROLLBACK");
      return null;
    }

    const nextDate = payload.challanDate ?? existing.challan_date;

    const updateRes = await client.query<RawChallanRow>(
      `UPDATE challans
       SET challan_date = $1,
           party_name = $2,
           party_address = $3,
           vehicle_number = $4,
           party_challan_no = $5,
           total_quantity = $6,
           updated_at = NOW()
       WHERE id = $7
       RETURNING *`,
      [
        nextDate,
        payload.partyName,
        payload.partyAddress,
        payload.vehicleNumber,
        payload.partyChallanNo,
        totalQuantity,
        id,
      ]
    );

    await client.query(`DELETE FROM challan_items WHERE challan_id = $1`, [id]);

    const insertedItems: RawItemRow[] = [];
    for (let idx = 0; idx < payload.items.length; idx++) {
      const item = payload.items[idx];
      const itemId = crypto.randomUUID();
      const formattedPcNo = `R-${item.pcDigits}`;
      const itemRes = await client.query<RawItemRow>(
        `INSERT INTO challan_items (
          id, challan_id, row_index, item_name, item_description, pc_no, quantity
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING *`,
        [
          itemId,
          id,
          idx + 1,
          item.itemName,
          item.itemDescription,
          formattedPcNo,
          item.quantity,
        ]
      );
      insertedItems.push(itemRes.rows[0]);
    }

    await client.query("COMMIT");
    return mapChallan(updateRes.rows[0], insertedItems);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function deleteChallan(id: string): Promise<boolean> {
  if (!hasPostgresConfig()) {
    return mutateChallansDoc((doc) => {
      const filtered = doc.challans.filter((c) => c.id !== id);
      if (filtered.length === doc.challans.length) {
        return { next: doc, result: false };
      }
      return {
        next: {
          nextChallanNo: getNextAvailableChallanNo(filtered),
          challans: filtered,
        },
        result: true,
      };
    });
  }

  await ensureDatabaseInitialized();
  const pool = getPool();
  const res = await pool.query(`DELETE FROM challans WHERE id = $1`, [id]);
  const deleted = (res.rowCount ?? 0) > 0;
  if (deleted) {
    await pool.query(`
      SELECT setval(
        'challan_no_seq',
        GREATEST(COALESCE((SELECT MAX(challan_no) FROM challans), 0), 1),
        EXISTS(SELECT 1 FROM challans)
      )
    `);
  }
  return deleted;
}

function addUniqueSuggestion(
  seen: Set<string>,
  list: string[],
  raw: string,
  limit = 50
): void {
  const trimmed = raw.trim();
  const key = trimmed.toLowerCase();
  if (!trimmed || seen.has(key) || list.length >= limit) return;
  seen.add(key);
  list.push(trimmed);
}

function stripOuterParens(val: string): string {
  return val.trim().replace(/^\(+|\)+$/g, "").trim();
}

export async function getChallanSuggestions(): Promise<ChallanSuggestions> {
  if (!hasPostgresConfig()) {
    const doc = await getOrSeedChallansDoc();
    const sorted = [...doc.challans].sort(
      (a, b) =>
        b.updatedAt.localeCompare(a.updatedAt) || b.challanNo - a.challanNo
    );
    const seenParties = new Set<string>();
    const parties: PartySuggestion[] = [];
    const seenAddresses = new Set<string>();
    const partyAddresses: string[] = [];
    const seenVehicles = new Set<string>();
    const vehicles: string[] = [];
    const seenPartyChallanNos = new Set<string>();
    const partyChallanNos: string[] = [];
    const seenItemNames = new Set<string>();
    const itemNames: string[] = [];
    const seenItemDescriptions = new Set<string>();
    const itemDescriptions: string[] = [];
    const seenPcDigits = new Set<string>();
    const pcDigits: string[] = [];
    const seenQuantities = new Set<string>();
    const quantities: string[] = [];

    for (const c of sorted) {
      const pk = c.partyName.trim().toLowerCase();
      if (pk && !seenParties.has(pk) && parties.length < 50) {
        seenParties.add(pk);
        parties.push({ partyName: c.partyName, partyAddress: c.partyAddress });
      }
      addUniqueSuggestion(seenAddresses, partyAddresses, c.partyAddress);
      addUniqueSuggestion(seenVehicles, vehicles, c.vehicleNumber);
      addUniqueSuggestion(seenPartyChallanNos, partyChallanNos, c.partyChallanNo);

      for (const item of c.items) {
        addUniqueSuggestion(seenItemNames, itemNames, item.itemName);
        addUniqueSuggestion(
          seenItemDescriptions,
          itemDescriptions,
          stripOuterParens(item.itemDescription)
        );
        addUniqueSuggestion(
          seenPcDigits,
          pcDigits,
          item.pcNo.replace(/^R-/i, "")
        );
        if (item.quantity > 0) {
          addUniqueSuggestion(seenQuantities, quantities, String(item.quantity));
        }
      }
    }
    return {
      parties,
      partyAddresses,
      vehicles,
      partyChallanNos,
      itemNames,
      itemDescriptions,
      pcDigits,
      quantities,
    };
  }

  await ensureDatabaseInitialized();
  const pool = getPool();

  const [
    partiesRes,
    addressesRes,
    vehiclesRes,
    partyChallanNosRes,
    itemsRes,
  ] = await Promise.all([
    pool.query<{ party_name: string; party_address: string }>(`
      SELECT party_name, party_address
      FROM (
        SELECT DISTINCT ON (LOWER(TRIM(party_name)))
          party_name,
          party_address,
          updated_at
        FROM challans
        WHERE TRIM(party_name) <> ''
        ORDER BY LOWER(TRIM(party_name)), updated_at DESC
      ) sub
      ORDER BY updated_at DESC
      LIMIT 50
    `),
    pool.query<{ party_address: string }>(`
      SELECT party_address
      FROM (
        SELECT DISTINCT ON (LOWER(TRIM(party_address)))
          party_address,
          updated_at
        FROM challans
        WHERE TRIM(party_address) <> ''
        ORDER BY LOWER(TRIM(party_address)), updated_at DESC
      ) sub
      ORDER BY updated_at DESC
      LIMIT 50
    `),
    pool.query<{ vehicle_number: string }>(`
      SELECT vehicle_number
      FROM (
        SELECT DISTINCT ON (LOWER(TRIM(vehicle_number)))
          vehicle_number,
          updated_at
        FROM challans
        WHERE TRIM(vehicle_number) <> ''
        ORDER BY LOWER(TRIM(vehicle_number)), updated_at DESC
      ) sub
      ORDER BY updated_at DESC
      LIMIT 50
    `),
    pool.query<{ party_challan_no: string }>(`
      SELECT party_challan_no
      FROM (
        SELECT DISTINCT ON (LOWER(TRIM(party_challan_no)))
          party_challan_no,
          updated_at
        FROM challans
        WHERE TRIM(party_challan_no) <> ''
        ORDER BY LOWER(TRIM(party_challan_no)), updated_at DESC
      ) sub
      ORDER BY updated_at DESC
      LIMIT 50
    `),
    pool.query<{
      item_name: string;
      item_description: string;
      pc_no: string;
      quantity: number;
    }>(`
      SELECT ci.item_name, ci.item_description, ci.pc_no, ci.quantity
      FROM challan_items ci
      INNER JOIN challans c ON c.id = ci.challan_id
      ORDER BY c.updated_at DESC, ci.row_index ASC
      LIMIT 300
    `),
  ]);

  const seenItemNames = new Set<string>();
  const itemNames: string[] = [];
  const seenItemDescriptions = new Set<string>();
  const itemDescriptions: string[] = [];
  const seenPcDigits = new Set<string>();
  const pcDigits: string[] = [];
  const seenQuantities = new Set<string>();
  const quantities: string[] = [];

  for (const r of itemsRes.rows) {
    addUniqueSuggestion(seenItemNames, itemNames, r.item_name);
    addUniqueSuggestion(
      seenItemDescriptions,
      itemDescriptions,
      stripOuterParens(r.item_description)
    );
    addUniqueSuggestion(seenPcDigits, pcDigits, r.pc_no.replace(/^R-/i, ""));
    if (r.quantity > 0) {
      addUniqueSuggestion(seenQuantities, quantities, String(r.quantity));
    }
  }

  return {
    parties: partiesRes.rows.map((r) => ({
      partyName: r.party_name,
      partyAddress: r.party_address,
    })),
    partyAddresses: addressesRes.rows.map((r) => r.party_address),
    vehicles: vehiclesRes.rows.map((r) => r.vehicle_number),
    partyChallanNos: partyChallanNosRes.rows.map((r) => r.party_challan_no),
    itemNames,
    itemDescriptions,
    pcDigits,
    quantities,
  };
}

export async function getChallansSyncVersion(): Promise<{
  count: number;
  latestUpdatedAt: string | null;
  maxChallanNo: number;
  mode?: "postgres" | "blob" | "memory";
}> {
  if (!hasPostgresConfig()) {
    const meta = await getChallansBlobSyncMeta();
    return {
      ...meta,
      mode: process.env.BLOB_READ_WRITE_TOKEN ? "blob" : "memory",
    };
  }

  await ensureDatabaseInitialized();
  const pool = getPool();
  const { rows } = await pool.query<{
    count: string;
    latest_updated_at: Date | null;
    max_challan_no: number | null;
  }>(`
    SELECT
      COUNT(*)::text AS count,
      MAX(updated_at) AS latest_updated_at,
      MAX(challan_no) AS max_challan_no
    FROM challans
  `);

  const row = rows[0];
  return {
    count: Number(row?.count ?? "0"),
    latestUpdatedAt: row?.latest_updated_at
      ? row.latest_updated_at.toISOString()
      : null,
    maxChallanNo: row?.max_challan_no ?? 0,
    mode: "postgres",
  };
}

export async function getNextChallanNumberPreview(): Promise<number> {
  if (!hasPostgresConfig()) {
    const doc = await getOrSeedChallansDoc();
    return getNextAvailableChallanNo(doc.challans);
  }

  await ensureDatabaseInitialized();
  const pool = getPool();
  const { rows } = await pool.query<{ next_no: number }>(`
    SELECT n AS next_no
    FROM generate_series(1, COALESCE((SELECT MAX(challan_no) FROM challans), 0) + 1) AS n
    WHERE NOT EXISTS (SELECT 1 FROM challans c WHERE c.challan_no = n)
    ORDER BY n ASC
    LIMIT 1
  `);
  return Number(rows[0]?.next_no ?? 1);
}
