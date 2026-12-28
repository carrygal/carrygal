import "server-only";
import path from "node:path";
import PDFDocument from "pdfkit";
import { CHAIR_D, CHAIR_W, computeSeatPlacements, objectBounds, rotatePoint, shortName } from "@/lib/seating/geometry";
import type { PlanObject, TableShape } from "@/lib/seating/types";
import { dietaryLabel } from "@/lib/constants";
import type { SeatingExport } from "@/server/seating-export";

const FONT_DIR = path.join(process.cwd(), "assets", "fonts");
const REGULAR = path.join(FONT_DIR, "InstrumentSans-400.ttf");
const SEMIBOLD = path.join(FONT_DIR, "InstrumentSans-600.ttf");

const INK = "#1d1a16";
const INK2 = "#5f584f";
const INK3 = "#8f877c";
const LINE = "#e7e1d8";

const TABLE_PAINT: Record<string, { fill: string; stroke: string; text: string }> = {
  linen: { fill: "#ffffff", stroke: "#b9ad9c", text: INK },
  wood: { fill: "#e9d8bf", stroke: "#bf9f78", text: "#4a3726" },
  sage: { fill: "#e4ede5", stroke: "#9fb9a6", text: "#1e382c" },
  charcoal: { fill: "#46433f", stroke: "#2d2b28", text: "#f7f4ef" },
};

const ELEMENT_PAINT: Record<string, { fill: string; stroke: string; text: string }> = {
  dancefloor: { fill: "#efe6d7", stroke: "#d2c4af", text: "#9c8b74" },
  stage: { fill: "#e3d9cb", stroke: "#bfb09b", text: "#85776a" },
  buffet: { fill: "#ffffff", stroke: "#c9bfb1", text: "#8d8173" },
  bar: { fill: "#e8dfd1", stroke: "#c2b39f", text: "#8d8173" },
  dj: { fill: "#3f3c38", stroke: "#2b2926", text: "#e9e3da" },
  kitchen: { fill: "#f1ece4", stroke: "#c7bba9", text: "#8d8173" },
  cake: { fill: "#ffffff", stroke: "#c9bfb1", text: "#8d8173" },
  gifts: { fill: "#ffffff", stroke: "#c9bfb1", text: "#8d8173" },
  entrance: { fill: "#fcfbf8", stroke: "#9e8f7c", text: "#7c705f" },
  door: { fill: "#fcfbf8", stroke: "#9e8f7c", text: "#7c705f" },
  window: { fill: "#fcfbf8", stroke: "#9fb3c2", text: "#7c705f" },
  wall: { fill: "#b5a998", stroke: "#b5a998", text: "#ffffff" },
  pillar: { fill: "#cfc4b5", stroke: "#b5a998", text: "#8d8173" },
  plant: { fill: "#dfe8dc", stroke: "#a9bfa5", text: "#8d8173" },
  custom: { fill: "#f5f1ea", stroke: "#c2b6a5", text: "#8d8173" },
};

type Doc = PDFKit.PDFDocument;

export async function renderSeatingPdf(opts: { title: string; subtitle: string; data: SeatingExport; showNames?: boolean }): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4",
    layout: "landscape",
    margins: { top: 36, bottom: 36, left: 36, right: 36 },
    bufferPages: true,
    font: REGULAR,
    info: { Title: `Sedežni red – ${opts.title}`, Creator: "Omizje", Producer: "Omizje" },
  });
  doc.registerFont("r", REGULAR);
  doc.registerFont("b", SEMIBOLD);
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  drawPlanPage(doc, opts);
  drawTableLists(doc, opts);
  drawIndex(doc, opts);

  // Footer on every page.
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const y = doc.page.height - 24;
    doc.font("r").fontSize(7.5).fillColor(INK3);
    doc.text(`Omizje · ${opts.title}`, 36, y, { lineBreak: false });
    const label = `Stran ${i + 1} od ${range.count}`;
    doc.text(label, doc.page.width - 36 - doc.widthOfString(label), y, { lineBreak: false });
    doc.page.margins.bottom = bottom;
  }
  doc.end();
  return done;
}

/* ───────────── Plan ───────────── */

