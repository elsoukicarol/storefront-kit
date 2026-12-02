import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { googleSignInAction } from "@/server/actions/auth";

export function AuthHeading({
  title,
  description,
}: {
  title: string;
  description?: React.ReactNode;
}) {
  return (
    <div className="mb-8 space-y-2 text-center">
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      {description && <p className="text-muted-foreground">{description}</p>}
    </div>
  );
}

export function GoogleSignIn({ callbackUrl }: { callbackUrl?: string }) {
  return (
    <>
      <form action={googleSignInAction}>
        {callbackUrl && <input type="hidden" name="callbackUrl" value={callbackUrl} />}
        <Button type="submit" variant="outline" size="lg" className="h-10 w-full">
          Continue with Google
        </Button>
      </form>
      <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground uppercase">
        <Separator className="flex-1" />
        or
        <Separator className="flex-1" />
      </div>
    </>
  );
}

export function AuthFormSkeleton() {
  return (
    <div className="grid gap-4" aria-busy="true">
      <div className="h-16 animate-pulse rounded-md bg-muted" />
      <div className="h-16 animate-pulse rounded-md bg-muted" />
      <div className="h-10 animate-pulse rounded-md bg-muted" />
    </div>
  );
}
