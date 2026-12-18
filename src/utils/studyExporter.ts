import { jsPDF } from "jspdf";
import type {
  AskResult,
  FileBackgroundConfig,
  LessonPosterPayload,
  MindMapResult,
  PageStyleOption,
  SavedFile,
} from "../types";

const PAGE_W = 1240;
const PAGE_H = 1754;
const MARGIN_X = 72;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const HEADER_BOTTOM = 192;
const FOOTER_TOP = PAGE_H - 82;

const DEFAULT_REPORT_COLOR = "#0F5472";

function safeFilename(raw: string): string {
  return (
    (raw || "study_file")
      .trim()
      .replace(/[^\u0600-\u06FFa-zA-Z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 60) || "study_file"
  );
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "").trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  return `rgba(15, 84, 114, ${alpha})`;
}

function containsArabic(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

function isPurelyLatinOrCodeBlock(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  return !containsArabic(trimmed) && /[a-zA-Z0-9{}();=<>]/.test(trimmed);
}

function isCodeLikeText(text: string): boolean {
  const lines = text.split("\n");
  if (lines.length < 3) return false;
  const codeSignals =
    /(#include\s*<|using\s+namespace|int\s+main\s*\(|void\s+\w+\s*\(|double\s+\w+\s*\(|def\s+\w+\s*\(|class\s+\w+|public\s+static|function\s+\w+\s*\(|console\.log|cout\s*<<|printf\s*\(|return\s+0;|import\s+\w+\s*;)/m;
  return codeSignals.test(text);
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = (text || "").replace(/\r\n/g, "\n").split("\n");
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push("");
      continue;
    }

    const words = trimmed.split(/\s+/);
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        if (ctx.measureText(word).width > maxWidth) {
          let chunk = "";
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width > maxWidth) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }
    if (current) lines.push(current);
  }

  return lines.length > 0 ? lines : [""];
}

function wrapCodeLines(
  ctx: CanvasRenderingContext2D,
  code: string,
  maxWidth: number
): string[] {
  const rawLines = (code || "").replace(/\r\n/g, "\n").replace(/\t/g, "    ").split("\n");
  const result: string[] = [];

  for (const line of rawLines) {
    if (!line.trim()) {
      result.push("");
      continue;
    }
    if (ctx.measureText(line).width <= maxWidth) {
      result.push(line);
      continue;
    }
    const leadingSpaces = line.match(/^(\s*)/)?.[1] || "";
    const indentPrefix = leadingSpaces.slice(0, 12);
    let current = "";
    for (const ch of line) {
      const candidate = current + ch;
      if (ctx.measureText(candidate).width > maxWidth && current.length > 0) {
        result.push(current);
        current = indentPrefix + ch;
      } else {
        current = candidate;
      }
    }
    if (current) result.push(current);
  }

  return result.length > 0 ? result : [""];
}

async function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  if (!src) return null;
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  } catch {
    return null;
  }
}

