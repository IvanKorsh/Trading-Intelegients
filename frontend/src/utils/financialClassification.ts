export function classifyFinancialResult(
  realizedR: number | null | undefined
): 'Win' | 'Lose' | 'BE' | 'Unspecified' {
  if (realizedR === null || realizedR === undefined || isNaN(realizedR)) {
    return 'Unspecified';
  }
  if (realizedR > 0.3) return 'Win';
  if (realizedR < -0.3) return 'Lose';
  return 'BE';
}

export function isFinancialResultInconsistent(
  realizedR: number | null | undefined,
  result: string | null | undefined
): boolean {
  // If realizedR is null or undefined or empty (NaN): Open, Missed or Unspecified are valid.
  // NULL is strictly NOT zero!
  if (realizedR === null || realizedR === undefined || isNaN(realizedR)) {
    return false;
  }

  const canonical = classifyFinancialResult(realizedR);
  if (canonical === 'Unspecified') {
    return false;
  }

  // If a numeric R is present, result MUST match the canonical classification
  // (e.g. 0.0R must be BE, positive must be Win, negative must be Lose)
  return result !== canonical;
}
