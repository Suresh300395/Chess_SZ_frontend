import React, { useState } from 'react';
import {
    Box, Typography, Button, Card, CardContent, Divider, Avatar, Chip,
    CircularProgress, Alert, Stack
} from '@mui/material';
import ArrowBackIosNewIcon from '@mui/icons-material/ArrowBackIosNew';
import PaymentsIcon from '@mui/icons-material/Payments';
import AccountBalanceWalletIcon from '@mui/icons-material/AccountBalanceWallet';
import RestaurantIcon from '@mui/icons-material/Restaurant';
import FastfoodIcon from '@mui/icons-material/Fastfood';
import StorefrontIcon from '@mui/icons-material/Storefront';
import CreditCardIcon from '@mui/icons-material/CreditCard';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import InfoIcon from '@mui/icons-material/Info';
import DownloadIcon from '@mui/icons-material/Download';
import ReceiptIcon from '@mui/icons-material/Receipt';
import { toast } from 'sonner';
import { formatDateDDMMYYYY } from '../../utils/dateUtils';
import { downloadCautionDepositPDF, downloadMealPaymentReceiptPDF } from '../../utils/exportUtils';

const PaymentDetails = ({ onBack, dashData, user }) => {
    const [downloadingCautionReceipt, setDownloadingCautionReceipt] = useState(false);
    const [downloadingMealReceipt, setDownloadingMealReceipt] = useState(false);

    const cd = dashData?.cautionDeposit || {};
    const mp = dashData?.mealPayment || {};
    const acc = dashData?.accommodation || {};
    const playerDetails = dashData?.details || {};

    const isCoachUser = dashData?.userType === 'coach' || user?.role === 'coach';
    const isCautionPaid = Boolean(cd.paid && cd.amount > 0);
    const isCautionRefunded = cd.refundStatus === 'Refunded' || cd.refundStatus === 'Refund Completed';
    const mealPaidValue = Number(mp.paidAmount ?? (mp.paid ? mp.amount : 0) ?? 0);
    const isMealPaid = Boolean(mp.paid && mealPaidValue > 0);
    const displayMealsCount = mp.paidMealsCount > 0 ? mp.paidMealsCount : (mp.optedMealsCount || 0);
    const isMealWilling = String(mp.foodWilling || '').trim().toLowerCase() === 'yes' || isMealPaid;
    const isOnlineMealMode = String(mp.mode || '').trim().toLowerCase() === 'online';
    const totalPaidAmount = (isCautionPaid ? Number(cd.amount) : 0) + (isMealPaid ? mealPaidValue : 0);

    const currentName = String(playerDetails?.name || user?.name || '').trim().toLowerCase();
    const currentPhone = String(playerDetails?.mobileNo || user?.mobile || '').trim();
    const payerName = String(cd.paidBy || '').trim().toLowerCase();
    const payerPhone = String(cd.paidByPhone || '').trim();

    const isCautionPayer = (typeof cd.isPayer === 'boolean')
        ? cd.isPayer
        : Boolean(
            (payerName && currentName && payerName === currentName) ||
            (payerPhone && currentPhone && (payerPhone === currentPhone || (payerPhone.length >= 10 && currentPhone.length >= 10 && payerPhone.slice(-10) === currentPhone.slice(-10))))
        );

    const formatDateTime = (dateStr) => {
        if (!dateStr) return 'N/A';
        try {
            const d = new Date(dateStr);
            if (isNaN(d.getTime())) return formatDateDDMMYYYY(dateStr);
            return d.toLocaleString('en-IN', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });
        } catch {
            return formatDateDDMMYYYY(dateStr);
        }
    };

    const handleDownloadCautionReceipt = async () => {
        if (!isCautionPaid || downloadingCautionReceipt) return;
        try {
            setDownloadingCautionReceipt(true);
            toast.info('Generating Caution Deposit receipt PDF...', { id: 'cd-receipt-toast' });
            await downloadCautionDepositPDF({
                amount: cd.amount,
                receiptNo: cd.receiptNo,
                paidBy: cd.paidBy || playerDetails?.name || user?.name || 'Participant',
                paidByRole: cd.paidByRole || (dashData?.userType === 'coach' || user?.role === 'coach' ? 'Coach' : 'Player'),
                paidByPhone: cd.paidByPhone || playerDetails?.mobileNo || user?.mobile || '',
                paymentMode: cd.paymentMode || 'Cash',
                roomNumber: cd.roomNumber || acc?.roomNumber || playerDetails?.roomNumber || '',
                building: cd.building || acc?.hostelName || acc?.building || '',
                universityName: cd.universityName || playerDetails?.university || user?.university || '',
                paidAt: cd.paidAt,
                refundStatus: cd.refundStatus,
                refundedAt: cd.refundedAt,
                isCoach: dashData?.userType === 'coach' || user?.role === 'coach'
            });
            toast.success('Caution Deposit receipt downloaded successfully!', { id: 'cd-receipt-toast' });
        } catch (err) {
            console.error('Error generating caution receipt PDF:', err);
            toast.error('Failed to generate receipt PDF. Please try again.', { id: 'cd-receipt-toast' });
        } finally {
            setDownloadingCautionReceipt(false);
        }
    };

    const handleDownloadMealReceipt = async () => {
        if (!isMealPaid || downloadingMealReceipt) return;
        try {
            setDownloadingMealReceipt(true);
            toast.info('Generating Food Token payment receipt PDF...', { id: 'meal-receipt-toast' });
            await downloadMealPaymentReceiptPDF({
                amount: mealPaidValue,
                receiptNo: mp.receiptNo,
                universityName: mp.universityName || playerDetails?.university || user?.university || '',
                playerName: mp.playerName || playerDetails?.name || user?.name || '',
                mobileNo: mp.mobileNo || playerDetails?.mobileNo || user?.mobile || '',
                mode: mp.mode,
                orderId: mp.orderId,
                paymentId: mp.paymentId,
                collectedBy: mp.collectedBy,
                paidAt: mp.paidAt,
                optedMealsCount: displayMealsCount
            });
            toast.success('Food Token receipt downloaded successfully!', { id: 'meal-receipt-toast' });
        } catch (err) {
            console.error('Error generating meal receipt PDF:', err);
            toast.error('Failed to generate receipt PDF. Please try again.', { id: 'meal-receipt-toast' });
        } finally {
            setDownloadingMealReceipt(false);
        }
    };

    return (
        <Box sx={{ width: '100%', pb: 4 }}>
            {/* Top Navigation & Header */}
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 3, flexWrap: 'wrap', gap: 2 }}>
                <Button
                    variant="outlined"
                    startIcon={<ArrowBackIosNewIcon sx={{ fontSize: 14 }} />}
                    onClick={onBack}
                    sx={{
                        textTransform: 'none',
                        color: '#0f766e',
                        borderColor: '#99f6e4',
                        bgcolor: '#ffffff',
                        fontWeight: 700,
                        borderRadius: 2,
                        px: 2,
                        py: 0.8,
                        '&:hover': {
                            borderColor: '#0f766e',
                            bgcolor: '#f0fdfa'
                        }
                    }}
                >
                    Back to Dashboard
                </Button>

                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Chip
                        icon={<PaymentsIcon sx={{ fontSize: '18px !important', color: '#0f766e !important' }} />}
                        label={`Total Paid: ₹${totalPaidAmount.toLocaleString('en-IN')}`}
                        sx={{
                            fontWeight: 800,
                            fontSize: '14px',
                            py: 2.2,
                            px: 1.5,
                            bgcolor: '#f0fdf4',
                            color: '#166534',
                            border: '1px solid #86efac'
                        }}
                    />
                </Box>
            </Box>

            {/* Page Title Hero Card */}
            <Card sx={{
                borderRadius: 3,
                border: '1px solid #ccfbf1',
                bgcolor: 'linear-gradient(135deg, #f0fdfa 0%, #ffffff 100%)',
                boxShadow: '0 4px 20px rgba(15, 118, 110, 0.06)',
                mb: 3.5,
                p: { xs: 2.5, sm: 3 }
            }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                    <Avatar sx={{
                        bgcolor: '#0f766e',
                        width: 56,
                        height: 56,
                        borderRadius: 2.5,
                        boxShadow: '0 4px 12px rgba(15, 118, 110, 0.25)'
                    }}>
                        <ReceiptIcon sx={{ fontSize: 32, color: '#ffffff' }} />
                    </Avatar>
                    <Box>
                        <Typography variant="h5" fontWeight="800" color="#0f172a" sx={{ lineHeight: 1.2 }}>
                            Payments &amp; Receipts
                        </Typography>
                        <Typography variant="body2" color="#64748b" sx={{ mt: 0.5 }}>
                            Verified payment statements and downloadable official PDF receipts for Caution Deposit &amp; Food Tokens.
                        </Typography>
                    </Box>
                </Box>
            </Card>

            {/* Grid of 2 Detailed Receipt Cards (for Coaches, display only paid cards) */}
            {isCoachUser && !isMealPaid && !isCautionPaid ? (
                <Card sx={{ borderRadius: 3, border: '1px solid #e2e8f0', p: 4, textAlign: 'center', bgcolor: '#ffffff' }}>
                    <PaymentsIcon sx={{ fontSize: 48, color: '#94a3b8', mb: 1 }} />
                    <Typography variant="h6" fontWeight="700" color="#334155">
                        No Paid Payments Found
                    </Typography>
                    <Typography variant="body2" color="#64748b" sx={{ mt: 0.5 }}>
                        Payment information will appear here once Food Token or Caution Deposit payments are completed.
                    </Typography>
                </Card>
            ) : (
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: (isCoachUser && !(isMealPaid && isCautionPaid)) ? '1fr' : '1fr 1fr' }, gap: 3 }}>

                {/* 1. Food Token Payment Section */}
                {(!isCoachUser || isMealPaid) && (
                <Card sx={{
                    borderRadius: 3,
                    border: isMealPaid ? '1px solid #86efac' : (isMealWilling ? '1px solid #fde68a' : '1px solid #e2e8f0'),
                    bgcolor: '#ffffff',
                    boxShadow: '0 4px 16px rgba(0,0,0,0.04)',
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column'
                }}>
                    <Box sx={{
                        p: 2.5,
                        bgcolor: isMealPaid ? '#f0fdf4' : (isMealWilling ? '#fffbeb' : '#f8fafc'),
                        borderBottom: '1px solid #e2e8f0',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center'
                    }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                            <Avatar sx={{
                                bgcolor: !isMealWilling ? '#94a3b8' : (isMealPaid ? (isOnlineMealMode ? '#2563eb' : '#059669') : '#d97706'),
                                width: 44,
                                height: 44,
                                borderRadius: 2
                            }}>
                                {isOnlineMealMode ? <CreditCardIcon /> : <FastfoodIcon />}
                            </Avatar>
                            <Box>
                                <Typography variant="h6" fontWeight="bold" color="#1e293b" sx={{ lineHeight: 1.2 }}>
                                    Food Tokens Payment
                                </Typography>
                                <Typography variant="caption" color="#64748b">
                                    {!isMealWilling
                                        ? 'Food tokens not opted'
                                        : isOnlineMealMode ? 'Online Razorpay Payment' : 'Desk Collection (Cash / Offline)'}
                                </Typography>
                            </Box>
                        </Box>
                        <Chip
                            icon={isMealPaid ? <CheckCircleIcon sx={{ fontSize: '16px !important', color: '#166534 !important' }} /> : <AccessTimeIcon sx={{ fontSize: '16px !important' }} />}
                            label={
                                !isMealWilling
                                    ? 'Not Opted'
                                    : isMealPaid
                                        ? 'PAID'
                                        : 'PENDING AT DESK'
                            }
                            size="small"
                            sx={{
                                fontWeight: 800,
                                bgcolor: !isMealWilling ? '#f1f5f9' : (isMealPaid ? '#dcfce7' : '#fef3c7'),
                                color: !isMealWilling ? '#64748b' : (isMealPaid ? '#166534' : '#b45309'),
                                border: !isMealWilling ? '1px solid #cbd5e1' : (isMealPaid ? '1px solid #86efac' : '1px solid #fde68a')
                            }}
                        />
                    </Box>

                    <CardContent sx={{ p: 3, flexGrow: 1, display: 'flex', flexDirection: 'column' }}>
                        {!isMealWilling ? (
                            <Box sx={{ p: 4, textAlign: 'center', bgcolor: '#f8fafc', borderRadius: 2, border: '1px solid #e2e8f0', my: 'auto' }}>
                                <RestaurantIcon sx={{ fontSize: 44, color: '#94a3b8', mb: 1 }} />
                                <Typography variant="subtitle1" fontWeight="700" color="#334155">
                                    Meal Facility Not Opted
                                </Typography>
                                <Typography variant="body2" color="#64748b" sx={{ mt: 0.5 }}>
                                    You selected "No" for food coupons during registration.
                                </Typography>
                            </Box>
                        ) : isMealPaid ? (
                            /* Meal Paid (Online or Offline) */
                            <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                                <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, mb: 2.5 }}>
                                    <Typography variant="h3" fontWeight="800" color="#16a34a">
                                        ₹{mealPaidValue.toLocaleString('en-IN')}
                                    </Typography>
                                    <Typography variant="subtitle1" fontWeight="700" color="#16a34a">
                                        Paid ({isOnlineMealMode ? 'Online' : 'Offline'})
                                    </Typography>
                                </Box>

                                {/* Key-Value Details Grid */}
                                <Box sx={{
                                    bgcolor: '#f8fafc',
                                    p: 2.5,
                                    borderRadius: 2.5,
                                    border: '1px solid #e2e8f0',
                                    mb: 3
                                }}>
                                    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
                                        <Box>
                                            <Typography variant="caption" color="#64748b" display="block">Participant</Typography>
                                            <Typography variant="body2" fontWeight="700" color="#1e293b">
                                                {mp.playerName || playerDetails?.name || user?.name || 'Participant'}
                                            </Typography>
                                        </Box>
                                        <Box>
                                            <Typography variant="caption" color="#64748b" display="block">Opted Meals</Typography>
                                            <Typography variant="body2" fontWeight="700" color="#1e293b">
                                                {displayMealsCount} Meals
                                            </Typography>
                                        </Box>
                                        <Box>
                                            <Typography variant="caption" color="#64748b" display="block">Payment Mode</Typography>
                                            <Typography variant="body2" fontWeight="600" color="#1e293b">
                                                {isOnlineMealMode ? 'Online (Razorpay)' : 'Cash / Desk Collection'}
                                            </Typography>
                                        </Box>
                                        <Box>
                                            <Typography variant="caption" color="#64748b" display="block">
                                                {isOnlineMealMode ? 'Payment ID' : 'Collected By'}
                                            </Typography>
                                            <Typography variant="body2" fontWeight="600" color="#1e293b">
                                                {isOnlineMealMode ? (mp.paymentId || 'N/A') : (mp.collectedBy || 'Admin Desk')}
                                            </Typography>
                                        </Box>
                                        {mp.orderId && (
                                            <Box>
                                                <Typography variant="caption" color="#64748b" display="block">Order ID</Typography>
                                                <Typography variant="body2" fontWeight="600" color="#0b5299" sx={{ fontFamily: 'monospace' }}>
                                                    {mp.orderId}
                                                </Typography>
                                            </Box>
                                        )}
                                        <Box>
                                            <Typography variant="caption" color="#64748b" display="block">Receipt / Ref No</Typography>
                                            <Typography variant="body2" fontWeight="700" color="#0b5299">
                                                {mp.receiptNo || (mp.paymentId ? `FT-${mp.paymentId.replace(/^pay_/, '').slice(-8).toUpperCase()}` : 'FT-DESK')}
                                            </Typography>
                                        </Box>
                                        {mp.paidAt && (
                                            <Box sx={{ gridColumn: { sm: 'span 2' } }}>
                                                <Typography variant="caption" color="#64748b" display="block">Payment Date &amp; Time</Typography>
                                                <Typography variant="body2" color="#334155">
                                                    {formatDateTime(mp.paidAt)}
                                                </Typography>
                                            </Box>
                                        )}
                                    </Box>
                                </Box>

                                <Box sx={{ mt: 'auto' }}>
                                    <Button
                                        variant="contained"
                                        fullWidth
                                        disabled={downloadingMealReceipt}
                                        startIcon={downloadingMealReceipt ? <CircularProgress size={18} sx={{ color: '#fff' }} /> : <DownloadIcon />}
                                        onClick={handleDownloadMealReceipt}
                                        sx={{
                                            bgcolor: '#059669',
                                            color: '#ffffff',
                                            fontWeight: 700,
                                            textTransform: 'none',
                                            py: 1.25,
                                            borderRadius: 2,
                                            fontSize: '14px',
                                            boxShadow: '0 4px 12px rgba(5, 150, 105, 0.25)',
                                            '&:hover': { bgcolor: '#047857' }
                                        }}
                                    >
                                        {downloadingMealReceipt ? 'Generating Receipt...' : 'Download Food Token Receipt (PDF)'}
                                    </Button>
                                </Box>
                            </Box>
                        ) : (
                            /* Meal Pending (Offline Desk Payment) */
                            <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                                <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, mb: 2 }}>
                                    <Typography variant="h3" fontWeight="800" color="#d97706">
                                        ₹{Number(mp.amount || 0).toLocaleString('en-IN')}
                                    </Typography>
                                    <Typography variant="subtitle1" fontWeight="700" color="#d97706">
                                        Payable at Desk
                                    </Typography>
                                </Box>

                                <Box sx={{
                                    bgcolor: '#fffbeb',
                                    p: 2.5,
                                    borderRadius: 2.5,
                                    border: '1px solid #fde68a',
                                    mb: 3
                                }}>
                                    <Typography variant="body2" color="#92400e" sx={{ mb: 1.5, fontWeight: 600 }}>
                                        You opted for Offline Desk Payment during registration for {mp.optedMealsCount || 0} meals.
                                    </Typography>
                                    <Divider sx={{ my: 1.5, borderColor: '#fed7aa' }} />
                                    <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.25 }}>
                                        <InfoIcon sx={{ fontSize: 20, color: '#d97706', mt: 0.2, flexShrink: 0 }} />
                                        <Typography variant="caption" color="#78350f" sx={{ lineHeight: 1.55 }}>
                                            Please pay <strong>₹{Number(mp.amount || 0).toLocaleString('en-IN')}</strong> in cash at the registration / food desk to receive and activate your meal tokens. Once desk in-charge confirms payment, your official receipt will be generated here automatically.
                                        </Typography>
                                    </Box>
                                </Box>

                                <Button
                                    variant="outlined"
                                    fullWidth
                                    disabled
                                    startIcon={<AccessTimeIcon />}
                                    sx={{
                                        mt: 'auto',
                                        py: 1.25,
                                        borderRadius: 2,
                                        fontWeight: 700,
                                        textTransform: 'none',
                                        color: '#94a3b8',
                                        borderColor: '#cbd5e1'
                                    }}
                                >
                                    Receipt Available After Desk Payment
                                </Button>
                            </Box>
                        )}
                    </CardContent>
                </Card>
                )}

                {/* 2. Caution Deposit Section */}
                {(!isCoachUser || isCautionPaid) && (
                <Card sx={{
                    borderRadius: 3,
                    border: isCautionPaid ? '1px solid #86efac' : '1px solid #e2e8f0',
                    bgcolor: '#ffffff',
                    boxShadow: '0 4px 16px rgba(0,0,0,0.04)',
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column'
                }}>
                    <Box sx={{
                        p: 2.5,
                        bgcolor: isCautionPaid ? '#f0fdf4' : '#f8fafc',
                        borderBottom: '1px solid #e2e8f0',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center'
                    }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                            <Avatar sx={{
                                bgcolor: isCautionPaid ? '#16a34a' : '#94a3b8',
                                width: 44,
                                height: 44,
                                borderRadius: 2
                            }}>
                                <AccountBalanceWalletIcon />
                            </Avatar>
                            <Box>
                                <Typography variant="h6" fontWeight="bold" color="#1e293b" sx={{ lineHeight: 1.2 }}>
                                    {(dashData?.userType === 'coach' || user?.role === 'coach') ? 'Coach Caution Deposit' : 'Caution Deposit'}
                                </Typography>
                                <Typography variant="caption" color="#64748b">
                                    Refundable Security Deposit
                                </Typography>
                            </Box>
                        </Box>
                        <Chip
                            icon={isCautionPaid ? <CheckCircleIcon sx={{ fontSize: '16px !important', color: '#166534 !important' }} /> : <AccessTimeIcon sx={{ fontSize: '16px !important' }} />}
                            label={
                                isCautionRefunded
                                    ? 'REFUND SUCCESSFUL'
                                    : isCautionPaid ? 'PAID' : 'UNPAID'
                            }
                            size="small"
                            sx={{
                                fontWeight: 800,
                                bgcolor: isCautionPaid ? '#dcfce7' : '#f1f5f9',
                                color: isCautionPaid ? '#166534' : '#64748b',
                                border: isCautionPaid ? '1px solid #86efac' : '1px solid #cbd5e1'
                            }}
                        />
                    </Box>

                    <CardContent sx={{ p: 3, flexGrow: 1, display: 'flex', flexDirection: 'column' }}>
                        {isCautionRefunded ? (
                            <Box sx={{
                                flexGrow: 1,
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                justifyContent: 'center',
                                textAlign: 'center',
                                py: 5,
                                px: 3,
                                bgcolor: '#f0fdf4',
                                borderRadius: 3,
                                border: '1px solid #bbf7d0',
                                my: 'auto'
                            }}>
                                <Box sx={{
                                    width: 84,
                                    height: 84,
                                    borderRadius: '50%',
                                    bgcolor: '#dcfce7',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    mb: 2,
                                    boxShadow: '0 6px 20px rgba(22, 163, 74, 0.16)'
                                }}>
                                    <CheckCircleIcon sx={{ fontSize: 54, color: '#16a34a' }} />
                                </Box>
                                <Typography variant="h5" fontWeight="800" color="#15803d" sx={{ mb: 0.75 }}>
                                    Refund Successful
                                </Typography>
                                <Typography variant="h4" fontWeight="900" color="#0f172a" sx={{ mb: 1 }}>
                                    ₹{Number(cd.amount || 0).toLocaleString('en-IN')}
                                </Typography>
                                <Typography variant="body2" color="#475569" sx={{ maxWidth: 320 }}>
                                    Caution deposit has been successfully refunded.
                                </Typography>
                            </Box>
                        ) : isCautionPaid ? (
                            <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                                <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, mb: 2.5 }}>
                                    <Typography variant="h3" fontWeight="800" color="#16a34a">
                                        ₹{Number(cd.amount || 0).toLocaleString('en-IN')}
                                    </Typography>
                                    <Typography variant="subtitle1" fontWeight="700" color="#16a34a">
                                        Paid
                                    </Typography>
                                </Box>

                                {/* Key-Value Details Grid */}
                                <Box sx={{
                                    bgcolor: '#f8fafc',
                                    p: 2.5,
                                    borderRadius: 2.5,
                                    border: '1px solid #e2e8f0',
                                    mb: 2.5
                                }}>
                                    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
                                        <Box>
                                            <Typography variant="caption" color="#64748b" display="block">Receipt No</Typography>
                                            <Typography variant="body1" fontWeight="800" color="#0b5299">
                                                {cd.receiptNo || 'N/A'}
                                            </Typography>
                                        </Box>
                                        <Box>
                                            <Typography variant="caption" color="#64748b" display="block">Deposit Amount</Typography>
                                            <Typography variant="body2" fontWeight="700" color="#1e293b">
                                                ₹{Number(cd.amount || 0).toLocaleString('en-IN')}
                                            </Typography>
                                        </Box>
                                        <Box>
                                            <Typography variant="caption" color="#64748b" display="block">Paid By</Typography>
                                            <Typography variant="body2" fontWeight="600" color="#1e293b">
                                                {cd.paidBy || playerDetails?.name || user?.name || 'Participant'}
                                            </Typography>
                                        </Box>
                                        <Box>
                                            <Typography variant="caption" color="#64748b" display="block">Payment Mode</Typography>
                                            <Typography variant="body2" fontWeight="600" color="#1e293b">
                                                {cd.paymentMode || 'Cash'}
                                            </Typography>
                                        </Box>
                                        <Box>
                                            <Typography variant="caption" color="#64748b" display="block">Room / Hostel</Typography>
                                            <Typography variant="body2" fontWeight="600" color="#1e293b">
                                                {cd.roomNumber ? `Room ${cd.roomNumber}` : (acc.roomNumber ? `Room ${acc.roomNumber}` : 'Hostel Room')}
                                            </Typography>
                                        </Box>
                                        <Box>
                                            <Typography variant="caption" color="#64748b" display="block">University</Typography>
                                            <Typography variant="body2" fontWeight="600" color="#1e293b">
                                                {cd.universityName || playerDetails?.university || user?.university || '—'}
                                            </Typography>
                                        </Box>
                                        {cd.paidAt && (
                                            <Box sx={{ gridColumn: { sm: 'span 2' } }}>
                                                <Typography variant="caption" color="#64748b" display="block">Paid Date &amp; Time</Typography>
                                                <Typography variant="body2" color="#334155">
                                                    {formatDateTime(cd.paidAt)}
                                                </Typography>
                                            </Box>
                                        )}
                                    </Box>
                                </Box>

                                {/* Refund Policy Alert */}
                                <Box sx={{
                                    bgcolor: '#f0fdf4',
                                    p: 2,
                                    borderRadius: 2,
                                    border: '1px solid #bbf7d0',
                                    mb: 3,
                                    display: 'flex',
                                    alignItems: 'flex-start',
                                    gap: 1.25
                                }}>
                                    <InfoIcon sx={{ fontSize: 20, color: '#16a34a', mt: 0.2, flexShrink: 0 }} />
                                    <Typography variant="caption" color="#334155" sx={{ lineHeight: 1.55 }}>
                                        Caution deposit of <strong>₹{Number(cd.amount || 0).toLocaleString('en-IN')}</strong> is <strong>100% refundable</strong> at the time of vacating the hostel room and returning keys, subject to room clearance and no property damage.
                                    </Typography>
                                </Box>

                                {(isCautionPayer || isCoachUser) && (
                                    <Box sx={{ mt: 'auto' }}>
                                        <Button
                                            variant="contained"
                                            fullWidth
                                            disabled={downloadingCautionReceipt}
                                            startIcon={downloadingCautionReceipt ? <CircularProgress size={18} sx={{ color: '#fff' }} /> : <DownloadIcon />}
                                            onClick={handleDownloadCautionReceipt}
                                            sx={{
                                                bgcolor: '#059669',
                                                color: '#ffffff',
                                                fontWeight: 700,
                                                textTransform: 'none',
                                                py: 1.25,
                                                borderRadius: 2,
                                                fontSize: '14px',
                                                boxShadow: '0 4px 12px rgba(5, 150, 105, 0.25)',
                                                '&:hover': { bgcolor: '#047857' }
                                            }}
                                        >
                                            {downloadingCautionReceipt ? 'Generating Receipt...' : 'Download Caution Deposit Receipt (PDF)'}
                                        </Button>
                                    </Box>
                                )}
                            </Box>
                        ) : (
                            <Box sx={{ p: 4, textAlign: 'center', bgcolor: '#f8fafc', borderRadius: 2, border: '1px solid #e2e8f0', my: 'auto' }}>
                                <AccountBalanceWalletIcon sx={{ fontSize: 44, color: '#94a3b8', mb: 1 }} />
                                <Typography variant="subtitle1" fontWeight="700" color="#334155">
                                    Caution Deposit Unpaid
                                </Typography>
                                <Typography variant="body2" color="#64748b" sx={{ mt: 0.5 }}>
                                    Caution deposit of ₹2,000 has not been received yet. Please pay at the hostel reception counter.
                                </Typography>
                            </Box>
                        )}
                    </CardContent>
                </Card>
                )}

            </Box>
            )}
        </Box>
    );
};

export default PaymentDetails;
