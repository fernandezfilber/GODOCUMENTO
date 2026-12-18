import { NextResponse, type NextRequest } from "next/server";

export function middleware(_request: NextRequest) {
  const response = NextResponse.next();
  response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  return response;
}

export const config = {
  matcher: [
    "/administracion/:path*",
    "/archivos/:path*",
    "/convertir/:path*",
    "/contratos/:path*",
    "/cuenta/:path*",
    "/empresa/:path*",
    "/estadisticas/:path*",
    "/firmar/:path*",
    "/login/:path*",
    "/olvide-contrasena/:path*",
    "/registro/:path*",
  ],
};
