"use client";

import { Trash2Icon, XIcon } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { NoteForm } from "@/components/admin/orders/order-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  addCustomerNoteAction,
  deleteCustomerNoteAction,
  setCustomerActiveAction,
  setCustomerTagsAction,
} from "@/server/actions/admin/customers";

export function CustomerTags({
  customerId,
  tags: initial,
  suggestions,
  editable,
}: {
  customerId: string;
  tags: string[];
  suggestions: string[];
  editable: boolean;
}) {
  const id = useId();
  const [tags, setTags] = useState(initial);
  const [draft, setDraft] = useState("");
  const [pending, startTransition] = useTransition();

  const save = (next: string[]) =>
    startTransition(async () => {
      const previous = tags;
      setTags(next); // optimistic
      const result = await setCustomerTagsAction(customerId, next);
      if (result.ok) setTags(result.data.tags);
      else {
        setTags(previous);
        toast.error(result.error);
      }
    });

  return (
    <div className="grid gap-2">
      {tags.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5" aria-label="Tags">
          {tags.map((tag) => (
            <li
              key={tag}
              className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs"
            >
              {tag}
              {editable && (
                <button
                  type="button"
                  aria-label={`Remove tag ${tag}`}
                  className="rounded-full hover:text-destructive"
                  disabled={pending}
                  onClick={() => save(tags.filter((t) => t !== tag))}
                >
                  <XIcon className="size-3" />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No tags.</p>
      )}
      {editable && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const tag = draft.trim();
            if (!tag) return;
            setDraft("");
            save([...tags, tag]);
          }}
        >
          <Label htmlFor={id} className="sr-only">
            Add a tag
          </Label>
          <Input
            id={id}
            value={draft}
            maxLength={40}
            list={`${id}-suggestions`}
            placeholder="Add a tag, e.g. vip"
            onChange={(e) => setDraft(e.target.value)}
            className="h-8"
          />
          <datalist id={`${id}-suggestions`}>
            {suggestions
              .filter((s) => !tags.includes(s))
              .map((s) => (
                <option key={s} value={s} />
              ))}
          </datalist>
          <Button type="submit" size="sm" variant="outline" disabled={pending || !draft.trim()}>
            Add
          </Button>
        </form>
      )}
    </div>
  );
}

export function CustomerNotes({
  customerId,
  notes,
  canWrite,
  canDeleteAny,
}: {
  customerId: string;
  notes: { id: string; body: string; when: string; author: string; authorIsMe: boolean }[];
  canWrite: boolean;
  canDeleteAny: boolean;
}) {
  return (
    <div className="grid gap-3">
      {canWrite && <NoteForm submit={(body) => addCustomerNoteAction(customerId, body)} />}
      {notes.length === 0 ? (
        <p className="text-sm text-muted-foreground">No notes yet.</p>
      ) : (
        <ul className="grid gap-3 text-sm">
          {notes.map((note) => (
            <li key={note.id} className="grid gap-0.5">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span>
                  {note.author} · {note.when}
                </span>
                {canWrite && (note.authorIsMe || canDeleteAny) && (
                  <ConfirmDialog
                    trigger={
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-6"
                        aria-label="Delete note"
                      >
                        <Trash2Icon className="size-3.5" />
                      </Button>
                    }
                    title="Delete this note?"
                    description="It's removed for everyone."
                    confirmLabel="Delete"
                    onConfirm={async () => {
                      const result = await deleteCustomerNoteAction(note.id);
                      if (!result.ok) toast.error(result.error);
                    }}
                  />
                )}
              </div>
              <p className="whitespace-pre-line">{note.body}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function CustomerAccountToggle({
  customerId,
  email,
  active,
}: {
  customerId: string;
  email: string;
  active: boolean;
}) {
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline" className={active ? "text-destructive" : undefined}>
          {active ? "Disable account" : "Enable account"}
        </Button>
      }
      title={active ? "Disable this account?" : "Enable this account?"}
      description={
        active
          ? `${email} will be signed out everywhere and can't sign in until you enable the account again. Their orders aren't affected.`
          : `${email} will be able to sign in again.`
      }
      confirmLabel={active ? "Disable account" : "Enable account"}
      destructive={active}
      onConfirm={async () => {
        const result = await setCustomerActiveAction(customerId, !active);
        if (result.ok) toast.success(active ? "Account disabled." : "Account enabled.");
        else toast.error(result.error);
      }}
    />
  );
}
