import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyBall, createMatchState, type Film, type Room } from "@krikbuzz/shared";
import { newFan, request, startTestApp, type TestApp } from "./helpers";

let app: TestApp;
beforeAll(async () => {
  app = await startTestApp();
});
afterAll(() => app.close());

async function openRoom(matchId: string): Promise<string> {
  const { status, body } = await request(app, "POST", `/api/matches/${matchId}/rooms`);
  expect(status).toBe(201);
  return body.room.code;
}
const join = (code: string, options: { name?: string; token?: string }) =>
  request(app, "POST", `/api/rooms/${code}/join`, {
    body: options.name === undefined ? {} : { name: options.name },
    token: options.token,
  });
const look = async (code: string): Promise<Room> =>
  (await request(app, "GET", `/api/rooms/${code}`)).body.room;
const predict = (matchId: string, token: string, over: number, bucket: string) =>
  request(app, "POST", `/api/matches/${matchId}/predictions`, { token, body: { innings: 1, over, bucket } });

describe("rooms", () => {
  it("lets friends join with a name only, predict, and see who is ahead", async () => {
    const matchId = await app.newMatch();
    const code = await openRoom(matchId);
    const asha = await join(code, { name: " Asha " });
    const ravi = await join(code.toLowerCase(), { name: "Ravi" });
    expect([asha.status, ravi.status]).toEqual([201, 201]);
    expect(asha.body.session.user).toMatchObject({ name: "Asha", role: "fan" });

    const [ashaId, raviId] = [asha.body.session.user.id, ravi.body.session.user.id];
    expect(await look(code)).toMatchObject({
      next: { innings: 1, over: 1, called: [] },
      ranking: [{ userId: ashaId, points: 0 }, { userId: raviId }],
    });
    await predict(matchId, asha.body.session.token, 1, "0-5");
    expect((await look(code)).next!.called).toEqual([ashaId]);
    await predict(matchId, ravi.body.session.token, 1, "11+");

    for (let ball = 0; ball < 6; ball++) await app.bowlBall(matchId, { outcome: "4" });
    const { ranking, next } = await look(code);
    expect(ranking).toMatchObject([
      { userId: raviId, rank: 1, points: 10, correct: 1 },
      { userId: ashaId, rank: 2, points: 0, correct: 0 },
    ]);
    expect(next).toMatchObject({ over: 2, called: [] });
  });

  it("counts only what a fan predicted after joining", async () => {
    const matchId = await app.newMatch();
    const fan = await newFan(app, "Meera");
    await predict(matchId, fan.token, 1, "11+");
    const code = await openRoom(matchId);
    const joined = await join(code, { token: fan.token });
    expect(joined).toMatchObject({ status: 200, body: { session: null } });
    for (let ball = 0; ball < 6; ball++) await app.bowlBall(matchId, { outcome: "4" });
    expect((await look(code)).ranking).toMatchObject([{ userId: fan.id, name: "Meera", points: 0 }]);
    // Twice is the same as once.
    await join(code, { token: fan.token });
    expect((await look(code)).ranking).toHaveLength(1);
  });

  it("refuses unknown codes, missing, long and rude names, and bad tokens", async () => {
    const code = await openRoom(await app.newMatch());
    expect((await request(app, "GET", "/api/rooms/ZZZZZ")).status).toBe(404);
    expect((await join("ZZZZZ", { name: "Asha" })).status).toBe(404);
    expect((await join(code, {})).status).toBe(400);
    expect((await join(code, { name: "  " })).status).toBe(400);
    expect((await join(code, { name: "x".repeat(21) })).status).toBe(400);
    expect((await join(code, { name: "chutiya" })).status).toBe(422);
    expect((await join(code, { token: "nonsense" })).status).toBe(401);
    expect((await request(app, "POST", "/api/matches/none/rooms")).status).toBe(404);
    expect((await look(code)).ranking).toEqual([]);
  });

  it("gives guests an account that nobody can log in to", async () => {
    const code = await openRoom(await app.newMatch());
    const { user } = (await join(code, { name: "Sam" })).body.session;
    for (const password of ["Sam", "no account has this password"]) {
      const login = await request(app, "POST", "/api/auth/login", { body: { email: user.email, password } });
      expect(login.status).not.toBe(200);
    }
  });
});

describe("films", () => {
  const filmOf = async (id: string): Promise<Film> =>
    (await request(app, "GET", `/api/matches/${id}/film`)).body;
  const endOf = ({ balls, battingFirstTeamId }: Film) =>
    balls.reduce(applyBall, createMatchState(battingFirstTeamId));

  it("has every ball of a real match with a line for each, before it was played here", async () => {
    const film = await filmOf("ind-sa-2024");
    expect(endOf(film).result!.text).toBe("India won by 7 runs");
    expect(film.balls.every((ball) => ball.commentary && ball.commentaryHi)).toBe(true);
    const catchOfTheFinal = film.balls.find((ball) => ball.innings === 2 && ball.ballNumber === "19.1")!;
    expect(catchOfTheFinal).toMatchObject({ batter: "David Miller", fielder: "Suryakumar Yadav" });
  });

  it("shows the demo match that ended last, with what an admin changed", async () => {
    const id = await app.newMatch();
    const whole = endOf(await filmOf(id));
    expect(whole.status).toBe("complete");
    await app.bowlBall(id, { outcome: "6" });
    let last = await app.bowlBall(id);
    while (last.round === 1) last = await app.bowlBall(id);
    const film = await filmOf(id);
    expect(film.balls[0]).toMatchObject({ round: 1, label: "6", seq: 1 });
    expect(endOf(film).status).toBe("complete");
  });

  it("shows the match that is being played, as far as it has gone", async () => {
    const id = await app.newMatch();
    await app.bowlMany(id, 5);
    const now: Film = (await request(app, "GET", `/api/matches/${id}/film?round=1`)).body;
    expect(now.balls).toHaveLength(5);
    expect(endOf(now).status).toBe("live");
    // A round that nobody has played gives the usual film.
    expect(endOf((await request(app, "GET", `/api/matches/${id}/film?round=9`)).body).status).toBe(
      "complete",
    );
    expect((await request(app, "GET", `/api/matches/${id}/film?round=x`)).status).toBe(400);
  });

  it("answers 404 for a match that does not exist", async () => {
    expect((await request(app, "GET", "/api/matches/none/film")).status).toBe(404);
  });
});
