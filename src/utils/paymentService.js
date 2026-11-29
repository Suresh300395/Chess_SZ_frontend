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
    payerEmail = ''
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

    const scriptLoaded = await loadRazorpayScript();
    if (!scriptLoaded || !window.Razorpay) {
        throw new Error('Unable to load Razorpay Checkout. Please check your internet connection.');
    }

    return new Promise((resolve, reject) => {
        const options = {
            key: orderData.keyId,
            amount: orderData.amountPaise,
            currency: orderData.currency || 'INR',
            name: 'Aditya University Chess Tournament',
            description: orderData.isTestingMode
                ? `Meal Fee Testing (Actual: ₹${orderData.actualAmount})`
                : `Tournament Meal Fee (₹${orderData.actualAmount})`,
            order_id: orderData.orderId,
            prefill: {
                name: payerName || universityName || '',
                contact: payerContact || '',
                email: payerEmail || ''
            },
            notes: {
                universityName: universityName || '',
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
