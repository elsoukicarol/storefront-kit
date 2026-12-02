/**
 * Demo product illustrations. Each product "kind" is a small SVG drawing that
 * is tinted with the variant's color, so color variants visibly differ.
 * Files are written to public/demo/ and committed, so demo deployments work
 * without running the seed on the server.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { mix } from "../../src/lib/brand/color";

export const COLOR_HEX: Record<string, string> = {
  Sand: "#d9c4a3",
  Sage: "#9cae8c",
  Charcoal: "#3b3f45",
  White: "#f4f1ea",
  Forest: "#2f5d46",
  Natural: "#e6dccb",
  Indigo: "#34466e",
  Oat: "#e3d5bd",
  Rust: "#b5562f",
  Slate: "#5d6b78",
  Clay: "#c47f5f",
  Black: "#262626",
  Navy: "#243552",
  Tan: "#b9895a",
  Ink: "#1f2d4a",
  Olive: "#6b6b3a",
  Cedar: "#8a5a3c",
  Fig: "#6e3f5c",
  "Sea Salt": "#a9c4c9",
  Terracotta: "#c26a45",
  Brass: "#c9a24a",
  Walnut: "#6b4a32",
  Amber: "#c98a3a",
  Clear: "#cfe0dc",
};

export type ProductKind =
  | "mug"
  | "carafe"
  | "bowl"
  | "board"
  | "candle"
  | "pot"
  | "blanket"
  | "cushion"
  | "basket"
  | "towel"
  | "tee"
  | "tote"
  | "cap"
  | "beanie"
  | "socks"
  | "wallet"
  | "notebook"
  | "pen"
  | "box"
  | "card"
  | "bottle"
  | "backpack"
  | "duffel"
  | "pouch";

const BG = "#f3efe8";

function shade(color: string, amount: number) {
  return mix("#000000", color, amount);
}

function draw(kind: ProductKind, c: string): string {
  const dark = shade(c, 0.22);
  const light = mix("#ffffff", c, 0.35);
  const line = (width = 6) =>
    `stroke="${dark}" stroke-width="${width}" fill="none" stroke-linecap="round"`;
  switch (kind) {
    case "mug":
      return `<path d="M520 340 q90 0 90 90 t-90 90" ${line(26)}/>
        <rect x="250" y="290" width="290" height="300" rx="34" fill="${c}"/>
        <ellipse cx="395" cy="292" rx="145" ry="26" fill="${dark}"/>
        <rect x="250" y="530" width="290" height="20" fill="${dark}" opacity=".15"/>`;
    case "carafe":
      return `<path d="M350 200 h100 v110 q140 80 140 220 q0 90 -90 90 h-200 q-90 0 -90 -90 q0 -140 140 -220z" fill="${c}" opacity=".85"/>
        <rect x="340" y="180" width="120" height="40" rx="10" fill="${dark}"/>
        <path d="M290 470 q110 40 220 0 v120 h-220z" fill="${dark}" opacity=".35"/>`;
    case "bowl":
      return `<path d="M200 380 h400 q0 210 -200 210 q-200 0 -200 -210z" fill="${c}"/>
        <ellipse cx="400" cy="380" rx="200" ry="40" fill="${dark}"/>
        <ellipse cx="400" cy="372" rx="180" ry="28" fill="${light}"/>`;
    case "board":
      return `<rect x="190" y="280" width="420" height="260" rx="40" fill="${c}"/>
        <circle cx="560" cy="410" r="22" fill="${BG}"/>
        <path d="M240 330 h260 M240 380 h300 M240 430 h220 M240 480 h280" ${line(4)} opacity=".4"/>`;
    case "candle":
      return `<rect x="290" y="300" width="220" height="280" rx="26" fill="${c}"/>
        <rect x="320" y="400" width="160" height="90" rx="8" fill="${light}"/>
        <path d="M400 300 v-40" stroke="${dark}" stroke-width="6"/>
        <path d="M400 250 q-22 -40 0 -80 q22 40 0 80z" fill="#e8a23a"/>`;
    case "pot":
      return `<path d="M400 330 q-90 -150 -40 -190 q40 60 40 190z M400 330 q90 -140 60 -200 q-60 70 -60 200z M400 330 q-140 -60 -150 -120 q100 20 150 120z" fill="#4f7a4f"/>
        <path d="M280 330 h240 l-30 260 h-180z" fill="${c}"/>
        <rect x="265" y="320" width="270" height="44" rx="10" fill="${dark}"/>`;
    case "blanket":
      return `<rect x="200" y="420" width="400" height="90" rx="20" fill="${dark}"/>
        <rect x="210" y="350" width="380" height="90" rx="20" fill="${c}"/>
        <rect x="220" y="280" width="360" height="90" rx="20" fill="${light}"/>
        <path d="M600 290 v70 M612 300 v60 M600 430 v70" ${line(5)}/>`;
    case "cushion":
      return `<path d="M230 260 q170 -30 340 0 q30 170 0 340 q-170 30 -340 0 q-30 -170 0 -340z" fill="${c}"/>
        <circle cx="400" cy="430" r="14" fill="${dark}"/>
        <path d="M260 290 q140 -20 280 0" ${line(4)} opacity=".5"/>`;
    case "basket":
      return `<path d="M230 330 h340 l-40 260 h-260z" fill="${c}"/>
        <path d="M250 390 h300 M262 450 h276 M272 510 h256 M330 330 v260 M400 330 v260 M470 330 v260" ${line(5)} opacity=".5"/>
        <path d="M300 330 q100 -120 200 0" ${line(14)}/>`;
    case "towel":
      return `<rect x="230" y="200" width="340" height="40" rx="20" fill="${dark}"/>
        <rect x="260" y="230" width="280" height="370" fill="${c}"/>
        <path d="M260 520 h280 M260 545 h280" stroke="${light}" stroke-width="12"/>`;
    case "tee":
      return `<path d="M310 220 q90 50 180 0 l130 60 l-50 110 l-60 -30 v280 h-240 v-280 l-60 30 l-50 -110z" fill="${c}"/>
        <path d="M350 225 q50 40 100 0" ${line(8)}/>`;
    case "tote":
      return `<path d="M330 330 q0 -140 70 -140 q70 0 70 140" ${line(16)}/>
        <rect x="250" y="320" width="300" height="300" rx="10" fill="${c}"/>
        <rect x="250" y="320" width="300" height="30" fill="${dark}" opacity=".3"/>`;
    case "cap":
      return `<path d="M260 450 q0 -200 160 -200 q160 0 160 200z" fill="${c}"/>
        <path d="M480 450 q120 0 170 40 q-60 30 -170 10z" fill="${dark}"/>
        <circle cx="420" cy="252" r="12" fill="${dark}"/>`;
    case "beanie":
      return `<path d="M260 470 q0 -230 140 -230 q140 0 140 230z" fill="${c}"/>
        <rect x="240" y="450" width="320" height="90" rx="24" fill="${dark}"/>
        <circle cx="400" cy="230" r="44" fill="${light}"/>`;
    case "socks":
      return `<path d="M280 200 h90 v260 q0 40 40 60 l60 30 q30 20 10 60 q-20 30 -60 10 l-120 -60 q-40 -20 -40 -70z" fill="${c}"/>
        <path d="M430 220 h90 v240 q0 40 40 60 l40 20 q30 20 10 60 q-20 30 -60 10 l-100 -50 q-40 -20 -40 -70z" fill="${dark}"/>
        <rect x="280" y="200" width="90" height="34" fill="${light}"/>`;
    case "wallet":
      return `<rect x="240" y="290" width="320" height="220" rx="24" fill="${c}"/>
        <rect x="240" y="290" width="320" height="80" rx="24" fill="${dark}"/>
        <rect x="280" y="250" width="200" height="70" rx="8" fill="${light}"/>`;
    case "notebook":
      return `<rect x="270" y="210" width="280" height="380" rx="16" fill="${c}"/>
        <rect x="500" y="210" width="18" height="380" fill="${dark}"/>
        <g fill="${light}" opacity=".6">${Array.from({ length: 5 }, (_, i) => `<circle cx="${320 + i * 30}" cy="300" r="4"/>`).join("")}</g>`;
    case "pen":
      return `<g transform="rotate(-35 400 400)"><rect x="380" y="170" width="40" height="420" rx="20" fill="${c}"/>
        <path d="M380 590 h40 l-20 60z" fill="${dark}"/><rect x="376" y="230" width="48" height="14" fill="${dark}"/></g>`;
    case "box":
      return `<path d="M400 230 l190 90 v190 l-190 90 l-190 -90 v-190z" fill="${c}"/>
        <path d="M400 230 l190 90 l-190 90 l-190 -90z" fill="${light}"/>
        <path d="M400 410 v190" stroke="${dark}" stroke-width="6"/>`;
    case "card":
      return `<rect x="230" y="330" width="340" height="230" rx="10" fill="${light}"/>
        <path d="M230 340 l170 120 l170 -120" ${line()}/>
        <rect x="300" y="220" width="220" height="150" rx="8" fill="${c}" transform="rotate(-8 410 295)"/>`;
    case "bottle":
      return `<rect x="355" y="190" width="90" height="60" rx="14" fill="${dark}"/>
        <path d="M340 260 h120 q40 40 40 100 v220 q0 30 -30 30 h-140 q-30 0 -30 -30 v-220 q0 -60 40 -100z" fill="${c}"/>
        <rect x="300" y="380" width="200" height="90" fill="${light}" opacity=".5"/>`;
    case "backpack":
      return `<path d="M350 230 q0 -50 50 -50 q50 0 50 50" ${line(16)}/>
        <rect x="270" y="220" width="260" height="380" rx="70" fill="${c}"/>
        <path d="M270 330 q130 70 260 0 v40 q-130 70 -260 0z" fill="${dark}"/>
        <rect x="330" y="450" width="140" height="100" rx="20" fill="${dark}" opacity=".5"/>`;
    case "duffel":
      return `<path d="M330 380 q70 -110 140 0" ${line(16)}/>
        <rect x="190" y="360" width="420" height="200" rx="100" fill="${c}"/>
        <path d="M230 400 h340" ${line(8)}/>
        <rect x="360" y="460" width="80" height="50" rx="8" fill="${dark}"/>`;
    case "pouch":
      return `<path d="M240 330 q160 -40 320 0 l-20 230 q-140 30 -280 0z" fill="${c}"/>
        <path d="M250 350 q150 -30 300 0" ${line()}/>
        <circle cx="545" cy="345" r="14" fill="${dark}"/>`;
  }
}

/** Main product shot: neutral background, centered item, soft floor shadow. */
export function productSvg(kind: ProductKind, color: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800" width="800" height="800">
  <rect width="800" height="800" fill="${BG}"/>
  <ellipse cx="400" cy="640" rx="230" ry="26" fill="#000" opacity=".07"/>
  ${draw(kind, color)}
</svg>`;
}

/** Secondary "lifestyle" shot: tinted backdrop, item larger and tilted. */
export function detailSvg(kind: ProductKind, color: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800" width="800" height="800">
  <rect width="800" height="800" fill="${mix(color, "#ffffff", 0.22)}"/>
  <circle cx="620" cy="170" r="120" fill="#fff" opacity=".35"/>
  <g transform="rotate(-8 400 400) translate(-60 -40) scale(1.15)">${draw(kind, color)}</g>
</svg>`;
}

export function heroSvg(colors: string[]): string {
  const kinds: ProductKind[] = ["mug", "pot", "tote", "candle", "notebook", "bottle"];
  const items = kinds
    .map((kind, i) => {
      const x = (i % 3) * 520 - 40;
      const y = Math.floor(i / 3) * 360 - 60;
      return `<g transform="translate(${x} ${y}) scale(0.62)">${draw(kind, colors[i % colors.length]!)}</g>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 720" width="1600" height="720">
  <rect width="1600" height="720" fill="${BG}"/>
  ${items}
</svg>`;
}

const PUBLIC_DIR = join(import.meta.dirname, "..", "..", "public");

/** Write an SVG under public/ and return its public URL. */
export function writeDemoImage(relativePath: string, svg: string): string {
  const file = join(PUBLIC_DIR, relativePath);
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, svg.replace(/\n\s*/g, "\n"));
  return `/${relativePath}`;
}
