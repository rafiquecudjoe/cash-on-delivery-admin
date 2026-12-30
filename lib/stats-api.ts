import { api } from './api';

export interface DashboardStats {
  totalProducts: number;
  totalOrdersThisMonth: number;
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const { data } = await api.get<DashboardStats>('/admin/stats');
  return data;
}

export interface SmsStats {
  /** null when Arkesel did not answer. */
  balance: number | null;
  sent: number;
  delivered: number;
  failed: number;
}

export async function getSmsStats(): Promise<SmsStats> {
  const { data } = await api.get<SmsStats>('/admin/stats/sms');
  return data;
}
