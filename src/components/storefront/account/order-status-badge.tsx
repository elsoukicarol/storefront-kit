import { cn } from "cn";

import {
  customerOrderStatus,
  type OrderStatusValue,
  type PaymentStatusValue,
  type StatusTone,
} from "@/lib/orders/customer-status";

const TONE: Record<StatusTone, string> = {
  neutral: "bg-muted text-muted-foreground",
  progress: "bg-secondary text-secondary-foreground",
  success: "bg-primary text-primary-foreground",
  warning: "bg-accent text-accent-foreground",
  danger: "bg-destructive/10 text-destructive",
};

export function OrderStatusBadge({
  status,
  paymentStatus,
  className,
}: {
  status: OrderStatusValue;
  paymentStatus: PaymentStatusValue;
  className?: string;
}) {
  const { label, tone } = customerOrderStatus({ status, paymentStatus });
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium",
        TONE[tone],
        className,
      )}
    >
      {label}
    </span>
  );
}
