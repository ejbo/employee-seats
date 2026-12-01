"use client";

/**
 * An inline script that runs while the HTML is parsed (before first paint) and
 * never again. React warns in development whenever rendering produces a
 * <script> (one rendered on the client never executes), so — as Next 16's
 * "Preventing flash before hydration" guide recommends — the client renders it
 * as inert `text/plain`, and `suppressHydrationWarning` accepts the type
 * mismatch with the server's `text/javascript`.
 */
export function InlineScript({ html }: { html: string }) {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
