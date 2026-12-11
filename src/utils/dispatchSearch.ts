interface DispatchSearchFields {
  companyName?: string;
  carrierName?: string;
  thirdPartyCarrierName?: string;
  dispatcher?: string;
}

export function matchesDispatchSearch(record: DispatchSearchFields, query: string): boolean {
  const term = query.trim().toLowerCase();
  return !term || [
    record.companyName,
    record.carrierName,
    record.thirdPartyCarrierName,
    record.dispatcher,
  ].some(value => value?.toLowerCase().includes(term));
}
