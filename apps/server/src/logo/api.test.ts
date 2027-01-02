import { expect, it } from "vitest";
import { fixture } from "../app-test-fixture.ts";
import { maxLogoBytes } from "./svg.ts";

const path = "/api/profil/logo";
const origin = "http://localhost:8210";
const logo = (color = "#123456") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><rect width="4" height="4" fill="${color}"/></svg>`;

const ready = async () => {
  const f = fixture(() => 1000);
  expect((await f.api("/api/setup", "POST", f.setup)).status).toBe(201);
  const cookie = await f.signIn();
  const put = (content: string | Uint8Array<ArrayBuffer>, headers: Record<string, string> = {}) => {
    const body = new FormData();
    body.set("file", new File([content], "logo.svg", { type: "image/svg+xml" }));
    return f.app.request(path, { method: "PUT", body, headers: { origin, cookie, ...headers } });
  };
  const session = async () => (await f.api("/api/session", "GET", undefined, cookie)).json();
  const actions = () =>
    f.sqlite.query("SELECT action, subject FROM protokoll WHERE action LIKE 'logo_%'").all();
  const stored = () => f.sqlite.query("SELECT count(*) AS count FROM club_logo").get();
  return { ...f, cookie, put, session, actions, stored };
};

it("stores the exact bytes and names the version in the session", async () => {
  const f = await ready();
  try {
    expect((await f.session()).logo).toBeNull();
    expect((await f.api(path, "GET", undefined, f.cookie)).status).toBe(404);
    const response = await f.put(logo());
    expect(response.status).toBe(200);
    const { version } = await response.json();
    expect((await f.session()).logo).toBe(version);

    const image = await f.api(`${path}?v=${version}`, "GET", undefined, f.cookie);
    expect(image.status).toBe(200);
    expect(await image.text()).toBe(logo());
    expect(image.headers.get("content-type")).toBe("image/svg+xml");
    expect(image.headers.get("x-content-type-options")).toBe("nosniff");
    expect(image.headers.get("content-security-policy")).toBe(
      "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    );
    expect(image.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
    // Without the current version the address could later stand for another picture.
    for (const query of ["", "?v=alt"]) {
      const other = await f.api(`${path}${query}`, "GET", undefined, f.cookie);
      expect(other.headers.get("cache-control")).toBe("no-store");
    }

    await f.put(logo());
    await f.put(logo("#654321"));
    expect((await f.session()).logo).not.toBe(version);
    expect(f.stored()).toEqual({ count: 1 });
    expect(f.actions()).toEqual([
      { action: "logo_updated", subject: "profil" },
      { action: "logo_updated", subject: "profil" },
    ]);
  } finally {
    f.sqlite.close();
  }
});

it("removes the logo and logs it once", async () => {
  const f = await ready();
  try {
    const { version } = await (await f.put(logo())).json();
    for (const _ of [1, 2])
      expect((await f.api(path, "DELETE", { version }, f.cookie)).status).toBe(200);
    expect((await f.session()).logo).toBeNull();
    expect((await f.api(path, "GET", undefined, f.cookie)).status).toBe(404);
    expect(f.actions().at(-1)).toEqual({ action: "logo_removed", subject: "profil" });
    expect(f.actions()).toHaveLength(2);
  } finally {
    f.sqlite.close();
  }
});

it("keeps a logo that somebody else uploaded in the meantime", async () => {
  const f = await ready();
  try {
    const seen = await (await f.put(logo())).json();
    const { version } = await (await f.put(logo("#654321"))).json();
    const stale = await f.api(path, "DELETE", seen, f.cookie);
    expect([stale.status, await stale.json()]).toEqual([409, { error: "stale_version" }]);
    expect((await f.api(path, "DELETE", undefined, f.cookie)).status).toBe(400);
    expect((await f.session()).logo).toBe(version);
    expect(f.actions()).toHaveLength(2);
  } finally {
    f.sqlite.close();
  }
});

it("needs a signed-in person, no token and no foreign page", async () => {
  const f = await ready();
  try {
    await f.put(logo());
    const issued = await f.api(
      "/api/zugaenge",
      "POST",
      { name: "Testassistent", right: "schreiben" },
      f.cookie,
    );
    expect(issued.status).toBe(201);
    const { token } = await issued.json();
    const bearer = { authorization: `Bearer ${token}` };
    for (const method of ["GET", "DELETE"]) {
      expect((await f.api(path, method)).status).toBe(401);
      const withToken = await f.app.request(path, { method, headers: { origin, ...bearer } });
      expect(withToken.status).toBe(401);
      // A token next to a session does not pass either.
      const both = { origin, cookie: f.cookie, ...bearer };
      expect((await f.app.request(path, { method, headers: both })).status).toBe(401);
    }
    expect((await f.put(logo("red"), { cookie: "" })).status).toBe(401);
    expect((await f.put(logo("red"), bearer)).status).toBe(401);
    const foreign = "https://foreign.example.invalid";
    expect((await f.put(logo("red"), { origin: foreign })).status).toBe(403);
    expect((await f.api(path, "DELETE", undefined, f.cookie, foreign)).status).toBe(403);
    const image = await f.api(path, "GET", undefined, f.cookie);
    expect(await image.text()).toBe(logo());
  } finally {
    f.sqlite.close();
  }
});

it("names the reason for a refusal and keeps the old logo", async () => {
  const f = await ready();
  try {
    await f.put(logo());
    const script = await f.put(logo().replace("<rect", "<script/><rect"));
    expect(script.status).toBe(400);
    expect(await script.json()).toEqual({ error: "logo_element", detail: "script" });
    const large = await f.put(new Uint8Array(maxLogoBytes + 1));
    expect(large.status).toBe(400);
    expect(await large.json()).toEqual({ error: "logo_too_large" });
    expect((await f.put(new Uint8Array(maxLogoBytes * 2))).status).toBe(413);
    expect((await f.put("")).status).toBe(400);
    expect((await f.api(path, "PUT", { file: logo() }, f.cookie)).status).toBe(400);
    expect(await (await f.api(path, "GET", undefined, f.cookie)).text()).toBe(logo());
    expect(f.actions()).toHaveLength(1);
  } finally {
    f.sqlite.close();
  }
});
