# no-clue-left-behind

## CUSEC Recapped email

The current recap email source, bear images, export command and tests are in
[`recap-email`](./recap-email/README.md).

With Node.js 24 or newer installed:

```sh
cd recap-email
npm ci
npm run email:export
```

Open `recap-email/.preview-logs/email-export/preview.html` in a browser.
The same folder contains the email HTML, subject, plain-text copy and images.

This preview uses **fictional Ali sample data**. It needs no MongoDB connection,
API key or email account, and does not send anything.
