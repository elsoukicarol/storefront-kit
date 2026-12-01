import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";

import { env } from "../env";
import { createPrismaClient } from "./client";

// Reuse one client across hot reloads in development.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const db: PrismaClient = globalForPrisma.prisma ?? createPrismaClient(env().DATABASE_URL);

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
