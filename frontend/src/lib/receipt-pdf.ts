/**
 * Builds the official payment receipt as a real A4 PDF and downloads it directly
 * (no print dialog). jsPDF is loaded on demand so it never weighs down normal pages.
 */

export interface ReceiptData {
  hallName: string;
  hallCity?: string | null;
  bookingNumber: string;
  customerName: string;
  customerPhone: string;
  eventDate: string;
  session: "DAY" | "NIGHT";
  totalAmount: number;
  /** Total received to date for the booking. */
  receivedToDate: number;
  waivedAmount?: number;
  waiveReason?: string | null;
  remaining: number;
  /** Set when the receipt is for one installment; otherwise it is the booking summary receipt. */
  payment?: {
    id?: string;
    amount: number;
    method?: string | null;
    paymentDate?: string | null;
    transactionReference?: string | null;
  } | null;
}

const fmt = (n: number) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });

const dateLabel = (d?: string | null) =>
  new Date(d || Date.now()).toLocaleDateString("en-GB", {
    timeZone: "Asia/Karachi",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

const GREEN: [number, number, number] = [30, 56, 43];
const MUTED: [number, number, number] = [122, 111, 96];
const INK: [number, number, number] = [31, 36, 33];
const LINE: [number, number, number] = [229, 222, 212];

export async function buildReceiptPdf(data: ReceiptData, opts?: { compress?: boolean }) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: opts?.compress ?? true });
  const W = 210;
  const M = 18; // page margin
  const inner = W - M * 2;
  let y = 24;

  // ---- Header
  doc.setTextColor(...GREEN);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text(data.hallName, M, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(...MUTED);
  doc.text(data.hallCity || "Authorized Event Venue", M, y + 6);
  doc.setFont("courier", "normal");
  doc.setFontSize(9);
  doc.text("Official Hall Management Receipt", M, y + 11);

  const recNo = data.payment?.id ? `REC-${data.payment.id.slice(0, 8).toUpperCase()}` : `REC-${data.bookingNumber}`;
  doc.setFillColor(234, 245, 239);
  const recW = Math.max(40, doc.getTextWidth(recNo) + 10);
  doc.roundedRect(W - M - recW, y - 6, recW, 8, 1.5, 1.5, "F");
  doc.setFont("courier", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...GREEN);
  doc.text(recNo, W - M - recW / 2, y - 0.8, { align: "center" });
  doc.setFont("courier", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  doc.text(`Date: ${dateLabel(data.payment?.paymentDate)}`, W - M, y + 6, { align: "right" });

  y += 18;
  doc.setDrawColor(...GREEN);
  doc.setLineWidth(0.6);
  doc.line(M, y, W - M, y);
  y += 8;

  // ---- Customer & event box
  doc.setFillColor(250, 247, 242);
  doc.setDrawColor(...LINE);
  doc.setLineWidth(0.3);
  doc.roundedRect(M, y, inner, 26, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(...MUTED);
  doc.text("CUSTOMER NAME", M + 5, y + 6);
  doc.text("BOOKING REFERENCE", M + inner / 2 + 3, y + 6);
  doc.setFontSize(12);
  doc.setTextColor(...INK);
  doc.text(data.customerName, M + 5, y + 13);
  doc.setFont("courier", "bold");
  doc.setTextColor(...GREEN);
  doc.text(data.bookingNumber, M + inner / 2 + 3, y + 13);
  doc.setFont("courier", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  doc.text(data.customerPhone, M + 5, y + 19);
  doc.setFont("helvetica", "normal");
  doc.text(`Event: ${data.eventDate} (${data.session === "NIGHT" ? "Night" : "Day"})`, M + inner / 2 + 3, y + 19);
  y += 34;

  // ---- Amount banner
  const received = data.payment ? data.payment.amount : data.receivedToDate;
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(110, 231, 183);
  doc.setLineWidth(0.4);
  doc.roundedRect(M, y, inner, 34, 2.5, 2.5, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(6, 95, 70);
  doc.text(data.payment ? "INSTALLMENT RECEIVED" : "TOTAL ADVANCE RECEIVED", W / 2, y + 8, { align: "center" });
  doc.setFontSize(22);
  doc.setTextColor(6, 78, 59);
  doc.text(`PKR ${fmt(received)}`, W / 2, y + 19, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(4, 120, 87);
  const method = String(data.payment?.method || "CASH").replace(/_/g, " ").toUpperCase();
  const ref = data.payment?.transactionReference ? `   (Ref: ${data.payment.transactionReference})` : "";
  doc.text(`Payment Method: ${method}${ref}`, W / 2, y + 27, { align: "center" });
  y += 44;

  // ---- Financial summary
  const rows: { label: string; value: string; color: [number, number, number]; bold?: boolean }[] = [
    { label: "Total Agreed Hall Rent:", value: `PKR ${fmt(data.totalAmount)}`, color: INK },
    { label: "Total Received to Date:", value: `PKR ${fmt(data.receivedToDate)}`, color: [4, 120, 87] },
  ];
  if ((data.waivedAmount || 0) > 0) {
    rows.push({
      label: `Waived / Discount${data.waiveReason ? ` (${data.waiveReason})` : ""}:`,
      value: `- PKR ${fmt(data.waivedAmount || 0)}`,
      color: [146, 64, 14],
    });
  }
  rows.push({ label: "Remaining Balance Due:", value: `PKR ${fmt(data.remaining)}`, color: [176, 125, 44], bold: true });

  const boxH = rows.length * 8 + 8;
  doc.setDrawColor(...LINE);
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(M, y, inner, boxH, 2, 2, "FD");
  let ry = y + 9;
  rows.forEach((r, i) => {
    if (r.bold) {
      doc.setDrawColor(...LINE);
      doc.line(M + 5, ry - 5.5, W - M - 5, ry - 5.5);
    }
    doc.setFont("helvetica", r.bold ? "bold" : "normal");
    doc.setFontSize(r.bold ? 11 : 10);
    doc.setTextColor(...(r.bold ? r.color : MUTED));
    doc.text(r.label, M + 5, ry);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...r.color);
    doc.text(r.value, W - M - 5, ry, { align: "right" });
    ry += 8;
    void i;
  });
  y += boxH + 22;

  // ---- Signatures
  doc.setDrawColor(...INK);
  doc.setLineWidth(0.3);
  const half = (inner - 16) / 2;
  doc.line(M, y, M + half, y);
  doc.line(W - M - half, y, W - M, y);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(...INK);
  doc.text("Authorized Hall Signatory", M + half / 2, y + 5, { align: "center" });
  doc.text("Customer Signature", W - M - half / 2, y + 5, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...MUTED);
  doc.text("Management Stamp & Sign", M + half / 2, y + 9.5, { align: "center" });
  doc.text("Acknowledgment of Payment", W - M - half / 2, y + 9.5, { align: "center" });

  // ---- Footer
  doc.setFontSize(7.5);
  doc.text("This document serves as an official payment voucher receipt issued by the Gathering Hall Management System.", W / 2, 285, { align: "center" });

  return doc;
}

export function receiptFileName(data: ReceiptData): string {
  const suffix = data.payment?.id ? data.payment.id.slice(0, 8).toUpperCase() : "SUMMARY";
  return `Receipt-${data.bookingNumber}-${suffix}.pdf`.replace(/[^A-Za-z0-9._-]/g, "_");
}

/** Generates the receipt and saves it to the user's downloads immediately. */
export async function downloadReceiptPdf(data: ReceiptData): Promise<void> {
  const doc = await buildReceiptPdf(data);
  doc.save(receiptFileName(data));
}
