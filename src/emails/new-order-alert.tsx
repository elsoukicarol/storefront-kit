import { EmailButton, EmailHeading, EmailLayout, EmailText } from "./layout";
import { AddressBlock, OrderItems, OrderTotals, type OrderEmailData } from "./order-summary";
import type { EmailBrand } from "./theme";

export function newOrderAlertSubject(order: OrderEmailData) {
  return `New order ${order.number}: ${order.total}`;
}

/** Sent to the store (Settings → alert email) for every new order. */
export function NewOrderAlert({
  brand,
  order,
  adminUrl,
}: {
  brand: EmailBrand;
  order: OrderEmailData;
  adminUrl: string;
}) {
  return (
    <EmailLayout
      brand={brand}
      preview={`${order.customerEmail} ordered ${order.items.length} item(s).`}
    >
      <EmailHeading brand={brand}>{`New order ${order.number}`}</EmailHeading>
      <EmailText brand={brand}>
        {order.customerEmail} placed an order for <strong>{order.total}</strong>, paid with{" "}
        {order.paymentMethod.toLowerCase()}.
      </EmailText>
      {order.customerNote ? (
        <EmailText brand={brand}>
          <strong>Customer note:</strong> {order.customerNote}
        </EmailText>
      ) : null}
      <OrderItems brand={brand} order={order} />
      <OrderTotals brand={brand} order={order} />
      <AddressBlock brand={brand} title="Ship to" lines={order.shippingAddress} />
      <EmailButton brand={brand} href={adminUrl}>
        Open the admin
      </EmailButton>
    </EmailLayout>
  );
}
