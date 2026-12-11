# 0009 · Text code at signup, owner new-booking text, one shared texting number

**Date.** December 11, 2026
**Status.** Accepted

**Context.** New accounts had no Twilio number of their own, so every text they sent was only simulated. Signup didn't check that the owner's mobile was real, and owners heard about a new online booking only in the 24-hour reminder.

**Decision.**
- **Text code at signup.** A mobile number is required. Signup texts a 6-digit code, and the account isn't created until the code is entered. A code lasts 10 minutes and allows 5 wrong tries. Each signup can send 3 codes, at most one every 30 seconds, and a number can get 5 signups an hour. Codes are stored hashed. Off Vercel, with texting turned off, the verify page shows the code so local dev and checks can sign up; on Vercel, signup stops instead.
- **Owner new-booking text.** When a client books online, the owner is texted right away (job `owner_new_booking`) as well as the client's confirmation. Bookings the owner adds and client reschedules don't trigger it; a reschedule already sends a "moved" text.
- **One shared number for now.** Every account without its own number texts from the founder's number (`TWILIO_FROM_NUMBER`, on the master Twilio account). A reply to that number goes to the shop the texting phone most recently booked with.

**Why not the alternative.** One Twilio subaccount and number per owner (PRD Decision #24) costs a number per signup and needs the A2P brand/campaign first. The shared number makes texting work today.

**Open risks.** Until A2P 10DLC registration is approved, US carriers may filter texts from the shared number. One number for every shop also means clients see the same sender for different businesses, which is why each text starts with the business name.

**What would change my mind.** A2P approved and paying customers: then build per-owner subaccounts (Decision #24) and keep the shared number for signup codes only.
