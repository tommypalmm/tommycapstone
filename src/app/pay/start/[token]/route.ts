import { NextResponse, type NextRequest } from "next/server";
import { one } from "@/lib/db";

// Sends the client to the owner's own payment link (0007). A short-lived cookie remembers which
// booking this is, so /pay/return can find it when the payment page sends the client back.
const PAY_COOKIE = "pp_pay";

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const row = await one<{ deposit_link: string | null; slug: string; status: string; deposit_status: string | null }>(
    `SELECT a.deposit_link, a.slug, b.status, b.deposit_status FROM bookings b JOIN accounts a ON a.id = b.account_id
     WHERE b.manage_token = $1`,
    [token],
  );
  if (!row) return NextResponse.redirect(new URL("/pay/return", req.url));
  const back = new URL(`/book?b=${row.slug}&done=${token}`, req.url);
  if (!row.deposit_link || row.status !== "pending" || row.deposit_status !== "awaiting") return NextResponse.redirect(back);
  const res = NextResponse.redirect(row.deposit_link);
  res.cookies.set(PAY_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/pay",
    maxAge: 2 * 3600,
  });
  return res;
}
