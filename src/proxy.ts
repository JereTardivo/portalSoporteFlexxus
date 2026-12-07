import { withAuth } from "next-auth/middleware";

export default withAuth({
  pages: {
    signIn: "/login",
  },
});

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/precios/:path*",
    "/central-telefonica/:path*",
    "/guardias/:path*",
    "/respuestas/:path*",
    "/vacaciones/:path*",
    "/admin/:path*",
  ],
};
