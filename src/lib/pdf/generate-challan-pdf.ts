import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import type { ChallanDTO } from "@/lib/types";

// Exact dimensions & coordinate mapping extracted from Delivery_Challan_1_03-12-2026.pdf
const PAGE_WIDTH_PT = 594.96;
const PAGE_HEIGHT_PT = 841.92;
const MARGIN_X_PT = 27;
const MARGIN_Y_PT = 38.25;
const SCALE = 0.75; // 1 inner unit = 0.75 PDF pt (1 CSS px at 96dpi)
const MAX_INNER_Y = 995;

// Exact RGB colors from reference PDF
const COLOR_BRAND = rgb(0.298, 0.1176, 0.051); // #4C1E0D
const COLOR_BORDER = rgb(0.502, 0.502, 0.502); // #808080
const COLOR_BLACK = rgb(0, 0, 0);
const COLOR_WHITE = rgb(1, 1, 1);

const COMPANY_NAME = "JAY AMBE BUFF (JOB WORK)";
const COMPANY_DETAILS =
  "Address: Gokulnagar-2, Gokuldham Main Road, Gondal Road, Rajkot. 360004, Ph. no.: 9737628314 Email: vishal.makwana87@gmail.com";

let cachedFontBytes: {
  regular: Uint8Array;
  bold: Uint8Array;
} | null = null;

async function loadRobotoFonts(): Promise<{
  regular: Uint8Array;
  bold: Uint8Array;
}> {
  if (cachedFontBytes) return cachedFontBytes;

  if (typeof window === "undefined") {
    const fs = await import("fs/promises");
    const path = await import("path");
    const fontsDir = path.join(process.cwd(), "public", "fonts");
    const [regularBuf, boldBuf] = await Promise.all([
      fs.readFile(path.join(fontsDir, "Roboto-Regular.ttf")),
      fs.readFile(path.join(fontsDir, "Roboto-Bold.ttf")),
    ]);
    cachedFontBytes = {
      regular: new Uint8Array(regularBuf),
      bold: new Uint8Array(boldBuf),
    };
    return cachedFontBytes;
  }

  const [regRes, boldRes] = await Promise.all([
    fetch("/fonts/Roboto-Regular.ttf"),
    fetch("/fonts/Roboto-Bold.ttf"),
  ]);
  if (!regRes.ok || !boldRes.ok) {
    throw new Error("Failed to load Roboto font files for PDF generation.");
  }

  const [regBuf, boldBuf] = await Promise.all([
    regRes.arrayBuffer(),
    boldRes.arrayBuffer(),
  ]);
  cachedFontBytes = {
    regular: new Uint8Array(regBuf),
    bold: new Uint8Array(boldBuf),
  };
  return cachedFontBytes;
}

function toPtX(ix: number): number {
  return MARGIN_X_PT + ix * SCALE;
}

function toPtYFromTop(iy: number): number {
  return PAGE_HEIGHT_PT - (MARGIN_Y_PT + iy * SCALE);
}

function drawInnerRect(
  page: PDFPage,
  ix: number,
  iy: number,
  iw: number,
  ih: number,
  color: ReturnType<typeof rgb>
): void {
  page.drawRectangle({
    x: toPtX(ix),
    y: PAGE_HEIGHT_PT - (MARGIN_Y_PT + (iy + ih) * SCALE),
    width: iw * SCALE,
    height: ih * SCALE,
    color,
  });
}

function drawInnerText(
  page: PDFPage,
  text: string,
  ix: number,
  iyBaseline: number,
  font: PDFFont,
  innerFontSize: number,
  color: ReturnType<typeof rgb> = COLOR_BLACK
): void {
  page.drawText(text, {
    x: toPtX(ix),
    y: toPtYFromTop(iyBaseline),
    size: innerFontSize * SCALE,
    font,
    color,
  });
}

function drawInnerTextCentered(
  page: PDFPage,
  text: string,
  centerIx: number,
  iyBaseline: number,
  font: PDFFont,
  innerFontSize: number,
  color: ReturnType<typeof rgb> = COLOR_BLACK
): void {
  const widthPt = font.widthOfTextAtSize(text, innerFontSize * SCALE);
  const xPt = toPtX(centerIx) - widthPt / 2;
  page.drawText(text, {
    x: xPt,
    y: toPtYFromTop(iyBaseline),
    size: innerFontSize * SCALE,
    font,
    color,
  });
}

