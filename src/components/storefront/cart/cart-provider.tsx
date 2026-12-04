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

import { mergeCarts, type CartLine, type CartOp } from "@/lib/cart/cart";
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
  /** Reload from the server (e.g. after an order removed items). */
  refresh: () => void;
  /** Drop items that were just bought. Guests' carts are only in this browser, so the page does it. */
  removePurchased: (orderKey: string, variantIds: readonly string[]) => void;
  /** Report who is signed in; the cart reloads (and merges a guest cart) when it changes. */
  syncSession: (userId: string | null) => void;
};

const CartContext = createContext<CartContextValue | null>(null);

/** The guest cart in this browser (ids + quantities). Empty for signed-in shoppers. */
export function readGuestCartLines(): CartLine[] {
  return readLocal();
}

const CHECKOUT_ID_KEY = "checkout-id:v1";

/**
 * A random id for this browser's guest checkout, so the store can follow up on
 * an abandoned checkout. Created on first use; null if storage is unavailable.
 */
export function guestCheckoutId(): string | null {
  try {
    let id = window.localStorage.getItem(CHECKOUT_ID_KEY);
    if (!id || !/^gc_[\w-]{20,40}$/.test(id)) {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      id = `gc_${btoa(String.fromCharCode(...bytes))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "")}`;
      window.localStorage.setItem(CHECKOUT_ID_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

/**
 * Restore a saved guest cart into this browser (from a reminder email): add its
 * lines, adopt its checkout id, and reload the cart.
 */
export function restoreGuestCart(lines: readonly CartLine[], checkoutId: string) {
  writeLocal(mergeCarts(readLocal(), lines));
  try {
    window.localStorage.setItem(CHECKOUT_ID_KEY, checkoutId);
  } catch {
    // Storage unavailable: the cart still works for this page view.
  }
  requestCartRefresh();
}

function readLocalRaw(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function parseLines(raw: string | null): CartLine[] {
  try {
    return raw ? (JSON.parse(raw) as CartLine[]) : [];
  } catch {
    return [];
  }
}

function readLocal(): CartLine[] {
  return parseLines(readLocalRaw());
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

  // Who the loaded cart belongs to (from the server), and who the header says is
  // signed in. When they differ the session changed: reload, which also merges a guest
  // cart into the account. Kept here because <CartSessionSync> can remount (its
  // Suspense boundary re-suspends) or report late, so it can't track changes itself.
  const cartOwner = useRef<string | null | undefined>(undefined);
  const sessionUser = useRef<string | null | undefined>(undefined);
  // The last mismatch we reloaded for, so a stale header can't cause a reload loop.
  const retriedFor = useRef<string | null>(null);

  const run = useCallback((op?: CartOp): Promise<CartActionResult | null> => {
    const next = queue.current.then(async () => {
      try {
        const sent = readLocalRaw();
        const result = await cartAction({ guestLines: parseLines(sent), op });
        // A plain reload must not overwrite a cart stored meanwhile (another tab, or one
        // restored from a reminder email): the queued reload picks that up, and writing
        // this older answer would wipe it. Changes (`op`) always write their result.
        if (op || readLocalRaw() === sent) writeLocal(result.guestLines);
        setView(result.view);
        cartOwner.current = result.userId;
        // The session changed while this call was in flight: load again for the new one.
        const mismatch = `${sessionUser.current}|${result.userId}`;
        if (sessionUser.current !== undefined && sessionUser.current !== result.userId) {
          if (retriedFor.current !== mismatch) {
            retriedFor.current = mismatch;
            queueMicrotask(requestCartRefresh);
          }
        } else retriedFor.current = null;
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

  const refresh = useCallback(() => void run(), [run]);

  const syncSession = useCallback(
    (userId: string | null) => {
      sessionUser.current = userId;
      // undefined: the first load is still in flight and will check when it returns.
      if (cartOwner.current !== undefined && cartOwner.current !== userId) void run();
    },
    [run],
  );

  const removePurchased = useCallback(
    (orderKey: string, variantIds: readonly string[]) => {
      // Once per order and tab, so re-adding the same item later isn't undone on a revisit.
      const key = `cart:cleared:${orderKey}`;
      try {
        if (window.sessionStorage.getItem(key)) return void run();
        window.sessionStorage.setItem(key, "1");
      } catch {
        // Storage unavailable: clearing again on a revisit is harmless.
      }
      const bought = new Set(variantIds);
      writeLocal(readLocal().filter((l) => !bought.has(l.variantId)));
      void run();
    },
    [run],
  );

  const value = useMemo<CartContextValue>(
    () => ({
      view,
      loading: view === null,
      pending,
      isOpen,
      setOpen,
      add,
      setQuantity,
      remove,
      refresh,
      removePurchased,
      syncSession,
    }),
    [view, pending, isOpen, add, setQuantity, remove, refresh, removePurchased, syncSession],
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
  const { syncSession } = useCart();
  useEffect(() => {
    syncSession(userId);
  }, [syncSession, userId]);
  return null;
}
