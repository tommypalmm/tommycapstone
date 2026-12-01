"use server";

import { redirect } from "next/navigation";
import { confirmDeposit, createBooking, sourceFrom, type Source } from "@/lib/bookings";
import { one } from "@/lib/db";
import { isUuid, str, withMsg } from "@/lib/format";
import type { Service } from "@/lib/types";
import { accountBySlug, bookUrl, reschedulable } from "./shared";

export async function submitBooking(_prev: { error?: string }, form: FormData): Promise<{ error?: string }> {
  const carry = {
    b: str(form.get("b")),
    src: str(form.get("src")) || undefined,
    utm_source: str(form.get("utm_source")) || undefined,
    ref: str(form.get("ref")) || undefined,
    embed: str(form.get("embed")) || undefined,
    reschedule: str(form.get("reschedule")) || undefined,
  };
  const serviceId = str(form.get("service"));
  const time = str(form.get("time"));
  const date = str(form.get("date"));

  const account = await accountBySlug(carry.b);
  if (!account) redirect("/book");
  const service = isUuid(serviceId)
    ? await one<Service>("SELECT * FROM services WHERE id = $1 AND account_id = $2", [serviceId, account.id])
    : null;
  if (!service) redirect(withMsg(bookUrl(carry), "error", "That service isn't available anymore."));

  // Rescheduling keeps the same client and dog; the old booking is released once the new one is made.
  const moving = await reschedulable(account, carry.reschedule);
  if (carry.reschedule && !moving) {
    redirect(withMsg(bookUrl({ ...carry, reschedule: undefined }), "error", "That appointment can't be changed online anymore."));
  }

  const result = await createBooking({
    account,
    service,
    start: new Date(time),
    selfServe: true,
    client: moving
      ? { name: moving.client, phone: moving.phone_e164 }
      : { name: str(form.get("name")), phone: str(form.get("phone")), email: str(form.get("email")) },
    dog: moving
      ? { name: moving.dog ?? "" }
      : { name: str(form.get("dog_name")), breed: str(form.get("dog_breed")), size: str(form.get("dog_size")) },
    consent: moving ? false : form.get("consent") !== null,
    source: moving ? (moving.source as Source) : sourceFrom(carry),
    reschedule: moving ?? undefined,
  });

  if (!result.ok) {
    // A taken slot sends the client back to the time picker with the remaining openings.
    if (result.taken) redirect(withMsg(bookUrl(carry, { service: serviceId, date }), "error", result.error));
    return { error: result.error };
  }
  redirect(bookUrl(carry, { done: result.booking.manage_token }));
}

/** "I've paid" on the down-payment step. The payment itself happens on the owner's own link. */
export async function reportDeposit(form: FormData) {
  const carry = {
    b: str(form.get("b")),
    src: str(form.get("src")) || undefined,
    utm_source: str(form.get("utm_source")) || undefined,
    ref: str(form.get("ref")) || undefined,
    embed: str(form.get("embed")) || undefined,
  };
  const token = str(form.get("token"));
  await confirmDeposit(token);
  redirect(bookUrl(carry, { done: token }));
}
