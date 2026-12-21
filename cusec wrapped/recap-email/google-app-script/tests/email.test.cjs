// Check the Apps Script sender using fake Google services.
// Good data should reach the fake sender; bad data must stop before sending.
// These tests never open Drive or send a real email.

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

// These Google services are replaced with controlled examples. Tests never
// contact Drive, send email, or need account credentials.
function setup() {
  const data = {
    to: "test@example.com",
    subject: "Testing",
    payload: {
      mime_type: "multipart/related",
      parts: [
        { mime_type: "text/plain", body: { content: "Your recap" } },
        {
          mime_type: "text/html",
          body: { content: '<p>Your recap</p><img src="cid:cusec-character">' },
        },
        {
          mime_type: "image/png",
          content_id: "<cusec-character>",
          body: {
            base64_url_content: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString(
              "base64url",
            ),
          },
        },
      ],
    },
  };
  const sent = [];
  const context = vm.createContext({
    console,
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (key) =>
          key === "TEST_RECIPIENT" ? "test@example.com" : "private-file",
      }),
    },
    DriveApp: {
      getFileById: () => ({
        getBlob: () => ({ getDataAsString: () => JSON.stringify(data) }),
      }),
    },
    Utilities: {
      base64DecodeWebSafe: (value) => [...Buffer.from(value, "base64url")],
      newBlob: (bytes) => bytes,
    },
    MailApp: {
      getRemainingDailyQuota: () => 1,
      sendEmail: (email) => sent.push(email),
    },
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../code.gs"), "utf8"), context);
  return { context, data, sent };
}
test("preview sends nothing and a valid test preserves content and inline image", () => {
  // Start with a valid prepared message and a fake sender that records calls.
  const { context, sent } = setup();
  // Check the message first. Preview must leave the fake send list empty.
  context.preview();
  assert.equal(sent.length, 0);
  // Sending the same valid message should now record one email with its bear.
  context.sendtest();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "test@example.com");
  assert.equal(sent[0].body, "Your recap");
  assert.ok(sent[0].inlineImages["cusec-character"]);
});
test("bad recipient, missing image, and local links fail before sending", () => {
  // Break one part at a time so each failure has a clear cause.
  for (const change of [
    (data) => (data.to = "other@example.com"),
    (data) => data.payload.parts.pop(),
    (data) =>
      (data.payload.parts[1].body.content =
        '<a href="http://localhost:3000">Recap</a>'),
  ]) {
    const { context, data, sent } = setup();
    change(data);
    // Each broken message must fail before the fake sender receives anything.
    assert.throws(() => context.sendtest());
    assert.equal(sent.length, 0);
  }
});
test("empty sending quota stops delivery", () => {
  const { context, sent } = setup();
  // Pretend Google has no sends left. A valid message must still be blocked.
  context.MailApp.getRemainingDailyQuota = () => 0;
  assert.throws(() => context.sendtest(), /quota/);
  assert.equal(sent.length, 0);
});
test("Figma inline images must match their HTML references", () => {
  const { context, data, sent } = setup();
  // Add an approved image attachment without adding its matching HTML link.
  const image = JSON.parse(JSON.stringify(data.payload.parts[2]));
  image.content_id = "<cusec-figma-background>";
  data.payload.parts.push(image);
  // Reject an attachment the email never uses, rather than sending broken content.
  assert.throws(() => context.sendtest(), /reference/);
  assert.equal(sent.length, 0);
  // Add the missing link. The same attachment should now pass and send once.
  data.payload.parts[1].body.content +=
    '<table style="background-image:url(cid:cusec-figma-background)"></table>';
  context.sendtest();
  assert.equal(sent.length, 1);
  assert.ok(sent[0].inlineImages["cusec-figma-background"]);
});
