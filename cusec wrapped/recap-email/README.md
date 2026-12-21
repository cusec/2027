# CUSEC Recapped email

This folder contains the current recap email design and a command that exports
it as HTML, plain text, a subject line and local images. It is separate from the
main website and backend, so you can run it without MongoDB or Next.js.

The included Ali recap is **made-up sample data**. It is useful for design
review, not a verified attendee report. Exporting does not send email.

## Set up

Install Node.js **24 or newer**, which includes npm. Then run:

```sh
git clone https://github.com/cusec-tech/no-clue-left-behind.git
cd no-clue-left-behind/recap-email
npm ci
```

Run all commands below from the `recap-email` folder. The lockfile records the
dependency versions so other machines install the same package versions.

## Export and preview

```sh
npm run email:export
```

The command writes these files to `.preview-logs/email-export/`:

| File | Purpose |
| --- | --- |
| `preview.html` | Browser preview with the bear and RetroPix font inside the file. |
| `email.html` | Email HTML with relative paths to the included image and font. |
| `subject.txt` | The subject line used by the current template. |
| `plain-text.txt` | A text-only version of the same email. |
| `images/cubear-laptop.png` | The bear image used by the sample email. |
| `fonts/retropix.ttf` | The local heading font. |
| `fonts/retropix-license.txt` | RetroPix's attribution licence. |
| `README.txt` | Notes that travel with the export. |

Open `preview.html` in a browser. On Windows PowerShell:

```powershell
Start-Process .\.preview-logs\email-export\preview.html
```

To choose a different output folder:

```sh
npm run email:export -- ./my-email-export
```

To make a ZIP on Windows:

```powershell
Compress-Archive -Path .\.preview-logs\email-export\* -DestinationPath .\recap-email-export.zip
```

The default output folder is ignored by Git. Keep exports with real attendee
data private; do not commit them or put them on a public preview URL.

## What to edit

| Path | What it controls |
| --- | --- |
| `src/emails/RecapEmail.tsx` | Email layout and section order. |
| `src/emails/components/` | Points, activity, collectibles and shared email panels. |
| `src/emails/batch/prepare.tsx` | Name checks, subject line, recipient checks and batch preparation. |
| `src/lib/demo-recap.ts` | The made-up recap used by the export. |
| `src/lib/conference.ts` | The registration text and official ticket link. |
| `src/theme/` | Shared Figma fonts and colours. |
| `src/types/recap.ts` | The data shape the template expects. |
| `public/characters/` | The five supplied bear images and their source mapping. |
| `scripts/export-email.tsx` | Creates the export files. |
| `scripts/email-bear.ts` | Checks bear paths and builds image attachments. |

The current sample subject is:

```text
Hi Ali - Here Is Your CUSEC RECAPPED!!!!
```

Two website components are included because the existing preparation checks
compare website and email points and verify the bear artwork. This folder does
not run the complete website or provide backend routes, login or bear scoring.

## Check changes

```sh
npm test
npm run typecheck
npm run email:export
```

The tests use made-up data and fake mail services. They check displayed values,
batch validation, artwork and the optional sender without sending real email.
Check the exported design on desktop and phone widths as well. Browser checks
do not replace checking an actual test message in Gmail or Outlook.

## Connect real recap data

Use the [campaign setup](./CAMPAIGN.md) for the combined 2026 and 2027
Resend Broadcast export and fictional local previews.

The parent system must build a `Recap` object with the signed-in attendee's
checked values and chosen bear. Pass that object to `RecapEmail` or the batch
preparation function. This package does not query MongoDB or verify login.

`prepareBatch` blocks non-demo recaps unless both backend quality fields,
`ready_to_email` and `historical_points_verified`, are true. These flags must
come from real validation. Do not set them just to bypass the checks.

## Send a test later

`preview.html` is for browser review: its embedded base64 image is not supported
by every inbox. Before delivering `email.html`, replace its relative image path
with a public HTTPS image URL or a matching inline attachment (`cid:`). Relative
font paths also need hosting if your sender supports custom fonts. Many inboxes
ignore custom fonts and use Arial instead. ABeeZee loads from Google Fonts when
the viewer is online. Some clients also change colours and CSS in dark mode.

An optional manual Google Apps Script sender is included in
[`google-app-script/README.md`](./google-app-script/README.md). It needs a prepared
message JSON with image attachments, not just `email.html`. Use `emailWithBear`
from `scripts/email-bear.ts` to build those parts after preparing the HTML, then
save `{ "to": "your-test-address", "subject": "your-subject", "payload": parts }`
as a private JSON file. Follow that sender's README to set its two Script
Properties, validate the file with `preview`, and explicitly run `sendtest`.

No Google project, account permission, deployment or automatic send is created
by installing or exporting this package.

## Artwork and font sources

The bear source mapping is in `public/characters/artwork-sources.json`.
RetroPix is by Brandon Kleeman and is supplied under Creative Commons
Attribution 3.0; its licence is included in `public/fonts/retropix-license.txt`.
Use the supplied assets under the project's applicable permissions. This folder
does not add a new licence for the rest of the project.