function header(doc: Doc, title: string, subtitle: string, right: string) {
  doc.font("b").fontSize(16).fillColor(INK).text(title, 36, 32, { lineBreak: false, width: doc.page.width - 240, ellipsis: true });
  doc.font("r").fontSize(9).fillColor(INK2).text(subtitle, 36, 54, { lineBreak: false, width: doc.page.width - 240, ellipsis: true });
  doc.font("b").fontSize(9).fillColor(INK3);
  doc.text(right.toUpperCase(), doc.page.width - 36 - doc.widthOfString(right.toUpperCase()), 36, { lineBreak: false, characterSpacing: 0.6 });
  doc.moveTo(36, 72).lineTo(doc.page.width - 36, 72).lineWidth(0.6).strokeColor(LINE).stroke();
}

function drawPlanPage(doc: Doc, opts: { title: string; subtitle: string; data: SeatingExport; showNames?: boolean }) {
  const { doc: plan, tables } = opts.data;
  header(doc, opts.title, opts.subtitle, "Sedežni red");
  const area = { x: 36, y: 84, w: doc.page.width - 72, h: doc.page.height - 84 - 40 };
  const ob = plan.objects.map(objectBounds);
  const b = {
    minX: Math.min(0, ...ob.map((x) => x.minX)) - 40,
    minY: Math.min(0, ...ob.map((x) => x.minY)) - 40,
    maxX: Math.max(plan.room.width, ...ob.map((x) => x.maxX)) + 40,
    maxY: Math.max(plan.room.height, ...ob.map((x) => x.maxY)) + 40,
  };
  const k = Math.min(area.w / (b.maxX - b.minX), area.h / (b.maxY - b.minY));
  const ox = area.x + (area.w - (b.maxX - b.minX) * k) / 2;
  const oy = area.y + (area.h - (b.maxY - b.minY) * k) / 2;
  const P = (x: number, y: number): [number, number] => [ox + (x - b.minX) * k, oy + (y - b.minY) * k];

  // Room
  const [rx, ry] = P(0, 0);
  doc.rect(rx, ry, plan.room.width * k, plan.room.height * k).fillColor("#fcfbf8").fill();
  doc.rect(rx - 3, ry - 3, plan.room.width * k + 6, plan.room.height * k + 6).lineWidth(Math.max(1.5, 12 * k)).strokeColor("#b5a998").stroke();

  const elements = plan.objects.filter((o) => o.kind === "element").sort((a, c) => a.z - c.z);
  for (const o of elements) drawElement(doc, o, P, k);

  const occupant = new Map<string, { name: string; maybe: boolean }>();
  for (const t of tables) for (const s of t.seats) if (s.guest) occupant.set(s.seatId, { name: s.guest.name, maybe: s.guest.status === "maybe" });

  for (const t of tables) drawTable(doc, t.obj, P, k, occupant, `${t.taken}/${t.usable}`, t.name);
  if (opts.showNames !== false) for (const t of tables) drawNames(doc, t.obj, P, k, occupant);

  if (!plan.objects.length) {
    doc.font("r").fontSize(11).fillColor(INK3).text("Načrt še nima miz.", area.x, area.y + area.h / 2, { width: area.w, align: "center" });
  }
}

