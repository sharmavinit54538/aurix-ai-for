import { useQuery } from "@tanstack/react-query";
import { documentsApi } from "../api/documentsApi";
import type { BackendDocumentItem, DocumentSummary } from "../lib/types";

export const DOCUMENTS_SUMMARY_QUERY_KEY = ["documents", "summary"] as const;
export const DOCUMENTS_EXPIRING_QUERY_KEY = ["documents", "expiring"] as const;
export const DOCUMENTS_EXPIRED_QUERY_KEY = ["documents", "expired"] as const;

export function useDocumentSummary(isEmployeeRole = false) {
  const summaryQuery = useQuery<DocumentSummary, Error>({
    queryKey: DOCUMENTS_SUMMARY_QUERY_KEY,
    queryFn: () => documentsApi.getDocumentSummary(),
    enabled: !isEmployeeRole,
    staleTime: 2 * 60 * 1000,
  });

  const expiringQuery = useQuery<BackendDocumentItem[], Error>({
    queryKey: DOCUMENTS_EXPIRING_QUERY_KEY,
    queryFn: () => documentsApi.getExpiringDocuments(),
    enabled: !isEmployeeRole,
    staleTime: 2 * 60 * 1000,
  });

  const expiredQuery = useQuery<BackendDocumentItem[], Error>({
    queryKey: DOCUMENTS_EXPIRED_QUERY_KEY,
    queryFn: () => documentsApi.getExpiredDocuments(),
    enabled: !isEmployeeRole,
    staleTime: 2 * 60 * 1000,
  });

  const summary = summaryQuery.data ?? {
    total: 0,
    verified: 0,
    pending: 0,
    rejected: 0,
    expiring: 0,
    expired: 0,
  };

  const finalExpiring = expiringQuery.data?.length ? expiringQuery.data.length : summary.expiring;
  const finalExpired = expiredQuery.data?.length ? expiredQuery.data.length : summary.expired;

  const isError = summaryQuery.isError || expiringQuery.isError || expiredQuery.isError;
  const error = summaryQuery.error || expiringQuery.error || expiredQuery.error;

  return {
    summary: {
      ...summary,
      expiring: finalExpiring,
      expired: finalExpired,
    },
    expiringDocs: expiringQuery.data ?? [],
    expiredDocs: expiredQuery.data ?? [],
    isLoading: summaryQuery.isLoading || expiringQuery.isLoading || expiredQuery.isLoading,
    isError,
    error,
    refetch: () => {
      summaryQuery.refetch();
      expiringQuery.refetch();
      expiredQuery.refetch();
    },
  };
}
