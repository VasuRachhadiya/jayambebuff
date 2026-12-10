"use client";

import React, { useEffect, useRef, useState } from "react";
import type { ChallanDTO } from "@/lib/types";

interface ChallanPaperPreviewProps {
  challan: ChallanDTO;
  className?: string;
}

const A4_BASE_WIDTH = 794;
const A4_MIN_HEIGHT = 1123;

/**
 * Exact light-mode print replica of Delivery_Challan_1_03-12-2026.pdf.
 * Scales proportionally to fit any mobile or desktop screen width while preserving
 * the exact A4 layout and light/print colors even in Dark Mode.
 */
export function ChallanPaperPreview({
  challan,
  className = "",
}: ChallanPaperPreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [sheetHeight, setSheetHeight] = useState(A4_MIN_HEIGHT);

  useEffect(() => {
    const container = containerRef.current;
    const sheet = sheetRef.current;
    if (!container || !sheet) return;

    const updateDimensions = () => {
      const availableWidth = container.clientWidth;
      if (availableWidth > 0) {
        setScale(Math.min(1, availableWidth / A4_BASE_WIDTH));
      }
      const measuredHeight = Math.max(A4_MIN_HEIGHT, sheet.scrollHeight);
      setSheetHeight(measuredHeight);
    };

    updateDimensions();

    const ro = new ResizeObserver(updateDimensions);
    ro.observe(container);
    ro.observe(sheet);
    return () => ro.disconnect();
  }, [challan]);

  const sortedItems = [...challan.items].sort(
    (a, b) => a.rowIndex - b.rowIndex
  );
  const totalQuantity = sortedItems.reduce(
    (sum, item) => sum + (Number(item.quantity) || 0),
    0
  );

  return (
    <div
      ref={containerRef}
      className={`w-full max-w-[794px] mx-auto ${className}`}
    >
      <div
        className="relative mx-auto overflow-hidden shadow-md bg-white"
        style={{
          width: `${Math.round(A4_BASE_WIDTH * scale)}px`,
          height: `${Math.ceil(sheetHeight * scale)}px`,
        }}
      >
        <div
          ref={sheetRef}
          className="bg-white text-black select-text origin-top-left"
          style={{
            width: `${A4_BASE_WIDTH}px`,
            minHeight: `${A4_MIN_HEIGHT}px`,
            padding: "36px 36px",
            transform: `scale(${scale})`,
            transformOrigin: "top left",
            fontFamily: "'Roboto', Arial, Helvetica, sans-serif",
            color: "#000000",
            backgroundColor: "#FFFFFF",
          }}
        >
          <div className="w-full" style={{ fontSize: "11.2px", lineHeight: 1.3 }}>
            {/* Header */}
            <div className="text-center">
              <h1
                className="font-bold tracking-normal text-black"
                style={{ fontSize: "18.5px", lineHeight: 1.25 }}
              >
                JAY AMBE BUFF (JOB WORK)
              </h1>
              <p
                className="text-black mt-1"
                style={{ fontSize: "10.5px", lineHeight: 1.35 }}
              >
                Address: Gokulnagar-2, Gokuldham Main Road, Gondal Road, Rajkot.
                360004, Ph. no.: 9737628314 Email: vishal.makwana87@gmail.com
              </p>
            </div>

            {/* Title with double #4C1E0D bars */}
            <div
              className="mt-2.5 mb-3 text-center"
              style={{
                borderTop: "2px solid #4C1E0D",
                borderBottom: "2px solid #4C1E0D",
                padding: "4px 0",
              }}
            >
              <span
                className="font-bold"
                style={{ fontSize: "14.7px", color: "#4C1E0D" }}
              >
                Delivery Challan
              </span>
            </div>

            {/* 3-Column Top Details */}
            <div className="grid grid-cols-12 gap-2 mb-3 items-start">
              {/* Column 1: Delivery Challan for */}
              <div className="col-span-5 pr-2">
                <div className="font-bold mb-1.5" style={{ fontSize: "11.2px" }}>
                  Delivery Challan for
                </div>
                <div className="font-bold mb-1" style={{ fontSize: "11.2px" }}>
                  {challan.partyName}
                </div>
                <div
                  className="whitespace-pre-line break-words"
                  style={{ fontSize: "11.2px", lineHeight: 1.25 }}
                >
                  {challan.partyAddress}
                </div>
              </div>

              {/* Column 2: Transportation Details */}
              <div className="col-span-4 px-1">
                <div className="font-bold mb-1.5" style={{ fontSize: "11.2px" }}>
                  Transportation Details
                </div>
                <div className="break-words" style={{ fontSize: "11.2px" }}>
                  Vehicle Number: {challan.vehicleNumber}
                </div>
              </div>

              {/* Column 3: Challan Details */}
              <div className="col-span-3 text-right">
                <div className="font-bold mb-1.5" style={{ fontSize: "11.2px" }}>
                  Challan Details
                </div>
                <div style={{ fontSize: "11.2px", lineHeight: 1.45 }}>
                  <div>Challan No. {challan.challanNo}</div>
                  <div>Date: {challan.challanDate}</div>
                  <div className="break-words">
                    Party Challan no.: {challan.partyChallanNo}
                  </div>
                </div>
              </div>
            </div>

            {/* Items Table */}
            <table
              className="w-full border-collapse"
              style={{
                borderTop: "1px solid #808080",
                fontSize: "11.2px",
              }}
            >
              <thead>
                <tr
                  style={{
                    backgroundColor: "#4C1E0D",
                    color: "#FFFFFF",
                    borderBottom: "1px solid #808080",
                  }}
                >
                  <th
                    className="text-left font-bold py-1 px-1.5"
                    style={{ width: "8%" }}
                  >
                    #
                  </th>
                  <th
                    className="text-left font-bold py-1 px-1.5"
                    style={{ width: "50.5%" }}
                  >
                    Item Name
                  </th>
                  <th
                    className="text-left font-bold py-1 px-1.5"
                    style={{ width: "18.5%" }}
                  >
                    PC NO.
                  </th>
                  <th
                    className="text-right font-bold py-1 px-1.5"
                    style={{ width: "23%" }}
                  >
                    Quantity
                  </th>
                </tr>
              </thead>
              <tbody>
                {sortedItems.map((item) => {
                  const hasDesc = item.itemDescription.trim().length > 0;
                  return (
                    <tr
                      key={item.id}
                      style={{ borderBottom: "1px solid #808080" }}
                    >
                      <td className="py-1.5 px-1.5 align-middle">
                        {item.rowIndex}
                      </td>
                      <td className="py-1.5 px-1.5 align-middle">
                        <div className="font-bold">{item.itemName}</div>
                        {hasDesc ? (
                          <div className="text-black mt-0.5">
                            {item.itemDescription}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-1.5 px-1.5 align-middle">{item.pcNo}</td>
                      <td className="py-1.5 px-1.5 align-middle text-right">
                        {item.quantity}
                      </td>
                    </tr>
                  );
                })}
                <tr style={{ borderBottom: "1px solid #808080" }}>
                  <td className="py-1 px-1.5" />
                  <td className="py-1 px-1.5 font-bold">Total</td>
                  <td className="py-1 px-1.5" />
                  <td className="py-1 px-1.5 font-bold text-right">
                    {totalQuantity}
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Static Footer */}
            <div className="mt-7">
              <div
                className="font-bold px-2 py-1 text-white"
                style={{
                  backgroundColor: "#4C1E0D",
                  fontSize: "11.2px",
                }}
              >
                Terms and conditions
              </div>
              <div className="px-2 pt-1.5" style={{ fontSize: "11.2px" }}>
                Thank you for doing business with us.
              </div>

              <div className="flex justify-end pr-8 mt-5">
                <div className="text-center" style={{ minWidth: "185px" }}>
                  <div style={{ fontSize: "11.2px" }}>
                    For: JAY AMBE BUFF (JOB WORK)
                  </div>
                  <div
                    className="font-bold"
                    style={{ fontSize: "11.2px", marginTop: "64px" }}
                  >
                    Authorized Signatory
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
