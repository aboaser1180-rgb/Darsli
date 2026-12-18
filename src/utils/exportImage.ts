import type { SavedFile } from "../types";

export function exportFileAsPng(file: SavedFile): boolean {
  const canvas = document.createElement("canvas");
  const width = 1000;
  const padding = 64;
  const lines = file.content.split("\n");
  const lineHeight = Math.round(file.customization.fontSize * 1.75);
  const coverHeight = file.customization.hasCover ? 150 : 60;
  const noteHeight = file.customization.note.trim() ? 110 : 0;
  const contentHeight = Math.max(260, lines.length * lineHeight + 60);
  const height = padding * 2 + coverHeight + contentHeight + noteHeight + 60;

  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;

  // Background
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, width, height);

  // Page Style decoration
  if (file.customization.pageStyle === "lined") {
    ctx.strokeStyle = "#E2E8F0";
    ctx.lineWidth = 1;
    for (let y = padding + coverHeight + 20; y < height - padding; y += lineHeight) {
      ctx.beginPath();
      ctx.moveTo(padding, y);
      ctx.lineTo(width - padding, y);
      ctx.stroke();
    }
  } else if (file.customization.pageStyle === "grid") {
    ctx.strokeStyle = "#F1F5F9";
    ctx.lineWidth = 1;
    for (let x = padding; x <= width - padding; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, padding);
      ctx.lineTo(x, height - padding);
      ctx.stroke();
    }
    for (let y = padding; y <= height - padding; y += 28) {
      ctx.beginPath();
      ctx.moveTo(padding, y);
      ctx.lineTo(width - padding, y);
      ctx.stroke();
    }
  } else if (file.customization.pageStyle === "academic") {
    ctx.strokeStyle = "#CBD5E1";
    ctx.lineWidth = 2;
    ctx.strokeRect(32, 32, width - 64, height - 64);
  }

  // Cover Header
  if (file.customization.hasCover) {
    ctx.fillStyle = "#EFF6FF";
    ctx.fillRect(padding, padding, width - padding * 2, 120);
    ctx.strokeStyle = "#BFDBFE";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(padding, padding, width - padding * 2, 120);
  }

  ctx.direction = "rtl";
  ctx.textAlign = "right";

  // Title
  ctx.fillStyle = file.customization.headingColor || "#3B82F6";
  ctx.font = "bold 30px Cairo, sans-serif";
  ctx.fillText(file.title, width - padding - 20, padding + (file.customization.hasCover ? 52 : 28));

  // Metadata subtitle
  ctx.fillStyle = "#475569";
  ctx.font = "16px 'IBM Plex Sans Arabic', sans-serif";
  ctx.fillText(
    `${file.subject} · ${file.status} · ${file.editCount} التعديل`,
    width - padding - 20,
    padding + (file.customization.hasCover ? 90 : 56)
  );

  // Body lines
  const fontMap: Record<string, string> = {
    ibm: "'IBM Plex Sans Arabic', sans-serif",
    cairo: "Cairo, sans-serif",
    tajawal: "Tajawal, sans-serif",
    amiri: "Amiri, serif",
    code: "'JetBrains Mono', monospace",
  };
  const fontName = fontMap[file.customization.fontFamily] || fontMap.ibm;
  ctx.font = `${file.customization.fontSize}px ${fontName}`;

  let currentY = padding + coverHeight + 36;
  lines.forEach((line, idx) => {
    if (file.customization.lineNumbers) {
      ctx.fillStyle = "#94A3B8";
      ctx.textAlign = "left";
      ctx.fillText(String(idx + 1).padStart(2, "0"), padding + 8, currentY);
      ctx.textAlign = "right";
    }
    ctx.fillStyle = "#0F172A";
    ctx.fillText(line || " ", width - padding - 16, currentY, width - padding * 2 - 56);
    currentY += lineHeight;
  });

  // Note section
  if (file.customization.note.trim()) {
    const noteY = height - padding - 85;
    ctx.fillStyle = "#F8FAFC";
    ctx.fillRect(padding, noteY, width - padding * 2, 70);
    ctx.strokeStyle = "#E2E8F0";
    ctx.strokeRect(padding, noteY, width - padding * 2, 70);

    ctx.fillStyle = file.customization.headingColor || "#3B82F6";
    ctx.font = "bold 15px Cairo, sans-serif";
    ctx.fillText("ملاحظة الطالب:", width - padding - 16, noteY + 26);

    ctx.fillStyle = "#334155";
    ctx.font = "15px 'IBM Plex Sans Arabic', sans-serif";
    ctx.fillText(file.customization.note, width - padding - 16, noteY + 52, width - padding * 2 - 32);
  }

  const link = document.createElement("a");
  link.download = `${file.title.replace(/\s+/g, "_")}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
  return true;
}
