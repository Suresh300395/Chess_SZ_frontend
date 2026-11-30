import { paymentAPI } from './api';

/* global __PAYMENT_TESTING__ */
export const IS_PAYMENT_TESTING = Boolean(
    typeof __PAYMENT_TESTING__ !== 'undefined'
        ? __PAYMENT_TESTING__
        : String(import.meta.env.VITE_PAYMENT_TESTING || '').trim().toLowerCase() === 'true'
);

export const getEffectivePayableAmount = (actualAmount) => {
    const cleanActual = Number(actualAmount) || 0;
    if (cleanActual <= 0) return 0;
    return IS_PAYMENT_TESTING ? 1 : cleanActual;
};

let razorpayScriptPromise = null;

const getCheckoutFaviconLogo = async () => {
    const fallbackUrl = `${window.location.origin}${import.meta.env.BASE_URL}Circle_Logo_White.png`;
    try {
        const iconEl = document.querySelector('link[rel~="icon"]');
        const iconUrl = iconEl?.href || fallbackUrl;
        const response = await fetch(iconUrl);
        if (!response.ok) return iconUrl;
        const blob = await response.blob();
        return await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : iconUrl);
            reader.onerror = () => resolve(iconUrl);
            reader.readAsDataURL(blob);
        });
    } catch {
        return fallbackUrl;
    }
};

export const loadRazorpayScript = () => {
    if (typeof window !== 'undefined' && window.Razorpay) {
        return Promise.resolve(true);
    }
    if (razorpayScriptPromise) return razorpayScriptPromise;

    razorpayScriptPromise = new Promise((resolve) => {
        const script = document.createElement('script');
        script.src = 'https://checkout.razorpay.com/v1/checkout.js';
        script.async = true;
        script.onload = () => resolve(true);
        script.onerror = () => {
            razorpayScriptPromise = null;
            resolve(false);
        };
        document.body.appendChild(script);
    });
    return razorpayScriptPromise;
};

/**
 * Initiates a secure Razorpay checkout flow:
 * 1. Backend creates order (calculating actual meal cost or ₹1 in testing mode).
 * 2. Opens Razorpay Checkout.
 * 3. Verifies payment signature & capture status with backend.
 */
export const processOnlineMealPayment = async ({
    universityName,
    players,
    commonPlayerDetails,
    payerName = '',
    payerContact = '',
    payerEmail = '',
    onVerifying
}) => {
    const orderRes = await paymentAPI.createOrder({
        universityName,
        players,
        commonPlayerDetails,
        payerContact,
        payerEmail,
        testingMode: IS_PAYMENT_TESTING
    });
    const orderData = await orderRes.json();
    if (!orderRes.ok) {
        throw new Error(orderData.error || orderData.message || 'Failed to initiate payment order');
    }

    const [scriptLoaded, checkoutLogo] = await Promise.all([
        loadRazorpayScript(),
        getCheckoutFaviconLogo()
    ]);
    if (!scriptLoaded || !window.Razorpay) {
        throw new Error('Unable to load Razorpay Checkout. Please check your internet connection.');
    }

    const playerNamesNote = (Array.isArray(players) ? players : [])
        .map(p => String(p?.playerName || '').trim())
        .filter(Boolean)
        .join(', ')
        .slice(0, 250);
    const aiuIdsNote = (Array.isArray(players) ? players : [])
        .map(p => String(p?.aiuId || '').trim() || 'N/A')
        .join(', ')
        .slice(0, 250);

    return new Promise((resolve, reject) => {
        const options = {
            key: orderData.keyId,
            amount: orderData.amountPaise,
            currency: orderData.currency || 'INR',
            name: 'Aditya University Chess Tournament',
            image: checkoutLogo,
            description: orderData.isTestingMode
                ? `Chess Tournament Meal Fee Testing (Actual: ₹${orderData.actualAmount})`
                : `Chess Tournament Meal Fee (₹${orderData.actualAmount})`,
            order_id: orderData.orderId,
            prefill: {
                name: payerName || universityName || '',
                contact: payerContact || '',
                email: payerEmail || ''
            },
            notes: {
                universityName: universityName || '',
                playerName: playerNamesNote,
                aiuId: aiuIdsNote,
                testingMode: String(Boolean(orderData.isTestingMode))
            },
            theme: {
                color: '#0b5299'
            },
            modal: {
                ondismiss: () => {
                    reject(new Error('PAYMENT_CANCELLED'));
                }
            },
            handler: async (response) => {
                onVerifying?.();
                try {
                    const verifyRes = await paymentAPI.verifyPayment({
                        razorpay_order_id: response.razorpay_order_id,
                        razorpay_payment_id: response.razorpay_payment_id,
                        razorpay_signature: response.razorpay_signature
                    });
                    const verifyData = await verifyRes.json();
                    if (!verifyRes.ok || !verifyData.verified) {
                        reject(new Error(verifyData.error || 'Payment verification failed'));
                        return;
                    }
                    resolve({
                        orderId: verifyData.orderId,
                        paymentId: verifyData.paymentId,
                        actualAmount: verifyData.actualAmount,
                        chargedAmount: verifyData.chargedAmount,
                        isTestingMode: verifyData.isTestingMode
                    });
                } catch (err) {
                    reject(err);
                }
            }
        };

        const rzp = new window.Razorpay(options);
        rzp.on('payment.failed', (resp) => {
            reject(new Error(resp?.error?.description || 'Payment failed. Please try again.'));
        });
        rzp.open();
    });
};
