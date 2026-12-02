"use client";

import { CopyIcon, PencilIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  deleteDraftAction,
  markDraftPaidAction,
  resendPaymentLinkAction,
  sendPaymentLinkAction,
} from "@/server/actions/admin/orders";

import { Checkbox } from "./order-actions";

export function DraftActions({
  orderId,
  number,
  email,
  total,
}: {
  orderId: string;
  number: number;
  email: string;
  total: string;
}) {
  const router = useRouter();
  const [notify, setNotify] = useState(true);
  return (
    <>
      <Button asChild variant="outline">
        <Link href={`/admin/orders/${number}/edit`}>
          <PencilIcon /> Edit
        </Link>
      </Button>
      <ConfirmDialog
        trigger={
          <Button variant="outline" className="text-destructive">
            Delete draft
          </Button>
        }
        title="Delete this draft?"
        description="The draft is removed for good. Nothing was charged and no stock was held."
        confirmLabel="Delete draft"
        onConfirm={async () => {
          const result = await deleteDraftAction(orderId);
          if (result.ok) {
            toast.success("Draft deleted.");
            router.push("/admin/orders/drafts");
          } else toast.error(result.error);
        }}
      />
      <ConfirmDialog
        trigger={<Button variant="outline">Mark as paid</Button>}
        title="Record a payment?"
        description={
          <span className="grid gap-3">
            <span>
              Use this when the customer already paid {total} some other way (cash, card machine,
              transfer). The order is placed and its stock is taken.
            </span>
            <Checkbox checked={notify} onChange={setNotify}>
              Email the order confirmation to {email}
            </Checkbox>
          </span>
        }
        confirmLabel="Mark as paid"
        destructive={false}
        onConfirm={async () => {
          const result = await markDraftPaidAction(orderId, notify);
          if (result.ok) toast.success("Payment recorded. The order is placed.");
          else toast.error(result.error);
        }}
      />
      <ConfirmDialog
        trigger={<Button>Send payment link</Button>}
        title="Send a payment link?"
        description={`We'll email ${email} a link to pay ${total} online. The stock is held for 24 hours, until the link expires.`}
        confirmLabel="Send link"
        destructive={false}
        onConfirm={async () => {
          const result = await sendPaymentLinkAction(orderId);
          if (!result.ok) toast.error(result.error);
          else if (result.data.emailed) toast.success(`Payment link sent to ${email}.`);
          else
            toast.warning(
              "The link was created but the email couldn't be sent. Copy the link and share it yourself.",
            );
        }}
      />
    </>
  );
}

/** For an order waiting on its payment link. */
export function PaymentLinkActions({ orderId, payUrl }: { orderId: string; payUrl: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="outline"
        size="sm"
        onClick={async () => {
          await navigator.clipboard.writeText(payUrl);
          toast.success("Payment link copied.");
        }}
      >
        <CopyIcon /> Copy link
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await resendPaymentLinkAction(orderId);
            if (result.ok) toast.success("Payment link emailed again.");
            else toast.error(result.error);
          })
        }
      >
        Email it again
      </Button>
    </div>
  );
}
