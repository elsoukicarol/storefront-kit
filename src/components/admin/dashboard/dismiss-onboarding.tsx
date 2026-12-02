"use client";

import { XIcon } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { dismissOnboardingAction } from "@/server/actions/admin/content";

export function DismissOnboarding() {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const r = await dismissOnboardingAction();
          if (r.ok) toast.success("Checklist hidden.");
          else toast.error(r.error);
        })
      }
    >
      <XIcon /> Hide
    </Button>
  );
}
