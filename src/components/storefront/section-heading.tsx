import Link from "next/link";

export function SectionHeading({
  id,
  title,
  description,
  href,
}: {
  id: string;
  title: string;
  description?: string | null;
  href?: string;
}) {
  return (
    <div className="mb-6 flex items-end justify-between gap-4">
      <div>
        <h2 id={id} className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {title}
        </h2>
        {description && <p className="mt-1 text-muted-foreground">{description}</p>}
      </div>
      {href && (
        <Link
          href={href}
          className="text-sm font-medium whitespace-nowrap underline-offset-4 hover:underline"
        >
          View all<span className="sr-only">: {title}</span> →
        </Link>
      )}
    </div>
  );
}