function paintCanvasBackground(
  ctx: CanvasRenderingContext2D,
  pageStyle?: PageStyleOption,
  bgConfig?: FileBackgroundConfig,
  bgImage?: HTMLImageElement | null
) {
  const preset = bgConfig?.preset || "white";

  if (preset === "ice") {
    ctx.fillStyle = "#F4F9FD";
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  } else if (preset === "warm") {
    ctx.fillStyle = "#FCF8EF";
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  } else if (preset === "mint") {
    ctx.fillStyle = "#F3FBF7";
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  } else if (preset === "lavender") {
    ctx.fillStyle = "#F7F5FF";
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  } else if (preset === "gradient") {
    const grad = ctx.createLinearGradient(0, 0, PAGE_W, PAGE_H);
    grad.addColorStop(0, "#F3F8FF");
    grad.addColorStop(0.55, "#FFFFFF");
    grad.addColorStop(1, "#EDF5FC");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  } else if (preset === "custom_color" && bgConfig?.customColor) {
    ctx.fillStyle = bgConfig.customColor;
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  } else {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  }

  if (preset === "dots") {
    ctx.fillStyle = "rgba(15, 84, 114, 0.08)";
    for (let x = 44; x < PAGE_W - 24; x += 34) {
      for (let y = 44; y < PAGE_H - 24; y += 34) {
        ctx.beginPath();
        ctx.arc(x, y, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  if (preset === "custom_image" && bgImage) {
    ctx.save();
    ctx.globalAlpha = Math.max(0.08, Math.min(0.45, bgConfig?.imageOpacity ?? 0.18));
    const scale = Math.max(PAGE_W / bgImage.width, PAGE_H / bgImage.height);
    const drawW = bgImage.width * scale;
    const drawH = bgImage.height * scale;
    const drawX = (PAGE_W - drawW) / 2;
    const drawY = (PAGE_H - drawH) / 2;
    ctx.drawImage(bgImage, drawX, drawY, drawW, drawH);
    ctx.restore();
  }

  // Page texture lines / grid / academic frame
  if (pageStyle === "lined") {
    ctx.strokeStyle = "rgba(148, 163, 184, 0.2)";
    ctx.lineWidth = 1;
    for (let y = HEADER_BOTTOM + 16; y < FOOTER_TOP - 16; y += 42) {
      ctx.beginPath();
      ctx.moveTo(MARGIN_X, y);
      ctx.lineTo(PAGE_W - MARGIN_X, y);
      ctx.stroke();
    }
  } else if (pageStyle === "grid") {
    ctx.strokeStyle = "rgba(148, 163, 184, 0.15)";
    ctx.lineWidth = 1;
    for (let x = 40; x <= PAGE_W - 40; x += 34) {
      ctx.beginPath();
      ctx.moveTo(x, 40);
      ctx.lineTo(x, PAGE_H - 40);
      ctx.stroke();
    }
    for (let y = 40; y <= PAGE_H - 40; y += 34) {
      ctx.beginPath();
      ctx.moveTo(40, y);
      ctx.lineTo(PAGE_W - 40, y);
      ctx.stroke();
    }
  } else if (pageStyle === "academic") {
    ctx.strokeStyle = "rgba(15, 84, 114, 0.25)";
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, 32, 32, PAGE_W - 64, PAGE_H - 64, 14);
    ctx.stroke();
  }
}

function createReportPageCanvas(opts: {
  bannerTitle: string;
  topCaption?: string;
  accentColor: string;
  pageStyle?: PageStyleOption;
  bgConfig?: FileBackgroundConfig;
  bgImage?: HTMLImageElement | null;
  hasCover?: boolean;
}): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; contentStartY: number } {
  const canvas = document.createElement("canvas");
  canvas.width = PAGE_W;
  canvas.height = PAGE_H;
  const ctx = canvas.getContext("2d")!;

  paintCanvasBackground(ctx, opts.pageStyle, opts.bgConfig, opts.bgImage);

  let yCursor = 46;

  if (opts.topCaption) {
    ctx.direction = "rtl";
    ctx.textAlign = "right";
    ctx.fillStyle = "#475569";
    ctx.font = "600 18px 'IBM Plex Sans Arabic', sans-serif";
    ctx.fillText(opts.topCaption, PAGE_W - MARGIN_X, yCursor + 12, CONTENT_W);
    yCursor += 30;
  }

  if (opts.hasCover !== false) {
    // Sleek full-width solid colored banner bar (matching clean academic report style)
    const bannerH = 74;
    ctx.fillStyle = opts.accentColor;
    ctx.fillRect(MARGIN_X, yCursor, CONTENT_W, bannerH);

    ctx.direction = containsArabic(opts.bannerTitle) ? "rtl" : "ltr";
    ctx.textAlign = "center";
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "800 28px Cairo, 'IBM Plex Sans Arabic', sans-serif";
    ctx.fillText(opts.bannerTitle, PAGE_W / 2, yCursor + 47, CONTENT_W - 48);

    return { canvas, ctx, contentStartY: yCursor + bannerH + 42 };
  }

  // Minimal underline header when cover banner is toggled off
  ctx.direction = containsArabic(opts.bannerTitle) ? "rtl" : "ltr";
  ctx.textAlign = "right";
  ctx.fillStyle = opts.accentColor;
  ctx.font = "800 28px Cairo, 'IBM Plex Sans Arabic', sans-serif";
  ctx.fillText(opts.bannerTitle, PAGE_W - MARGIN_X, yCursor + 34, CONTENT_W);
  ctx.strokeStyle = hexToRgba(opts.accentColor, 0.35);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(MARGIN_X, yCursor + 50);
  ctx.lineTo(PAGE_W - MARGIN_X, yCursor + 50);
  ctx.stroke();

  return { canvas, ctx, contentStartY: yCursor + 82 };
}

function stampCleanPageNumbers(canvases: HTMLCanvasElement[], accentColor: string) {
  if (canvases.length <= 1) return;
  const total = canvases.length;
  canvases.forEach((canvas, idx) => {
    const ctx = canvas.getContext("2d")!;
    ctx.direction = "rtl";
    ctx.textAlign = "center";
    ctx.fillStyle = hexToRgba(accentColor, 0.72);
    ctx.font = "600 17px Cairo, 'IBM Plex Sans Arabic', sans-serif";
    ctx.fillText(`${idx + 1} / ${total}`, PAGE_W / 2, PAGE_H - 36);
  });
}

function measureReportBoxSectionHeight(
  ctx: CanvasRenderingContext2D,
  heading: string,
  bodyText: string,
  fontPx = 22
): { totalH: number; boxH: number; lineH: number; lines: string[]; isLtr: boolean } {
  const boxPadX = 28;
  const boxPadY = 22;
  const textMaxW = CONTENT_W - boxPadX * 2;
  const isLtr = isPurelyLatinOrCodeBlock(bodyText);

  ctx.font = `${isLtr ? "500" : "600"} ${fontPx}px ${
    isLtr ? "'JetBrains Mono', 'IBM Plex Sans Arabic', monospace" : "'IBM Plex Sans Arabic', sans-serif"
  }`;
  const lines = wrapText(ctx, bodyText, textMaxW);
  const lineH = Math.round(fontPx * 1.72);
  const headingSpace = heading ? 42 : 0;
  const boxH = boxPadY * 2 + Math.max(1, lines.length) * lineH;
  return {
    totalH: headingSpace + boxH,
    boxH,
    lineH,
    lines,
    isLtr,
  };
}

function renderReportBoxSection(
  ctx: CanvasRenderingContext2D,
  y: number,
  heading: string,
  bodyText: string,
  accentColor: string,
  options?: {
    hasCustomBg?: boolean;
    fontPx?: number;
    lineNumbers?: boolean;
  }
): number {
  const boxPadX = 28;
  const boxPadY = 22;
  const textMaxW = CONTENT_W - boxPadX * 2;
  const fontPx = options?.fontPx || 22;
  const { totalH, boxH, lineH, lines, isLtr } = measureReportBoxSectionHeight(
    ctx,
    heading,
    bodyText,
    fontPx
  );

  let boxTopY = y;

  if (heading) {
    const headingIsLtr = isPurelyLatinOrCodeBlock(heading);
    ctx.direction = headingIsLtr ? "ltr" : "rtl";
    ctx.textAlign = headingIsLtr ? "left" : "right";
    ctx.fillStyle = accentColor;
    ctx.font = "800 24px Cairo, 'IBM Plex Sans Arabic', sans-serif";
    ctx.fillText(
      heading,
      headingIsLtr ? MARGIN_X + 4 : PAGE_W - MARGIN_X - 4,
      y + 24,
      CONTENT_W - 8
    );
    boxTopY += 42;
  }

  // Clean tinted editorial box with crisp accent border (matching reference PDF)
  ctx.fillStyle = options?.hasCustomBg
    ? "rgba(255, 255, 255, 0.88)"
    : hexToRgba(accentColor, 0.055);
  ctx.fillRect(MARGIN_X, boxTopY, CONTENT_W, boxH);
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 1.8;
  ctx.strokeRect(MARGIN_X, boxTopY, CONTENT_W, boxH);

  let textY = boxTopY + boxPadY + Math.round(fontPx * 0.95);
  lines.forEach((line, idx) => {
    if (options?.lineNumbers) {
      ctx.direction = "ltr";
      ctx.textAlign = "left";
      ctx.fillStyle = "#94A3B8";
      ctx.font = "600 15px 'JetBrains Mono', monospace";
      ctx.fillText(String(idx + 1).padStart(2, "0"), MARGIN_X + 10, textY);
    }

    if (line) {
      const lineIsLtr = isLtr || isPurelyLatinOrCodeBlock(line);
      ctx.direction = lineIsLtr ? "ltr" : "rtl";
      ctx.textAlign = isLtr ? "left" : "right";
      ctx.fillStyle = "#0F172A";
      ctx.font = lineIsLtr
        ? `600 ${Math.max(18, fontPx - 2)}px 'IBM Plex Sans Arabic', 'JetBrains Mono', sans-serif`
        : `600 ${fontPx}px 'IBM Plex Sans Arabic', sans-serif`;

      const xPos = isLtr
        ? MARGIN_X + boxPadX + (options?.lineNumbers ? 32 : 0)
        : PAGE_W - MARGIN_X - boxPadX;
      ctx.fillText(line, xPos, textY, textMaxW - (options?.lineNumbers ? 32 : 0));
    }
    textY += lineH;
  });

  return totalH;
}

function renderCodeBlockPaginated(opts: {
  pages: HTMLCanvasElement[];
  curCanvas: HTMLCanvasElement;
  curCtx: CanvasRenderingContext2D;
  curY: number;
  heading: string;
  code: string;
  accentColor: string;
  createPage: (bannerTitle: string) => {
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
    contentStartY: number;
  };
  hasCustomBg?: boolean;
}): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; curY: number } {
  let { curCanvas, curCtx, curY } = opts;
  const padX = 26;
  const padY = 22;
  const lineH = 29;
  const codeMaxW = CONTENT_W - padX * 2;

  curCtx.font = "500 18.5px 'JetBrains Mono', monospace";
  const allCodeLines = wrapCodeLines(curCtx, opts.code, codeMaxW);

  // If code is > 12 lines and we are already partway down a page, give it a dedicated clean Code Page like Page 2!
  const remainingSpace = FOOTER_TOP - 28 - curY;
  const estimatedNeeded = 42 + padY * 2 + allCodeLines.length * lineH;
  if (allCodeLines.length > 10 && estimatedNeeded > remainingSpace && curY > HEADER_BOTTOM + 60) {
    const next = opts.createPage(opts.heading || "Full Project Code");
    curCanvas = next.canvas;
    curCtx = next.ctx;
    opts.pages.push(curCanvas);
    curY = next.contentStartY;
  }

  let lineCursor = 0;
  let isFirstSlice = true;

  while (lineCursor < allCodeLines.length) {
    const showInlineHeading =
      isFirstSlice && opts.heading && allCodeLines.length <= 10;
    const headingOffset = showInlineHeading ? 40 : 0;
    const availH = FOOTER_TOP - 24 - curY - headingOffset - padY * 2;
    const maxLinesFit = Math.max(4, Math.floor(availH / lineH));

    if (availH < lineH * 3) {
      const next = opts.createPage(opts.heading || "Full Project Code");
      curCanvas = next.canvas;
      curCtx = next.ctx;
      opts.pages.push(curCanvas);
      curY = next.contentStartY;
      continue;
    }

    const slice = allCodeLines.slice(lineCursor, lineCursor + maxLinesFit);
    lineCursor += slice.length;

    if (showInlineHeading) {
      const headingIsLtr = isPurelyLatinOrCodeBlock(opts.heading);
      curCtx.direction = headingIsLtr ? "ltr" : "rtl";
      curCtx.textAlign = headingIsLtr ? "left" : "right";
      curCtx.fillStyle = opts.accentColor;
      curCtx.font = "800 24px Cairo, 'IBM Plex Sans Arabic', sans-serif";
      curCtx.fillText(
        opts.heading,
        headingIsLtr ? MARGIN_X + 4 : PAGE_W - MARGIN_X - 4,
        curY + 24,
        CONTENT_W - 8
      );
      curY += 40;
    }

    const boxH = padY * 2 + slice.length * lineH;
    curCtx.fillStyle = opts.hasCustomBg ? "rgba(248, 250, 252, 0.94)" : "#F7F9FB";
    drawRoundedRect(curCtx, MARGIN_X, curY, CONTENT_W, boxH, 6);
    curCtx.fill();
    curCtx.strokeStyle = "#CBD5E1";
    curCtx.lineWidth = 1.5;
    curCtx.stroke();

    curCtx.direction = "ltr";
    curCtx.textAlign = "left";
    curCtx.fillStyle = "#0F172A";
    curCtx.font = "500 18.5px 'JetBrains Mono', monospace";

    let codeY = curY + padY + 18;
    for (const cLine of slice) {
      if (cLine) {
        curCtx.fillText(cLine, MARGIN_X + padX, codeY, codeMaxW);
      }
      codeY += lineH;
    }

    curY += boxH + 26;
    isFirstSlice = false;

    if (lineCursor < allCodeLines.length) {
      const next = opts.createPage(`${opts.heading || "Full Project Code"} (تابع)`);
      curCanvas = next.canvas;
      curCtx = next.ctx;
      opts.pages.push(curCanvas);
      curY = next.contentStartY;
    }
  }

  return { canvas: curCanvas, ctx: curCtx, curY };
}

interface ParsedSection {
  kind: "text" | "code";
  heading: string;
  body: string;
}

function parseContentIntoReportSections(rawContent: string): ParsedSection[] {
  const normalized = (rawContent || "").replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  const tokens = normalized.split(/(```[a-zA-Z0-9_+-]*\n[\s\S]*?```)/g);
  const sections: ParsedSection[] = [];
  let pendingHeading = "";

  for (const token of tokens) {
    if (!token.trim()) continue;

    if (token.startsWith("```") && token.endsWith("```")) {
      const codeBody = token
        .replace(/^```[a-zA-Z0-9_+-]*\n?/, "")
        .replace(/```$/, "")
        .replace(/\s+$/, "");
      sections.push({
        kind: "code",
        heading: pendingHeading || "الكود البرمجي الكامل",
        body: codeBody,
      });
      pendingHeading = "";
      continue;
    }

    const blocks = token
      .split(/\n{2,}/)
      .map((b) => b.replace(/^\s*[-_]{3,}\s*$/gm, "").trim())
      .filter(Boolean);

    for (const block of blocks) {
      const cleaned = block.replace(/\*\*/g, "").replace(/^>\s*/gm, "");
      const lines = cleaned.split("\n");
      const firstLineRaw = lines[0]?.trim() || "";
      const firstLine = firstLineRaw.replace(/^#{1,3}\s+/, "").trim();

      // Single-line heading right before a code block or paragraph
      if (lines.length === 1 && (/^#{1,3}\s+/.test(firstLineRaw) || (firstLine.endsWith(":") && firstLine.length <= 68))) {
        pendingHeading = firstLine.replace(/:$/, "");
        continue;
      }

      if (isCodeLikeText(cleaned)) {
        sections.push({
          kind: "code",
          heading: pendingHeading || "الكود البرمجي الكامل",
          body: cleaned,
        });
        pendingHeading = "";
        continue;
      }

      const hasInlineHeading =
        lines.length > 1 &&
        firstLine.length <= 76 &&
        (/^#{1,3}\s+/.test(firstLineRaw) ||
          firstLine.endsWith(":") ||
          /^\d+[-.)]\s+/.test(firstLine));

      const heading = hasInlineHeading
        ? firstLine
        : pendingHeading
        ? pendingHeading
        : "";
      const body = hasInlineHeading ? lines.slice(1).join("\n").trim() : cleaned;
      pendingHeading = "";

      if (body) {
        sections.push({
          kind: "text",
          heading,
          body,
        });
      }
    }
  }

  return sections;
}

function formatNumberedHeading(heading: string, numberIdx: number): string {
  const clean = heading.replace(/^#{1,3}\s+/, "").trim();
  if (!clean) return `${numberIdx}-`;
  if (/^\d+[-.)]\s*/.test(clean)) {
    return clean.endsWith(":") ? clean : `${clean}:`;
  }
  if (isPurelyLatinOrCodeBlock(clean)) {
    return clean.endsWith(":") ? clean : `${clean}:`;
  }
  return clean.endsWith(":") ? `${numberIdx}- ${clean}` : `${numberIdx}- ${clean}:`;
}

function renderQuestionCard(
  ctx: CanvasRenderingContext2D,
  y: number,
  qIndex: number,
  q: NonNullable<AskResult["predictedQuestions"]>[number],
  accentColor: string
): number {
  const padX = 28;
  const padY = 22;
  const textW = CONTENT_W - padX * 2;

  ctx.font = "700 23px Cairo, 'IBM Plex Sans Arabic', sans-serif";
  const qLines = wrapText(ctx, q.question, textW);

  ctx.font = "500 20px 'IBM Plex Sans Arabic', sans-serif";
  const optLines: string[] = [];
  if (Array.isArray(q.options) && q.options.length > 0) {
    q.options.forEach((opt, idx) => {
      const wrapped = wrapText(ctx, `${idx + 1}) ${opt}`, textW - 20);
      optLines.push(...wrapped);
    });
  }

  ctx.font = "700 21px 'IBM Plex Sans Arabic', sans-serif";
  const ansLines = wrapText(ctx, `✓ الإجابة الصحيحة: ${q.correctAnswer}`, textW - 32);
  ctx.font = "500 19px 'IBM Plex Sans Arabic', sans-serif";
  const expLines = q.explanation ? wrapText(ctx, q.explanation, textW - 32) : [];

  const qLineH = 36;
  const optLineH = 32;
  const ansBoxPad = 16;
  const ansBoxH =
    ansBoxPad * 2 +
    ansLines.length * 32 +
    (expLines.length > 0 ? expLines.length * 28 + 8 : 0);

  const totalH =
    padY * 2 +
    34 +
    10 +
    qLines.length * qLineH +
    (optLines.length > 0 ? 10 + optLines.length * optLineH : 0) +
    16 +
    ansBoxH;

  ctx.fillStyle = hexToRgba(accentColor, 0.045);
  ctx.fillRect(MARGIN_X, y, CONTENT_W, totalH);
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(MARGIN_X, y, CONTENT_W, totalH);

  ctx.direction = "rtl";
  ctx.textAlign = "right";
  ctx.fillStyle = accentColor;
  ctx.font = "800 20px Cairo, sans-serif";
  ctx.fillText(
    `السؤال ${qIndex + 1} · ${q.questionType || "سؤال متوقع"}`,
    PAGE_W - MARGIN_X - padX,
    y + padY + 20
  );

  let curY = y + padY + 34 + 24;
  ctx.fillStyle = "#0F172A";
  ctx.font = "700 23px Cairo, 'IBM Plex Sans Arabic', sans-serif";
  for (const line of qLines) {
    ctx.fillText(line, PAGE_W - MARGIN_X - padX, curY, textW);
    curY += qLineH;
  }

  if (optLines.length > 0) {
    curY += 6;
    ctx.fillStyle = "#334155";
    ctx.font = "500 20px 'IBM Plex Sans Arabic', sans-serif";
    for (const line of optLines) {
      ctx.fillText(line, PAGE_W - MARGIN_X - padX - 12, curY, textW - 20);
      curY += optLineH;
    }
  }

  curY += 8;
  ctx.fillStyle = "#ECFDF5";
  ctx.fillRect(MARGIN_X + padX, curY, textW, ansBoxH);
  ctx.strokeStyle = "#10B981";
  ctx.lineWidth = 1.4;
  ctx.strokeRect(MARGIN_X + padX, curY, textW, ansBoxH);

  let ansY = curY + ansBoxPad + 20;
  ctx.fillStyle = "#065F46";
  ctx.font = "700 21px 'IBM Plex Sans Arabic', sans-serif";
  for (const line of ansLines) {
    ctx.fillText(line, PAGE_W - MARGIN_X - padX - 16, ansY, textW - 32);
    ansY += 32;
  }

  if (expLines.length > 0) {
    ansY += 4;
    ctx.fillStyle = "#047857";
    ctx.font = "500 19px 'IBM Plex Sans Arabic', sans-serif";
    for (const line of expLines) {
      ctx.fillText(line, PAGE_W - MARGIN_X - padX - 16, ansY, textW - 32);
      ansY += 28;
    }
  }

  return totalH;
}

function measureQuestionCardHeight(
  ctx: CanvasRenderingContext2D,
  q: NonNullable<AskResult["predictedQuestions"]>[number]
): number {
  const padX = 28;
  const padY = 22;
  const textW = CONTENT_W - padX * 2;

  ctx.font = "700 23px Cairo, 'IBM Plex Sans Arabic', sans-serif";
  const qLines = wrapText(ctx, q.question, textW);

  ctx.font = "500 20px 'IBM Plex Sans Arabic', sans-serif";
  const optLines: string[] = [];
  if (Array.isArray(q.options) && q.options.length > 0) {
    q.options.forEach((opt, idx) => {
      optLines.push(...wrapText(ctx, `${idx + 1}) ${opt}`, textW - 20));
    });
  }

  ctx.font = "700 21px 'IBM Plex Sans Arabic', sans-serif";
  const ansLines = wrapText(ctx, `✓ الإجابة الصحيحة: ${q.correctAnswer}`, textW - 32);
  ctx.font = "500 19px 'IBM Plex Sans Arabic', sans-serif";
  const expLines = q.explanation ? wrapText(ctx, q.explanation, textW - 32) : [];

  const ansBoxH = 32 + ansLines.length * 32 + (expLines.length > 0 ? expLines.length * 28 + 8 : 0);
  return (
    padY * 2 +
    34 +
    10 +
    qLines.length * 36 +
    (optLines.length > 0 ? 10 + optLines.length * 32 : 0) +
    16 +
    ansBoxH
  );
}

/**
 * Build crisp report-style multi-page canvases for an AskResult
 */
export function buildLessonStudyCanvases(
  result: AskResult,
  subject: string
): HTMLCanvasElement[] {
  const accentColor = DEFAULT_REPORT_COLOR;
  const pages: HTMLCanvasElement[] = [];

  const createExplainPage = (bannerTitle = result.title || "الحل والملخص") =>
    createReportPageCanvas({
      bannerTitle,
      topCaption: subject && subject !== "عام" ? `${subject}` : undefined,
      accentColor,
    });

  let { canvas: curCanvas, ctx: curCtx, contentStartY: curY } = createExplainPage();
  pages.push(curCanvas);

  const rawSteps = result.steps?.length
    ? result.steps
    : [{ stepTitle: "الحل", explanation: result.finalAnswer || result.extractedText || "" }];

  let sectionCounter = 0;

  rawSteps.forEach((step) => {
    const parsed = parseContentIntoReportSections(step.explanation);
    const items =
      parsed.length > 0
        ? parsed
        : [{ kind: "text" as const, heading: step.stepTitle, body: step.explanation }];

    items.forEach((item, subIdx) => {
      const baseHeading = item.heading || (subIdx === 0 ? step.stepTitle : "");
      if (item.kind === "code") {
        const res = renderCodeBlockPaginated({
          pages,
          curCanvas,
          curCtx,
          curY,
          heading: baseHeading || step.stepTitle || "Full Project Code",
          code: item.body,
          accentColor,
          createPage: (title) => createExplainPage(title),
        });
        curCanvas = res.canvas;
        curCtx = res.ctx;
        curY = res.curY;
        return;
      }

      sectionCounter += 1;
      const formattedHeading = formatNumberedHeading(baseHeading, sectionCounter);
      const { totalH } = measureReportBoxSectionHeight(curCtx, formattedHeading, item.body, 22);
      if (curY + totalH > FOOTER_TOP - 24 && curY > HEADER_BOTTOM + 40) {
        const next = createExplainPage(`${result.title || "الحل"} (تابع)`);
        curCanvas = next.canvas;
        curCtx = next.ctx;
        pages.push(curCanvas);
        curY = next.contentStartY;
      }
      const drawnH = renderReportBoxSection(
        curCtx,
        curY,
        formattedHeading,
        item.body,
        accentColor,
        { fontPx: 22 }
      );
      curY += drawnH + 28;
    });
  });

  // Predicted Exam Questions Page(s) if present
  const questions = result.predictedQuestions || [];
  if (questions.length > 0) {
    const createQPage = () =>
      createReportPageCanvas({
        bannerTitle: "أسئلة متوقعة وإجاباتها",
        topCaption: result.title || subject,
        accentColor: "#0F5472",
      });

    let qPage = createQPage();
    curCanvas = qPage.canvas;
    curCtx = qPage.ctx;
    pages.push(curCanvas);
    curY = qPage.contentStartY;

    questions.forEach((q, idx) => {
      const neededH = measureQuestionCardHeight(curCtx, q);
      if (curY + neededH > FOOTER_TOP - 24 && curY > HEADER_BOTTOM + 40) {
        qPage = createQPage();
        curCanvas = qPage.canvas;
        curCtx = qPage.ctx;
        pages.push(curCanvas);
        curY = qPage.contentStartY;
      }
      const drawnH = renderQuestionCard(curCtx, curY, idx, q, accentColor);
      curY += drawnH + 24;
    });
  }

  // Technical Notes / Key Summary section if available and distinct
  const notesLines: string[] = [];
  if (result.keyIdea) notesLines.push(result.keyIdea);
  if (result.quickSummary && result.quickSummary.length > 0) {
    notesLines.push(...result.quickSummary.map((s) => `• ${s}`));
  }

  if (notesLines.length > 0) {
    const notesText = notesLines.join("\n");
    const heading = "ملاحظات وخلاصة سريعة:";
    const { totalH } = measureReportBoxSectionHeight(curCtx, heading, notesText, 21);
    if (curY + totalH > FOOTER_TOP - 24) {
      const next = createExplainPage("الملاحظات والخلاصة");
      curCanvas = next.canvas;
      curCtx = next.ctx;
      pages.push(curCanvas);
      curY = next.contentStartY;
    }
    renderReportBoxSection(curCtx, curY, heading, notesText, accentColor, { fontPx: 21 });
  }

  stampCleanPageNumbers(pages, accentColor);
  return pages;
}

/**
 * Build crisp report-style multi-page canvases for any SavedFile in SourcesPage,
 * supporting custom page backgrounds (color, patterns, or user-uploaded wallpaper).
 */
export async function buildSavedFileCanvases(
  file: SavedFile,
  bgConfig?: FileBackgroundConfig
): Promise<HTMLCanvasElement[]> {
  const accentColor = file.customization.headingColor || DEFAULT_REPORT_COLOR;
  const hasCustomBg = Boolean(bgConfig && bgConfig.preset !== "white");
  const bgImage =
    bgConfig?.preset === "custom_image" && bgConfig.imageDataUrl
      ? await loadImageElement(bgConfig.imageDataUrl)
      : null;

  const fontPx = Math.max(18, Math.min(26, Math.round(file.customization.fontSize * 1.35)));
  const pages: HTMLCanvasElement[] = [];

  const createPage = (bannerTitle: string, isFirst = false) =>
    createReportPageCanvas({
      bannerTitle,
      topCaption: isFirst ? `${file.category} · ${file.subject}` : undefined,
      accentColor,
      pageStyle: file.customization.pageStyle,
      bgConfig,
      bgImage,
      hasCover: file.customization.hasCover,
    });

  let { canvas: curCanvas, ctx: curCtx, contentStartY: curY } = createPage(file.title, true);
  pages.push(curCanvas);

  const sections = parseContentIntoReportSections(file.content);
  const items =
    sections.length > 0
      ? sections
      : [{ kind: "text" as const, heading: "", body: file.content || "" }];

  let textIdx = 0;

  items.forEach((sec) => {
    if (sec.kind === "code") {
      const res = renderCodeBlockPaginated({
        pages,
        curCanvas,
        curCtx,
        curY,
        heading: sec.heading || "Full Project Code",
        code: sec.body,
        accentColor,
        createPage: (title) => createPage(title, false),
        hasCustomBg,
      });
      curCanvas = res.canvas;
      curCtx = res.ctx;
      curY = res.curY;
      return;
    }

    textIdx += 1;
    const heading = sec.heading ? formatNumberedHeading(sec.heading, textIdx) : "";
    const { totalH } = measureReportBoxSectionHeight(curCtx, heading, sec.body, fontPx);
    if (curY + totalH > FOOTER_TOP - 24 && curY > HEADER_BOTTOM + 40) {
      const next = createPage(file.title, false);
      curCanvas = next.canvas;
      curCtx = next.ctx;
      pages.push(curCanvas);
      curY = next.contentStartY;
    }

    const drawnH = renderReportBoxSection(curCtx, curY, heading, sec.body, accentColor, {
      hasCustomBg,
      fontPx,
      lineNumbers: file.customization.lineNumbers,
    });
    curY += drawnH + 28;
  });

  if (file.customization.note.trim()) {
    const noteText = file.customization.note.trim();
    const noteHeading = "ملاحظات:";
    const { totalH } = measureReportBoxSectionHeight(curCtx, noteHeading, noteText, fontPx);
    if (curY + totalH > FOOTER_TOP - 24) {
      const next = createPage(file.title, false);
      curCanvas = next.canvas;
      curCtx = next.ctx;
      pages.push(curCanvas);
      curY = next.contentStartY;
    }
    renderReportBoxSection(curCtx, curY, noteHeading, noteText, accentColor, {
      hasCustomBg,
      fontPx,
    });
  }

  stampCleanPageNumbers(pages, accentColor);
  return pages;
}

export function exportCanvasesAsPdf(canvases: HTMLCanvasElement[], filenameBase: string): boolean {
  if (canvases.length === 0) return false;
  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
    compress: true,
  });

  canvases.forEach((canvas, idx) => {
    if (idx > 0) pdf.addPage();
    const imgData = canvas.toDataURL("image/jpeg", 0.96);
    pdf.addImage(imgData, "JPEG", 0, 0, 210, 297);
  });

  pdf.save(`${safeFilename(filenameBase)}.pdf`);
  return true;
}

