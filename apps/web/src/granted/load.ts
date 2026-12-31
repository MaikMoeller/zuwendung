import { api } from "../api.ts";
import type { Expense } from "../payments/types.ts";
import type { Allocation, Granted, Obligation, Plan } from "./types.ts";

const read = async <T>(path: string) => {
  const result = await api<T>(path);
  if (result.ok) return result.data;
  throw new Error("Case unavailable");
};

export const loadGranted = async (base: string): Promise<Granted> => {
  const [duties, plan, assigned, paid] = await Promise.all([
    read<{ obligations: Obligation[] }>(`${base}/pflichten`),
    read<Plan>(`${base}/kostenplan`),
    read<{ allocations: Allocation[] }>(`${base}/zuordnungen`),
    read<{ expenses: Expense[] }>("/zahlungen/ausgaben"),
  ]);
  return {
    obligations: duties.obligations,
    plan,
    allocations: assigned.allocations,
    expenses: paid.expenses,
  };
};
