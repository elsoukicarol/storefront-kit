import type { PrismaClient, Role } from "../../src/generated/prisma/client";
import { hashPassword } from "../../src/server/auth/password";
import type { Random } from "./random";

export const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? "demo-password-123";

/** One login per role. All use example.com, which can never receive real email. */
export const DEMO_ACCOUNTS: { email: string; name: string; role: Role }[] = [
  { email: "owner@example.com", name: "Olivia Owner", role: "OWNER" },
  { email: "admin@example.com", name: "Adam Admin", role: "ADMIN" },
  { email: "staff@example.com", name: "Sam Staff", role: "STAFF" },
  { email: "customer@example.com", name: "Casey Customer", role: "CUSTOMER" },
];

const FIRST = [
  "Ava",
  "Liam",
  "Mia",
  "Noah",
  "Zoe",
  "Ethan",
  "Leah",
  "Owen",
  "Nora",
  "Lucas",
  "Iris",
  "Mateo",
  "Ruby",
  "Theo",
  "Ella",
  "Jonas",
  "Sofia",
  "Hugo",
  "Maya",
  "Felix",
  "Chloe",
  "Omar",
  "Priya",
  "Kenji",
  "Amara",
  "Diego",
  "Freya",
  "Ravi",
  "Lina",
  "Tomas",
];
const LAST = [
  "Garcia",
  "Chen",
  "Müller",
  "Okafor",
  "Rossi",
  "Smith",
  "Dubois",
  "Kowalski",
  "Silva",
  "Nakamura",
  "Jensen",
  "Patel",
  "Murphy",
  "Novak",
  "Haddad",
  "Larsen",
  "Costa",
  "Fischer",
  "Walsh",
  "Moreau",
];

export type Place = { city: string; region: string | null; country: string; postalCode: string };

const PLACES: [Place, number][] = [
  [{ city: "Los Angeles", region: "US-CA", country: "US", postalCode: "90012" }, 8],
  [{ city: "San Francisco", region: "US-CA", country: "US", postalCode: "94103" }, 6],
  [{ city: "New York", region: "US-NY", country: "US", postalCode: "10001" }, 8],
  [{ city: "Austin", region: "US-TX", country: "US", postalCode: "73301" }, 4],
  [{ city: "Seattle", region: "US-WA", country: "US", postalCode: "98101" }, 4],
  [{ city: "Portland", region: "US-OR", country: "US", postalCode: "97201" }, 5],
  [{ city: "Chicago", region: "US-IL", country: "US", postalCode: "60601" }, 4],
  [{ city: "Toronto", region: "CA-ON", country: "CA", postalCode: "M5H 2N2" }, 3],
  [{ city: "London", region: null, country: "GB", postalCode: "EC1A 1BB" }, 4],
  [{ city: "Berlin", region: null, country: "DE", postalCode: "10115" }, 3],
  [{ city: "Paris", region: null, country: "FR", postalCode: "75001" }, 2],
  [{ city: "Amsterdam", region: null, country: "NL", postalCode: "1012" }, 2],
];

export type SeededCustomer = {
  id: string | null;
  email: string;
  name: string;
  place: Place;
  phone: string;
};

export async function seedPeople(db: PrismaClient, rnd: Random) {
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const now = Date.now();
  const day = 86_400_000;

  const customers: SeededCustomer[] = [];
  const demoPlace: Place = PLACES[5]![0]; // Portland
  for (const account of DEMO_ACCOUNTS) {
    const isCustomer = account.role === "CUSTOMER";
    const [firstName, ...rest] = account.name.split(" ");
    const user = await db.user.create({
      data: {
        ...account,
        passwordHash,
        emailVerified: new Date(now - 120 * day),
        createdAt: new Date(now - 120 * day),
        phone: isCustomer ? "+1 555 0100 4242" : null,
        // The demo customer gets an address book so the account area has something to show.
        addresses: isCustomer
          ? {
              create: {
                firstName: firstName!,
                lastName: rest.join(" "),
                line1: "42 Demo Street",
                city: demoPlace.city,
                region: demoPlace.region,
                postalCode: demoPlace.postalCode,
                country: demoPlace.country,
                phone: "+1 555 0100 4242",
                isDefaultShipping: true,
                isDefaultBilling: true,
              },
            }
          : undefined,
      },
    });
    // ...and is first in the "loyal repeat buyers" pool, so they have an order history.
    if (isCustomer) {
      customers.push({
        id: user.id,
        email: account.email,
        name: account.name,
        place: demoPlace,
        phone: "+1 555 0100 4242",
      });
    }
  }

  const used = new Set<string>();
  while (customers.length < 81) {
    const first = rnd.pick(FIRST);
    const last = rnd.pick(LAST);
    const email =
      `${first}.${last}`
        .toLowerCase()
        .normalize("NFD")
        .replace(/[^\w.]/g, "") + `${rnd.int(1, 99)}@example.com`;
    if (used.has(email)) continue;
    used.add(email);
    const place = rnd.weighted(PLACES);
    const phone = `+1 555 01${rnd.int(10, 99)} ${rnd.int(1000, 9999)}`;
    const consent = rnd.chance(0.6);
    const createdAt = new Date(now - rnd.int(1, 110) * day);
    const user = await db.user.create({
      data: {
        email,
        name: `${first} ${last}`,
        passwordHash: rnd.chance(0.85) ? passwordHash : null,
        emailVerified: createdAt,
        marketingConsent: consent,
        marketingConsentAt: consent ? createdAt : null,
        createdAt,
        tags: rnd.chance(0.1) ? ["wholesale"] : rnd.chance(0.1) ? ["vip"] : [],
        addresses: {
          create: {
            firstName: first,
            lastName: last,
            line1: `${rnd.int(1, 999)} ${rnd.pick(["Oak", "Maple", "Harbor", "Mill", "Park", "River"])} ${rnd.pick(["Street", "Avenue", "Road", "Lane"])}`,
            city: place.city,
            region: place.region,
            postalCode: place.postalCode,
            country: place.country,
            phone,
            isDefaultShipping: true,
            isDefaultBilling: true,
          },
        },
      },
    });
    customers.push({ id: user.id, email, name: `${first} ${last}`, place, phone });
    if (consent && rnd.chance(0.7)) {
      await db.newsletterSubscriber.create({
        data: { email, userId: user.id, subscribedAt: createdAt },
      });
    }
  }

  // Newsletter-only subscribers (never bought anything).
  for (let i = 0; i < 25; i++) {
    await db.newsletterSubscriber.create({
      data: {
        email: `reader${i + 1}@example.com`,
        source: rnd.pick(["footer", "home"]),
        subscribedAt: new Date(now - rnd.int(1, 90) * day),
        unsubscribedAt: rnd.chance(0.1) ? new Date(now - rnd.int(0, 10) * day) : null,
      },
    });
  }

  const guestPlace = () => rnd.weighted(PLACES);
  return { customers, guestPlace };
}