function drawInnerTextRight(
  page: PDFPage,
  text: string,
  rightIx: number,
  iyBaseline: number,
  font: PDFFont,
  innerFontSize: number,
  color: ReturnType<typeof rgb> = COLOR_BLACK
): void {
  const widthPt = font.widthOfTextAtSize(text, innerFontSize * SCALE);
  const xPt = toPtX(rightIx) - widthPt;
  page.drawText(text, {
    x: xPt,
    y: toPtYFromTop(iyBaseline),
    size: innerFontSize * SCALE,
    font,
    color,
  });
}

function wrapTextInner(
  text: string,
  font: PDFFont,
  innerFontSize: number,
  maxInnerWidth: number
): string[] {
  const maxWidthPt = maxInnerWidth * SCALE;
  const sizePt = innerFontSize * SCALE;
  const paragraphs = text.replace(/\r\n/g, "\n").split("\n");
  const result: string[] = [];

  for (const para of paragraphs) {
    const trimmedPara = para.trimEnd();
    if (!trimmedPara) {
      if (paragraphs.length > 1) result.push("");
      continue;
    }

    // Split on spaces while allowing hyphenated tokens to break after '-'
    const tokens = trimmedPara.split(/(\s+|-)/).filter((t) => t.length > 0);
    let currentLine = "";

    for (const token of tokens) {
      const candidate = currentLine + token;
      if (
        currentLine.length > 0 &&
        font.widthOfTextAtSize(candidate.trimEnd(), sizePt) > maxWidthPt
      ) {
        result.push(currentLine.trimEnd());
        currentLine = token.trimStart();
      } else {
        currentLine = candidate;
      }

      // If single token alone exceeds maxWidthPt, hard-break by characters
      while (font.widthOfTextAtSize(currentLine, sizePt) > maxWidthPt) {
        let cut = currentLine.length - 1;
        while (
          cut > 1 &&
          font.widthOfTextAtSize(currentLine.slice(0, cut), sizePt) > maxWidthPt
        ) {
          cut--;
        }
        result.push(currentLine.slice(0, cut));
        currentLine = currentLine.slice(cut);
      }
    }

    if (currentLine.trim().length > 0) {
      result.push(currentLine.trimEnd());
    }
  }

  return result.length > 0 ? result : [""];
}

function drawTableHeader(
  page: PDFPage,
  topY: number,
  fontBold: PDFFont
): number {
  drawInnerRect(page, 8, topY, 707, 1, COLOR_BORDER);
  drawInnerRect(page, 8, topY + 1, 707, 20, COLOR_BRAND);
  drawInnerRect(page, 8, topY + 21, 707, 1, COLOR_BORDER);

  const textY = topY + 15;
  drawInnerText(page, "#", 11.5, textY, fontBold, 11.2, COLOR_WHITE);
  drawInnerText(
    page,
    "Item Name",
    68.375,
    textY,
    fontBold,
    11.2,
    COLOR_WHITE
  );
  drawInnerText(
    page,
    "PC NO.",
    425.95313,
    textY,
    fontBold,
    11.2,
    COLOR_WHITE
  );
  drawInnerTextRight(
    page,
    "Quantity",
    711.5,
    textY,
    fontBold,
    11.2,
    COLOR_WHITE
  );

  return topY + 21;
}

