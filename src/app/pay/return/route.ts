import { NextResponse, type NextRequest } from "next/server";
import { confirmDeposit } from "@/lib/bookings";
import { one } from "@/lib/db";

// Owners set this as the "after payment" redirect on their payment link (Settings → Down payments).
// The platform can't see the payment itself, so the booking is marked "reported paid" (0007).
export async function GET(req: NextRequest) {
  const token = req.cookies.get("pp_pay")?.value;
  const row = token
    ? await one<{ slug: string }>("SELECT a.slug FROM bookings b JOIN accounts a ON a.id = b.account_id WHERE b.manage_token = $1", [token])
    : null;
  if (!token || !row) {
    return new NextResponse(
      `<!doctype html><meta name="viewport" content="width=device-width"><title>Payment received</title>
<body style="font-family:system-ui;max-width:32rem;margin:3rem auto;padding:0 16px;line-height:1.5">
<h1>We couldn't match your payment to a booking</h1>
<p>Go back to the booking page tab and tap <strong>I've paid</strong>, or contact the business directly.</p></body>`,
      { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  }
  await confirmDeposit(token);
  const res = NextResponse.redirect(new URL(`/book?b=${row.slug}&done=${token}`, req.url));
  res.cookies.delete({ name: "pp_pay", path: "/pay" });
  return res;
}
