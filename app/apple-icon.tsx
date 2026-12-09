import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default async function AppleIcon() {
  const fontData = await fetch(
    "https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_2105_2@1.0/ONE-Mobile-POP.woff"
  ).then((res) => res.arrayBuffer());

  return new ImageResponse(
    (
      <div
        style={{
          width: 180,
          height: 180,
          borderRadius: 44,
          background: "linear-gradient(160deg, #a893f4 0%, #7d6aea 100%)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          position: "relative",
        }}
      >
        <div
          style={{
            position: "absolute",
            width: 278,
            height: 122,
            background: "rgba(255,255,255,0.10)",
            top: -33,
            left: -49,
            transform: "rotate(-8deg)",
            borderRadius: "40%",
            display: "flex",
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: "linear-gradient(200deg, transparent 45%, rgba(90,70,200,0.35) 100%)",
            display: "flex",
          }}
        />
        <span
          style={{
            position: "relative",
            fontFamily: "OneStoreMobilePop",
            fontSize: 67,
            lineHeight: 1,
            color: "#ffffff",
            letterSpacing: "-1px",
            textShadow: "0 4px 0 rgba(64,48,150,0.45)",
          }}
        >
          꼬박
        </span>
      </div>
    ),
    {
      ...size,
      fonts: [{ name: "OneStoreMobilePop", data: fontData, style: "normal" }],
    }
  );
}
