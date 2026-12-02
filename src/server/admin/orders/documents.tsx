import "server-only";

import { Document, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";

import type { BrandConfig } from "@/lib/brand/schema";
import { formatMoney } from "@/lib/money/money";
import { addressLines, formatOrderNumber, PAYMENT_METHOD_LABEL } from "@/lib/orders/format";
import { PAYMENT_STATUS_LABEL } from "@/lib/orders/workflow";

import type { AdminOrder } from "./queries";

/**
 * Printable invoice and packing slip (A4/Letter-neutral margins). Built with
 * the PDF standard fonts, which cover Latin scripts and common currency
 * symbols (€, £, ¥); other scripts need a font registered with Font.register.
 */

const s = StyleSheet.create({
  page: { padding: 40, fontSize: 10, fontFamily: "Helvetica", color: "#111111", lineHeight: 1.4 },
  header: { flexDirection: "row", justifyContent: "space-between", marginBottom: 24 },
  store: { fontSize: 16, fontFamily: "Helvetica-Bold" },
  muted: { color: "#666666" },
  title: { fontSize: 20, fontFamily: "Helvetica-Bold", textAlign: "right" },
  right: { textAlign: "right" },
  columns: { flexDirection: "row", gap: 24, marginBottom: 20 },
  column: { flex: 1 },
  label: {
    fontSize: 8,
    fontFamily: "Helvetica-Bold",
    color: "#666666",
    textTransform: "uppercase",
    marginBottom: 4,
  },
  table: { borderTopWidth: 1, borderColor: "#dddddd", marginBottom: 12 },
  row: { flexDirection: "row", borderBottomWidth: 1, borderColor: "#eeeeee", paddingVertical: 6 },
  head: { fontFamily: "Helvetica-Bold", fontSize: 8, color: "#666666", textTransform: "uppercase" },
  cItem: { flex: 1, paddingRight: 8 },
  cSku: { width: 90, paddingRight: 8 },
  cQty: { width: 40, textAlign: "right" },
  cMoney: { width: 70, textAlign: "right" },
  cCheck: { width: 40, alignItems: "flex-end" },
  box: { width: 10, height: 10, borderWidth: 1, borderColor: "#111111" },
  totals: { marginLeft: "auto", width: 220 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2 },
  grand: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderColor: "#111111",
    marginTop: 4,
    paddingTop: 4,
    fontFamily: "Helvetica-Bold",
  },
  note: { marginTop: 16, padding: 8, backgroundColor: "#f5f5f5" },
  footer: {
    position: "absolute",
    bottom: 24,
    left: 40,
    right: 40,
    fontSize: 8,
    color: "#666666",
    textAlign: "center",
  },
});

type DocContext = { order: AdminOrder; brand: BrandConfig; prefix: string };

function StoreHeader({
  brand,
  title,
  lines,
}: {
  brand: BrandConfig;
  title: string;
  lines: string[];
}) {
  return (
    <View style={s.header}>
      <View>
        <Text style={s.store}>{brand.name}</Text>
        {brand.contact.address?.split("\n").map((line, i) => (
          <Text key={i} style={s.muted}>
            {line}
          </Text>
        ))}
        <Text style={s.muted}>{brand.contact.email}</Text>
        {brand.contact.phone ? <Text style={s.muted}>{brand.contact.phone}</Text> : null}
      </View>
      <View>
        <Text style={s.title}>{title}</Text>
        {lines.map((line) => (
          <Text key={line} style={s.right}>
            {line}
          </Text>
        ))}
      </View>
    </View>
  );
}

function Address({ label, lines }: { label: string; lines: string[] }) {
  return (
    <View style={s.column}>
      <Text style={s.label}>{label}</Text>
      {lines.length ? (
        lines.map((l, i) => <Text key={i}>{l}</Text>)
      ) : (
        <Text style={s.muted}>None</Text>
      )}
    </View>
  );
}

function dateOf(order: AdminOrder, locale: string) {
  return new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(
    order.placedAt ?? order.createdAt,
  );
}

