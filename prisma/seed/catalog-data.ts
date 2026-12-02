import type { ProductKind } from "./images";

export type CategorySeed = {
  slug: string;
  name: string;
  description: string;
  children?: CategorySeed[];
};

export const CATEGORIES: CategorySeed[] = [
  {
    slug: "home",
    name: "Home",
    description: "Everyday pieces for kitchen, table and living room.",
    children: [
      {
        slug: "kitchen",
        name: "Kitchen",
        description: "Stoneware, glass and wood for daily rituals.",
      },
      {
        slug: "decor",
        name: "Decor",
        description: "Candles, planters and textiles that make a room.",
      },
    ],
  },
  {
    slug: "apparel",
    name: "Apparel",
    description: "Organic cotton and merino basics, made to be worn often.",
    children: [
      { slug: "tops", name: "Tops", description: "Tees, shirts, sweaters and hoodies." },
      {
        slug: "accessories",
        name: "Accessories",
        description: "Bags, hats, socks and small leather goods.",
      },
    ],
  },
  {
    slug: "stationery",
    name: "Stationery",
    description: "Notebooks, planners and desk essentials.",
  },
  { slug: "travel", name: "Travel", description: "Bags and bottles for weekends away." },
];

export type OptionSeed = { name: string; values: string[] };

export type ProductSeed = {
  slug: string;
  title: string;
  category: string;
  kind: ProductKind;
  /** Base price in cents; per-option-value surcharges below. */
  price: number;
  compareAt?: number;
  options: OptionSeed[];
  /** Extra cents for specific option values, e.g. { "Large": 1600 } */
  surcharge?: Record<string, number>;
  /** Single-color products use this color for their illustration. */
  color?: string;
  tags: string[];
  weight: number;
  description: string;
  status?: "DRAFT" | "ACTIVE" | "ARCHIVED";
  publishInDays?: number;
  allowBackorder?: boolean;
  /** Variants (by title) that start sold out. */
  soldOut?: string[];
  /** Relative popularity for generated orders. */
  popularity?: number;
};

const sizes = ["XS", "S", "M", "L", "XL"];

