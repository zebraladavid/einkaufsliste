import { ImageResponse } from "next/og";

/** App-Icon als PNG (Einkaufswagen auf grünem Grund), ohne Binärdateien im Repo. */
export function renderIcon(size: number) {
  const s = size / 512;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#059669",
        }}
      >
        <svg width={300 * s} height={300 * s} viewBox="0 0 24 24" fill="none" stroke="white"
          strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <circle cx="9" cy="20" r="1.5" />
          <circle cx="18" cy="20" r="1.5" />
          <path d="M2 3h3l2.7 12.4a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.6L21 7H6" />
          <path d="M10 11l2 2 4-4" />
        </svg>
      </div>
    ),
    { width: size, height: size }
  );
}
