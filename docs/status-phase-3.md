# Status report — Phase 3 (date operations)

Date: 2026-12-09

## Built
- **Arranging the date** (`db/migrations/0006_dates_safety_feedback.sql`, `apps/api/src/phase3-routes.ts`): members share availability windows, budget and a general area; a scheduler proposes a venue, activity, neutral booking name and time (at least 12 hours ahead, at most 6 hours long); both members confirm or say they cannot attend; either can cancel a confirmed date to reschedule. Withdrawal is still available at any point.
- **Recognising each other**: on confirmation each member receives a different one-time 6-character meeting code. On arrival each enters the other's code. Codes only work from 1 hour before the start until the end, are deleted afterwards, and three wrong attempts raise a safety alert.
- **Safety**: trusted contact; check-ins (arrived, mid-date OK, safe, emergency); the emergency button raises an urgent alert and returns local emergency guidance (911 for US/Canada, 999 for UK, generic otherwise); a job raises a missed-check-in alert one hour after the date ends for anyone who has not confirmed they are safe, and opens the post-date decision three hours after the end.
- **Reveal and ending**: after a mutual post-date yes, each member can see the other's first name, age, gender, intent, about text, city, attributes and approved photo ids — never email, date of birth or account id. Either member can end the connection; access is revoked for both immediately. Withdrawing or blocking also revokes it.
- **Feedback**: only the member who declined may leave feedback, once. Preset categories are delivered at once with respectful wording; free text is shown only after a moderator approves it. Moderators can reject it or route it to the safety team.
- **Reports**: members can report their current or most recent match; reports go to the safety queue (urgent for safety or underage). The reported member is not told.
- **Notifications**: stored as a kind only and always displayed as "You have an update on Unveiled."
- **Staff queues with least privilege**:
  - Scheduler: availability and general area only; no names, emails or account ids.
  - Moderator: feedback category and text only.
  - Safety: alerts with the member's first name, trusted contact and date venue/time — the only role with this.
  - Admin: runs jobs; cannot see safety alerts or identity documents.
  - Every staff call needs a reason (body `reason` or `x-access-reason` header) and is audited.

## Tests actually run (Node 22.23, PostgreSQL 16.15)
- 97 tests, all passing: 42 unit, 55 database and end-to-end. New in Phase 3: 14 workflow tests and 2 end-to-end journeys that check privacy at each step (scheduler queue, meeting codes, reveal, notifications, moderation queue).
- `npm run typecheck` is clean.

## Not built / needs decisions
1. **Trusted-contact and emergency messaging**: alerts are recorded for the safety team, but no SMS, email or call is sent yet. Needs a messaging provider and a staffed escalation rota (blueprint §7.1).
2. **Push notifications** to devices: records exist; delivery (APNs/FCM) comes with the mobile app.
3. **Photo upload and signed URLs**: photo ids are returned; media storage is not built.
4. **Venue list and partner contacts**, payment for dates, and refunds (blueprint §10).
5. **Timings are proposals**: 12-hour notice, codes active from 1 hour before, missed-check-in alert at +1 hour, decision opens at +3 hours.
6. The feedback text screen is human-only; consider automated flagging of concerning language.

## Next
Phase 4: Second Chance (past connections, retry requests with limits and expiry), relationship mode, milestones and EverVow Weddings integration.
