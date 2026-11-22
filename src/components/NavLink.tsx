"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Top-bar link that highlights the section you're in. `exact` for "/app", which every page starts with. */
export function NavLink({ href, exact, children }: { href: string; exact?: boolean; children: React.ReactNode }) {
  const path = usePathname();
  const on = exact ? path === href : path === href || path.startsWith(href + "/");
  return (
    <Link href={href} className={on ? "on" : undefined} aria-current={on ? "page" : undefined}>
      {children}
    </Link>
  );
}
