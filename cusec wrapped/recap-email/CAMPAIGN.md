# CUSEC Wrapped Broadcast

The combined audience includes active website accounts from the production
`CUSEC2026` and `CUSEC2027` databases. The campaign uses the organizer's
confirmation that these groups consented. The export still excludes local
opt-outs and delivery blocks. It sends one message per normalized account
email. If an address appears in both years, its 2026 stats stay with that
address. The export includes 2027 accounts as recipients before the 2027
hunt and does not treat pre-event records as 2027 results.

## Prepare and test locally

Run these commands from `cusec wrapped/recap-email` with Node.js 24 or later.
Install the website's dependencies as well as this package's dependencies.

```sh
npm test
npm run typecheck
npm run email:broadcast
```

Open the generated `preview-1.html`, `preview-2.html`, and `preview-3.html`
files in the fixture folder named by the command. They represent an address
in both years, one in 2027 only, and one in 2026 only. All fixture contacts are
fictional. For the original individual mockup, run `npm run email:export`.

## Director design review

Run `npm run email:design-review` to render the original and proposed designs
from the same fictional recap. Open
`.preview-logs/email-export/director-review/index.html` for the side-by-side
view. The two numbered HTML files can be shared separately. The production
Delegate Email drafts are titled **01 Original design received [REVIEW]**
and **02 Proposed website design [REVIEW]**. Use the standalone HTML previews
to review the artwork and fonts, since the admin preview blocks both.

Use `npm run email:broadcast -- --production` to refresh the real export.
It reads both databases with the site's MongoDB connection and uses
`DELEGATE_EMAIL_CONTACT` for the sender footer. It prints counts and the
path to a private folder in the ignored `.preview-logs/` directory.

| File | Purpose |
| --- | --- |
| `contacts.csv` | Resend import with one eligible address per row |
| `broadcast.html` | Shared HTML with Resend contact fields and unsubscribe |
| `broadcast.txt` | Plain-text version with the same fields |
| `subject.txt` | Subject line |
| `summary.json` | Counts by edition, exclusions, and historical stats coverage |
| `stats.private.json` | Per-address 2026 claims, scan counts, balance, collectibles, saved prizes, and recorded redemption totals |

Historical points earned are left blank because the available records do not
establish a complete earnings ledger. Points spent are labeled as recorded
redemptions and use the original audit values instead of today's shop prices.
Some catalog entries may have been deleted. Their saved IDs remain in the
private stats file with the name blank.

## Create the Resend Broadcast

In production **Admin → Delegate Email → CUSEC Wrapped Broadcast**, download
the current contact CSV, HTML, plain text, and subject. The downloads are
restricted to signed-in administrators. Each contact download reads the
latest eligible accounts and suppression records from MongoDB.

1. Refresh the production export before preparing the campaign so it picks
   up the latest exclusions. Keep the exported files private.
2. In Resend Contacts, import `contacts.csv` into a new segment just for
   Wrapped. Map `email` and `first_name` to the built-in fields and map each
   `wrapped_*` column to a string contact property with the exact same name.
   Update existing contact properties and leave any existing unsubscribe
   status intact. Confirm the import count and check failed rows.
3. Create a Broadcast for that segment. Use `subject.txt`, paste
   `broadcast.html` into the code editor and use `broadcast.txt` for the
   plain-text version if the editor exposes that field. Keep the unsubscribe
   token in the template.
4. First check the message with a staff-only segment using fictional stats.
   Verify the contact fields, artwork, CTA, and unsubscribe link. The
   production segment and blast stay separate from the staff test.

The export accommodates up to 1,000 recipients. Resend also counts existing
contacts on the team toward its plan limit. Only the contact CSV goes into
Resend. Keep the detailed stats JSON local.

[Resend CSV importer](https://resend.com/changelog/csv-contacts-import) ·
[Resend Broadcast templates](https://resend.com/docs/api-reference/broadcasts/create-broadcast)
