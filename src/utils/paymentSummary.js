export const computePaidFoodTotals = (paymentsData = {}) => {
    const onlineList = Array.isArray(paymentsData.onlinePayments) ? paymentsData.onlinePayments : [];
    const offlineList = Array.isArray(paymentsData.offlineFoodPayments) ? paymentsData.offlineFoodPayments : [];

    let onlinePaidTotal = 0;
    let onlinePaidCount = 0;
    for (const p of onlineList) {
        if (p?.status === 'PAID') {
            onlinePaidCount += 1;
            onlinePaidTotal += Number(p.actualAmount || p.chargedAmount || 0);
        }
    }

    let offlinePaidTotal = 0;
    let offlinePaidCount = 0;
    for (const p of offlineList) {
        if (p?.mealPaymentStatus === 'PAID') {
            offlinePaidCount += 1;
            offlinePaidTotal += Number(p.mealPaidAmount || p.mealTotalAmount || 0);
        } else if (p?.mealPaymentStatus === 'PARTIAL' && Number(p.mealPaidAmount || 0) > 0) {
            offlinePaidCount += 1;
            offlinePaidTotal += Number(p.mealPaidAmount || 0);
        }
    }

    return {
        onlinePaidTotal,
        onlinePaidCount,
        offlinePaidTotal,
        offlinePaidCount,
        combinedPaidTotal: onlinePaidTotal + offlinePaidTotal,
        combinedPaidCount: onlinePaidCount + offlinePaidCount
    };
};
