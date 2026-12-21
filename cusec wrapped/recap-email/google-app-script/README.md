# Google Apps Script test delivery

This folder sends one already prepared email through Google's MailApp. It does not connect to MongoDB or decide whether real attendee data is ready to send. The existing backend and email preparation pipeline keep those responsibilities.

1. Prepare and review an email using the existing frontend preparation script. Its ignored `.preview-logs/test-email.json` contains the recipient, subject, HTML, plain text, and inline bear PNG. Treat it as private attendee data.
2. Create a standalone project at https://script.google.com/ and copy `code.gs` into it. Enable the manifest in project settings and copy `appsscript.json`.
3. Upload the reviewed JSON privately to Google Drive. In Apps Script project settings, add Script Properties `PAYLOAD_FILE_ID` (that file's ID) and `TEST_RECIPIENT` (the exact test email address).
4. Run `preview` and approve Google's requested permissions. Review the email's appearance using the project's browser previews before proceeding.
5. Run `sendtest` manually to send one test. Running it again sends another copy.

No deployment, public endpoint, automatic trigger, or bulk send is required. The script rejects malformed content, mismatched recipients, missing bear attachments, and local links. This validation does not replace database validation or visual testing in actual email clients. Google authorization and available sending quota are still required.

The manifest requests read-only Drive access and email sending. MailApp does not need access to read your inbox. Keep the Drive file private and remove it after testing if it contains personal data. Do not commit generated payloads or credentials.

Run the local adapter tests from the repository root:

```powershell
node --test google-app-script/tests/email.test.cjs
```

References: [MailApp](https://developers.google.com/apps-script/reference/mail/mail-app), [Apps Script scopes](https://developers.google.com/apps-script/concepts/scopes).
