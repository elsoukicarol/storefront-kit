"use client";

import { PlusIcon } from "lucide-react";
import { useCallback, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { deleteAddressAction, setDefaultAddressAction } from "@/server/actions/account";

import { AddressForm, type AddressFormValues } from "./address-form";

type Address = AddressFormValues & { id: string };

export function AddressBook({
  addresses,
  countries,
  defaultCountry,
  startWithNew,
  blocks,
}: {
  addresses: Address[];
  countries: { code: string; name: string }[];
  defaultCountry: string;
  startWithNew: boolean;
  /** Server-rendered address blocks, keyed by address id. */
  blocks: Record<string, React.ReactNode>;
}) {
  const [editing, setEditing] = useState<string | "new" | null>(
    startWithNew || addresses.length === 0 ? "new" : null,
  );
  const [pending, startTransition] = useTransition();
  const done = useCallback(() => setEditing(null), []);

  const act = (fn: () => Promise<{ ok?: boolean; message?: string }>) =>
    startTransition(async () => {
      const result = await fn();
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
    });

  return (
    <div className="space-y-6">
      {editing === "new" ? (
        <section aria-labelledby="new-address" className="rounded-lg border p-5">
          <h2 id="new-address" className="mb-4 font-semibold">
            New address
          </h2>
          <AddressForm countries={countries} defaultCountry={defaultCountry} onDone={done} />
        </section>
      ) : (
        <Button variant="outline" onClick={() => setEditing("new")}>
          <PlusIcon /> Add address
        </Button>
      )}

      {addresses.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2">
          {addresses.map((address) =>
            editing === address.id ? (
              <li key={address.id} className="rounded-lg border p-5 sm:col-span-2">
                <h2 className="mb-4 font-semibold">Edit address</h2>
                <AddressForm
                  address={address}
                  countries={countries}
                  defaultCountry={defaultCountry}
                  onDone={done}
                />
              </li>
            ) : (
              <li
                key={address.id}
                className="flex flex-col gap-4 rounded-lg border p-5"
                data-testid="address-card"
              >
                <div className="flex flex-wrap gap-2 empty:hidden">
                  {address.isDefaultShipping && (
                    <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-secondary-foreground">
                      Default shipping
                    </span>
                  )}
                  {address.isDefaultBilling && (
                    <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                      Default billing
                    </span>
                  )}
                </div>
                {blocks[address.id]}
                <div className="mt-auto flex flex-wrap gap-x-4 gap-y-2 text-sm">
                  <Button
                    variant="link"
                    size="sm"
                    className="h-auto px-0"
                    onClick={() => setEditing(address.id)}
                  >
                    Edit
                  </Button>
                  {!address.isDefaultShipping && (
                    <Button
                      variant="link"
                      size="sm"
                      className="h-auto px-0"
                      disabled={pending}
                      onClick={() => act(() => setDefaultAddressAction(address.id, "shipping"))}
                    >
                      Make default shipping
                    </Button>
                  )}
                  {!address.isDefaultBilling && (
                    <Button
                      variant="link"
                      size="sm"
                      className="h-auto px-0"
                      disabled={pending}
                      onClick={() => act(() => setDefaultAddressAction(address.id, "billing"))}
                    >
                      Make default billing
                    </Button>
                  )}
                  <Button
                    variant="link"
                    size="sm"
                    className="h-auto px-0 text-destructive"
                    disabled={pending}
                    onClick={() => act(() => deleteAddressAction(address.id))}
                  >
                    Remove
                  </Button>
                </div>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}
