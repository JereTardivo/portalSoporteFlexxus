import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "./db";

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;

export const ACCOUNT_LOCKED_ERROR = "AccountLocked";

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        const user = await prisma.user.findUnique({
          where: { email: credentials.email },
        });

        if (!user) return null;

        if (user.lockedUntil && user.lockedUntil > new Date()) {
          throw new Error(ACCOUNT_LOCKED_ERROR);
        }

        const isValid = await bcrypt.compare(
          credentials.password,
          user.password
        );
        if (!isValid) {
          const { failedLogins } = await prisma.user.update({
            where: { id: user.id },
            data: { failedLogins: { increment: 1 } },
            select: { failedLogins: true },
          });
          if (failedLogins >= MAX_FAILED_LOGINS) {
            await prisma.user.update({
              where: { id: user.id },
              data: {
                failedLogins: 0,
                lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000),
              },
            });
            throw new Error(ACCOUNT_LOCKED_ERROR);
          }
          return null;
        }

        if (user.failedLogins > 0 || user.lockedUntil) {
          await prisma.user.update({
            where: { id: user.id },
            data: { failedLogins: 0, lockedUntil: null },
          });
        }

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          teamId: user.teamId ?? undefined,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.role = (user as { role: string }).role;
        token.teamId = (user as { teamId?: string }).teamId;
      }

      // Releer el usuario en cada request: refleja cambios de rol/equipo
      // al instante e invalida la sesión si el usuario fue eliminado.
      const dbUser = await prisma.user.findUnique({
        where: { id: token.sub },
        select: { name: true, email: true, role: true, teamId: true, puedeVerInstructivos: true, puedeGestionarInstructivos: true },
      });
      if (!dbUser) throw new Error("Usuario inexistente");

      token.name = dbUser.name;
      token.email = dbUser.email;
      token.role = dbUser.role;
      token.teamId = dbUser.teamId ?? undefined;
      token.puedeVerInstructivos = dbUser.puedeVerInstructivos;
      token.puedeGestionarInstructivos = dbUser.puedeGestionarInstructivos;
      return token;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub!;
        if (token.name) session.user.name = token.name;
        if (token.email) session.user.email = token.email;
        session.user.role = token.role as string;
        session.user.teamId = token.teamId as string | undefined;
        session.user.puedeVerInstructivos = token.puedeVerInstructivos;
        session.user.puedeGestionarInstructivos = token.puedeGestionarInstructivos;
      }
      return session;
    },
  },
  pages: {
    signIn: "/login",
  },
  session: {
    strategy: "jwt",
    maxAge: 12 * 60 * 60,
  },
  secret: process.env.NEXTAUTH_SECRET,
};