export function exportCanvasesAsPdfBlob(canvases: HTMLCanvasElement[]): Blob {
  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
    compress: true,
  });
  canvases.forEach((canvas, idx) => {
    if (idx > 0) pdf.addPage();
    const imgData = canvas.toDataURL("image/jpeg", 0.96);
    pdf.addImage(imgData, "JPEG", 0, 0, 210, 297);
  });
  return pdf.output("blob");
}

export function exportCanvasesAsImages(
  canvases: HTMLCanvasElement[],
  filenameBase: string
): boolean {
  if (canvases.length === 0) return false;
  const base = safeFilename(filenameBase);
  canvases.forEach((canvas, idx) => {
    const link = document.createElement("a");
    link.download =
      canvases.length === 1
        ? `${base}.png`
        : `${base}_page_${idx + 1}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  });
  return true;
}

export async function shareCanvasesOrText(opts: {
  canvases: HTMLCanvasElement[];
  title: string;
  textSummary: string;
  asPdf?: boolean;
  filenameBase: string;
}): Promise<"shared" | "copied" | "downloaded"> {
  const base = safeFilename(opts.filenameBase);

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      const files: File[] = [];
      if (opts.asPdf) {
        const pdfBlob = exportCanvasesAsPdfBlob(opts.canvases);
        files.push(new File([pdfBlob], `${base}.pdf`, { type: "application/pdf" }));
      } else {
        for (let i = 0; i < opts.canvases.length; i++) {
          const blob = await new Promise<Blob | null>((resolve) =>
            opts.canvases[i].toBlob((b) => resolve(b), "image/png")
          );
          if (blob) {
            files.push(
              new File(
                [blob],
                opts.canvases.length === 1 ? `${base}.png` : `${base}_p${i + 1}.png`,
                { type: "image/png" }
              )
            );
          }
        }
      }

      if (files.length > 0 && navigator.canShare?.({ files })) {
        await navigator.share({
          title: opts.title,
          text: opts.textSummary.slice(0, 300),
          files,
        });
        return "shared";
      }

      await navigator.share({
        title: opts.title,
        text: `${opts.title}\n\n${opts.textSummary.slice(0, 1200)}`,
      });
      return "shared";
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return "shared";
      }
    }
  }

  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(`${opts.title}\n\n${opts.textSummary}`);
      return "copied";
    }
  } catch {
    // Fallback below
  }

  if (opts.asPdf) {
    exportCanvasesAsPdf(opts.canvases, opts.filenameBase);
  } else {
    exportCanvasesAsImages(opts.canvases, opts.filenameBase);
  }
  return "downloaded";
}

function sanitizeSvgString(rawSvg: string): string {
  const cleaned = (rawSvg || "")
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(['"])[\s\S]*?\1/gi, "")
    .replace(/javascript:/gi, "");
  const match = cleaned.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return "";
  let svg = match[0];
  if (!/xmlns\s*=/.test(svg)) {
    svg = svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return svg;
}

export async function renderLessonPosterToPngDataUrl(
  poster: LessonPosterPayload
): Promise<string> {
  const w = 1200;
  const h = 1520;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  const paletteMap = {
    blue: { primary: "#0F5472", soft: "#EFF6FF", border: "#BFDBFE" },
    emerald: { primary: "#059669", soft: "#ECFDF5", border: "#A7F3D0" },
    amber: { primary: "#D97706", soft: "#FFFBEB", border: "#FDE68A" },
    violet: { primary: "#7C3AED", soft: "#F5F3FF", border: "#DDD6FE" },
  };
  const palette = paletteMap[poster.themeColor] || paletteMap.blue;

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = palette.primary;
  drawRoundedRect(ctx, 64, 64, w - 128, 138, 14);
  ctx.fill();

  ctx.direction = "rtl";
  ctx.textAlign = "right";
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "800 34px Cairo, sans-serif";
  ctx.fillText(poster.title || "ملصق تعليمي", w - 98, 124, w - 210);

  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.font = "500 21px 'IBM Plex Sans Arabic', sans-serif";
  ctx.fillText(poster.subtitle || "ملخص بصري مرتب", w - 98, 168, w - 210);

  const svgBoxY = 228;
  const svgBoxH = 330;
  ctx.fillStyle = "#FFFFFF";
  drawRoundedRect(ctx, 64, svgBoxY, w - 128, svgBoxH, 14);
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  const safeSvg = sanitizeSvgString(poster.svgDiagram);
  if (safeSvg) {
    try {
      const svgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(safeSvg)}`;
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = svgUrl;
      });
      ctx.drawImage(img, 88, svgBoxY + 18, w - 176, svgBoxH - 36);
    } catch {
      ctx.fillStyle = palette.soft;
      drawRoundedRect(ctx, 96, svgBoxY + 28, w - 192, svgBoxH - 56, 12);
      ctx.fill();
      ctx.textAlign = "center";
      ctx.fillStyle = palette.primary;
      ctx.font = "800 28px Cairo, sans-serif";
      ctx.fillText(poster.title, w / 2, svgBoxY + svgBoxH / 2 + 10);
      ctx.textAlign = "right";
    }
  }

  let curY = svgBoxY + svgBoxH + 30;
  const sections = (poster.sections || []).slice(0, 4);
  for (let i = 0; i < sections.length; i++) {
    const sec = sections[i];
    const body = sec.points.map((p) => `• ${p}`).join("\n");
    const { totalH } = measureReportBoxSectionHeight(ctx, `${i + 1}- ${sec.heading}:`, body, 21);
    if (curY + totalH > h - 180) break;
    const drawn = renderReportBoxSection(ctx, curY, `${i + 1}- ${sec.heading}:`, body, palette.primary, {
      fontPx: 21,
    });
    curY += drawn + 22;
  }

  if (poster.highlightTip) {
    ctx.fillStyle = palette.soft;
    ctx.fillRect(64, h - 156, w - 128, 92);
    ctx.strokeStyle = palette.primary;
    ctx.lineWidth = 1.8;
    ctx.strokeRect(64, h - 156, w - 128, 92);

    ctx.fillStyle = palette.primary;
    ctx.font = "800 22px Cairo, sans-serif";
    ctx.fillText("خلاصة سريعة:", w - 92, h - 118);

    ctx.fillStyle = "#0F172A";
    ctx.font = "600 21px 'IBM Plex Sans Arabic', sans-serif";
    ctx.fillText(poster.highlightTip, w - 92, h - 82, w - 190);
  }

  return canvas.toDataURL("image/png");
}

