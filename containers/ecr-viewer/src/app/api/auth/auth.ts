import { Transaction } from "kysely";
import NextAuth, { EventCallbacks } from "next-auth";

import { dbIsValid } from "@/app/api/migrate-db/migrate";
import { Core } from "@/app/data/metadataDb/types/core";
import { dbDialect } from "@/app/data/metadataDb/utils/db-config";
import { audit } from "@/app/services/auditLogService";

import { providers } from "./providers";

export const handler = NextAuth({
  providers,
  callbacks: {
    async redirect({ url, baseUrl }) {
      const nextURL = new URL(url, baseUrl);
      const callbackUrl = nextURL.searchParams.get("callbackUrl");
      const defaultUrl = `${baseUrl}/ecr-viewer`;

      if (callbackUrl) url = callbackUrl;
      if (url.startsWith("/")) return `${baseUrl}${url}`;
      else if (url === baseUrl) return defaultUrl;
      else if (new URL(url).origin === baseUrl) return url;
      return defaultUrl;
    },
    async signIn(params) {
      const { email, name } = params.user ?? {};
      if (!email) return false;
      if (!dbDialect()) return true;

      try {
        await audit("user", "signin", async (_params, trx) => {
          await trx
            .updateTable("user")
            .set({ date_of_last_login: new Date(), name })
            .where("email", "=", email)
            .execute();
        })(params);
      } catch (error) {
        // Check migration status after the failed transaction rolls back.
        if (await dbIsValid()) throw error;
        console.warn({
          message:
            "Could not audit sign-in because database migrations are pending",
          error,
        });
      }

      return true;
    },
  },
  events: {
    signOut: audit(
      "user",
      "signout",
      async (
        _params: Parameters<EventCallbacks["signOut"]>[0],
        _trx: Transaction<Core>,
      ) => {},
    ),
  },
  pages: {
    signIn: `${process.env.BASE_PATH}/signin`,
    error: `${process.env.BASE_PATH}/error/auth`,
  },
  session: {
    maxAge: (Number(process.env.AUTH_SESSION_DURATION_MIN) || 30) * 60, // default: 30 minutes
  },
  jwt: {
    maxAge: 16 * 60 * 60, // 16 hours
  },
});
