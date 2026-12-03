"use client";

import {
  CheckCircle2Icon,
  DownloadIcon,
  FileSpreadsheetIcon,
  TriangleAlertIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { toCsv } from "@/lib/csv/csv";
import { errorReportRows, PRODUCT_CSV_COLUMNS, type CsvRowError } from "@/lib/products/csv";

type Summary = {
  rowCount: number;
  productsCreated: number;
  productsUpdated: number;
  variantsCreated: number;
  variantsUpdated: number;
  errors: CsvRowError[];
  committed: boolean;
};

const TEMPLATE_ROWS = [
  [
    "linen-shirt",
    "Linen Shirt",
    "<p>Breathable linen.</p>",
    "draft",
    "",
    "linen, summer",
    "",
    "",
    "5",
    "false",
    "Size",
    "S",
    "",
    "",
    "",
    "",
    "LS-S",
    "",
    "48.00",
    "",
    "18.00",
    "250",
    "10",
    "",
  ],
  [
    "linen-shirt",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "M",
    "",
    "",
    "",
    "",
    "LS-M",
    "",
    "48.00",
    "",
    "18.00",
    "260",
    "12",
    "",
  ],
];

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([`﻿${text}`], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  URL.revokeObjectURL(url);
}

async function send(file: File, dryRun: boolean): Promise<Summary> {
  const body = new FormData();
  body.set("file", file);
  body.set("dryRun", String(dryRun));
  const response = await fetch("/api/admin/products/import", { method: "POST", body });
  const json = await response
    .json()
    .catch(() => ({ error: "The server returned an unexpected response." }));
  if (!response.ok) throw new Error(json.error ?? "Import failed.");
  return json as Summary;
}

export function ImportForm() {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [pending, startTransition] = useTransition();

  const check = (f: File) => {
    setFile(f);
    setSummary(null);
    startTransition(async () => {
      try {
        setSummary(await send(f, true));
      } catch (error) {
        toast.error((error as Error).message);
      }
    });
  };

  const commit = () => {
    if (!file) return;
    startTransition(async () => {
      try {
        const result = await send(file, false);
        setSummary(result);
        if (result.committed) toast.success("Products imported.");
      } catch (error) {
        toast.error((error as Error).message);
      }
    });
  };

  // A file picked before the page finished loading never fired onChange: check it now.
  useEffect(() => {
    const early = input.current?.files?.[0];
    if (early) {
      const timer = setTimeout(() => check(early), 0);
      return () => clearTimeout(timer);
    }
  }, []);

  const total = summary ? summary.productsCreated + summary.productsUpdated : 0;

  return (
    <div className="grid gap-6">
      <div className="flex flex-col items-center gap-3 rounded-lg border-2 border-dashed bg-background p-8 text-center">
        <FileSpreadsheetIcon className="size-8 text-muted-foreground" aria-hidden />
        <p className="text-sm text-muted-foreground">
          {file ? (
            <span className="font-medium text-foreground">{file.name}</span>
          ) : (
            "Choose a CSV file (up to 5,000 rows, 2 MB)."
          )}
        </p>
        <input
          ref={input}
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          id="csv-file"
          aria-label="CSV file"
          tabIndex={-1}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) check(f);
            e.target.value = "";
          }}
        />
        <div className="flex flex-wrap justify-center gap-2">
          <Button type="button" onClick={() => input.current?.click()} disabled={pending}>
            {file ? "Choose another file" : "Choose file"}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              download("product-template.csv", toCsv(PRODUCT_CSV_COLUMNS, TEMPLATE_ROWS))
            }
          >
            <DownloadIcon /> Template
          </Button>
        </div>
      </div>

      {pending && (
        <p className="text-sm text-muted-foreground" role="status">
          Checking the file…
        </p>
      )}

      {summary && summary.errors.length > 0 && (
        <Alert variant="destructive">
          <TriangleAlertIcon />
          <AlertTitle>
            {summary.errors.length} problem{summary.errors.length === 1 ? "" : "s"} found. Nothing
            was imported.
          </AlertTitle>
          <AlertDescription>
            <p>Fix these rows in your spreadsheet and choose the file again.</p>
            <div className="mt-3 max-h-80 w-full overflow-auto rounded border bg-background text-foreground">
              <table className="w-full text-left text-sm" data-testid="import-errors">
                <thead className="sticky top-0 bg-muted text-xs">
                  <tr>
                    <th className="px-3 py-1.5">Line</th>
                    <th className="px-3 py-1.5">Column</th>
                    <th className="px-3 py-1.5">Problem</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.errors.slice(0, 200).map((e, i) => (
                    <tr key={i} className="border-t">
                      <td className="px-3 py-1.5 tabular-nums">{e.line}</td>
                      <td className="px-3 py-1.5 font-mono text-xs">{e.column ?? "—"}</td>
                      <td className="px-3 py-1.5">{e.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() =>
                download(
                  "import-errors.csv",
                  toCsv(["line", "column", "problem"], errorReportRows(summary.errors)),
                )
              }
            >
              <DownloadIcon /> Download error report
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {summary && summary.errors.length === 0 && !summary.committed && (
        <div className="grid gap-4 rounded-lg border bg-background p-4">
          <p className="font-medium">Ready to import {summary.rowCount} rows:</p>
          <ul className="grid gap-1 text-sm text-muted-foreground sm:grid-cols-2">
            <li>{summary.productsCreated} new products</li>
            <li>{summary.productsUpdated} products updated</li>
            <li>{summary.variantsCreated} new variants</li>
            <li>{summary.variantsUpdated} variants updated</li>
          </ul>
          <div>
            <Button type="button" onClick={commit} disabled={pending}>
              {pending ? "Importing…" : `Import ${total} product${total === 1 ? "" : "s"}`}
            </Button>
          </div>
        </div>
      )}

      {summary?.committed && (
        <Alert>
          <CheckCircle2Icon />
          <AlertTitle>Import complete</AlertTitle>
          <AlertDescription>
            <p>
              {summary.productsCreated} products created and {summary.productsUpdated} updated.
              Stock changes are in the inventory history.
            </p>
            <Link
              href="/admin/products?sort=updated&dir=desc"
              className="underline underline-offset-4"
            >
              View products
            </Link>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
