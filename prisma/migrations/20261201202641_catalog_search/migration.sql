-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "searchVector" tsvector,
ADD COLUMN     "unitsSold" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "Product_unitsSold_idx" ON "Product"("unitsSold");

-- CreateIndex
CREATE INDEX "Product_searchVector_idx" ON "Product" USING GIN ("searchVector");

-- Keep "searchVector" in sync. The 'simple' configuration (no stemming, no stop
-- words) works for any store language; prefix matching handles partial words.
CREATE OR REPLACE FUNCTION product_search_vector_update() RETURNS trigger AS $$
BEGIN
  NEW."searchVector" :=
    setweight(to_tsvector('simple', coalesce(NEW."title", '')), 'A') ||
    setweight(to_tsvector('simple', array_to_string(NEW."tags", ' ')), 'B') ||
    setweight(to_tsvector('simple', regexp_replace(coalesce(NEW."descriptionHtml", ''), '<[^>]+>', ' ', 'g')), 'C');
  RETURN NEW;
END
$$ LANGUAGE plpgsql;

CREATE TRIGGER "Product_searchVector_trigger"
  BEFORE INSERT OR UPDATE OF "title", "tags", "descriptionHtml" ON "Product"
  FOR EACH ROW EXECUTE FUNCTION product_search_vector_update();

ALTER TABLE "Product" ADD CONSTRAINT "Product_unitsSold_nonnegative" CHECK ("unitsSold" >= 0);
