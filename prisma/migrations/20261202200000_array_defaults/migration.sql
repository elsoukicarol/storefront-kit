-- Lists default to empty instead of NULL (rows created without them had NULL).
UPDATE "User" SET "tags" = ARRAY[]::TEXT[] WHERE "tags" IS NULL;
UPDATE "Product" SET "tags" = ARRAY[]::TEXT[] WHERE "tags" IS NULL;
UPDATE "PaymentMethodSetting" SET "countries" = ARRAY[]::TEXT[] WHERE "countries" IS NULL;
UPDATE "ShippingZone" SET "areas" = ARRAY[]::TEXT[] WHERE "areas" IS NULL;

ALTER TABLE "User" ALTER COLUMN "tags" SET DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Product" ALTER COLUMN "tags" SET DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "PaymentMethodSetting" ALTER COLUMN "countries" SET DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "ShippingZone" ALTER COLUMN "areas" SET DEFAULT ARRAY[]::TEXT[];