function drawElement(doc: Doc, o: PlanObject, P: (x: number, y: number) => [number, number], k: number) {
  const paint = ELEMENT_PAINT[o.shape] ?? ELEMENT_PAINT.custom;
  const [cx, cy] = P(o.x, o.y);
  const w = o.w * k;
  const h = o.h * k;
  doc.save();
  doc.rotate(o.rotation, { origin: [cx, cy] });
  doc.lineWidth(Math.max(0.4, 2 * k)).strokeColor(paint.stroke).fillColor(paint.fill);
  if (o.shape === "plant" || o.shape === "cake") doc.circle(cx, cy, Math.min(w, h) / 2).fillAndStroke();
  else if (o.shape === "bar") doc.roundedRect(cx - w / 2, cy - h / 2, w, h, h / 2).fillAndStroke();
  else doc.roundedRect(cx - w / 2, cy - h / 2, w, h, Math.min(3, 4 * k)).fillAndStroke();
  if (o.shape === "door" || o.shape === "entrance") {
    // swing arc into the room
    const leaf = Math.min(w / (o.shape === "entrance" ? 2 : 1), 90 * k);
    doc.lineWidth(Math.max(0.3, 1.2 * k)).strokeColor(paint.stroke).dash(Math.max(1, 5 * k), { space: Math.max(1, 5 * k) });
    doc.path(`M ${cx - w / 2} ${cy + leaf} A ${leaf} ${leaf} 0 0 0 ${cx - w / 2 + leaf} ${cy}`).stroke();
    if (o.shape === "entrance") doc.path(`M ${cx + w / 2} ${cy + leaf} A ${leaf} ${leaf} 0 0 1 ${cx + w / 2 - leaf} ${cy}`).stroke();
    doc.undash();
  }
  const show = !["door", "window", "wall", "pillar", "plant"].includes(o.shape) && o.label.trim();
  if (show) {
    const size = Math.max(4, Math.min(9, Math.min(w, h) * 0.22, (w / Math.max(4, o.label.length)) * 1.3));
    doc.font("b").fontSize(size).fillColor(paint.text);
    const text = o.label.toUpperCase();
    const tw = doc.widthOfString(text, { characterSpacing: size * 0.1 });
    const below = o.shape === "entrance" || o.shape === "buffet" || o.shape === "cake" || o.shape === "gifts";
    const ty = below ? cy + h / 2 + 2 : cy - size * 0.55;
    doc.text(text, cx - tw / 2, o.shape === "entrance" ? cy + Math.min(w / 2, 90 * k) + 2 : ty, { lineBreak: false, characterSpacing: size * 0.1 });
  }
  doc.restore();
}

function drawTable(doc: Doc, o: PlanObject, P: (x: number, y: number) => [number, number], k: number, occupant: Map<string, { name: string; maybe: boolean }>, count: string, name: string) {
  const paint = TABLE_PAINT[o.style] ?? TABLE_PAINT.linen;
  const [cx, cy] = P(o.x, o.y);
  const w = o.w * k;
  const h = o.h * k;
  const placements = computeSeatPlacements(o.shape as TableShape, o.w, o.h, o.seatConfig ?? {});
  const byKey = new Map(placements.map((p) => [`${p.side}:${p.index}`, p]));

  doc.save();
  doc.rotate(o.rotation, { origin: [cx, cy] });
  // chairs
  for (const seat of o.seats) {
    const p = byKey.get(`${seat.side}:${seat.index}`);
    if (!p) continue;
    const sx = cx + p.x * k;
    const sy = cy + p.y * k;
    const occ = occupant.get(seat.id);
    doc.save();
    doc.rotate(p.angle, { origin: [sx, sy] });
    const fill = seat.status === "unavailable" ? "#eeeae4" : occ ? (occ.maybe ? "#f6eedb" : "#dce7e1") : "#ffffff";
    const stroke = seat.status === "unavailable" ? "#cfc5b7" : occ ? (occ.maybe ? "#c9a75a" : "#5f8a73") : "#c9bfb1";
    doc.lineWidth(Math.max(0.35, 1.8 * k)).fillColor(fill).strokeColor(stroke);
    if (seat.status === "reserved" && !occ) doc.dash(Math.max(0.8, 5 * k), { space: Math.max(0.6, 3 * k) });
    doc.roundedRect(sx - (CHAIR_W * k) / 2, sy - (CHAIR_D * k) / 2, CHAIR_W * k, CHAIR_D * k, 9 * k).fillAndStroke();
    doc.undash();
    const fs = 13 * k;
    if (fs >= 3 && seat.status !== "unavailable") {
      doc.font("b").fontSize(fs).fillColor(occ ? "#264637" : "#a2978a");
      const label = String(p.number);
      doc.text(label, sx - doc.widthOfString(label) / 2, sy - fs * 0.45, { lineBreak: false });
    }
    doc.restore();
  }
  // surface
  doc.lineWidth(Math.max(0.5, 2.5 * k)).fillColor(paint.fill).strokeColor(paint.stroke);
  if (o.shape === "round" || o.shape === "oval") doc.ellipse(cx, cy, w / 2, h / 2).fillAndStroke();
  else if (o.shape === "halfround") {
    const r = w / 2;
    doc.path(`M ${cx - r} ${cy - h / 2} L ${cx + r} ${cy - h / 2} A ${r} ${r} 0 0 1 ${cx - r} ${cy - h / 2} Z`).fillAndStroke();
  } else doc.roundedRect(cx - w / 2, cy - h / 2, w, h, 4 * k).fillAndStroke();
  doc.restore();

  // label (always upright)
  const fs = Math.max(4.5, Math.min(24, Math.min(o.w, o.h) * 0.2) * k);
  doc.font("b").fontSize(fs).fillColor(paint.text);
  const label = name.length > 18 ? name.slice(0, 17) + "…" : name;
  const ly = o.shape === "halfround" ? cy - h * 0.25 : cy;
  doc.text(label, cx - doc.widthOfString(label) / 2, ly - fs * 0.9, { lineBreak: false });
  doc.font("r").fontSize(fs * 0.72).fillColor(INK3);
  doc.text(count, cx - doc.widthOfString(count) / 2, ly + fs * 0.25, { lineBreak: false });
}

