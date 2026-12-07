import { useMemo } from "react";
import {
  infiniteQueryOptions,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  type QueryFunctionContext,
} from "@tanstack/react-query";
import { ApiError } from "@/lib/api-client";
import { invalidateNotificationOverview } from "@/hooks/notification-query-cache";
import {
  invalidateSubscriptionCollections,
  subscriptionQueryKeys,
} from "@/hooks/subscription-query-cache";
import { isSameProductSession, readProductSessionSnapshot } from "@/services/product-session";
import { isCloudflareRuntime } from "@/services/runtime";
import {
  subscriptionPaymentService,
  type RecordSubscriptionPaymentResult,
} from "@/services/subscription-payment-service";
import type { SubscriptionPaymentCreateBody } from "@renewlet/shared/schemas/subscription-payments";

const PAYMENTS_STALE_TIME_MS = 30_000;
const INITIAL_PAYMENTS_CURSOR: string | null = null;

export function subscriptionPaymentsInfiniteQueryOptions(subscriptionId: string) {
  const queryKey = subscriptionQueryKeys.payments(subscriptionId);
  return infiniteQueryOptions({
    queryKey,
    initialPageParam: INITIAL_PAYMENTS_CURSOR,
    queryFn: ({ pageParam, signal }: QueryFunctionContext<typeof queryKey, string | null>) =>
      subscriptionPaymentService.list(
        subscriptionId,
        { limit: subscriptionPaymentService.pageSize, cursor: pageParam },
        signal,
      ),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    staleTime: PAYMENTS_STALE_TIME_MS,
  });
}

export function useSubscriptionPayments(subscriptionId: string | null, enabled = true) {
  const query = useInfiniteQuery({
    ...subscriptionPaymentsInfiniteQueryOptions(subscriptionId ?? ""),
    enabled: !isCloudflareRuntime && enabled && Boolean(subscriptionId),
  });
  const payments = useMemo(
    () => query.data?.pages.flatMap((page) => page.payments) ?? [],
    [query.data?.pages],
  );
  return {
    payments,
    total: query.data?.pages[0]?.total ?? 0,
    isPending: query.isPending,
    isError: query.isError,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    fetchNextPage: query.fetchNextPage,
    refetch: query.refetch,
  };
}

export interface RecordSubscriptionPaymentCommand {
  subscriptionId: string;
  payload: SubscriptionPaymentCreateBody;
}

export function useRecordSubscriptionPayment() {
  const queryClient = useQueryClient();
  return useMutation({
    retry: false,
    mutationFn: async ({ subscriptionId, payload }: RecordSubscriptionPaymentCommand): Promise<RecordSubscriptionPaymentResult> => {
      const session = readProductSessionSnapshot();
      const result = await subscriptionPaymentService.create(subscriptionId, payload);
      if (!isSameProductSession(session, readProductSessionSnapshot())) {
        throw new ApiError("Session changed", 0, undefined, "aborted");
      }
      return result;
    },
    onSuccess: (result) => {
      queryClient.setQueryData(subscriptionQueryKeys.detail(result.subscription.id), result.subscription);
      void queryClient.invalidateQueries({ queryKey: subscriptionQueryKeys.payments(result.subscription.id) });
      void invalidateSubscriptionCollections(queryClient);
      void invalidateNotificationOverview(queryClient);
    },
  });
}
