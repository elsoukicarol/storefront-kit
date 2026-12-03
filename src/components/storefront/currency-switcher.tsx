"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

// Native select: no dropdown library on every storefront page, and phones get their own picker.
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { setCurrencyAction } from "@/server/actions/storefront";

import { requestCartRefresh } from "./cart/cart-provider";

type CurrencySwitcherProps = { current: string; options: string[] };

export function CurrencySwitcher({ current, options }: CurrencySwitcherProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  if (options.length < 2) return null;

  return (
    <NativeSelect
      size="sm"
      aria-label="Currency"
      className="w-[5.5rem]"
      value={current}
      disabled={pending}
      onChange={(e) => {
        const code = e.target.value;
        startTransition(async () => {
          const result = await setCurrencyAction(code);
          if (!result.ok) toast.error(result.message);
          router.refresh();
          requestCartRefresh();
        });
      }}
    >
      {options.map((code) => (
        <NativeSelectOption key={code} value={code}>
          {code}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}
