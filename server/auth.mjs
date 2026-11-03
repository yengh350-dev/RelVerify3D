import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { db, authSecret } from "./db.mjs";
export const port = Number(process.env.PORT || 4390);
export const origin = process.env.RV_ORIGIN || `http://localhost:${port}`;
const authOptions = {
  appName: "RelVerify3D",
  baseURL: origin,
  secret: authSecret,
  database: db,
  trustedOrigins: [origin, `http://127.0.0.1:${port}`],
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
  },
  user: {
    additionalFields: {
      role: { type: "string", defaultValue: "researcher", input: false },
    },
  },
  session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
  rateLimit: { enabled: true, window: 60, max: 30 },
  advanced: {
    useSecureCookies: origin.startsWith("https:"),
    defaultCookieAttributes: { httpOnly: true, sameSite: "lax" },
  },
};
// Complete schema creation before initializing authentication context.
const migrations = await getMigrations(authOptions);
await migrations.runMigrations();
export const auth = betterAuth(authOptions);
