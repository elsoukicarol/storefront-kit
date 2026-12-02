"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { toast } from "sonner";

import type { CartLine, CartOp } from "@/lib/cart/cart";
import { cartAction, type CartActionResult } from "@/server/actions/cart";
import type { CartView } from "@/server/cart/cart";

/**
 * Client cart state. Guests' carts live in localStorage (only ids + quantities);
 * signed-in shoppers' carts live in the DB. Either way every change goes through
 * `cartAction`, which prices the cart on the server and returns what to show.
 */

const STORAGE_KEY = "cart:v1";
/** Ask other parts of the page (e.g. the currency switcher) to make the cart reload. */
export const CART_REFRESH_EVENT = "cart:refresh";

type CartContextValue = {
  view: CartView | null;
  /** True until the first server response arrives. */
  loading: boolean;
  pending: boolean;
  isOpen: boolean;
  setOpen: (open: boolean) => void;
  add: (variantId: string, quantity: number) => Promise<boolean>;
  setQuantity: (variantId: string, quantity: number) => void;
  remove: (variantId: string) => void;
};

const CartContext = createContext<CartContextValue | null>(null);

function readLocal(): CartLine[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as CartLine[]) : [];
  } catch {
    return [];
  }
}

function writeLocal(lines: CartLine[] | null) {
  try {
    if (!lines || lines.length === 0) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
  } catch {
    // Private mode / storage full: the cart still works for this page view.
  }
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [view, setView] = useState<CartView | null>(null);
  const [isOpen, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  // Serialize calls so responses can't arrive out of order and overwrite each other.
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const run = useCallback((op?: CartOp): Promise<CartActionResult | null> => {
    const next = queue.current.then(async () => {
      try {
        const result = await cartAction({ guestLines: readLocal(), op });
        writeLocal(result.guestLines);
        setView(result.view);
        return result;
      } catch {
        toast.error("We couldn't update your cart. Please try again.");
        return null;
      }
    });
    queue.current = next;
    return next;
  }, []);

  // Load on mount, when told to (currency change, sign-in/out), and when another tab changes the guest cart.
  useEffect(() => {
    void run();
    const reload = () => void run();
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) reload();
    };
    window.addEventListener(CART_REFRESH_EVENT, reload);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(CART_REFRESH_EVENT, reload);
      window.removeEventListener("storage", onStorage);
    };
  }, [run]);

  const add = useCallback(
    (variantId: string, quantity: number) =>
      new Promise<boolean>((resolve) => {
        startTransition(async () => {
          const result = await run({ type: "add", variantId, quantity });
          const line = result?.view.lines.find((l) => l.variantId === variantId);
          const added = !!line && (line.issue === null || line.issue === "reduced");
          if (result?.message) {
            if (added) toast.info(result.message);
            else toast.error(result.message);
          }
          if (added) setOpen(true);
          resolve(added);
        });
      }),
    [run],
  );

  const setQuantity = useCallback(
    (variantId: string, quantity: number) => {
      startTransition(async () => {
        const result = await run({ type: "set", variantId, quantity });
        if (result?.message) toast.info(result.message);
      });
    },
    [run],
  );

  const remove = useCallback(
    (variantId: string) => {
      startTransition(async () => {
        await run({ type: "remove", variantId });
      });
    },
    [run],
  );

  const value = useMemo<CartContextValue>(
    () => ({ view, loading: view === null, pending, isOpen, setOpen, add, setQuantity, remove }),
    [view, pending, isOpen, add, setQuantity, remove],
  );

  return <CartContext value={value}>{children}</CartContext>;
}

export function useCart(): CartContextValue {
  const value = useContext(CartContext);
  if (!value) throw new Error("useCart must be used inside <CartProvider>");
  return value;
}

/** Reload the cart after something outside it changed (currency, session). */
export function requestCartRefresh() {
  window.dispatchEvent(new Event(CART_REFRESH_EVENT));
}

/**
 * Rendered by the server with the current user id. When it changes (sign-in,
 * sign-out) the cart reloads, which is also when a guest cart gets merged.
 */
export function CartSessionSync({ userId }: { userId: string | null }) {
  const previous = useRef(userId);
  useEffect(() => {
    if (previous.current !== userId) {
      previous.current = userId;
      requestCartRefresh();
    }
  }, [userId]);
  return null;
}
