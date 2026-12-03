"use client";

import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/server/admin/action";

/** Up/down buttons that call a server action, for lists ordered on the server. */
export function MoveButtons({
  id,
  title,
  first,
  last,
  action,
}: {
  id: string;
  title: string;
  first: boolean;
  last: boolean;
  action: (id: string, direction: "up" | "down") => Promise<ActionResult>;
}) {
  const [pending, startTransition] = useTransition();
  const move = (direction: "up" | "down") =>
    startTransition(async () => {
      const r = await action(id, direction);
      if (!r.ok) toast.error(r.error);
    });
  return (
    <div className="flex gap-1">
      <Button
        type="button"
        size="icon"
        variant="ghost"
        disabled={pending || first}
        aria-label={`Move ${title} up`}
        onClick={() => move("up")}
      >
        <ArrowUpIcon />
      </Button>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        disabled={pending || last}
        aria-label={`Move ${title} down`}
        onClick={() => move("down")}
      >
        <ArrowDownIcon />
      </Button>
    </div>
  );
}
