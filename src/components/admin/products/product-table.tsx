"use client";

import { CopyIcon, ImageIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { StatusBadge, StockBadge } from "@/components/admin/page";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatMoney, minorUnits, toMinorUnits } from "@/lib/money/money";
import {
  bulkProductAction,
  deleteProductsAction,
  duplicateProductAction,
  type BulkProductAction,
} from "@/server/actions/admin/products";

export type ProductTableRow = {
  id: string;
  title: string;
  status: string;
  imageUrl: string | null;
  category: string | null;
  variantCount: number;
  totalStock: number;
  lowStock: boolean;
  priceMinCents: number;
  priceMaxCents: number;
  unitsSold: number;
  updated: string;
};

type Money = { currency: string; locale: string };
type DialogKind = "price" | "collection" | "stock" | "delete" | null;

export function ProductTable({
  rows,
  money,
  collections,
  can,
  header,
}: {
  rows: ProductTableRow[];
  money: Money;
  collections: { id: string; title: string }[];
  can: { write: boolean; delete: boolean; adjust: boolean };
  /** Sortable column headers rendered on the server: [title, price, sold, updated]. */
  header: {
    title: React.ReactNode;
    price: React.ReactNode;
    sold: React.ReactNode;
    updated: React.ReactNode;
  };
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [pending, startTransition] = useTransition();
  const ids = [...selected].filter((id) => rows.some((r) => r.id === id));
  const allSelected = rows.length > 0 && ids.length === rows.length;
  const bulkEnabled = can.write || can.delete || can.adjust;

  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const run = (action: BulkProductAction) =>
    new Promise<void>((resolve) =>
      startTransition(async () => {
        const result = await bulkProductAction(ids, action);
        if (result.ok) {
          toast.success(result.data.message);
          setSelected(new Set());
          setDialog(null);
        } else toast.error(result.error);
        resolve();
      }),
    );

  const range = (r: ProductTableRow) =>
    r.priceMinCents === r.priceMaxCents
      ? formatMoney(r.priceMinCents, money.currency, money.locale)
      : `${formatMoney(r.priceMinCents, money.currency, money.locale)} – ${formatMoney(r.priceMaxCents, money.currency, money.locale)}`;

  return (
    <>
      {ids.length > 0 && (
        <div
          className="flex flex-wrap items-center gap-2 border-b bg-muted/50 px-3 py-2 text-sm"
          role="toolbar"
          aria-label="Bulk actions"
        >
          <span className="mr-2 font-medium">{ids.length} selected</span>
          {can.write && (
            <>
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => run({ type: "status", status: "ACTIVE" })}
              >
                Publish
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => run({ type: "status", status: "DRAFT" })}
              >
                Unpublish
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => run({ type: "status", status: "ARCHIVED" })}
              >
                Archive
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => setDialog("price")}
              >
                Change price
              </Button>
              {collections.length > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onClick={() => setDialog("collection")}
                >
                  Add to collection
                </Button>
              )}
            </>
          )}
          {can.adjust && (
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => setDialog("stock")}
            >
              Set stock
            </Button>
          )}
          {can.delete && (
            <Button
              size="sm"
              variant="destructive"
              disabled={pending}
              onClick={() => setDialog("delete")}
            >
              Delete
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            Clear selection
          </Button>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr className="border-b">
              {bulkEnabled && (
                <th className="w-10 px-3 py-2">
                  <input
                    type="checkbox"
                    aria-label="Select all products on this page"
                    className="size-4 accent-primary"
                    checked={allSelected}
                    onChange={() =>
                      setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)))
                    }
                  />
                </th>
              )}
              <th className="px-3 py-2 font-medium">{header.title}</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Inventory</th>
              <th className="hidden px-3 py-2 font-medium md:table-cell">Category</th>
              <th className="px-3 py-2 font-medium">{header.price}</th>
              <th className="hidden px-3 py-2 text-right font-medium lg:table-cell">
                {header.sold}
              </th>
              <th className="hidden px-3 py-2 font-medium lg:table-cell">{header.updated}</th>
              {can.write && (
                <th className="w-10 px-3 py-2">
                  <span className="sr-only">Actions</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.id}
                className="border-b last:border-0 hover:bg-muted/40"
                data-testid="product-row"
              >
                {bulkEnabled && (
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      aria-label={`Select ${r.title}`}
                      className="size-4 accent-primary"
                      checked={selected.has(r.id)}
                      onChange={() => toggle(r.id)}
                    />
                  </td>
                )}
                <td className="px-3 py-2">
                  <Link
                    href={`/admin/products/${r.id}`}
                    className="flex items-center gap-3 font-medium hover:underline"
                  >
                    <span className="relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded border bg-muted">
                      {r.imageUrl ? (
                        <Image
                          src={r.imageUrl}
                          alt=""
                          fill
                          sizes="40px"
                          className="object-cover"
                          unoptimized={r.imageUrl.endsWith(".svg")}
                        />
                      ) : (
                        <ImageIcon className="size-4 text-muted-foreground" aria-hidden />
                      )}
                    </span>
                    <span className="line-clamp-2">{r.title}</span>
                  </Link>
                </td>
                <td className="px-3 py-2">
                  <StatusBadge label={r.status} />
                </td>
                <td className="px-3 py-2 whitespace-nowrap">
                  <StockBadge
                    stock={r.totalStock}
                    threshold={r.lowStock ? Number.MAX_SAFE_INTEGER : -1}
                  />
                  <span className="text-muted-foreground">
                    {" "}
                    · {r.variantCount} variant{r.variantCount === 1 ? "" : "s"}
                  </span>
                </td>
                <td className="hidden px-3 py-2 text-muted-foreground md:table-cell">
                  {r.category ?? "—"}
                </td>
                <td className="px-3 py-2 whitespace-nowrap tabular-nums">{range(r)}</td>
                <td className="hidden px-3 py-2 text-right tabular-nums lg:table-cell">
                  {r.unitsSold.toLocaleString()}
                </td>
                <td className="hidden px-3 py-2 whitespace-nowrap text-muted-foreground lg:table-cell">
                  {r.updated}
                </td>
                {can.write && (
                  <td className="px-3 py-2">
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Duplicate ${r.title}`}
                      title="Duplicate"
                      disabled={pending}
                      onClick={() =>
                        startTransition(async () => {
                          const result = await duplicateProductAction(r.id);
                          if (result.ok) {
                            toast.success("Copy created as a draft.");
                            router.push(`/admin/products/${result.data.id}`);
                          } else toast.error(result.error);
                        })
                      }
                    >
                      <CopyIcon />
                    </Button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <PriceDialog
        open={dialog === "price"}
        onClose={() => setDialog(null)}
        money={money}
        count={ids.length}
        pending={pending}
        onSubmit={(change) => run({ type: "price", change })}
      />
      <CollectionDialog
        open={dialog === "collection"}
        onClose={() => setDialog(null)}
        collections={collections}
        pending={pending}
        onSubmit={(collectionId) => run({ type: "collection", collectionId })}
      />
      <StockDialog
        open={dialog === "stock"}
        onClose={() => setDialog(null)}
        count={ids.length}
        pending={pending}
        onSubmit={(quantity) => run({ type: "stock", quantity })}
      />
      <ConfirmDialog
        open={dialog === "delete"}
        onOpenChange={(o) => setDialog(o ? "delete" : null)}
        title={`Delete ${ids.length} product${ids.length === 1 ? "" : "s"}?`}
        description="This can't be undone. Past orders keep their details, but the products disappear from the store, carts and wishlists. To hide a product but keep it, archive it instead."
        confirmLabel="Delete"
        onConfirm={async () => {
          const result = await deleteProductsAction(ids);
          if (result.ok) {
            toast.success(result.data.message);
            setSelected(new Set());
          } else toast.error(result.error);
        }}
      />
    </>
  );
}

function PriceDialog({
  open,
  onClose,
  money,
  count,
  pending,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  money: Money;
  count: number;
  pending: boolean;
  onSubmit: (change: { mode: "percent" | "amount" | "set"; value: number }) => void;
}) {
  const [mode, setMode] = useState<"percent" | "amount" | "set">("percent");
  const [value, setValue] = useState("");
  const step = 1 / 10 ** minorUnits(money.currency);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(value);
    if (value.trim() === "" || !Number.isFinite(n)) return;
    onSubmit({ mode, value: mode === "percent" ? n : toMinorUnits(n, money.currency) });
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Change prices</DialogTitle>
            <DialogDescription>
              Applies to every variant of the {count} selected product{count === 1 ? "" : "s"}.
              Compare-at prices that would no longer be higher are removed.
            </DialogDescription>
          </DialogHeader>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">Change</legend>
            {(
              [
                ["percent", "By a percentage (e.g. -10 for 10% off)"],
                ["amount", `By an amount in ${money.currency} (e.g. -5)`],
                ["set", `To an exact price in ${money.currency}`],
              ] as const
            ).map(([m, label]) => (
              <label key={m} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="mode"
                  value={m}
                  checked={mode === m}
                  onChange={() => setMode(m)}
                  className="accent-primary"
                />
                {label}
              </label>
            ))}
          </fieldset>
          <div className="grid gap-1.5">
            <Label htmlFor="bulk-price-value">
              {mode === "percent" ? "Percent" : `Amount (${money.currency})`}
            </Label>
            <Input
              id="bulk-price-value"
              type="number"
              step={mode === "percent" ? "0.1" : step}
              min={mode === "set" ? 0 : undefined}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              required
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Updating…" : "Update prices"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CollectionDialog({
  open,
  onClose,
  collections,
  pending,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  collections: { id: string; title: string }[];
  pending: boolean;
  onSubmit: (collectionId: string) => void;
}) {
  const [collectionId, setCollectionId] = useState(collections[0]?.id ?? "");
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (collectionId) onSubmit(collectionId);
          }}
          className="grid gap-4"
        >
          <DialogHeader>
            <DialogTitle>Add to collection</DialogTitle>
            <DialogDescription>
              Products are added at the end of the collection. Only manual collections are listed.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="bulk-collection">Collection</Label>
            <select
              id="bulk-collection"
              value={collectionId}
              onChange={(e) => setCollectionId(e.target.value)}
              className="h-10 rounded-md border border-input bg-background px-2 text-sm"
            >
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Adding…" : "Add"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function StockDialog({
  open,
  onClose,
  count,
  pending,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  count: number;
  pending: boolean;
  onSubmit: (quantity: number) => void;
}) {
  const [value, setValue] = useState("");
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(value);
            if (Number.isInteger(n) && n >= 0) onSubmit(n);
          }}
          className="grid gap-4"
        >
          <DialogHeader>
            <DialogTitle>Set stock</DialogTitle>
            <DialogDescription>
              Sets every variant of the {count} selected product{count === 1 ? "" : "s"} to this
              quantity. Each change is recorded in the inventory history as a count correction.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="bulk-stock">Quantity per variant</Label>
            <Input
              id="bulk-stock"
              type="number"
              min={0}
              step={1}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              required
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Set stock"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
