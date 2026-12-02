-- AlterTable
ALTER TABLE "Cart" ADD COLUMN     "recoveryToken" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Cart_recoveryToken_key" ON "Cart"("recoveryToken");

