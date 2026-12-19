# Team meetings from Ops ("+ Meeting")

"+ Meeting" on This Week puts a meeting straight onto the team Google Calendar (the first calendar in
`OPS_TEAM_CALENDARS`, the Team Meetings Calendar by default) and invites its guests. Google sends each guest its own
invitation email (`sendUpdates=all`), so teammates and outside people can accept or decline as usual. Code:
`app/ops/AddMeeting.js`, `app/api/ops/meeting/route.js`, `createTeamMeeting` in `lib/ops/teamcal.js`.

The meeting is written as the person who added it (they become the organiser and get the replies), through the same
service account and domain-wide delegation the team mailbox uses. If their account can't write to the team calendar,
it is written as `TEAM_MAILBOX` instead. The person adding it is always a guest, so it shows on their This Week.

## One-time setup (Google Admin, a super admin)
1. admin.google.com → Security → Access and data control → API controls → Manage Domain Wide Delegation.
2. Edit the service account's client (the one already holding the Gmail and Drive scopes) and add this scope to its
   list, keeping the ones already there:
   `https://www.googleapis.com/auth/calendar.events`
3. Make sure the people who add meetings (and team@) can "Make changes to events" on the Team Meetings Calendar.

Until step 2 is done the pop-up says Google hasn't given Ops permission yet; nothing else is affected.
