import { one } from "@/lib/db";
import { clientCanChange } from "@/lib/bookings";
import type { Account, Booking } from "@/lib/types";

// `reschedule` is the manage token of the booking being moved; it rides along through every step.
export const CARRY = ["b", "src", "utm_source", "ref", "embed", "reschedule"] as const;

export function bookUrl(base: Record<string, string | undefined>, extra: Record<string, string | undefined> = {}): string {
  const p = new URLSearchParams();
  for (const k of CARRY) if (base[k]) p.set(k, base[k]!);
  for (const [k, v] of Object.entries(extra)) if (v) p.set(k, v);
  return `/book?${p}`;
}

export async function accountBySlug(slug: string | undefined): Promise<Account | null> {
  if (!slug) return null;
  return one<Account>("SELECT * FROM accounts WHERE slug = $1", [slug]);
}

/** Meta Pixel, on by default when the owner set a Pixel ID (Decision #12). CAPI is deferred. */
export function MetaPixel({ pixelId, event }: { pixelId: string | null; event?: "Schedule" }) {
  if (!pixelId || !/^\d+$/.test(pixelId)) return null;
  const js = `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${pixelId}');fbq('track','PageView');${event ? `fbq('track','${event}');` : ""}`;
  return <script dangerouslySetInnerHTML={{ __html: js }} />;
}

export type Moving = Booking & { client: string; phone_e164: string; dog: string | null; service: string };

/** The booking a client is rescheduling, if its token is real, belongs to this shop, and may still change. */
export async function reschedulable(account: Account, manageToken: string | undefined): Promise<Moving | null> {
  if (!manageToken) return null;
  const b = await one<Moving>(
    `SELECT b.*, c.name AS client, c.phone_e164, d.name AS dog, s.name AS service FROM bookings b
     JOIN clients c ON c.id = b.client_id JOIN services s ON s.id = b.service_id LEFT JOIN dogs d ON d.id = b.dog_id
     WHERE b.manage_token = $1 AND b.account_id = $2`,
    [manageToken, account.id],
  );
  return b && clientCanChange(b, account) ? b : null;
}