function drawNames(doc: Doc, o: PlanObject, P: (x: number, y: number) => [number, number], k: number, occupant: Map<string, { name: string; maybe: boolean }>) {
  const fs = 15 * k;
  if (fs < 3) return; // too small to read at this scale; the lists follow on the next pages
  const placements = computeSeatPlacements(o.shape as TableShape, o.w, o.h, o.seatConfig ?? {});
  const byKey = new Map(placements.map((p) => [`${p.side}:${p.index}`, p]));
  doc.font("r").fontSize(fs).fillColor("#3d3832");
  for (const seat of o.seats) {
    const occ = occupant.get(seat.id);
    const p = byKey.get(`${seat.side}:${seat.index}`);
    if (!occ || !p) continue;
    const outward = p.angle + o.rotation - 90;
    const local = rotatePoint(p.x, p.y, o.rotation);
    const dist = CHAIR_D / 2 + 10;
    const rad = (outward * Math.PI) / 180;
    const [lx, ly] = P(o.x + local.x + Math.cos(rad) * dist, o.y + local.y + Math.sin(rad) * dist);
    const norm = ((outward % 360) + 360) % 360;
    const flip = norm > 90 && norm <= 270;
    const rot = flip ? outward + 180 : outward;
    const text = shortName(occ.name, 16);
    const tw = doc.widthOfString(text);
    doc.save();
    doc.rotate(rot, { origin: [lx, ly] });
    doc.text(text, flip ? lx - tw : lx, ly - fs * 0.5, { lineBreak: false });
    doc.restore();
  }
}

/* ───────────── Lists ───────────── */

function portraitPage(doc: Doc, title: string, subtitle: string, right: string) {
  doc.addPage({ size: "A4", layout: "portrait", margins: { top: 36, bottom: 40, left: 36, right: 36 } });
  header(doc, title, subtitle, right);
}