export async function generateChallanPdfBytes(
  challan: ChallanDTO
): Promise<Uint8Array> {
  const { regular, bold } = await loadRobotoFonts();

  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);
  pdfDoc.setTitle(`Delivery Challan ${challan.challanNo}`);
  pdfDoc.setSubject(`Delivery Challan for ${challan.partyName}`);
  pdfDoc.setCreator(COMPANY_NAME);

  const fontRegular = await pdfDoc.embedFont(regular, { subset: true });
  const fontBold = await pdfDoc.embedFont(bold, { subset: true });

  let page = pdfDoc.addPage([PAGE_WIDTH_PT, PAGE_HEIGHT_PT]);
  const centerIx = 361.5; // 8 + 707 / 2

  // 1. Static Header
  drawInnerTextCentered(
    page,
    COMPANY_NAME,
    centerIx,
    18,
    fontBold,
    18.48,
    COLOR_BLACK
  );
  drawInnerTextCentered(
    page,
    COMPANY_DETAILS,
    centerIx,
    37,
    fontRegular,
    10.5,
    COLOR_BLACK
  );

  drawInnerRect(page, 8, 49, 707, 2, COLOR_BRAND);
  drawInnerTextCentered(
    page,
    "Delivery Challan",
    centerIx,
    68,
    fontBold,
    14.7,
    COLOR_BRAND
  );
  drawInnerRect(page, 8, 76, 707, 2, COLOR_BRAND);

  // 2. Top Details Section (3 columns)
  // Column 1: Delivery Challan for
  drawInnerText(
    page,
    "Delivery Challan for",
    11.5,
    101,
    fontBold,
    11.2,
    COLOR_BLACK
  );

  const partyNameLines = wrapTextInner(
    challan.partyName,
    fontBold,
    11.2,
    252
  );
  let col1Y = 121;
  for (const line of partyNameLines) {
    drawInnerText(page, line, 11.5, col1Y, fontBold, 11.2, COLOR_BLACK);
    col1Y += 14;
  }

  col1Y += 6; // matches 121 -> 141 gap when partyName is 1 line
  const addressLines = wrapTextInner(
    challan.partyAddress,
    fontRegular,
    11.2,
    252
  );
  for (const line of addressLines) {
    drawInnerText(page, line, 11.5, col1Y, fontRegular, 11.2, COLOR_BLACK);
    col1Y += 13;
  }
  const col1Bottom = col1Y - 13;

  // Column 2: Transportation Details
  drawInnerText(
    page,
    "Transportation Details",
    273.34375,
    101,
    fontBold,
    11.2,
    COLOR_BLACK
  );
  const vehicleLines = wrapTextInner(
    `Vehicle Number: ${challan.vehicleNumber}`,
    fontRegular,
    11.2,
    250
  );
  let col2Y = 121;
  for (const line of vehicleLines) {
    drawInnerText(page, line, 273.34375, col2Y, fontRegular, 11.2, COLOR_BLACK);
    col2Y += 14;
  }
  const col2Bottom = col2Y - 14;

  // Column 3: Challan Details (right aligned to 711.5)
  drawInnerTextRight(
    page,
    "Challan Details",
    711.5,
    101,
    fontBold,
    11.2,
    COLOR_BLACK
  );
  drawInnerTextRight(
    page,
    `Challan No. ${challan.challanNo}`,
    711.5,
    122,
    fontRegular,
    11.2,
    COLOR_BLACK
  );
  drawInnerTextRight(
    page,
    `Date: ${challan.challanDate}`,
    711.5,
    138,
    fontRegular,
    11.2,
    COLOR_BLACK
  );
  const partyChallanText = `Party Challan no.: ${challan.partyChallanNo}`;
  const partyChallanWidthPt = fontRegular.widthOfTextAtSize(
    partyChallanText,
    11.2 * SCALE
  );
  let col3Bottom = 154;
  if (partyChallanWidthPt <= 178 * SCALE) {
    drawInnerTextRight(
      page,
      partyChallanText,
      711.5,
      154,
      fontRegular,
      11.2,
      COLOR_BLACK
    );
    col3Bottom = 154;
  } else {
    const wrappedPc = wrapTextInner(partyChallanText, fontRegular, 11.2, 178);
    let cy = 154;
    for (const line of wrappedPc) {
      drawInnerTextRight(page, line, 711.5, cy, fontRegular, 11.2, COLOR_BLACK);
      cy += 13;
    }
    col3Bottom = cy - 13;
  }

  // 3. Items Table
  const detailsBottom = Math.max(col1Bottom, col2Bottom, col3Bottom);
  const tableTopY = Math.max(173, detailsBottom + 6);

  let cursorY = drawTableHeader(page, tableTopY, fontBold);

  const sortedItems = [...challan.items].sort(
    (a, b) => a.rowIndex - b.rowIndex
  );

  for (const item of sortedItems) {
    const nameLines = wrapTextInner(item.itemName, fontBold, 11.2, 348);
    const hasDesc = item.itemDescription.trim().length > 0;
    const descLines = hasDesc
      ? wrapTextInner(item.itemDescription.trim(), fontRegular, 11.2, 348)
      : [];

    // Exact match to reference PDF: 37px for 1 name + 1 desc; 24px compact for 1 name only
    let rowH: number;
    if (nameLines.length === 1 && descLines.length === 1) {
      rowH = 37;
    } else if (nameLines.length === 1 && descLines.length === 0) {
      rowH = 24;
    } else {
      const totalLines = nameLines.length + descLines.length;
      rowH = 14 + totalLines * 14 - (descLines.length > 0 ? 5 : 4);
    }

    if (cursorY + rowH + 21 > MAX_INNER_Y) {
      page = pdfDoc.addPage([PAGE_WIDTH_PT, PAGE_HEIGHT_PT]);
      cursorY = drawTableHeader(page, 16, fontBold);
    }

    let textY = cursorY + (hasDesc || nameLines.length > 1 ? 15 : 16);
    for (const line of nameLines) {
      drawInnerText(page, line, 68.375, textY, fontBold, 11.2, COLOR_BLACK);
      textY += 14;
    }
    for (const line of descLines) {
      drawInnerText(
        page,
        line,
        69.765625,
        textY,
        fontRegular,
        11.2,
        COLOR_BLACK
      );
      textY += 14;
    }

    const metaY =
      nameLines.length === 1 && descLines.length === 1
        ? cursorY + 23
        : nameLines.length === 1 && descLines.length === 0
          ? cursorY + 16
          : cursorY + Math.round(rowH / 2) + 4;

    drawInnerText(
      page,
      String(item.rowIndex),
      11.5,
      metaY,
      fontRegular,
      11.2,
      COLOR_BLACK
    );
    drawInnerText(
      page,
      item.pcNo,
      425.95313,
      metaY,
      fontRegular,
      11.2,
      COLOR_BLACK
    );
    drawInnerTextRight(
      page,
      String(item.quantity),
      711.5,
      metaY,
      fontRegular,
      11.2,
      COLOR_BLACK
    );

    drawInnerRect(page, 8, cursorY + rowH, 707, 1, COLOR_BORDER);
    cursorY += rowH;
  }

  // Total Row
  const totalRowH = 21;
  if (cursorY + totalRowH > MAX_INNER_Y) {
    page = pdfDoc.addPage([PAGE_WIDTH_PT, PAGE_HEIGHT_PT]);
    cursorY = drawTableHeader(page, 16, fontBold);
  }

  drawInnerText(
    page,
    "Total",
    68.375,
    cursorY + 15,
    fontBold,
    11.2,
    COLOR_BLACK
  );
  const computedTotal = sortedItems.reduce((sum, i) => sum + i.quantity, 0);
  drawInnerTextRight(
    page,
    String(computedTotal),
    711.5,
    cursorY + 15,
    fontBold,
    11.2,
    COLOR_BLACK
  );
  drawInnerRect(page, 8, cursorY + totalRowH, 707, 1, COLOR_BORDER);
  cursorY += totalRowH;

  // 4. Static Footer (starts 29px below Total row bottom border)
  const footerHeight = 175;
  if (cursorY + 29 + footerHeight > MAX_INNER_Y) {
    page = pdfDoc.addPage([PAGE_WIDTH_PT, PAGE_HEIGHT_PT]);
    cursorY = 0;
  }

  const barTop = cursorY + 29;
  drawInnerRect(page, 12, barTop, 700, 20, COLOR_BRAND);
  drawInnerText(
    page,
    "Terms and conditions",
    15,
    barTop + 13,
    fontBold,
    11.2,
    COLOR_WHITE
  );
  drawInnerText(
    page,
    "Thank you for doing business with us.",
    15,
    barTop + 33,
    fontRegular,
    11.2,
    COLOR_BLACK
  );

  drawInnerText(
    page,
    `For: ${COMPANY_NAME}`,
    454.125,
    barTop + 60,
    fontRegular,
    11.2,
    COLOR_BLACK
  );
  drawInnerText(
    page,
    "Authorized Signatory",
    485.67188,
    barTop + 139,
    fontBold,
    11.2,
    COLOR_BLACK
  );

  return pdfDoc.save();
}
