import { ImageResponse } from "next/og";

export const size = { width: 512, height: 512 };
export const contentType = "image/png";

export default async function Icon() {
  const fontData = await fetch(
    "https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_2105_2@1.0/ONE-Mobile-POP.woff"
  ).then((res) => res.arrayBuffer());

  return new ImageResponse(
    (
      <div
        style={{
          width: 512,
          height: 512,
          borderRadius: 126,
          background: "linear-gradient(160deg, #a893f4 0%, #7d6aea 100%)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          position: "relative",
        }}
      >
        {/* 하이라이트 띠 */}
        <div
          style={{
            position: "absolute",
            width: 790,
            height: 348,
            background: "rgba(255,255,255,0.10)",
            top: -93,
            left: -139,
            transform: "rotate(-8deg)",
            borderRadius: "40%",
            display: "flex",
          }}
        />
        {/* 하단 그라디언트 오버레이 */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(200deg, transparent 45%, rgba(90,70,200,0.35) 100%)",
            display: "flex",
          }}
        />
        <span
          style={{
            position: "relative",
            fontFamily: "OneStoreMobilePop",
            fontSize: 190,
            lineHeight: 1,
            color: "#ffffff",
            letterSpacing: "-4px",
            textShadow: "0 12px 0 rgba(64,48,150,0.45)",
          }}
        >
          꼬박
        </span>
      </div>
    ),
    {
      ...size,
      fonts: [
        {
          name: "OneStoreMobilePop",
          data: fontData,
          style: "normal",
        },
      ],
    }
  );
}