export const PRODUCTS: ProductSeed[] = [
  // Kitchen
  {
    slug: "stoneware-mug",
    title: "Stoneware Mug",
    category: "kitchen",
    kind: "mug",
    price: 2400,
    options: [{ name: "Color", values: ["Sand", "Sage", "Charcoal"] }],
    tags: ["bestseller", "gift", "stoneware"],
    weight: 420,
    popularity: 10,
    soldOut: ["Charcoal"],
    description:
      "A generous 350 ml mug, wheel-thrown and glazed by hand. Every one is slightly different.\n\n- 350 ml capacity\n- Dishwasher and microwave safe\n- Made in Portugal",
  },
  {
    slug: "enamel-camp-mug",
    title: "Enamel Camp Mug",
    category: "kitchen",
    kind: "mug",
    price: 1800,
    options: [{ name: "Color", values: ["White", "Forest"] }],
    tags: ["travel", "gift"],
    weight: 180,
    popularity: 5,
    description:
      "Light, tough and made for the outdoors. Steel with a chip-resistant enamel finish.\n\n- 300 ml\n- Hand wash recommended",
  },
  {
    slug: "pour-over-carafe",
    title: "Pour-Over Carafe",
    category: "kitchen",
    kind: "carafe",
    price: 5800,
    color: "Clear",
    options: [],
    tags: ["coffee", "new", "gift"],
    weight: 650,
    popularity: 6,
    description:
      "Borosilicate glass carafe with a reusable stainless filter. Brews up to four cups.\n\n- 800 ml\n- Heat resistant glass\n- Filter included",
  },
  {
    slug: "ceramic-bowl-set",
    title: "Ceramic Bowl Set",
    category: "kitchen",
    kind: "bowl",
    price: 4200,
    options: [{ name: "Color", values: ["Oat", "Slate"] }],
    tags: ["stoneware", "set"],
    weight: 1400,
    popularity: 4,
    description:
      "Four everyday bowls for cereal, soup and salad.\n\n- Set of 4, 15 cm each\n- Stackable",
  },
  {
    slug: "walnut-serving-board",
    title: "Walnut Serving Board",
    category: "kitchen",
    kind: "board",
    price: 3800,
    color: "Walnut",
    options: [{ name: "Size", values: ["Small", "Large"] }],
    surcharge: { Large: 1600 },
    tags: ["wood", "gift"],
    weight: 900,
    popularity: 4,
    description:
      "Solid walnut, finished with food-safe oil. Gets better with age.\n\n- Small: 30 × 20 cm\n- Large: 45 × 25 cm",
  },
  {
    slug: "linen-tea-towels",
    title: "Linen Tea Towels",
    category: "kitchen",
    kind: "towel",
    price: 2800,
    options: [{ name: "Color", values: ["Natural", "Indigo"] }],
    tags: ["linen", "set", "eco"],
    weight: 200,
    popularity: 5,
    description:
      "Pre-washed European linen that dries fast and leaves no lint.\n\n- Set of 2, 50 × 70 cm",
  },
  // Decor
  {
    slug: "soy-candle",
    title: "Soy Candle",
    category: "decor",
    kind: "candle",
    price: 3200,
    options: [{ name: "Scent", values: ["Cedar", "Fig", "Sea Salt"] }],
    tags: ["bestseller", "gift"],
    weight: 380,
    popularity: 9,
    description:
      "Hand-poured soy wax with a cotton wick and a 50-hour burn time.\n\n- 220 g\n- Reusable glass jar",
  },
  {
    slug: "terracotta-planter",
    title: "Terracotta Planter",
    category: "decor",
    kind: "pot",
    price: 2200,
    color: "Terracotta",
    options: [{ name: "Size", values: ["Small", "Medium", "Large"] }],
    surcharge: { Medium: 1000, Large: 2300 },
    tags: ["plants"],
    weight: 1200,
    popularity: 4,
    soldOut: ["Large"],
    description: "Unglazed terracotta with a drainage hole and saucer. Lets roots breathe.",
  },
  {
    slug: "wool-throw-blanket",
    title: "Wool Throw Blanket",
    category: "decor",
    kind: "blanket",
    price: 12900,
    compareAt: 15900,
    options: [{ name: "Color", values: ["Oat", "Rust", "Slate"] }],
    tags: ["sale", "wool", "gift"],
    weight: 1300,
    popularity: 5,
    description:
      "Woven from undyed lambswool, finished with a short fringe.\n\n- 130 × 180 cm\n- Dry clean or gentle hand wash",
  },
  {
    slug: "linen-cushion-cover",
    title: "Linen Cushion Cover",
    category: "decor",
    kind: "cushion",
    price: 4500,
    options: [{ name: "Color", values: ["Natural", "Clay"] }],
    tags: ["linen"],
    weight: 250,
    popularity: 3,
    description: "Stonewashed linen with a hidden zip. Insert not included.\n\n- 50 × 50 cm",
  },
  {
    slug: "woven-storage-basket",
    title: "Woven Storage Basket",
    category: "decor",
    kind: "basket",
    price: 4800,
    color: "Sand",
    options: [],
    tags: ["new", "eco"],
    weight: 700,
    popularity: 3,
    description: "Hand-woven seagrass basket for blankets, toys or laundry.",
  },
  // Tops
  {
    slug: "organic-cotton-tee",
    title: "Organic Cotton Tee",
    category: "tops",
    kind: "tee",
    price: 3200,
    options: [
      { name: "Size", values: sizes },
      { name: "Color", values: ["White", "Black", "Sage"] },
    ],
    tags: ["bestseller", "cotton", "eco"],
    weight: 180,
    popularity: 10,
    soldOut: ["XS / Black", "XL / Sage"],
    description:
      "Our everyday tee in heavyweight organic cotton. Boxy fit, ribbed collar.\n\n- 100% GOTS-certified organic cotton\n- Machine wash cold",
  },
  {
    slug: "heavyweight-hoodie",
    title: "Heavyweight Hoodie",
    category: "tops",
    kind: "tee",
    price: 7800,
    options: [
      { name: "Size", values: ["S", "M", "L", "XL"] },
      { name: "Color", values: ["Oat", "Charcoal"] },
    ],
    tags: ["cotton", "new"],
    weight: 650,
    popularity: 6,
    description: "Brushed-back fleece hoodie with a double-layer hood and kangaroo pocket.",
  },
  {
    slug: "merino-crew-sweater",
    title: "Merino Crew Sweater",
    category: "tops",
    kind: "tee",
    price: 11800,
    compareAt: 14800,
    options: [
      { name: "Size", values: ["S", "M", "L"] },
      { name: "Color", values: ["Navy", "Oat"] },
    ],
    tags: ["sale", "wool"],
    weight: 380,
    popularity: 4,
    description: "Fine-gauge extra-fine merino. Warm without bulk, soft enough to wear on skin.",
  },
  {
    slug: "linen-button-shirt",
    title: "Linen Button Shirt",
    category: "tops",
    kind: "tee",
    price: 8800,
    color: "Natural",
    options: [{ name: "Size", values: ["S", "M", "L"] }],
    tags: ["linen", "new"],
    weight: 260,
    popularity: 3,
    description: "Relaxed-fit shirt in breathable washed linen. Gets softer with every wash.",
  },
  // Accessories
  {
    slug: "canvas-tote-bag",
    title: "Canvas Tote Bag",
    category: "accessories",
    kind: "tote",
    price: 2800,
    options: [{ name: "Color", values: ["Natural", "Black"] }],
    tags: ["bestseller", "cotton", "gift"],
    weight: 300,
    popularity: 8,
    description: "Heavy 16 oz canvas with an inner pocket and long handles that fit over a coat.",
  },
  {
    slug: "wool-beanie",
    title: "Wool Beanie",
    category: "accessories",
    kind: "beanie",
    price: 3400,
    options: [{ name: "Color", values: ["Rust", "Charcoal", "Oat"] }],
    tags: ["wool", "gift"],
    weight: 90,
    popularity: 5,
    description: "Rib-knit merino beanie with a fold-over cuff.",
  },
  {
    slug: "everyday-cap",
    title: "Everyday Cap",
    category: "accessories",
    kind: "cap",
    price: 3000,
    options: [{ name: "Color", values: ["Navy", "Sand"] }],
    tags: ["cotton"],
    weight: 100,
    popularity: 4,
    description: "Six-panel washed cotton cap with an adjustable brass buckle.",
  },
  {
    slug: "crew-socks-3-pack",
    title: "Crew Socks (3-pack)",
    category: "accessories",
    kind: "socks",
    price: 2400,
    color: "Oat",
    options: [{ name: "Size", values: ["S/M", "L/XL"] }],
    tags: ["cotton", "gift"],
    weight: 150,
    popularity: 7,
    description: "Cushioned organic cotton socks with a seamless toe.",
  },
  {
    slug: "leather-card-wallet",
    title: "Leather Card Wallet",
    category: "accessories",
    kind: "wallet",
    price: 4500,
    options: [{ name: "Color", values: ["Tan", "Black"] }],
    tags: ["leather", "gift"],
    weight: 60,
    popularity: 4,
    description: "Vegetable-tanned leather, holds six cards and folded notes.",
  },
  // Stationery
  {
    slug: "dot-grid-notebook",
    title: "Dot Grid Notebook",
    category: "stationery",
    kind: "notebook",
    price: 1800,
    options: [{ name: "Color", values: ["Sage", "Clay", "Ink"] }],
    tags: ["bestseller", "gift"],
    weight: 320,
    popularity: 8,
    description: "A5 lay-flat notebook with 160 pages of 100 gsm paper that won't bleed.",
  },
  {
    slug: "weekly-planner",
    title: "Weekly Planner",
    category: "stationery",
    kind: "notebook",
    price: 2600,
    color: "Forest",
    options: [],
    tags: ["new"],
    weight: 400,
    popularity: 4,
    allowBackorder: true,
    description:
      "Undated weekly planner, so you can start any time. Available for pre-order while we restock.",
  },
  {
    slug: "brass-pen",
    title: "Brass Pen",
    category: "stationery",
    kind: "pen",
    price: 4800,
    color: "Brass",
    options: [],
    tags: ["gift"],
    weight: 40,
    popularity: 3,
    description: "Solid brass ballpoint that develops a warm patina. Takes standard refills.",
  },
  {
    slug: "desk-organizer",
    title: "Desk Organizer",
    category: "stationery",
    kind: "box",
    price: 3600,
    color: "Walnut",
    options: [],
    tags: ["wood"],
    weight: 800,
    popularity: 2,
    description: "Three compartments in solid wood for pens, cards and clips.",
  },
  {
    slug: "greeting-card-set",
    title: "Greeting Card Set",
    category: "stationery",
    kind: "card",
    price: 1600,
    color: "Clay",
    options: [],
    tags: ["gift", "set"],
    weight: 120,
    popularity: 3,
    description: "Eight letterpress cards with envelopes, blank inside.",
  },
  // Travel
  {
    slug: "insulated-water-bottle",
    title: "Insulated Water Bottle",
    category: "travel",
    kind: "bottle",
    price: 3200,
    options: [
      { name: "Size", values: ["500 ml", "750 ml"] },
      { name: "Color", values: ["Forest", "Sand", "Ink"] },
    ],
    surcharge: { "750 ml": 600 },
    tags: ["bestseller", "eco"],
    weight: 350,
    popularity: 8,
    description: "Double-walled steel keeps drinks cold for 24 hours or hot for 12.",
  },
  {
    slug: "weekender-duffel",
    title: "Weekender Duffel",
    category: "travel",
    kind: "duffel",
    price: 16500,
    compareAt: 19500,
    options: [{ name: "Color", values: ["Olive", "Black"] }],
    tags: ["sale", "gift"],
    weight: 1400,
    popularity: 3,
    description:
      "Waxed canvas duffel with leather handles and a separate shoe pocket.\n\n- 45 L\n- Fits most overhead bins",
  },
  {
    slug: "daypack-backpack",
    title: "Daypack Backpack",
    category: "travel",
    kind: "backpack",
    price: 9800,
    options: [{ name: "Color", values: ["Olive", "Charcoal"] }],
    tags: ["new"],
    weight: 900,
    popularity: 5,
    description:
      'Water-resistant recycled nylon, padded 15" laptop sleeve and side bottle pockets.',
  },
  {
    slug: "packing-cubes",
    title: "Packing Cubes",
    category: "travel",
    kind: "box",
    price: 3900,
    color: "Slate",
    options: [],
    tags: ["set"],
    weight: 300,
    popularity: 3,
    description: "Set of three compression cubes in recycled ripstop.",
  },
  {
    slug: "travel-toiletry-kit",
    title: "Travel Toiletry Kit",
    category: "travel",
    kind: "pouch",
    price: 3400,
    options: [{ name: "Color", values: ["Olive", "Black"] }],
    tags: ["gift"],
    weight: 200,
    popularity: 3,
    description: "Water-resistant pouch with a hanging hook and wide opening.",
  },
  // Not publicly visible, to demonstrate draft / scheduled / archived states.
  {
    slug: "holiday-candle",
    title: "Holiday Candle (Limited)",
    category: "decor",
    kind: "candle",
    price: 3800,
    color: "Fig",
    options: [],
    tags: ["gift", "new"],
    weight: 380,
    publishInDays: 14,
    description: "Our winter blend of fig, clove and cedar. Available for a limited time.",
  },
  {
    slug: "prototype-carafe",
    title: "Prototype Carafe",
    category: "kitchen",
    kind: "carafe",
    price: 6400,
    color: "Amber",
    options: [],
    tags: [],
    weight: 700,
    status: "DRAFT",
    description: "Work in progress.",
  },
  {
    slug: "original-tote",
    title: "Original Tote (Retired)",
    category: "accessories",
    kind: "tote",
    price: 2200,
    color: "Sand",
    options: [],
    tags: [],
    weight: 280,
    status: "ARCHIVED",
    description: "Replaced by the Canvas Tote Bag.",
  },
];

