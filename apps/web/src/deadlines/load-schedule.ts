import { api } from "../api.ts";
import type { Schedule } from "./types.ts";

export const loadSchedule = async () => {
  const result = await api<Schedule>("/fristen");
  if (!result.ok) throw new Error("Deadlines unavailable");
  return result.data;
};
