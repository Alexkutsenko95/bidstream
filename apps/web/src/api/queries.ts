import {
  type AuctionDetailDto,
  type AuctionDto,
  type AuctionStatus,
  type CreateAuctionInput,
  type LoginInput,
  type PlaceBidResultDto,
  type RegisterInput,
  type UserDto,
} from '@bidstream/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from './client';

export const queryKeys = {
  session: ['session'] as const,
  auctions: (status: AuctionStatus) => ['auctions', status] as const,
  auction: (id: string) => ['auction', id] as const,
};

export interface AuctionList {
  items: AuctionDto[];
  serverNow: string;
}

export function useSession() {
  return useQuery({
    queryKey: queryKeys.session,
    queryFn: async () => {
      try {
        return await api<UserDto>('/auth/me');
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: Infinity,
    retry: false,
  });
}

export function useLogin() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: LoginInput) => api<UserDto>('/auth/login', { method: 'POST', body: input }),
    onSuccess: (user) => client.setQueryData(queryKeys.session, user),
  });
}

export function useRegister() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: RegisterInput) =>
      api<UserDto>('/auth/register', { method: 'POST', body: input }),
    onSuccess: (user) => client.setQueryData(queryKeys.session, user),
  });
}

export function useLogout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>('/auth/logout', { method: 'POST' }),
    onSuccess: () => client.setQueryData(queryKeys.session, null),
  });
}

export function useAuctions(status: AuctionStatus) {
  return useQuery({
    queryKey: queryKeys.auctions(status),
    queryFn: ({ signal }) => api<AuctionList>(`/auctions?status=${status}`, { signal }),
  });
}

export function useAuction(id: string) {
  return useQuery({
    queryKey: queryKeys.auction(id),
    queryFn: ({ signal }) => api<AuctionDetailDto>(`/auctions/${id}`, { signal }),
    retry: (failures, error) =>
      !(error instanceof ApiError && error.status === 404) && failures < 3,
  });
}

export function useCreateAuction() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateAuctionInput) =>
      api<AuctionDto>('/auctions', { method: 'POST', body: input }),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.auctions('open') }),
  });
}

export function usePlaceBid(auctionId: string) {
  return useMutation({
    mutationFn: ({
      amountCents,
      idempotencyKey,
    }: {
      amountCents: number;
      idempotencyKey: string;
    }) =>
      api<PlaceBidResultDto>(`/auctions/${auctionId}/bids`, {
        method: 'POST',
        body: { amountCents },
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    // No optimistic update: for money the server is the only source of truth.
    // The confirmed state arrives over the socket a moment later anyway.
  });
}
