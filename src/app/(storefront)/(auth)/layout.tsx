/** Centered, narrow column for sign-in, sign-up and password pages. */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col px-4 py-12 sm:py-16">{children}</div>
  );
}
