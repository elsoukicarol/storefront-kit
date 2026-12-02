"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { setCurrencyAction } from "@/server/actions/storefront";

import { requestCartRefresh } from "./cart/cart-provider";

type CurrencySwitcherProps = { current: string; options: string[] };

export function CurrencySwitcher({ current, options }: CurrencySwitcherProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  if (options.length < 2) return null;

  return (
    <Select
      value={current}
      disabled={pending}
      onValueChange={(code) =>
        startTransition(async () => {
          const result = await setCurrencyAction(code);
          if (!result.ok) toast.error(result.message);
          router.refresh();
          requestCartRefresh();
        })
      }
    >
      <SelectTrigger size="sm" aria-label="Currency" className="w-[5.5rem]">
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {options.map((code) => (
          <SelectItem key={code} value={code}>
            {code}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
