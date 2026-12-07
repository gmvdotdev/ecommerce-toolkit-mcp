/**
 * Deterministic Pareto ABC inventory classification (exact BigInt integer-cent
 * cross-multiplication — immune to IEEE-754 floating-point boundary drift)
 * and reorder point / safety stock planner.
 */

const Z_SCORES = Object.freeze({
  90: 1.2816,
  95: 1.6449,
  98: 2.0537,
  99: 2.3263,
});

function toCentsBigInt(amountUsd) {
  if (amountUsd === undefined || amountUsd === null) return 0n;
  const n = Number(amountUsd);
  if (!Number.isFinite(n) || n < 0) {
    throw new Error(`Expected non-negative finite USD amount, received "${amountUsd}".`);
  }
  return BigInt(Math.round(n * 100));
}

function centsToUsd(cents) {
  return Number(cents) / 100;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

/**
 * Compute ABC classification and reorder recommendations for a list of SKUs.
 * @param {{
 *   items: Array<{
 *     sku: string,
 *     name?: string,
 *     annualRevenueUsd?: number,
 *     unitPriceUsd?: number,
 *     unitCostUsd?: number,
 *     annualUnits?: number,
 *     dailyDemand?: number,
 *     demandStdDev?: number,
 *     leadTimeDays?: number,
 *     onHandUnits?: number,
 *     onOrderUnits?: number,
 *     moq?: number,
 *     bufferDays?: number,
 *   }>,
 *   aThresholdPct?: number,
 *   bThresholdPct?: number,
 *   safetyStockMethod?: 'buffer_days'|'z_score',
 *   defaultBufferDays?: number,
 *   serviceLevelPct?: 90|95|98|99,
 *   defaultLeadTimeDays?: number,
 *   targetCoverDays?: number,
 *   overstockDays?: number,
 * }} params
 */
export function planInventoryAbc({
  items,
  aThresholdPct = 80,
  bThresholdPct = 95,
  safetyStockMethod = 'buffer_days',
  defaultBufferDays = 7,
  serviceLevelPct = 95,
  defaultLeadTimeDays = 14,
  targetCoverDays = 30,
  overstockDays = 120,
}) {
  if (aThresholdPct >= bThresholdPct) {
    throw new Error(`aThresholdPct (${aThresholdPct}) must be strictly less than bThresholdPct (${bThresholdPct}).`);
  }

  const aPct = BigInt(aThresholdPct);
  const bPct = BigInt(bThresholdPct);
  const zScore = Z_SCORES[serviceLevelPct] ?? Z_SCORES[95];

  const enriched = items.map((item) => {
    const sku = String(item.sku).trim();
    const annualUnits = item.annualUnits !== undefined
      ? item.annualUnits
      : item.dailyDemand !== undefined
        ? item.dailyDemand * 365
        : 0;
    const dailyDemand = item.dailyDemand !== undefined
      ? item.dailyDemand
      : annualUnits / 365;

    let revenueCents = 0n;
    if (item.annualRevenueUsd !== undefined) {
      revenueCents = toCentsBigInt(item.annualRevenueUsd);
    } else if (item.unitPriceUsd !== undefined) {
      revenueCents = toCentsBigInt(item.unitPriceUsd * annualUnits);
    } else if (item.unitCostUsd !== undefined) {
      revenueCents = toCentsBigInt(item.unitCostUsd * annualUnits);
    }

    const unitCostCents = item.unitCostUsd !== undefined ? toCentsBigInt(item.unitCostUsd) : 0n;
    const leadTimeDays = item.leadTimeDays ?? defaultLeadTimeDays;
    const onHandUnits = item.onHandUnits ?? 0;
    const onOrderUnits = item.onOrderUnits ?? 0;
    const moq = item.moq ?? 1;
    const bufferDays = item.bufferDays ?? defaultBufferDays;

    return {
      sku,
      name: item.name ?? null,
      revenueCents,
      unitCostCents,
      annualUnits: round2(annualUnits),
      dailyDemand: Math.round(dailyDemand * 10_000) / 10_000,
      demandStdDev: item.demandStdDev,
      leadTimeDays,
      onHandUnits,
      onOrderUnits,
      moq,
      bufferDays,
    };
  });

  // Deterministic descending sort by exact revenue cents, tie-break ascending SKU.
  enriched.sort((a, b) => {
    if (a.revenueCents !== b.revenueCents) {
      return a.revenueCents > b.revenueCents ? -1 : 1;
    }
    return a.sku.localeCompare(b.sku, 'en');
  });

  let totalRevenueCents = 0n;
  for (const row of enriched) {
    totalRevenueCents += row.revenueCents;
  }

  let cumCents = 0n;
  let totalDeadStockCents = 0n;
  let totalOverstockCents = 0n;
  let totalRecommendedPoCostCents = 0n;

  const classSummary = {
    A: { skuCount: 0, revenueCents: 0n },
    B: { skuCount: 0, revenueCents: 0n },
    C: { skuCount: 0, revenueCents: 0n },
  };
  const riskCounts = {
    critical: 0,
    reorder_now: 0,
    watch: 0,
    healthy: 0,
    no_demand: 0,
  };

  const results = enriched.map((row) => {
    const cumBefore = cumCents;
    cumCents += row.revenueCents;

    // Pre-increment Pareto ABC using exact BigInt cross-multiplication:
    //   cumBefore / totalRevenue < threshold / 100
    //   <=> cumBefore * 100n < totalRevenue * threshold
    let abcClass = 'C';
    if (totalRevenueCents > 0n && row.revenueCents > 0n) {
      const lhs = cumBefore * 100n;
      if (lhs < totalRevenueCents * aPct) {
        abcClass = 'A';
      } else if (lhs < totalRevenueCents * bPct) {
        abcClass = 'B';
      }
    }

    classSummary[abcClass].skuCount += 1;
    classSummary[abcClass].revenueCents += row.revenueCents;

    const useZScore =
      safetyStockMethod === 'z_score' &&
      row.demandStdDev !== undefined &&
      row.demandStdDev >= 0;

    const safetyStockUnits = row.dailyDemand <= 0
      ? 0
      : useZScore
        ? Math.ceil(zScore * row.demandStdDev * Math.sqrt(Math.max(0, row.leadTimeDays)))
        : Math.ceil(row.dailyDemand * row.bufferDays);

    const leadTimeDemand = Math.ceil(row.dailyDemand * row.leadTimeDays);
    const reorderPointUnits = row.dailyDemand <= 0 ? 0 : leadTimeDemand + safetyStockUnits;
    const inventoryPositionUnits = row.onHandUnits + row.onOrderUnits;
    const daysOfSupply = row.dailyDemand > 0 ? Math.round((inventoryPositionUnits / row.dailyDemand) * 10) / 10 : null;

    let stockoutRisk = 'healthy';
    if (row.dailyDemand <= 0) {
      stockoutRisk = 'no_demand';
    } else if (row.onHandUnits <= 0 || (daysOfSupply !== null && daysOfSupply < row.leadTimeDays)) {
      stockoutRisk = 'critical';
    } else if (inventoryPositionUnits <= reorderPointUnits) {
      stockoutRisk = 'reorder_now';
    } else if (inventoryPositionUnits <= Math.ceil(reorderPointUnits * 1.25)) {
      stockoutRisk = 'watch';
    }
    riskCounts[stockoutRisk] += 1;

    let recommendedPoUnits = 0;
    if (row.dailyDemand > 0 && inventoryPositionUnits <= reorderPointUnits) {
      const targetUnits = Math.ceil(row.dailyDemand * (row.leadTimeDays + targetCoverDays)) + safetyStockUnits;
      const deficit = Math.max(0, targetUnits - inventoryPositionUnits);
      recommendedPoUnits = deficit > 0 ? Math.max(deficit, row.moq) : 0;
    }
    const recommendedPoCostCents = BigInt(recommendedPoUnits) * row.unitCostCents;
    totalRecommendedPoCostCents += recommendedPoCostCents;

    const deadStockUnits = row.dailyDemand <= 0 && row.onHandUnits > 0 ? row.onHandUnits : 0;
    const deadStockCents = BigInt(deadStockUnits) * row.unitCostCents;
    totalDeadStockCents += deadStockCents;

    const maxHealthyUnits = row.dailyDemand > 0 ? Math.ceil(row.dailyDemand * overstockDays) : 0;
    const overstockUnits = row.dailyDemand > 0 && row.onHandUnits > maxHealthyUnits ? row.onHandUnits - maxHealthyUnits : 0;
    const overstockCents = BigInt(overstockUnits) * row.unitCostCents;
    totalOverstockCents += overstockCents;

    const revenueSharePct = totalRevenueCents > 0n
      ? Number((row.revenueCents * 10000n) / totalRevenueCents) / 100
      : 0;
    const cumulativeBeforePct = totalRevenueCents > 0n
      ? Number((cumBefore * 10000n) / totalRevenueCents) / 100
      : 0;
    const cumulativeAfterPct = totalRevenueCents > 0n
      ? Number((cumCents * 10000n) / totalRevenueCents) / 100
      : 0;

    return {
      sku: row.sku,
      name: row.name,
      abcClass,
      annualRevenueUsd: centsToUsd(row.revenueCents),
      revenueSharePct,
      cumulativeBeforePct,
      cumulativeAfterPct,
      dailyDemand: row.dailyDemand,
      leadTimeDays: row.leadTimeDays,
      onHandUnits: row.onHandUnits,
      onOrderUnits: row.onOrderUnits,
      inventoryPositionUnits,
      daysOfSupply,
      safetyStockMethodUsed: useZScore ? `z_score (${serviceLevelPct}%, z=${zScore})` : 'buffer_days',
      safetyStockUnits,
      reorderPointUnits,
      stockoutRisk,
      recommendedPoUnits,
      recommendedPoCostUsd: centsToUsd(recommendedPoCostCents),
      deadStockUnits,
      deadStockCapitalUsd: centsToUsd(deadStockCents),
      overstockUnits,
      overstockCapitalUsd: centsToUsd(overstockCents),
    };
  });

  const formatClass = (key) => ({
    skuCount: classSummary[key].skuCount,
    skuSharePct: enriched.length > 0 ? round2((classSummary[key].skuCount / enriched.length) * 100) : 0,
    annualRevenueUsd: centsToUsd(classSummary[key].revenueCents),
    revenueSharePct: totalRevenueCents > 0n
      ? round2((Number(classSummary[key].revenueCents) / Number(totalRevenueCents)) * 100)
      : 0,
  });

  return {
    config: {
      aThresholdPct,
      bThresholdPct,
      rule: 'pre-increment exact integer-cent cross-multiplication',
      safetyStockMethod,
      serviceLevelPct: safetyStockMethod === 'z_score' ? serviceLevelPct : null,
      defaultBufferDays,
      defaultLeadTimeDays,
      targetCoverDays,
      overstockDays,
    },
    summary: {
      totalSkus: enriched.length,
      totalAnnualRevenueUsd: centsToUsd(totalRevenueCents),
      classes: {
        A: formatClass('A'),
        B: formatClass('B'),
        C: formatClass('C'),
      },
      riskCounts,
      totalDeadStockCapitalUsd: centsToUsd(totalDeadStockCents),
      totalOverstockCapitalUsd: centsToUsd(totalOverstockCents),
      totalRecommendedPoCostUsd: centsToUsd(totalRecommendedPoCostCents),
    },
    items: results,
  };
}
