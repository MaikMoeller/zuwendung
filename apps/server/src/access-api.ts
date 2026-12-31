import { Hono } from "hono";
import { type AccessService, accessInput } from "./accesses.ts";
import { type ApiEnv, data } from "./api-input.ts";

export const accessApi = (service: AccessService) => {
  const api = new Hono<ApiEnv>();
  api.get("/zugaenge", (c) => c.json(service.list()));
  api.post("/zugaenge", async (c) => {
    const input = await data(c, accessInput);
    if (!input) return c.json({ error: "invalid_input" }, 400);
    const created = service.create(c.get("actor"), input);
    return created ? c.json(created, 201) : c.json({ error: "unauthorized" }, 401);
  });
  api.delete("/zugaenge/:id", (c) => {
    const result = service.revoke(c.get("actor"), c.req.param("id"));
    if (result === "unauthorized") return c.json({ error: result }, 401);
    if (result === "not_found") return c.json({ error: result }, 404);
    return c.body(null, 204);
  });
  return api;
};
