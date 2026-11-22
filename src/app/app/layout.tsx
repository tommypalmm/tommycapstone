import Link from "next/link";
import { logout } from "@/app/actions/auth";
import { NavLink } from "@/components/NavLink";
import { Paw } from "@/components/ui";
import { requireMember } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const m = await requireMember();
  return (
    <>
      <nav className="top">
        <div className="wrap">
          <Link className="brand" href="/app">
            <Paw />
            {m.account.business_name}
          </Link>
          <div className="nav-links">
            <NavLink href="/app" exact>
              Today
            </NavLink>
            <NavLink href="/app/calendar">Calendar</NavLink>
            <NavLink href="/app/bookings/new">+ Booking</NavLink>
            <NavLink href="/app/clients">Clients</NavLink>
            <NavLink href="/app/messages">Texts</NavLink>
            {m.isOwner && <NavLink href="/app/settings">Settings</NavLink>}
          </div>
          <form action={logout} className="inline">
            <button className="secondary" style={{ minHeight: 36, padding: "4px 12px", fontSize: "0.9rem" }}>
              Log out
            </button>
          </form>
        </div>
      </nav>
      <main className="wrap">{children}</main>
    </>
  );
}
