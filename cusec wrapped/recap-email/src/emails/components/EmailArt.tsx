// Draw the small collectible icons with HTML and CSS.
// The activity section can show these without downloading extra pictures.
// The official bear is handled separately as an image attachment.

// Collectible icons stay native HTML/CSS; only the official bear is an image.
export function EmailCollectibleIcon({
  kind,
}: {
  kind: "career" | "coffee" | "missing";
}) {
  const missing = kind === "missing";
  return (
    <table
      role="presentation"
      aria-hidden="true"
      width="56"
      cellPadding="0"
      cellSpacing="0"
      style={{
        height: 56,
        margin: "8px auto",
        border: `3px double ${missing ? "#4D7111" : "#1F3B2C"}`,
        borderRadius: 16,
        backgroundColor: missing
          ? "#F4FFFC"
          : kind === "coffee"
            ? "#F4FFFC"
            : "#F4FFFC",
      }}
    >
      {/*
        Draw the icon with table cells and text so no extra picture needs to download.
      */}
      <tbody>
        <tr>
          <td
            align="center"
            style={{
              fontFamily: "Arial,sans-serif",
              fontSize: 32,
              lineHeight: "44px",
              color: missing ? "#4D7111" : "#1F3B2C",
            }}
          >
            {kind === "coffee" ? (
              <table
                role="presentation"
                width="36"
                cellPadding="0"
                cellSpacing="0"
                style={{ margin: "0 auto" }}
              >
                <tbody>
                  <tr>
                    <td
                      width="27"
                      height="24"
                      style={{
                        backgroundColor: "#4D7111",
                        border: "3px solid #B2FEE7",
                        borderTop: "5px solid #1F3B2C",
                        borderRadius: "2px 2px 10px 10px",
                      }}
                    />
                    <td
                      width="9"
                      style={{
                        border: "3px solid #4D7111",
                        borderLeft: 0,
                        borderRadius: "0 10px 10px 0",
                      }}
                    />
                  </tr>
                </tbody>
              </table>
            ) : missing ? (
              "?"
            ) : (
              "✦"
            )}
          </td>
        </tr>
      </tbody>
    </table>
  );
}
