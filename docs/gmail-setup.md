# Connecting the team mailbox (team@) to the Teachers inbox

The Teachers › Invitations inbox can send its replies **as team@** (they appear in Gmail's Sent folder, in the teacher's own conversation) and
pick up teachers' answers from team@ by itself. It uses the Google service account the dashboard already uses for the sheets and for Drive, so
there is nothing new to create: one permission to add in Google Workspace, and one setting in Vercel.

It asks for the least it needs: **read** and **send**. It cannot delete, archive or change anything in the mailbox.

## 1. Allow it in Google Workspace (about 3 minutes; needs a Workspace super admin)
1. Open **admin.google.com** and sign in as the super admin.
2. Menu **Security → Access and data control → API controls**.
3. Under *Domain-wide delegation*, click **Manage Domain Wide Delegation**.
4. Find the row for the dashboard's service account (its Client ID matches the one used for Drive uploads) and click **Edit**. If there is no row, click **Add new** and paste the service account's Client ID (Google Cloud console → IAM & Admin → Service accounts → the dashboard's account → *Unique ID*).
5. In **OAuth scopes**, keep what is there and add, separated by commas:
   `https://www.googleapis.com/auth/gmail.readonly,https://www.googleapis.com/auth/gmail.send`
6. Click **Authorize**.

Also check, in the Google Cloud project of that service account (console.cloud.google.com → APIs & Services → Library), that **Gmail API** is *Enabled*.

## 2. Turn it on in Vercel
Project settings → Environment Variables → add (Production):
- `TEAM_MAILBOX` = `team@embodiedphilosophy.com`

Redeploy. The inbox then shows a **Check for replies** button; pressing it says "Connected to team@…" when it works. It also looks for new answers each time the page opens.

## 3. Trying it safely first
Add `INBOX_TEST_TO` = an address you control. While it is set, **every reply goes only to that address**, never to a teacher. Remove it to go live.

## Sending as Jacob or Floss
Teacher Outreach can also start a conversation from Jacob's or Floss's own Gmail (Write to a teacher → From; the list is `FACULTY_SENDERS`,
by default Jacob and Floss). It uses the same delegation and the same two permissions, acting as that person: the email is in their Sent
folder and the teacher's reply comes back to them. To bring that reply into the inbox, Ops reads **only the Gmail thread of that
conversation** in their mailbox, never the rest of it. No new setting is needed.

## What stays on Resend
Automatic mail (invitation links, reminders, notifications) keeps going through Resend as now. Set its Reply-To to team@ so a teacher answering one of those lands in this inbox too. In DNS, SPF must be one record that lists both Google and Resend; each service has its own DKIM key.