function drawTableLists(doc: Doc, opts: { title: string; subtitle: string; data: SeatingExport }) {
  const { tables } = opts.data;
  if (!tables.length) return;
  const colW = (595.28 - 72 - 24) / 2; // A4 portrait
  const top = 86;
  const row = 13;
  const headH = 20;
  let bottom = 0;
  let ys: [number, number] = [top, top];
  const newPage = () => {
    portraitPage(doc, opts.title, opts.subtitle, "Razporeditev po mizah");
    bottom = doc.page.height - 44;
    ys = [top, top];
  };
  newPage();

  for (const t of tables) {
    const blockH = headH + t.seats.length * row;
    // Put each table in the shorter column; start a new page only if it fits in neither.
    let col: 0 | 1 = ys[0] <= ys[1] ? 0 : 1;
    if (ys[col] + blockH > bottom) {
      const other: 0 | 1 = col === 0 ? 1 : 0;
      if (ys[other] + blockH <= bottom) col = other;
      else if (blockH <= bottom - top || ys[col] + headH + 3 * row > bottom) {
        newPage();
        col = 0;
      }
    }
    let x = 36 + col * (colW + 24);
    let y = ys[col];
    const head = (cont: boolean) => {
      doc.font("b").fontSize(10.5).fillColor(INK).text(t.name + (cont ? " (nadaljevanje)" : ""), x, y, { lineBreak: false, width: colW - 50, ellipsis: true });
      const c = `${t.taken}/${t.usable}`;
      doc.font("r").fontSize(9).fillColor(INK3).text(c, x + colW - doc.widthOfString(c), y + 1, { lineBreak: false });
      y += 16;
      doc.moveTo(x, y).lineTo(x + colW, y).lineWidth(0.5).strokeColor(LINE).stroke();
      y += 4;
    };
    head(false);
    for (const s of t.seats) {
      if (y + row > bottom) {
        // Very long tables (banquets) continue in the next column or page.
        if (col === 0) {
          ys[0] = y;
          col = 1;
        } else {
          newPage();
          col = 0;
        }
        x = 36 + col * (colW + 24);
        y = ys[col];
        head(true);
      }
      doc.font("r").fontSize(8.5).fillColor(INK3);
      const n = String(s.number);
      doc.text(n, x + 12 - doc.widthOfString(n), y, { lineBreak: false });
      const side = x + 20 + colW * 0.6;
      if (s.guest) {
        const g = s.guest;
        const name = g.name + (g.isChild ? " (otrok)" : "") + (g.status === "maybe" ? " · morda" : "");
        doc.font("r").fontSize(9).fillColor(INK).text(name, x + 20, y - 0.5, { lineBreak: false, width: colW * 0.58, ellipsis: true });
        const diet = [g.dietary.map(dietaryLabel).join(", "), g.allergies ? `alergije: ${g.allergies}` : "", s.note ?? ""].filter(Boolean).join("; ");
        if (diet) doc.font("r").fontSize(7.5).fillColor(INK2).text(diet, side, y + 0.5, { lineBreak: false, width: colW * 0.4 - 20, ellipsis: true });
      } else {
        doc.font("r").fontSize(9).fillColor("#b3aa9e").text(s.status === "unavailable" ? "ni na voljo" : s.status === "reserved" ? "rezervirano" : "prosto", x + 20, y - 0.5, { lineBreak: false });
        if (s.note) doc.font("r").fontSize(7.5).fillColor(INK3).text(s.note, side, y + 0.5, { lineBreak: false, width: colW * 0.4 - 20, ellipsis: true });
      }
      y += row;
    }
    ys[col] = y + 16;
  }
}

function drawIndex(doc: Doc, opts: { title: string; subtitle: string; data: SeatingExport }) {
  const { index, unseated } = opts.data;
  if (!index.length && !unseated.length) return;
  portraitPage(doc, opts.title, opts.subtitle, "Abecedni seznam gostov");
  const colW = (595.28 - 72 - 24) / 2; // A4 portrait
  const top = 86;
  const bottom = doc.page.height - 44;
  let col = 0;
  let y = top;
  const next = () => {
    if (y + 13 <= bottom) return;
    if (col === 0) {
      col = 1;
      y = top;
    } else {
      portraitPage(doc, opts.title, opts.subtitle, "Abecedni seznam gostov");
      col = 0;
      y = top;
    }
  };
  let letter = "";
  for (const r of index) {
    const first = r.guest.name.trim()[0]?.toLocaleUpperCase("sl") ?? "";
    if (first !== letter) {
      letter = first;
      if (y !== top) y += 4;
      next();
      doc.font("b").fontSize(8).fillColor(INK3).text(letter, 36 + col * (colW + 24), y, { lineBreak: false });
      y += 12;
    }
    next();
    const x = 36 + col * (colW + 24);
    doc.font("r").fontSize(9).fillColor(INK).text(r.guest.name, x, y, { lineBreak: false, width: colW - 90, ellipsis: true });
    const where = `${r.table} · sedež ${r.seat}`;
    doc.font("r").fontSize(9).fillColor(INK2).text(where, x + colW - doc.widthOfString(where), y, { lineBreak: false });
    y += 13;
  }
  if (unseated.length) {
    y += 10;
    next();
    doc.font("b").fontSize(10).fillColor(INK).text(`Brez sedeža (${unseated.length})`, 36 + col * (colW + 24), y, { lineBreak: false });
    y += 16;
    for (const g of unseated) {
      next();
      doc.font("r").fontSize(9).fillColor(INK2).text(g.name + (g.status === "maybe" ? " · morda" : ""), 36 + col * (colW + 24), y, { lineBreak: false, width: colW, ellipsis: true });
      y += 13;
    }
  }
}
