"use client";

import { ArrowDownIcon, ArrowUpIcon, CornerDownRightIcon, PlusIcon, XIcon } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { useErrorIds } from "@/components/admin/form-fields";
import { Panel } from "@/components/admin/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MAX_MENU_ITEMS, type MenuLocation } from "@/lib/content/admin";
import { saveMenuAction } from "@/server/actions/admin/content";

type Link = { key: string; label: string; href: string };
type Item = Link & { children: Link[] };

let seq = 0;
const key = () => `k${++seq}`;

function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}

/**
 * Two-level menu editor. Header: top links, each with an optional dropdown.
 * Footer: columns (a heading) with links under them. Reordering is by buttons,
 * so it works the same with a keyboard or a screen reader.
 */
export function MenuEditor({
  location,
  initial,
  suggestions,
}: {
  location: MenuLocation;
  initial: { label: string; href: string; children: { label: string; href: string }[] }[];
  suggestions: { href: string; label: string }[];
}) {
  const listId = useId();
  const errorId = useErrorIds();
  const [items, setItems] = useState<Item[]>(() =>
    initial.map((i) => ({
      ...i,
      key: key(),
      children: i.children.map((c) => ({ ...c, key: key() })),
    })),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [pending, startTransition] = useTransition();
  const footer = location === "FOOTER";
  const total = items.reduce((n, i) => n + 1 + i.children.length, 0);

  const update = (fn: (prev: Item[]) => Item[]) => {
    setItems(fn);
    setDirty(true);
  };
  const setItem = (i: number, patch: Partial<Item>) =>
    update((prev) => prev.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  const setChild = (i: number, c: number, patch: Partial<Link>) =>
    update((prev) =>
      prev.map((it, j) =>
        j === i
          ? { ...it, children: it.children.map((ch, k) => (k === c ? { ...ch, ...patch } : ch)) }
          : it,
      ),
    );

  function save() {
    startTransition(async () => {
      const r = await saveMenuAction({
        location,
        items: items.map((i) => ({
          label: i.label,
          href: i.href,
          children: i.children.map((c) => ({ label: c.label, href: c.href })),
        })),
      });
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        toast.error(r.error);
        return;
      }
      setErrors({});
      setDirty(false);
      toast.success("Menu saved.");
    });
  }

  const err = (path: string) => errors[path];

  return (
    <form
      className="grid grid-cols-1 gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <datalist id={listId}>
        {suggestions.map((s) => (
          <option key={s.href} value={s.href}>
            {s.label}
          </option>
        ))}
      </datalist>

      <Panel
        title={footer ? "Footer columns" : "Header links"}
        description={
          footer
            ? "Each column has a heading and the links under it."
            : "Links across the top. Add links under one to make a dropdown."
        }
      >
        {items.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">This menu is empty.</p>
        ) : (
          <ol className="divide-y">
            {items.map((item, i) => {
              const name = item.label || `Item ${i + 1}`;
              return (
                <li key={item.key} className="grid gap-2 p-4">
                  <fieldset className="grid gap-2">
                    <legend className="sr-only">{name}</legend>
                    <div className="flex flex-wrap items-start gap-2">
                      <div className="grid min-w-40 flex-1 gap-1">
                        <Input
                          aria-label={footer ? `Column ${i + 1} heading` : `Link ${i + 1} label`}
                          value={item.label}
                          maxLength={40}
                          placeholder={footer ? "Heading" : "Label"}
                          onChange={(e) => setItem(i, { label: e.target.value })}
                          aria-invalid={!!err(`items.${i}.label`)}
                          aria-describedby={
                            err(`items.${i}.label`) ? errorId(`items.${i}.label`) : undefined
                          }
                        />
                        {err(`items.${i}.label`) && (
                          <p id={errorId(`items.${i}.label`)} className="text-sm text-destructive">
                            {err(`items.${i}.label`)}
                          </p>
                        )}
                      </div>
                      {!(footer && item.children.length > 0) && (
                        <div className="grid min-w-48 flex-[2] gap-1">
                          <Input
                            aria-label={`${name} link`}
                            list={listId}
                            value={item.href}
                            placeholder="/collections/sale"
                            onChange={(e) => setItem(i, { href: e.target.value })}
                            aria-invalid={!!err(`items.${i}.href`)}
                            aria-describedby={
                              err(`items.${i}.href`) ? errorId(`items.${i}.href`) : undefined
                            }
                          />
                          {err(`items.${i}.href`) && (
                            <p id={errorId(`items.${i}.href`)} className="text-sm text-destructive">
                              {err(`items.${i}.href`)}
                            </p>
                          )}
                        </div>
                      )}
                      <div className="flex gap-1">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={`Move ${name} up`}
                          disabled={i === 0}
                          onClick={() => update((prev) => move(prev, i, i - 1))}
                        >
                          <ArrowUpIcon />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={`Move ${name} down`}
                          disabled={i === items.length - 1}
                          onClick={() => update((prev) => move(prev, i, i + 1))}
                        >
                          <ArrowDownIcon />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={`Remove ${name}`}
                          onClick={() => update((prev) => prev.filter((_, j) => j !== i))}
                        >
                          <XIcon />
                        </Button>
                      </div>
                    </div>

                    {item.children.length > 0 && (
                      <ol aria-label={`Links under ${name}`} className="grid gap-2 pl-6">
                        {item.children.map((child, c) => {
                          const childName = child.label || `link ${c + 1}`;
                          const path = `items.${i}.children.${c}`;
                          return (
                            <li key={child.key} className="flex flex-wrap items-start gap-2">
                              <CornerDownRightIcon
                                className="mt-2.5 size-4 text-muted-foreground"
                                aria-hidden
                              />
                              <div className="grid min-w-36 flex-1 gap-1">
                                <Input
                                  aria-label={`${name}: link ${c + 1} label`}
                                  value={child.label}
                                  maxLength={40}
                                  placeholder="Label"
                                  onChange={(e) => setChild(i, c, { label: e.target.value })}
                                  aria-invalid={!!err(`${path}.label`)}
                                  aria-describedby={
                                    err(`${path}.label`) ? errorId(`${path}.label`) : undefined
                                  }
                                />
                                {err(`${path}.label`) && (
                                  <p
                                    id={errorId(`${path}.label`)}
                                    className="text-sm text-destructive"
                                  >
                                    {err(`${path}.label`)}
                                  </p>
                                )}
                              </div>
                              <div className="grid min-w-48 flex-[2] gap-1">
                                <Input
                                  aria-label={`${name}: ${childName} link`}
                                  list={listId}
                                  value={child.href}
                                  placeholder="/pages/about"
                                  onChange={(e) => setChild(i, c, { href: e.target.value })}
                                  aria-invalid={!!err(`${path}.href`)}
                                  aria-describedby={
                                    err(`${path}.href`) ? errorId(`${path}.href`) : undefined
                                  }
                                />
                                {err(`${path}.href`) && (
                                  <p
                                    id={errorId(`${path}.href`)}
                                    className="text-sm text-destructive"
                                  >
                                    {err(`${path}.href`)}
                                  </p>
                                )}
                              </div>
                              <div className="flex gap-1">
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  aria-label={`Move ${childName} up`}
                                  disabled={c === 0}
                                  onClick={() =>
                                    setItem(i, { children: move(item.children, c, c - 1) })
                                  }
                                >
                                  <ArrowUpIcon />
                                </Button>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  aria-label={`Move ${childName} down`}
                                  disabled={c === item.children.length - 1}
                                  onClick={() =>
                                    setItem(i, { children: move(item.children, c, c + 1) })
                                  }
                                >
                                  <ArrowDownIcon />
                                </Button>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  aria-label={`Remove ${childName}`}
                                  onClick={() =>
                                    setItem(i, {
                                      children: item.children.filter((_, k) => k !== c),
                                    })
                                  }
                                >
                                  <XIcon />
                                </Button>
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    )}
                    <div className="pl-6">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={total >= MAX_MENU_ITEMS}
                        onClick={() =>
                          setItem(i, {
                            children: [...item.children, { key: key(), label: "", href: "" }],
                          })
                        }
                      >
                        <PlusIcon /> {footer ? "Add link to column" : "Add dropdown link"}
                      </Button>
                    </div>
                  </fieldset>
                </li>
              );
            })}
          </ol>
        )}
        <div className="border-t p-4">
          <Button
            type="button"
            variant="outline"
            disabled={total >= MAX_MENU_ITEMS}
            onClick={() =>
              update((prev) => [...prev, { key: key(), label: "", href: "", children: [] }])
            }
          >
            <PlusIcon /> {footer ? "Add column" : "Add link"}
          </Button>
        </div>
      </Panel>
      {errors.items && <p className="text-sm text-destructive">{errors.items}</p>}

      <div className="sticky bottom-0 -mx-1 flex items-center justify-end gap-3 border-t bg-background/95 px-1 py-3 backdrop-blur">
        {dirty && <p className="mr-auto text-sm text-muted-foreground">Unsaved changes</p>}
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save menu"}
        </Button>
      </div>
    </form>
  );
}
