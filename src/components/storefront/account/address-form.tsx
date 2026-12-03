"use client";

import { useActionState, useEffect, useId, useState } from "react";
import { toast } from "sonner";

import {
  CheckboxField,
  FormMessage,
  SubmitButton,
  TextField,
} from "@/components/forms/form-fields";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { REGIONS, type CountryCode } from "@/lib/account/countries";
import { saveAddressAction } from "@/server/actions/account";
import type { FormState } from "@/server/actions/auth";

export type AddressFormValues = {
  id?: string;
  firstName: string;
  lastName: string;
  company: string | null;
  line1: string;
  line2: string | null;
  city: string;
  region: string | null;
  postalCode: string;
  country: string;
  phone: string | null;
  isDefaultShipping: boolean;
  isDefaultBilling: boolean;
};

export function AddressForm({
  address,
  countries,
  defaultCountry,
  onDone,
}: {
  address?: AddressFormValues;
  countries: { code: string; name: string }[];
  defaultCountry: string;
  onDone: () => void;
}) {
  const [state, action] = useActionState(saveAddressAction, {} as FormState);
  const v = state.values;
  const [country, setCountry] = useState(v?.country || address?.country || defaultCountry);
  const regions = REGIONS[country as CountryCode];
  const countryId = useId();
  const regionId = useId();

  useEffect(() => {
    if (state.ok) {
      toast.success(state.message);
      onDone();
    }
  }, [state, onDone]);

  const value = (key: keyof AddressFormValues) =>
    v?.[key] ?? (address?.[key] as string | null | undefined) ?? "";

  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2" noValidate>
      {address?.id && <input type="hidden" name="id" value={address.id} />}
      <div className="sm:col-span-2">
        <FormMessage ok={state.ok} message={state.ok ? undefined : state.message} />
      </div>
      <TextField
        label="First name"
        name="firstName"
        autoComplete="given-name"
        required
        defaultValue={value("firstName")}
        error={state.errors?.firstName}
      />
      <TextField
        label="Last name"
        name="lastName"
        autoComplete="family-name"
        required
        defaultValue={value("lastName")}
        error={state.errors?.lastName}
      />
      <TextField
        label="Company"
        name="company"
        autoComplete="organization"
        defaultValue={value("company")}
        error={state.errors?.company}
        className="sm:col-span-2"
      />
      <div className="grid gap-1.5 sm:col-span-2">
        <Label htmlFor={countryId}>Country</Label>
        <NativeSelect
          id={countryId}
          name="country"
          autoComplete="country"
          // Uncontrolled on purpose: React resets forms to their default values after
          // a submit, so the default must track the current choice.
          defaultValue={country}
          onChange={(e) => setCountry(e.target.value)}
          className="w-full"
          aria-invalid={state.errors?.country ? true : undefined}
          aria-describedby={state.errors?.country ? `${countryId}-error` : undefined}
        >
          {countries.map((c) => (
            <NativeSelectOption key={c.code} value={c.code}>
              {c.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {state.errors?.country && (
          <p id={`${countryId}-error`} className="text-sm text-destructive">
            {state.errors.country}
          </p>
        )}
      </div>
      <TextField
        label="Address"
        name="line1"
        autoComplete="address-line1"
        required
        defaultValue={value("line1")}
        error={state.errors?.line1}
        className="sm:col-span-2"
      />
      <TextField
        label="Apartment, suite, etc."
        name="line2"
        autoComplete="address-line2"
        defaultValue={value("line2")}
        error={state.errors?.line2}
        className="sm:col-span-2"
      />
      <TextField
        label="City"
        name="city"
        autoComplete="address-level2"
        required
        defaultValue={value("city")}
        error={state.errors?.city}
      />
      {regions ? (
        <div className="grid gap-1.5">
          <Label htmlFor={regionId}>{country === "CA" ? "Province" : "State"}</Label>
          <NativeSelect
            id={regionId}
            key={country}
            name="region"
            autoComplete="address-level1"
            defaultValue={value("region")}
            className="w-full"
            aria-invalid={state.errors?.region ? true : undefined}
            aria-describedby={state.errors?.region ? `${regionId}-error` : undefined}
          >
            <NativeSelectOption value="">Select…</NativeSelectOption>
            {regions.map(([code, name]) => (
              <NativeSelectOption key={code} value={code}>
                {name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {state.errors?.region && (
            <p id={`${regionId}-error`} className="text-sm text-destructive">
              {state.errors.region}
            </p>
          )}
        </div>
      ) : (
        <TextField
          key={country}
          label="State / province / region"
          name="region"
          autoComplete="address-level1"
          defaultValue={value("region")}
          error={state.errors?.region}
        />
      )}
      <TextField
        label="Postal code"
        name="postalCode"
        autoComplete="postal-code"
        required
        defaultValue={value("postalCode")}
        error={state.errors?.postalCode}
      />
      <TextField
        label="Phone"
        name="phone"
        type="tel"
        autoComplete="tel"
        defaultValue={value("phone")}
        error={state.errors?.phone}
        hint="For delivery questions only."
      />
      <div className="grid gap-3 sm:col-span-2">
        <CheckboxField
          name="isDefaultShipping"
          label="Use as my default shipping address"
          defaultChecked={address?.isDefaultShipping}
        />
        <CheckboxField
          name="isDefaultBilling"
          label="Use as my default billing address"
          defaultChecked={address?.isDefaultBilling}
        />
      </div>
      <div className="flex gap-3 sm:col-span-2">
        <SubmitButton pendingText="Saving…">
          {address?.id ? "Save address" : "Add address"}
        </SubmitButton>
        <Button type="button" variant="ghost" size="lg" className="h-10" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