function Invoice({ order, brand, prefix }: DocContext) {
  const locale = brand.currency.locale;
  const money = (cents: number) => formatMoney(cents, order.currency, locale);
  const number = formatOrderNumber(order.number, prefix);
  const shipTo = order.shippingAddress ? addressLines(order.shippingAddress, locale) : [];
  const billTo = order.billingAddress ? addressLines(order.billingAddress, locale) : shipTo;
  return (
    <Document title={`Invoice ${number}`} author={brand.name}>
      <Page size="A4" style={s.page}>
        <StoreHeader
          brand={brand}
          title="Invoice"
          lines={[`Invoice ${number}`, dateOf(order, locale)]}
        />
        <View style={s.columns}>
          <Address label="Bill to" lines={[...billTo, order.email]} />
          <Address label="Ship to" lines={shipTo} />
          <View style={s.column}>
            <Text style={s.label}>Payment</Text>
            <Text>{PAYMENT_METHOD_LABEL[order.paymentMethod]}</Text>
            <Text style={s.muted}>{PAYMENT_STATUS_LABEL[order.paymentStatus]}</Text>
          </View>
        </View>

        <View style={s.table}>
          <View style={[s.row, s.head]}>
            <Text style={s.cItem}>Item</Text>
            <Text style={s.cSku}>SKU</Text>
            <Text style={s.cQty}>Qty</Text>
            <Text style={s.cMoney}>Price</Text>
            <Text style={s.cMoney}>Total</Text>
          </View>
          {order.items.map((item) => (
            <View key={item.id} style={s.row} wrap={false}>
              <View style={s.cItem}>
                <Text>{item.productTitle}</Text>
                {item.variantTitle ? <Text style={s.muted}>{item.variantTitle}</Text> : null}
              </View>
              <Text style={s.cSku}>{item.sku ?? ""}</Text>
              <Text style={s.cQty}>{item.quantity}</Text>
              <Text style={s.cMoney}>{money(item.unitPriceCents)}</Text>
              <Text style={s.cMoney}>{money(item.unitPriceCents * item.quantity)}</Text>
            </View>
          ))}
        </View>

        <View style={s.totals} wrap={false}>
          <View style={s.totalRow}>
            <Text>Subtotal</Text>
            <Text>{money(order.subtotalCents)}</Text>
          </View>
          {order.discounts
            .filter((d) => d.type !== "FREE_SHIPPING")
            .map((d, i) => (
              <View key={i} style={s.totalRow}>
                <Text>{d.code ? `Discount (${d.code})` : d.title}</Text>
                <Text>-{money(d.amountCents)}</Text>
              </View>
            ))}
          <View style={s.totalRow}>
            <Text>Shipping{order.shippingMethodName ? ` (${order.shippingMethodName})` : ""}</Text>
            <Text>{money(order.shippingCents)}</Text>
          </View>
          {order.taxCents > 0 ? (
            <View style={s.totalRow}>
              <Text>{order.pricesIncludeTax ? "Includes tax" : "Tax"}</Text>
              <Text>{money(order.taxCents)}</Text>
            </View>
          ) : null}
          <View style={s.grand}>
            <Text>Total</Text>
            <Text>{money(order.totalCents)}</Text>
          </View>
          {order.refundedCents > 0 ? (
            <>
              <View style={s.totalRow}>
                <Text>Refunded</Text>
                <Text>-{money(order.refundedCents)}</Text>
              </View>
              <View style={[s.totalRow, { fontFamily: "Helvetica-Bold" }]}>
                <Text>Net paid</Text>
                <Text>{money(order.totalCents - order.refundedCents)}</Text>
              </View>
            </>
          ) : null}
        </View>

        <Text style={s.footer} fixed>
          Thank you for shopping with {brand.name}. Questions? {brand.contact.email}
        </Text>
      </Page>
    </Document>
  );
}

function PackingSlip({ order, brand, prefix }: DocContext) {
  const locale = brand.currency.locale;
  const number = formatOrderNumber(order.number, prefix);
  const shipTo = order.shippingAddress ? addressLines(order.shippingAddress, locale) : [];
  return (
    <Document title={`Packing slip ${number}`} author={brand.name}>
      <Page size="A4" style={s.page}>
        <StoreHeader
          brand={brand}
          title="Packing slip"
          lines={[`Order ${number}`, dateOf(order, locale)]}
        />
        <View style={s.columns}>
          <Address label="Ship to" lines={shipTo} />
          <View style={s.column}>
            <Text style={s.label}>Shipping method</Text>
            <Text>{order.shippingMethodName ?? "None"}</Text>
          </View>
        </View>
        <View style={s.table}>
          <View style={[s.row, s.head]}>
            <Text style={s.cItem}>Item</Text>
            <Text style={s.cSku}>SKU</Text>
            <Text style={s.cQty}>Qty</Text>
            <Text style={[s.cCheck, { textAlign: "right" }]}>Packed</Text>
          </View>
          {order.items.map((item) => (
            <View key={item.id} style={s.row} wrap={false}>
              <View style={s.cItem}>
                <Text>{item.productTitle}</Text>
                {item.variantTitle ? <Text style={s.muted}>{item.variantTitle}</Text> : null}
              </View>
              <Text style={s.cSku}>{item.sku ?? ""}</Text>
              <Text style={s.cQty}>{item.quantity}</Text>
              <View style={s.cCheck}>
                <View style={s.box} />
              </View>
            </View>
          ))}
        </View>
        {order.customerNote ? (
          <View style={s.note}>
            <Text style={s.label}>Note from the customer</Text>
            <Text>{order.customerNote}</Text>
          </View>
        ) : null}
        <Text style={s.footer} fixed>
          {brand.name} · {brand.contact.email}
        </Text>
      </Page>
    </Document>
  );
}

export function renderOrderDocument(
  kind: "invoice" | "packing-slip",
  ctx: DocContext,
): Promise<Buffer> {
  return renderToBuffer(kind === "invoice" ? <Invoice {...ctx} /> : <PackingSlip {...ctx} />);
}
