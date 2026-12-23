import { ImageResponse } from "next/og";

export const alt = "KOSMOS — Understand the world. Connect the dots.";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background:
            "radial-gradient(circle at 75% 40%, #11355c 0%, #071528 48%, #030812 100%)",
          color: "#f8fafc",
          position: "relative",
        }}
      >
        {/* Subtle orbital limb glow */}
        <div
          style={{
            position: "absolute",
            right: "-110px",
            top: "55px",
            width: "520px",
            height: "520px",
            borderRadius: "9999px",
            background:
              "radial-gradient(circle at 32% 35%, #2b6cb0 0%, #123b66 42%, #07162a 78%, #030812 100%)",
            border: "2px solid rgba(125, 211, 252, 0.35)",
            boxShadow: "0 0 90px rgba(56, 189, 248, 0.25)",
          }}
        />

        <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
          <div
            style={{
              width: "12px",
              height: "12px",
              borderRadius: "9999px",
              background: "#7dd3fc",
            }}
          />
          <span
            style={{
              fontSize: 22,
              letterSpacing: "0.24em",
              color: "#bae6fd",
            }}
          >
            KOSMOS
          </span>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "18px",
            maxWidth: "720px",
          }}
        >
          <div
            style={{
              fontSize: 56,
              lineHeight: 1.12,
              fontWeight: 600,
              color: "#ffffff",
            }}
          >
            Understand the world. Connect the dots.
          </div>
          <div
            style={{
              fontSize: 24,
              lineHeight: 1.4,
              color: "#cbd5e1",
            }}
          >
            Interactive geopolitical atlas connecting live global events,
            trade dependencies, alliances, and verified historical context.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            gap: "14px",
            fontSize: 18,
            color: "#93c5fd",
          }}
        >
          <span>Live map</span>
          <span>·</span>
          <span>Trade &amp; energy</span>
          <span>·</span>
          <span>Explainers</span>
          <span>·</span>
          <span>Alliances</span>
          <span>·</span>
          <span>News feed</span>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
