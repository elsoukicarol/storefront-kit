"use client";

import { useState, useTransition } from "react";

import { FormMessage } from "@/components/forms/form-fields";
import { Button } from "@/components/ui/button";
import { testPaymentAction } from "@/server/actions/test-payment";

export function TestPaymentForm({ sessionId, total }: { sessionId: string; total: string }) {
  const [message, setMessage] = useState<string | undefined>();
  const [pending, startTransition] = useTransition();
  const run = (outcome: "pay" | "decline" | "cancel") =>
    startTransition(async () => {
      const result = await testPaymentAction(sessionId, outcome);
      setMessage(result?.message);
    });

  return (
    <div className="space-y-4">
      <FormMessage message={message} />
      <Button size="lg" className="h-11 w-full" disabled={pending} onClick={() => run("pay")}>
        {pending ? "Processing…" : `Pay ${total}`}
      </Button>
      <div className="grid gap-3 sm:grid-cols-2">
        <Button variant="outline" disabled={pending} onClick={() => run("decline")}>
          Simulate a declined card
        </Button>
        <Button variant="ghost" disabled={pending} onClick={() => run("cancel")}>
          Cancel and return to the store
        </Button>
      </div>
    </div>
  );
}
