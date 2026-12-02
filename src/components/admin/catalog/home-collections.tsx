"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Panel, StatusBadge } from "@/components/admin/page";
import { ReorderList } from "@/components/admin/reorder-list";
import { Button } from "@/components/ui/button";
import { setHomeCollectionOrderAction } from "@/server/actions/admin/catalog";

type Item = { id: string; title: string; isPublished: boolean };

/** The collections featured on the home page, in order. */
export function HomeCollections({ initial }: { initial: Item[] }) {
  const [items, setItems] = useState(initial);
  const [pending, startTransition] = useTransition();
  const dirty = items.some((item, i) => item.id !== initial[i]?.id);

  return (
    <Panel
      title="On the home page"
      description="Featured collections, top to bottom. Feature one from its page."
      actions={
        dirty ? (
          <Button
            size="sm"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const r = await setHomeCollectionOrderAction(items.map((i) => i.id));
                if (r.ok) toast.success("Home page order saved.");
                else toast.error(r.error);
              })
            }
          >
            {pending ? "Saving…" : "Save order"}
          </Button>
        ) : null
      }
    >
      <div className="p-4">
        <ReorderList
          label="Home page collections"
          items={items}
          onChange={setItems}
          nameOf={(i) => i.title}
          render={(i) => (
            <span className="flex items-center gap-2">
              <Link href={`/admin/collections/${i.id}`} className="truncate hover:underline">
                {i.title}
              </Link>
              {!i.isPublished && <StatusBadge label="Draft" />}
            </span>
          )}
          empty="No collections are featured yet."
        />
      </div>
    </Panel>
  );
}
