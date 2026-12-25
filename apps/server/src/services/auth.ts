import { randomInt, randomUUID } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import { eq } from "drizzle-orm";
import { jwtVerify, SignJWT } from "jose";
import type { User } from "@krikbuzz/shared";
import type { Db } from "../db/client";
import { isUniqueViolation } from "../db/errors";
import { users } from "../db/schema";
import { conflict, HttpError, rateLimited, unauthorized } from "../errors";
import type { RateLimiter } from "../infra/rateLimiter";

const TOKEN_LIFETIME = "7d";
/** Longer, because nobody can log in to a guest again. */
const GUEST_TOKEN_LIFETIME = "60d";
const GUEST_NAMES = [
  "Cover Drive",
  "Googly",
  "Yorker",
  "Square Cut",
  "Doosra",
  "Helicopter",
  "Late Cut",
  "Straight Six",
];
const LOGIN_FAILURES_PER_ACCOUNT = { max: 10, windowMs: 10 * 60_000 };
const LOGIN_FAILURES_PER_IP = { max: 100, windowMs: 10 * 60_000 };
/** Generous on purpose: a whole room of people can share one IP address. */
const SIGNUPS_PER_IP = { max: 500, windowMs: 10 * 60_000 };

export interface Session {
  token: string;
  user: User;
}

export class AuthService {
  private readonly key: Uint8Array;
  /** Checked when the email is unknown, so both kinds of failed login take the same time. */
  private readonly dummyHash = hash("no account has this password");

  private readonly guestHash = hash(randomUUID());

  constructor(
    private readonly db: Db,
    private readonly limiter: RateLimiter,
    secret: string,
  ) {
    this.key = new TextEncoder().encode(secret);
  }

  /** Always creates a fan. Admins come only from `ensureAdmin`. */
  async signup(input: { email: string; password: string; name: string }, ip: string): Promise<Session> {
    const limit = await this.limiter.hit(`signup:${ip}`, SIGNUPS_PER_IP);
    if (!limit.allowed) throw rateLimited("Too many signups. Try again later.", limit.retryAfterMs);
    try {
      const [row] = await this.db
        .insert(users)
        .values({ email: input.email, name: input.name, passwordHash: await hash(input.password) })
        .returning();
      return this.createSession(toUser(row!));
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw conflict("email_taken", "An account with this email already exists.");
      }
      throw error;
    }
  }

  /**
   * An account without a login: a name, and a token on this phone. Nobody can log in to it, because nobody
   * knows its password, not even we. A fan who has not chosen a name gets one, such as "Googly 417".
   */
  async createGuest(ip: string, name = guestName()): Promise<Session> {
    const limit = await this.limiter.hit(`signup:${ip}`, SIGNUPS_PER_IP);
    if (!limit.allowed) throw rateLimited("Too many new fans. Try again later.", limit.retryAfterMs);
    const [row] = await this.db
      .insert(users)
      .values({ email: `guest-${randomUUID()}@guest.invalid`, name, passwordHash: await this.guestHash })
      .returning();
    return this.createSession(toUser(row!), GUEST_TOKEN_LIFETIME);
  }

  async login(input: { email: string; password: string }, ip: string): Promise<Session> {
    // Counted before checking the password, so parallel guesses cannot get past the limit.
    const accountKey = `login:${ip}:${input.email}`;
    const limit = await this.limiter.hit(accountKey, LOGIN_FAILURES_PER_ACCOUNT);
    if (!limit.allowed) throw rateLimited("Too many failed logins. Try again later.", limit.retryAfterMs);

    const [row] = await this.db.select().from(users).where(eq(users.email, input.email));
    const isValid = await verify(row?.passwordHash ?? (await this.dummyHash), input.password);
    if (!row || !isValid) {
      const ipLimit = await this.limiter.hit(`login:${ip}`, LOGIN_FAILURES_PER_IP);
      if (!ipLimit.allowed) {
        throw rateLimited("Too many failed logins. Try again later.", ipLimit.retryAfterMs);
      }
      throw new HttpError(401, "invalid_credentials", "The email or password is wrong.");
    }
    await this.limiter.reset(accountKey);
    return this.createSession(toUser(row));
  }

  /** Turns a bearer token into a user. The role always comes from the database, never the token. */
  async authenticate(authorization: string | undefined): Promise<User> {
    const token = /^Bearer (\S+)$/i.exec(authorization ?? "")?.[1];
    if (!token) throw unauthorized();
    let userId: string | undefined;
    try {
      userId = (await jwtVerify(token, this.key, { algorithms: ["HS256"] })).payload.sub;
    } catch {
      throw unauthorized("Your session has expired. Log in again.");
    }
    const [row] = userId ? await this.db.select().from(users).where(eq(users.id, userId)) : [];
    if (!row) throw unauthorized("Your session has expired. Log in again.");
    return toUser(row);
  }

  /** Creates the admin from the environment, or updates it if the password there has changed. */
  async ensureAdmin(email: string, password: string): Promise<void> {
    const passwordHash = await hash(password);
    await this.db
      .insert(users)
      .values({ email: email.toLowerCase(), name: "Match Admin", passwordHash, role: "admin" })
      .onConflictDoUpdate({ target: users.email, set: { passwordHash, role: "admin" } });
  }

  /** The name that others see. */
  async rename(user: User, name: string): Promise<User> {
    const [row] = await this.db.update(users).set({ name }).where(eq(users.id, user.id)).returning();
    return toUser(row!);
  }

  private async createSession(user: User, lifetime = TOKEN_LIFETIME): Promise<Session> {
    const token = await new SignJWT()
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime(lifetime)
      .sign(this.key);
    return { token, user };
  }
}

const guestName = () => `${GUEST_NAMES[randomInt(GUEST_NAMES.length)]!} ${randomInt(100, 1_000)}`;

/** The only place a user row becomes a response, so the password hash cannot leak. */
function toUser(row: typeof users.$inferSelect): User {
  return { id: row.id, email: row.email, name: row.name, role: row.role };
}
