// Renders the brand mark into the PWA / favicon assets. Run: node scripts/generate-icons.mjs
import sharp from "sharp";
import { writeFileSync, mkdirSync } from "node:fs";

const PINE = "#264637";
const CLAY = "#cf8458";
const PAPER = "#f7f4ef";

function mark({ size = 32, rounded = true, scale = 1 }) {
  const chairs = Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
    const x = 16 + Math.cos(a) * 11.5;
    const y = 16 + Math.sin(a) * 11.5;
    const r = (a * 180) / Math.PI + 90;
    return `<rect x="${(x - 2.1).toFixed(3)}" y="${(y - 1.5).toFixed(3)}" width="4.2" height="3" rx="1.1" fill="${i === 0 ? CLAY : PAPER}" opacity="${i === 0 ? 1 : 0.85}" transform="rotate(${r.toFixed(3)} ${x.toFixed(3)} ${y.toFixed(3)})"/>`;
  }).join("");
  const inner = `<g transform="translate(${16 - 16 * scale} ${16 - 16 * scale}) scale(${scale})"><circle cx="16" cy="16" r="6.2" fill="${PAPER}"/>${chairs}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="${size}" height="${size}"><rect width="32" height="32" rx="${rounded ? 8 : 0}" fill="${PINE}"/>${inner}</svg>`;
}

mkdirSync("public/icons", { recursive: true });
writeFileSync("src/app/icon.svg", mark({ size: 32 }) + "\n");
const png = (svg, size, out) => sharp(Buffer.from(svg), { density: 72 * (size / 32) }).resize(size, size).png({ compressionLevel: 9 }).toFile(out);
await png(mark({ size: 192 }), 192, "public/icons/icon-192.png");
await png(mark({ size: 512 }), 512, "public/icons/icon-512.png");
// Maskable: full bleed, artwork inside the 80% safe zone.
await png(mark({ size: 512, rounded: false, scale: 0.78 }), 512, "public/icons/maskable-512.png");
// iOS rounds the corners itself.
await png(mark({ size: 180, rounded: false, scale: 0.86 }), 180, "src/app/apple-icon.png");
console.log("Ikone so ustvarjene.");
