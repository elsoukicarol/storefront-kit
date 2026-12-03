"use client";

import { useId } from "react";

import { TextField } from "@/components/forms/form-fields";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { REGIONS, type CountryCode } from "@/lib/account/countries";
import type { FieldErrors } from "@/lib/account/schemas";

export type AddressValues = {
  firstName: string;
  lastName: string;
  company: string;
  line1: string;
  line2: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
  phone: string;
};

export function emptyAddress(country: string): AddressValues {
  return {
    firstName: "",
    lastName: "",
    company: "",
    line1: "",
    line2: "",
    city: "",
    region: "",
    postalCode: "",
    country,
    phone: "",
  };
}

/**
 * Controlled address inputs. `prefix` names the address in error keys
 * ("shippingAddress.city") and in autocomplete sections, so browsers fill
 * shipping and billing separately.
 */
export function AddressFields({
  value,
  onChange,
  countries,
  errors,
  prefix,
}: {
  value: AddressValues;
  onChange: (next: AddressValues) => void;
  countries: { code: string; name: string }[];
  errors: FieldErrors;
  prefix: "shippingAddress" | "billingAddress";
}) {
  const countryId = useId();
  const regionId = useId();
  const section = prefix === "shippingAddress" ? "shipping" : "billing";
  const regions = REGIONS[value.country as CountryCode];
  const error = (key: keyof AddressValues) => errors[`${prefix}.${key}`];
  const set = (key: keyof AddressValues) => (e: { target: { value: string } }) =>
    onChange({ ...value, [key]: e.target.value });

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="grid gap-1.5 sm:col-span-2">
        <Label htmlFor={countryId}>Country</Label>
        <NativeSelect
          id={countryId}
          autoComplete={`section-${section} ${section} country`}
          value={value.country}
          onChange={(e) => onChange({ ...value, country: e.target.value, region: "" })}
          className="w-full"
          aria-invalid={error("country") ? true : undefined}
          aria-describedby={error("country") ? `${countryId}-error` : undefined}
        >
          {countries.map((c) => (
            <NativeSelectOption key={c.code} value={c.code}>
              {c.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {error("country") && (
          <p id={`${countryId}-error`} className="text-sm text-destructive">
            {error("country")}
          </p>
        )}
      </div>
      <TextField
        label="First name"
        name={`${prefix}.firstName`}
        autoComplete={`section-${section} ${section} given-name`}
        required
        value={value.firstName}
        onChange={set("firstName")}
        error={error("firstName")}
      />
      <TextField
        label="Last name"
        name={`${prefix}.lastName`}
        autoComplete={`section-${section} ${section} family-name`}
        required
        value={value.lastName}
        onChange={set("lastName")}
        error={error("lastName")}
      />
      <TextField
        label="Company"
        name={`${prefix}.company`}
        autoComplete={`section-${section} ${section} organization`}
        value={value.company}
        onChange={set("company")}
        error={error("company")}
        className="sm:col-span-2"
      />
      <TextField
        label="Address"
        name={`${prefix}.line1`}
        autoComplete={`section-${section} ${section} address-line1`}
        required
        value={value.line1}
        onChange={set("line1")}
        error={error("line1")}
        className="sm:col-span-2"
      />
      <TextField
        label="Apartment, suite, etc."
        name={`${prefix}.line2`}
        autoComplete={`section-${section} ${section} address-line2`}
        value={value.line2}
        onChange={set("line2")}
        error={error("line2")}
        className="sm:col-span-2"
      />
      <TextField
        label="City"
        name={`${prefix}.city`}
        autoComplete={`section-${section} ${section} address-level2`}
        required
        value={value.city}
        onChange={set("city")}
        error={error("city")}
      />
      {regions ? (
        <div className="grid gap-1.5">
          <Label htmlFor={regionId}>{value.country === "CA" ? "Province" : "State"}</Label>
          <NativeSelect
            id={regionId}
            autoComplete={`section-${section} ${section} address-level1`}
            value={value.region}
            onChange={set("region")}
            className="w-full"
            aria-invalid={error("region") ? true : undefined}
            aria-describedby={error("region") ? `${regionId}-error` : undefined}
          >
            <NativeSelectOption value="">Select…</NativeSelectOption>
            {regions.map(([code, name]) => (
              <NativeSelectOption key={code} value={code}>
                {name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {error("region") && (
            <p id={`${regionId}-error`} className="text-sm text-destructive">
              {error("region")}
            </p>
          )}
        </div>
      ) : (
        <TextField
          label="State / province / region"
          name={`${prefix}.region`}
          autoComplete={`section-${section} ${section} address-level1`}
          value={value.region}
          onChange={set("region")}
          error={error("region")}
        />
      )}
      <TextField
        label="Postal code"
        name={`${prefix}.postalCode`}
        autoComplete={`section-${section} ${section} postal-code`}
        required
        value={value.postalCode}
        onChange={set("postalCode")}
        error={error("postalCode")}
      />
      <TextField
        label="Phone"
        name={`${prefix}.phone`}
        type="tel"
        autoComplete={`section-${section} ${section} tel`}
        value={value.phone}
        onChange={set("phone")}
        error={error("phone")}
        hint="For delivery questions only."
      />
    </div>
  );
}
