"use client";

import Form from "next/form";
import Link from "next/link";
import type { ChangeEvent, ReactNode } from "react";
import { Input } from "@/components/ui";

type Option = { value: string; label: string };

export type FilterFormProps = {
  values: {
    klant?: string;
    type?: string;
    versie?: string;
    land?: string;
    status?: string;
    q?: string;
    updateVan?: string;
    updateTot?: string;
    appUpdates?: string;
    app?: string;
    versieLager?: string;
    addon?: string;
    addonUpdate?: string;
    opslag?: string;
  };
  options: {
    customers: Option[];
    types: Option[];
    versions: Option[];
    countries: Option[];
    statuses: Option[];
    addOns: Option[];
  };
  hasFilters: boolean;
};

const APP_UPDATE_OPTIONS: Option[] = [
  { value: "ja", label: "Ja" },
  { value: "nee", label: "Nee" },
];

const ADD_ON_UPDATE_OPTIONS: Option[] = [
  { value: "ja", label: "Met update" },
  { value: "nee", label: "Zonder update" },
];

const STORAGE_OPTIONS: Option[] = [
  { value: "hoog", label: "70% of meer van quota" },
  { value: "kritiek", label: "85% of meer van quota" },
];

const selectClass =
  "block w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm focus:border-zinc-500 focus:outline-none focus:ring-1 focus:ring-zinc-500";

function FilterSelect({
  name,
  label,
  value,
  options,
  disabled,
}: {
  name: string;
  label: string;
  value?: string;
  options: Option[];
  disabled?: boolean;
}) {
  // A dropdown change applies the filter right away (GET with client-side navigation).
  const submit = (event: ChangeEvent<HTMLSelectElement>) =>
    event.currentTarget.form?.requestSubmit();
  return (
    <Labeled label={label} htmlFor={`filter-${name}`}>
      <select
        id={`filter-${name}`}
        name={name}
        defaultValue={value ?? ""}
        onChange={submit}
        disabled={disabled}
        className={`${selectClass} disabled:bg-zinc-50 disabled:text-zinc-400`}
      >
        <option value="">Alle</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </Labeled>
  );
}

function Labeled({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className="block text-xs font-medium text-zinc-600">
        {label}
      </label>
      {children}
    </div>
  );
}

export function FilterForm({ values, options, hasFilters }: FilterFormProps) {
  return (
    // `key` resets the uncontrolled fields when the URL changes (e.g. "Filters wissen").
    <Form
      key={JSON.stringify(values)}
      action="/omgevingen"
      className="grid gap-3 rounded-lg border border-zinc-200 bg-white p-4 sm:grid-cols-3 lg:grid-cols-6"
      role="search"
    >
      <FilterSelect name="klant" label="Klant" value={values.klant} options={options.customers} />
      <FilterSelect name="type" label="Type" value={values.type} options={options.types} />
      <FilterSelect name="versie" label="Versie" value={values.versie} options={options.versions} />
      <FilterSelect name="land" label="Land" value={values.land} options={options.countries} />
      <FilterSelect name="status" label="Status" value={values.status} options={options.statuses} />
      <Labeled label="Zoeken" htmlFor="filter-q">
        <div className="flex gap-2">
          <Input id="filter-q" name="q" defaultValue={values.q} placeholder="Naam" />
          <button
            type="submit"
            className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm hover:bg-zinc-100"
          >
            Zoek
          </button>
        </div>
      </Labeled>
      <Labeled label="Update gepland van" htmlFor="filter-updateVan">
        <Input id="filter-updateVan" name="updateVan" type="date" defaultValue={values.updateVan} />
      </Labeled>
      <Labeled label="Update gepland tot en met" htmlFor="filter-updateTot">
        <Input id="filter-updateTot" name="updateTot" type="date" defaultValue={values.updateTot} />
      </Labeled>
      <FilterSelect
        name="appUpdates"
        label="AppSource-updates"
        value={values.appUpdates}
        options={APP_UPDATE_OPTIONS}
      />
      <Labeled label="Geïnstalleerde app" htmlFor="filter-app">
        <Input
          id="filter-app"
          name="app"
          defaultValue={values.app}
          placeholder="Naam of uitgever"
        />
      </Labeled>
      <FilterSelect name="addon" label="Add-on" value={values.addon} options={options.addOns} />
      <FilterSelect
        name="addonUpdate"
        label="Add-on-update"
        value={values.addonUpdate}
        options={ADD_ON_UPDATE_OPTIONS}
        // Only meaningful for a chosen add-on; the form re-renders when the URL changes.
        disabled={!values.addon}
      />
      <Labeled label="Versie lager dan" htmlFor="filter-versieLager">
        <Input
          id="filter-versieLager"
          name="versieLager"
          defaultValue={values.versieLager}
          placeholder="bv. 28.5"
          inputMode="decimal"
        />
      </Labeled>
      <FilterSelect
        name="opslag"
        label="Opslag tenant"
        value={values.opslag}
        options={STORAGE_OPTIONS}
      />
      <div className="flex items-end">
        <button
          type="submit"
          className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm hover:bg-zinc-100"
        >
          Toepassen
        </button>
      </div>
      {hasFilters && (
        <div className="sm:col-span-3 lg:col-span-6">
          <Link href="/omgevingen" className="text-sm text-zinc-600 hover:underline">
            Filters wissen
          </Link>
        </div>
      )}
    </Form>
  );
}