export type CollectionSeed = {
  slug: string;
  title: string;
  description: string;
  homePosition?: number;
} & (
  | { type: "MANUAL"; products: string[] }
  | { type: "AUTOMATIC"; rules: { match: "all" | "any"; conditions: unknown[] } }
);

export const COLLECTIONS: CollectionSeed[] = [
  {
    slug: "new-arrivals",
    title: "New Arrivals",
    description: "The latest additions to the shop.",
    homePosition: 1,
    type: "AUTOMATIC",
    rules: { match: "all", conditions: [{ field: "tag", op: "equals", value: "new" }] },
  },
  {
    slug: "gift-guide",
    title: "Gift Guide",
    description: "Thoughtful presents, chosen by our team.",
    homePosition: 2,
    type: "MANUAL",
    products: [
      "soy-candle",
      "stoneware-mug",
      "leather-card-wallet",
      "wool-beanie",
      "brass-pen",
      "dot-grid-notebook",
      "walnut-serving-board",
      "greeting-card-set",
    ],
  },
  {
    slug: "under-50",
    title: "Under $50",
    description: "Small treats and easy gifts.",
    homePosition: 3,
    type: "AUTOMATIC",
    rules: { match: "all", conditions: [{ field: "price", op: "lt", value: 5000 }] },
  },
  {
    slug: "sale",
    title: "Sale",
    description: "Limited-time prices on favourites.",
    type: "AUTOMATIC",
    rules: { match: "all", conditions: [{ field: "tag", op: "equals", value: "sale" }] },
  },
  {
    slug: "home-essentials",
    title: "Home Essentials",
    description: "Everything for the kitchen and living room.",
    type: "AUTOMATIC",
    rules: { match: "all", conditions: [{ field: "category", op: "equals", value: "home" }] },
  },
];