export function renderMindMapToPngDataUrl(
  mindMap: MindMapResult,
  subject = "عام"
): string {
  const w = 1600;
  const h = 1120;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, "#F5F8FF");
  bg.addColorStop(0.5, "#FFFFFF");
  bg.addColorStop(1, "#EEF4FF");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = "rgba(37, 99, 235, 0.05)";
  for (let x = 48; x < w - 32; x += 40) {
    for (let y = 48; y < h - 32; y += 40) {
      ctx.beginPath();
      ctx.arc(x, y, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.strokeStyle = "#D4E2FA";
  ctx.lineWidth = 2.5;
  drawRoundedRect(ctx, 28, 28, w - 56, h - 56, 30);
  ctx.stroke();

  ctx.direction = "rtl";
  ctx.textAlign = "right";
  ctx.fillStyle = "#0F5472";
  ctx.font = "800 22px Cairo, sans-serif";
  ctx.fillText(`خريطة ذهنية تفاعلية · ${subject}`, w - 64, 80);

  ctx.fillStyle = "#0F172A";
  ctx.font = "800 32px Cairo, sans-serif";
  ctx.fillText(mindMap.centralTopic, w - 64, 122, w - 340);

  ctx.textAlign = "left";
  ctx.fillStyle = "#0F5472";
  ctx.font = "800 22px Cairo, sans-serif";
  ctx.fillText("ملخص مفاهيمي", 64, 88);
  ctx.fillStyle = "#64748B";
  ctx.font = "600 16px 'IBM Plex Sans Arabic', sans-serif";
  ctx.fillText(mindMap.subtitle || "خريطة ذهنية مرتبة", 64, 118, 420);

  const branches = (mindMap.branches || []).slice(0, 5);
  const colorThemes: Record<
    string,
    { accent: string; soft: string; border: string }
  > = {
    blue: { accent: "#0F5472", soft: "#EFF6FF", border: "#93C5FD" },
    emerald: { accent: "#059669", soft: "#ECFDF5", border: "#6EE7B7" },
    amber: { accent: "#D97706", soft: "#FFFBEB", border: "#FCD34D" },
    violet: { accent: "#7C3AED", soft: "#F5F3FF", border: "#C4B5FD" },
    rose: { accent: "#E11D48", soft: "#FFF1F2", border: "#FDA4AF" },
  };

  const hubX = w / 2;
  const hubY = 535;
  const hubW = 340;
  const hubH = 148;

  const slotPositions = [
    { x: 64, y: 168, w: 460, h: 300 },
    { x: w - 64 - 460, y: 168, w: 460, h: 300 },
    { x: 64, y: 612, w: 460, h: 300 },
    { x: w - 64 - 460, y: 612, w: 460, h: 300 },
    { x: (w - 440) / 2, y: 168, w: 440, h: 250 },
  ];

  branches.forEach((b, idx) => {
    const slot = slotPositions[idx];
    const theme = colorThemes[b.color] || colorThemes.blue;
    const cardCx = slot.x + slot.w / 2;
    const cardCy = slot.y + slot.h / 2;

    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(hubX, hubY);
    ctx.bezierCurveTo(
      hubX,
      (hubY + cardCy) / 2,
      cardCx,
      (hubY + cardCy) / 2,
      cardCx,
      cardCy
    );
    ctx.stroke();
  });

  branches.forEach((b, idx) => {
    const slot = slotPositions[idx];
    const theme = colorThemes[b.color] || colorThemes.blue;

    ctx.fillStyle = "#FFFFFF";
    drawRoundedRect(ctx, slot.x, slot.y, slot.w, slot.h, 22);
    ctx.fill();
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.fillStyle = theme.soft;
    drawRoundedRect(ctx, slot.x + 12, slot.y + 12, slot.w - 24, 54, 14);
    ctx.fill();

    ctx.direction = "rtl";
    ctx.textAlign = "right";
    ctx.fillStyle = theme.accent;
    ctx.font = "800 22px Cairo, sans-serif";
    ctx.fillText(
      `${idx + 1}. ${b.title}`,
      slot.x + slot.w - 28,
      slot.y + 47,
      slot.w - 56
    );

    ctx.fillStyle = "#1E293B";
    ctx.font = "600 18px 'IBM Plex Sans Arabic', sans-serif";
    let itemY = slot.y + 98;
    for (const sub of (b.subtopics || []).slice(0, 4)) {
      const lines = wrapText(ctx, `• ${sub}`, slot.w - 52).slice(0, 2);
      for (const line of lines) {
        ctx.fillText(line, slot.x + slot.w - 26, itemY, slot.w - 52);
        itemY += 28;
      }
      itemY += 8;
    }
  });

  const hubGrad = ctx.createLinearGradient(
    hubX - hubW / 2,
    hubY - hubH / 2,
    hubX + hubW / 2,
    hubY + hubH / 2
  );
  hubGrad.addColorStop(0, "#1A759F");
  hubGrad.addColorStop(1, "#0F5472");
  ctx.fillStyle = hubGrad;
  drawRoundedRect(ctx, hubX - hubW / 2, hubY - hubH / 2, hubW, hubH, 28);
  ctx.fill();
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.direction = "rtl";
  ctx.textAlign = "center";
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "800 26px Cairo, sans-serif";
  const hubLines = wrapText(ctx, mindMap.centralTopic, hubW - 44).slice(0, 2);
  let hy = hubLines.length > 1 ? hubY - 8 : hubY + 8;
  for (const line of hubLines) {
    ctx.fillText(line, hubX, hy, hubW - 40);
    hy += 34;
  }

  ctx.fillStyle = "#ECFDF5";
  drawRoundedRect(ctx, 64, h - 148, w - 128, 86, 20);
  ctx.fill();
  ctx.strokeStyle = "#6EE7B7";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = "right";
  ctx.fillStyle = "#065F46";
  ctx.font = "800 21px Cairo, sans-serif";
  ctx.fillText("القاعدة الذهبية:", w - 92, h - 110);
  ctx.fillStyle = "#0F172A";
  ctx.font = "600 20px 'IBM Plex Sans Arabic', sans-serif";
  ctx.fillText(mindMap.takeaway || "", w - 92, h - 78, w - 184);

  return canvas.toDataURL("image/png");
}

export function downloadDataUrlAsPng(dataUrl: string, filenameBase: string) {
  const link = document.createElement("a");
  link.download = `${safeFilename(filenameBase)}.png`;
  link.href = dataUrl;
  link.click();
}
