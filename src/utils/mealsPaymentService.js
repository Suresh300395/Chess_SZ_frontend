import { mealsPaymentAPI } from './api';

let razorpayScriptPromise = null;

const getCheckoutCollegeLogo = async () => {
    const logoUrl = `${window.location.origin}${import.meta.env.BASE_URL}ADITYA%20LOGO2.png`;
    if (window.location.protocol === 'https:' && !['localhost', '127.0.0.1'].includes(window.location.hostname)) {
        return logoUrl;
    }
    try {
        return await new Promise((resolve) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
                try {
                    const size = 128;
                    const canvas = document.createElement('canvas');
                    canvas.width = size;
                    canvas.height = size;
                    const ctx = canvas.getContext('2d');
                    if (!ctx) {
                        resolve(logoUrl);
                        return;
                    }
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(0, 0, size, size);
                    const pad = 10;
                    const maxW = size - pad * 2;
                    const maxH = size - pad * 2;
                    const scale = Math.min(maxW / (img.width || size), maxH / (img.height || size));
                    const drawW = (img.width || size) * scale;
                    const drawH = (img.height || size) * scale;
                    ctx.drawImage(img, (size - drawW) / 2, (size - drawH) / 2, drawW, drawH);
                    resolve(canvas.toDataURL('image/png'));
                } catch {
                    resolve(logoUrl);
                }
            };
            img.onerror = () => resolve(logoUrl);
            img.src = logoUrl;
        });
    } catch {
        return logoUrl;
    }
};

const loadRazorpayScript = () => {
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
 * Initiates a secure Razorpay checkout flow for student Meals Payment (Food Coupons).
 * 1. Backend creates order (verifying unpaid options for mobileNo & calculating authoritative amount).
 * 2. Opens Razorpay Checkout.
 * 3. Verifies signature & capture status with backend and issues EventMealCoupon records.
 */
export const processMealsCouponRazorpayPayment = async ({
    mealConfigId,
    mobileNo,
    participantName = '',
    organization = '',
    selections = [],
    onVerifying
}) => {
    const orderRes = await mealsPaymentAPI.createOrder({
        mealConfigId,
        mobileNo,
        participantName,
        organization,
        selections
    });
    const orderData = await orderRes.json();
    if (!orderRes.ok) {
        throw new Error(orderData.error || orderData.message || 'Failed to initiate meals payment order');
    }

    const [scriptLoaded, checkoutLogo] = await Promise.all([
        loadRazorpayScript(),
        getCheckoutCollegeLogo()
    ]);
    if (!scriptLoaded || !window.Razorpay) {
        throw new Error('Unable to load Razorpay Checkout. Please check your internet connection.');
    }

    return new Promise((resolve, reject) => {
        const options = {
            key: orderData.keyId,
            amount: orderData.amountPaise,
            currency: orderData.currency || 'INR',
            name: 'Aditya University Meals Payment',
            image: checkoutLogo,
            description: `${orderData.eventName || 'Event'} Meal Coupons (₹${orderData.amount})`,
            order_id: orderData.orderId,
            prefill: {
                name: orderData.participantName || '',
                contact: orderData.mobileNo || ''
            },
            notes: {
                module: 'meals_payment',
                eventName: orderData.eventName || '',
                mobileNo: orderData.mobileNo || '',
                participantName: orderData.participantName || '',
                mealKeys: (orderData.paidMealKeys || []).join(', ').slice(0, 250)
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
                    const verifyRes = await mealsPaymentAPI.verifyPayment({
                        razorpay_order_id: response.razorpay_order_id,
                        razorpay_payment_id: response.razorpay_payment_id,
                        razorpay_signature: response.razorpay_signature
                    });
                    const verifyData = await verifyRes.json();
                    if (!verifyRes.ok || !verifyData.verified) {
                        reject(new Error(verifyData.error || 'Meals payment verification failed'));
                        return;
                    }
                    resolve(verifyData);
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
