import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";

const PUBLIC_PATHS = [
  "/login",
  "/signup",
  "/invite",
  "/provider-invite",
  "/join",
  "/os",
  "/api/provider-os",
  "/manifest.webmanifest",
];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function hasSupabaseAuthCookie(request: NextRequest): boolean {
  return request.cookies.getAll().some((cookie) => cookie.name.startsWith("sb-"));
}

export async function updateSession(request: NextRequest) {
  const response = NextResponse.next({ request });

  // Se o projeto ainda não foi conectado ao Supabase (.env.local), permite abrir a página de setup.
  if (!isSupabaseConfigured()) {
    return response;
  }

  const { pathname } = request.nextUrl;
  const isPublicOrRoot = pathname === "/" || isPublicPath(pathname);

  // Visitantes sem cookie de sessão do Supabase em rotas públicas/raiz não precisam de roundtrip ao Auth.
  if (isPublicOrRoot && !hasSupabaseAuthCookie(request)) {
    return response;
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: Array<{ name: string; value: string; options?: CookieOptions }>) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user && !isPublicOrRoot) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (user && (pathname === "/login" || pathname === "/signup")) {
    const nextUrl = request.nextUrl.clone();
    nextUrl.pathname = "/select-context";
    nextUrl.search = "";
    return NextResponse.redirect(nextUrl);
  }

  return response;
}
