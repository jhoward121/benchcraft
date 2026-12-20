export function useAppSelector(selector) {
  // Simple implementation for now
  return selector({ gridfinity: { items: [] } });
}