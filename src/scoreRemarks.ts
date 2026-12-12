const legacyScoreRemarks = new Set(['EXCELLENT', 'VERY GOOD', 'GOOD', 'CREDIT', 'PASS', 'FAIL']);

/** Subject proficiency uses the recorded SBA + exam total out of 100. */
export function scoreRemark(total: number, recorded: boolean, remark = ''): string {
  const customRemark = remark.trim();
  if (customRemark && !legacyScoreRemarks.has(customRemark.toUpperCase())) return customRemark;
  if (!recorded || !Number.isFinite(total)) return '-';
  if (total >= 80) return 'Highly Proficient';
  if (total >= 68) return 'Proficient';
  if (total >= 54) return 'Approaching Proficiency';
  if (total >= 40) return 'Developing';
  return 'Emerging';
}
