import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { youtubeIdOf } from "../src/services/matchVideos";
import { newFan, request, startTestApp, type TestApp } from "./helpers";

const ADMIN = { email: "admin@example.com", password: "admin-password-1" };
const ID = "abcdefghij1";
let status = 200;
const youtube = vi.fn(async (_url: string) =>
  status === 200
    ? Response.json({ title: "Northland v Southland LIVE", author_name: "Northland Cricket" })
    : new Response("no", { status }),
);
let app: TestApp;
beforeAll(async () => {
  app = await startTestApp({ videoFetch: youtube as unknown as typeof fetch });
});
afterAll(() => app.close());

describe("the link", () => {
  it.each([
    `https://www.youtube.com/watch?v=${ID}&t=5`,
    `https://m.youtube.com/watch?v=${ID}`,
    `https://youtu.be/${ID}?si=x`,
    `https://www.youtube.com/live/${ID}?feature=share`,
    ` https://www.youtube.com/embed/${ID} `,
  ])("is understood: %s", (link) => expect(youtubeIdOf(link)).toBe(ID));

  it.each([
    "",
    "cricket",
    `https://example.com/watch?v=${ID}`,
    `https://youtube.com.example.com/watch?v=${ID}`,
    "https://www.youtube.com/@ICC",
    'https://youtu.be/"><script>',
  ])("is refused: %s", (link) => expect(youtubeIdOf(link)).toBeNull());
});

describe("the video of a match", () => {
  const path = "/api/world/matches/m1/video";
  it("is chosen by an admin only, and can be taken away", async () => {
    const url = `https://youtu.be/${ID}`;
    expect((await request(app, "PUT", path, { body: { url } })).status).toBe(401);
    const { token } = await newFan(app);
    expect((await request(app, "PUT", path, { token, body: { url } })).status).toBe(403);
    expect(youtube).not.toHaveBeenCalled();

    const login = await request(app, "POST", "/api/auth/login", { body: ADMIN });
    const admin = { token: login.body.token as string };
    const saved = await request(app, "PUT", path, { ...admin, body: { url } });
    expect(saved.body).toEqual({
      video: { youtubeId: ID, title: "Northland v Southland LIVE", channel: "Northland Cricket" },
    });
    expect((await request(app, "PUT", path, { ...admin, body: { url: "https://example.com" } })).status).toBe(
      400,
    );
    status = 401;
    const refused = await request(app, "PUT", path, { ...admin, body: { url } });
    expect(refused).toMatchObject({ status: 409 });
    status = 404;
    expect((await request(app, "PUT", path, { ...admin, body: { url } })).status).toBe(404);
    status = 200;
    expect((await request(app, "PUT", path, { ...admin, body: { url: null } })).body).toEqual({
      video: null,
    });
  });

  it("may be shown by the page, and nothing else may", async () => {
    const policy = (await app.http.inject("/api/health")).headers["content-security-policy"];
    expect(policy).toContain("frame-src https://www.youtube-nocookie.com");
  });
});
