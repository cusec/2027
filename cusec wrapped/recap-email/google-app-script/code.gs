// Read one prepared test email from a private Google Drive file.
// preview checks it without sending; sendtest sends it only when run manually.
// MongoDB checks and recap calculations happen in the backend, not in this script.

// Put PAYLOAD_FILE_ID and TEST_RECIPIENT in Apps Script's Script Properties.
// The file is the JSON produced by the existing email preparation command.
function loademail() {
  const settings = PropertiesService.getScriptProperties();
  const fileId = settings.getProperty("PAYLOAD_FILE_ID");
  const recipient = settings.getProperty("TEST_RECIPIENT");
  if (!fileId || !recipient)
    throw new Error("Set PAYLOAD_FILE_ID and TEST_RECIPIENT first.");
  const data = JSON.parse(
    DriveApp.getFileById(fileId).getBlob().getDataAsString("UTF-8"),
  );
  return validateemail(data, recipient);
}

// Check the recipient and the content before we ask Google to send anything.
// This adapter accepts one prepared test email, not a list of attendees.
function validateemail(data, recipient) {
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(recipient) || data.to !== recipient)
    throw new Error("The payload must match TEST_RECIPIENT exactly.");
  if (
    typeof data.subject !== "string" ||
    !data.subject.trim() ||
    /[\r\n]/.test(data.subject)
  )
    throw new Error("A valid subject is required.");
  const result = {
    to: recipient,
    subject: data.subject,
    name: "CUSEC Recapped",
    inlineImages: {},
  };
  // Track the parts we already found so repeated text or image IDs fail.
  // The sender needs one clear plain-text version and one HTML version.
  const seen = {};
  // Walk through the saved message parts. Build Google's email object from
  // those parts only after checking their type and content.
  function visit(part) {
    if (!part || typeof part !== "object") throw new Error("Invalid email part.");
    if (
      part.mime_type === "multipart/related" ||
      part.mime_type === "multipart/alternative"
    ) {
      if (!Array.isArray(part.parts) || !part.parts.length)
        throw new Error("Missing email parts.");
      part.parts.forEach(visit);
    } else if (part.mime_type === "text/plain" || part.mime_type === "text/html") {
      const key = part.mime_type === "text/plain" ? "body" : "htmlBody";
      if (
        seen[key] ||
        typeof part.body?.content !== "string" ||
        !part.body.content.trim()
      )
        throw new Error("Missing or repeated email content.");
      seen[key] = true;
      result[key] = part.body.content;
    } else if (part.mime_type === "image/png") {
      const id =
        /^<(cusec-character|cusec-figma-(?:background|speaker|sparkles|shock|tailOne|tailTwo))>$/.exec(
          part.content_id || "",
        )?.[1];
      if (
        !id ||
        result.inlineImages[id] ||
        !/^[A-Za-z0-9_-]+={0,2}$/.test(part.body?.base64_url_content || "")
      )
        throw new Error("Invalid bear image.");
      const bytes = Utilities.base64DecodeWebSafe(part.body.base64_url_content);
      if (
        [137, 80, 78, 71, 13, 10, 26, 10].some(
          (value, index) => (bytes[index] & 255) !== value,
        )
      )
        throw new Error("The bear attachment must be a PNG.");
      result.inlineImages[id] = Utilities.newBlob(bytes, "image/png", id + ".png");
      if (id === "cusec-character") seen.image = true;
    } else throw new Error("Unsupported email part.");
  }
  // After reading all parts, check that every image link has an attachment.
  // Otherwise the recipient would see broken artwork in the email.
  visit(data.payload);
  if (
    !seen.body ||
    !seen.htmlBody ||
    !seen.image ||
    !result.htmlBody.includes("cid:cusec-character") ||
    /(?:src|href)=["'](?:https?:\/\/(?:localhost|127\.0\.0\.1)|\/)/i.test(
      result.htmlBody,
    )
  )
    throw new Error("The prepared email is incomplete or contains a local link.");
  const references = [...result.htmlBody.matchAll(/cid:([A-Za-z0-9-]+)/g)].map(
    (match) => match[1],
  );
  if (
    references.some((id) => !result.inlineImages[id]) ||
    Object.keys(result.inlineImages).some((id) => !references.includes(id))
  )
    throw new Error("An inline image reference does not match its attachment.");
  return result;
}

// Run preview first. It validates the file without logging personal content.
function preview() {
  loademail();
  console.log("The test email passed validation. Nothing was sent.");
}

// Run sendtest manually after reviewing the prepared email. No trigger is added.
// Google may still report a delivery failure after accepting a send request.
function sendtest() {
  const email = loademail();
  if (MailApp.getRemainingDailyQuota() < 1)
    throw new Error("No email quota remaining.");
  MailApp.sendEmail(email);
  console.log("Google accepted the test email send request.");
}
