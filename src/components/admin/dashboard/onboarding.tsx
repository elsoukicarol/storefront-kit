import { CheckCircle2Icon, CircleIcon } from "lucide-react";
import Link from "next/link";

import { Panel } from "@/components/admin/page";
import { can } from "@/lib/permissions/permissions";
import { getOnboarding } from "@/server/admin/onboarding";
import { getCurrentUser } from "@/server/auth/session";

import { DismissOnboarding } from "./dismiss-onboarding";

/** Setup steps for owners and admins, until done or dismissed. */
export async function OnboardingChecklist() {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "settings.manage")) return null;
  const onboarding = await getOnboarding();
  if (!onboarding || onboarding.dismissed) return null;
  const done = onboarding.steps.filter((s) => s.done).length;
  if (done === onboarding.steps.length) return null;
  return (
    <Panel
      className="mb-6"
      title="Set up your store"
      description={`${done} of ${onboarding.steps.length} done`}
      actions={<DismissOnboarding />}
    >
      <div
        className="mx-4 mt-1 h-1.5 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label="Setup progress"
        aria-valuemin={0}
        aria-valuemax={onboarding.steps.length}
        aria-valuenow={done}
      >
        <div
          className="h-full rounded-full bg-primary"
          style={{ width: `${(done / onboarding.steps.length) * 100}%` }}
        />
      </div>
      <ol className="grid gap-x-6 p-4 sm:grid-cols-2 lg:grid-cols-3">
        {onboarding.steps.map((step) => (
          <li key={step.id}>
            <Link href={step.href} className="flex gap-3 rounded-md p-2 hover:bg-muted/50">
              {step.done ? (
                <CheckCircle2Icon
                  className="mt-0.5 size-5 shrink-0 text-primary-text"
                  aria-hidden
                />
              ) : (
                <CircleIcon className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
              )}
              <span>
                <span
                  className={
                    step.done
                      ? "block font-medium text-muted-foreground line-through"
                      : "block font-medium"
                  }
                >
                  {step.title}
                  {step.done && <span className="sr-only"> (done)</span>}
                </span>
                <span className="block text-sm text-muted-foreground">{step.description}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
