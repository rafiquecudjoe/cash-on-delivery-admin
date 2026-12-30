import { api } from './api';

export interface Review {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  order: {
    id: string;
    code: string;
    customerName: string;
    items: { productName: string }[];
  };
}

export interface ReviewListResponse {
  data: Review[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ListReviewsQuery {
  page?: number;
  pageSize?: number;
}

export async function listReviews(query: ListReviewsQuery = {}): Promise<ReviewListResponse> {
  const params: Record<string, number> = {};
  if (query.page) params.page = query.page;
  if (query.pageSize) params.pageSize = query.pageSize;
  const { data } = await api.get<ReviewListResponse>('/admin/reviews', { params });
  return data;
}
