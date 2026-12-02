"use client";

import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { moveBannerAction } from "@/server/actions/admin/content";

export function BannerOrder({
  id,
  title,
  first,
  last,
}: {
  id: string;
  title: string;
  first: boolean;
  last: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const move = (direction: "up" | "down") =>
    startTransition(async () => {
      const r = await moveBannerAction(id, direction);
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
