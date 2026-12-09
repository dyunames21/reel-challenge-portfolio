import { NextRequest, NextResponse } from "next/server";

const IG_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

export async function GET(req: NextRequest) {
  const url = req.nextUrl.searchParams.get("url");
  if (!url) return new NextResponse(null, { status: 400 });

  try {
    const normalizedUrl = url.replace(/^http:\/\//, "https://").replace(/\?.*/, "").replace(/\/$/, "").replace(/\/reels\//, "/reel/");

    // 1. 인스타 공식 embed 페이지에서 크롭 안 된 원본 이미지(EmbeddedMediaImage) URL 추출 시도
    // og:image는 캐러셀/세로 게시물의 경우 정사각형으로 센터크롭되어 내용이 잘릴 수 있어 우선순위를 낮춤
    let imgUrl: string | null = null;
    try {
      const embedRes = await fetch(normalizedUrl + "/embed/captioned/", {
        headers: { "User-Agent": IG_UA, "Accept": "text/html,application/xhtml+xml", "Accept-Language": "ko-KR,ko;q=0.9" },
        signal: AbortSignal.timeout(5000),
      });
      if (embedRes.ok) {
        const embedHtml = await embedRes.text();
        const embedMatch = embedHtml.match(/<img class="EmbeddedMediaImage"[^>]*\ssrc="([^"]+)"/);
        imgUrl = embedMatch?.[1] ?? null;
      }
    } catch { /* embed 페이지가 빈 껍데기(JS 번들만)로 응답하는 경우가 있어 아래 og:image 폴백으로 넘어감 */ }

    // 2. embed 페이지 추출 실패 시(빈 껍데기 응답 등) 일반 게시물 페이지의 og:image로 폴백 — 크롭될 수 있지만 아예 안 뜨는 것보단 나음
    if (!imgUrl) {
      const pageRes = await fetch(url, {
        headers: { "User-Agent": IG_UA, "Accept": "text/html,application/xhtml+xml", "Accept-Language": "ko-KR,ko;q=0.9" },
        signal: AbortSignal.timeout(5000),
      });
      if (pageRes.ok) {
        const html = await pageRes.text();
        const ogMatch = html.match(/<meta property="og:image" content="([^"]+)"/);
        imgUrl = ogMatch?.[1] ?? null;
      }
    }

    imgUrl = imgUrl?.replace(/&amp;/g, "&").replace(/&#39;/g, "'") ?? null;
    if (!imgUrl) return new NextResponse(null, { status: 404 });

    // 3. 이미지 서버사이드 프록시 (브라우저 직접 로드 시 CDN 403 우회)
    const imgRes = await fetch(imgUrl, {
      headers: { "User-Agent": IG_UA },
      signal: AbortSignal.timeout(5000),
    });
    if (!imgRes.ok) return new NextResponse(null, { status: 404 });

    const contentType = imgRes.headers.get("content-type") ?? "image/jpeg";
    const buffer = await imgRes.arrayBuffer();

    return new NextResponse(buffer, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=3600",
      },
    });
  } catch {
    return new NextResponse(null, { status: 500 });
  }
}
