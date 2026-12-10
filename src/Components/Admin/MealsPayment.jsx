import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
    Box,
    Typography,
    Paper,
    TextField,
    Button,
    Checkbox,
    Chip,
    CircularProgress,
    FormControl,
    InputLabel,
    Select,
    MenuItem,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    TablePagination,
    IconButton,
    Tooltip,
    InputAdornment,
    Backdrop,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions
} from '@mui/material';
import PaymentsIcon from '@mui/icons-material/Payments';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CurrencyRupeeIcon from '@mui/icons-material/CurrencyRupee';
import FreeBreakfastIcon from '@mui/icons-material/FreeBreakfast';
import LunchDiningIcon from '@mui/icons-material/LunchDining';
import DinnerDiningIcon from '@mui/icons-material/DinnerDining';
import PhoneAndroidIcon from '@mui/icons-material/PhoneAndroid';
import PrintIcon from '@mui/icons-material/Print';
import DownloadIcon from '@mui/icons-material/Download';
import RefreshIcon from '@mui/icons-material/Refresh';
import SyncIcon from '@mui/icons-material/Sync';
import SearchIcon from '@mui/icons-material/Search';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import TuneIcon from '@mui/icons-material/Tune';
import LockIcon from '@mui/icons-material/Lock';
import * as XLSX from 'xlsx';
import io from 'socket.io-client';
import { toast } from 'sonner';
import { foodTokenAPI, mealsPaymentAPI, SOCKET_URL } from '../../utils/api';
import { processMealsCouponRazorpayPayment } from '../../utils/mealsPaymentService';
import { printMultipleFoodTokens } from './FoodTokens/FoodTokenPrint';

const MEAL_META = [
    { key: 'breakfast', label: 'Breakfast', icon: <FreeBreakfastIcon sx={{ fontSize: 16 }} />, color: '#b45309', bg: '#fef3c7', border: '#fde68a' },
    { key: 'lunch', label: 'Lunch', icon: <LunchDiningIcon sx={{ fontSize: 16 }} />, color: '#047857', bg: '#dcfce7', border: '#86efac' },
    { key: 'dinner', label: 'Dinner', icon: <DinnerDiningIcon sx={{ fontSize: 16 }} />, color: '#1d4ed8', bg: '#dbeafe', border: '#93c5fd' }
];

const formatDisplayDate = (dateStr) => {
    if (!dateStr) return '—';
    const d = new Date(`${String(dateStr).split('T')[0]}T00:00:00`);
    if (Number.isNaN(d.getTime())) return String(dateStr);
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const getAllowedDaysFromConfig = (cfg) => {
    if (!cfg || !cfg.startDate || !cfg.endDate || cfg.endDate < cfg.startDate) return [];
    const prices = {
        breakfast: Number(cfg.mealPrices?.breakfast ?? 50),
        lunch: Number(cfg.mealPrices?.lunch ?? 100),
        dinner: Number(cfg.mealPrices?.dinner ?? 100)
    };
    const days = [];
    const cur = new Date(`${cfg.startDate}T00:00:00Z`);
    const end = new Date(`${cfg.endDate}T00:00:00Z`);
    if (Number.isNaN(cur.getTime()) || Number.isNaN(end.getTime())) return [];

    while (cur <= end && days.length < 31) {
        const iso = cur.toISOString().slice(0, 10);
        let toggles = { breakfast: true, lunch: true, dinner: true };
        let tag = 'Full Day';
        if (iso === cfg.startDate && iso === cfg.endDate) {
            toggles = cfg.startDateMeals || toggles;
            tag = 'Start & End';
        } else if (iso === cfg.startDate) {
            toggles = cfg.startDateMeals || toggles;
            tag = 'Starting Date';
        } else if (iso === cfg.endDate) {
            toggles = cfg.endDateMeals || toggles;
            tag = 'Ending Date';
        }
        const availableMeals = MEAL_META
            .filter(m => toggles[m.key] !== false)
            .map(m => ({ ...m, price: prices[m.key] }));
        if (availableMeals.length > 0) {
            days.push({ date: iso, tag, meals: availableMeals });
        }
        cur.setUTCDate(cur.getUTCDate() + 1);
    }
    return days;
};

const normalizeMobile10 = (val) => {
    const digits = String(val || '').replace(/\D/g, '');
    if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
    if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
    return digits.slice(0, 10);
};

const MealsPayment = () => {
    const [loading, setLoading] = useState(true);
    const [configs, setConfigs] = useState([]);
    const [selectedConfigId, setSelectedConfigId] = useState('');

    // Student & Mobile state
    const [mobileNo, setMobileNo] = useState('');
    const [participantName, setParticipantName] = useState('');
    const [organization, setOrganization] = useState('');
    const [checkingStatus, setCheckingStatus] = useState(false);
    const [paidMealKeys, setPaidMealKeys] = useState([]);
    const [checkedMobile, setCheckedMobile] = useState('');
    const [selectedKeys, setSelectedKeys] = useState([]);

    // Payment execution state
    const [paying, setPaying] = useState(false);
    const [verifyingPayment, setVerifyingPayment] = useState(false);
    const [syncing, setSyncing] = useState(false);
    const [justSyncedOrderIds, setJustSyncedOrderIds] = useState([]);
    const [printConfirmModal, setPrintConfirmModal] = useState({
        open: false,
        paymentId: '',
        mobileNo: '',
        couponCount: 0,
        confirming: false
    });

    // History state
    const [payments, setPayments] = useState([]);
    const [stats, setStats] = useState({ totalTransactions: 0, totalCollected: 0, totalMealsPaid: 0 });
    const [searchQuery, setSearchQuery] = useState('');
    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(10);

    useEffect(() => {
        if (!verifyingPayment) return undefined;
        const handleBeforeUnload = (e) => {
            e.preventDefault();
            e.returnValue = '';
        };
        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [verifyingPayment]);

    const loadData = useCallback(async (configIdOverride = null) => {
        try {
            const cfgRes = await foodTokenAPI.getMealsConfig();
            if (!cfgRes.ok) throw new Error('Failed to load assigned meal configs');
            const cfgData = await cfgRes.json();
            const list = Array.isArray(cfgData.configs) ? cfgData.configs : [];
            setConfigs(list);

            const effId = configIdOverride || (list.some(c => c._id === selectedConfigId) ? selectedConfigId : (list[0]?._id || ''));
            setSelectedConfigId(effId);

            if (effId) {
                const listRes = await mealsPaymentAPI.getList(effId);
                if (listRes.ok) {
                    const listData = await listRes.json();
                    setPayments(Array.isArray(listData.payments) ? listData.payments : []);
                    setStats(listData.stats || { totalTransactions: 0, totalCollected: 0, totalMealsPaid: 0 });
                }
            } else {
                setPayments([]);
                setStats({ totalTransactions: 0, totalCollected: 0, totalMealsPaid: 0 });
            }
        } catch (err) {
            console.error('Error loading Meals Payment data:', err);
            toast.error('Failed to load meals payment data.');
        } finally {
            setLoading(false);
        }
    }, [selectedConfigId]);

    useEffect(() => {
        let mounted = true;
        const init = async () => {
            try {
                const cfgRes = await foodTokenAPI.getMealsConfig();
                if (!cfgRes.ok) throw new Error('Failed to load assigned meal configs');
                const cfgData = await cfgRes.json();
                const list = Array.isArray(cfgData.configs) ? cfgData.configs : [];
                if (!mounted) return;
                setConfigs(list);
                const firstId = list[0]?._id || '';
                setSelectedConfigId(firstId);

                if (firstId) {
                    const listRes = await mealsPaymentAPI.getList(firstId);
                    if (listRes.ok && mounted) {
                        const listData = await listRes.json();
                        setPayments(Array.isArray(listData.payments) ? listData.payments : []);
                        setStats(listData.stats || { totalTransactions: 0, totalCollected: 0, totalMealsPaid: 0 });
                    }
                }
            } catch (err) {
                console.error('Error initializing Meals Payment:', err);
                toast.error('Failed to load meals payment data.');
            } finally {
                if (mounted) setLoading(false);
            }
        };
        init();

        const socket = io(SOCKET_URL);
        socket.on('foodTokenUpdated', () => {
            loadData();
        });
        return () => {
            mounted = false;
            socket.disconnect();
        };
    }, [loadData]);

    const activeConfig = useMemo(
        () => configs.find(c => c._id === selectedConfigId) || null,
        [configs, selectedConfigId]
    );

    const allowedDays = useMemo(
        () => getAllowedDaysFromConfig(activeConfig),
        [activeConfig]
    );

    const paidKeySet = useMemo(() => new Set(paidMealKeys), [paidMealKeys]);

    const allConfigKeys = useMemo(() => {
        const keys = [];
        allowedDays.forEach(d => {
            d.meals.forEach(m => keys.push(`${d.date}_${m.label}`));
        });
        return keys;
    }, [allowedDays]);

    const unpaidConfigKeys = useMemo(
        () => allConfigKeys.filter(k => !paidKeySet.has(k)),
        [allConfigKeys, paidKeySet]
    );

    const isMobileValid = useMemo(() => /^[6-9]\d{9}$/.test(mobileNo), [mobileNo]);

    const checkMobilePaymentStatus = useCallback(async (cfgId, mob, silent = false) => {
        if (!cfgId || !/^[6-9]\d{9}$/.test(mob)) {
            setPaidMealKeys([]);
            setCheckedMobile('');
            return;
        }
        setCheckingStatus(true);
        try {
            const res = await mealsPaymentAPI.getStatusByMobile(cfgId, mob);
            const data = await res.json();
            if (!res.ok) {
                if (!silent) toast.error(data.error || 'Failed to check mobile payment status.');
                return;
            }
            const paid = Array.isArray(data.paidMealKeys) ? data.paidMealKeys : [];
            setPaidMealKeys(paid);
            setCheckedMobile(mob);
            setParticipantName(data.participantName || '');
            setOrganization(data.organization || '');
            // Remove any newly discovered paid keys from current selection
            const paidSet = new Set(paid);
            setSelectedKeys(prev => prev.filter(k => !paidSet.has(k)));
        } catch (err) {
            if (!silent) toast.error(err.message || 'Unable to check mobile payment status.');
        } finally {
            setCheckingStatus(false);
        }
    }, []);

    // Auto-check when 10-digit valid mobile is entered or config changes
    useEffect(() => {
        if (selectedConfigId && isMobileValid) {
            checkMobilePaymentStatus(selectedConfigId, mobileNo, true);
        } else {
            setPaidMealKeys([]);
            setCheckedMobile('');
        }
    }, [selectedConfigId, mobileNo, isMobileValid, checkMobilePaymentStatus]);

    const handleConfigChange = async (newId) => {
        setSelectedConfigId(newId);
        setSelectedKeys([]);
        setPaidMealKeys([]);
        setCheckedMobile('');
        setPage(0);
        await loadData(newId);
    };

    const toggleKey = (key) => {
        if (paidKeySet.has(key)) return;
        setSelectedKeys(prev => (
            prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
        ));
    };

    const handleSelectAllUnpaid = () => {
        if (unpaidConfigKeys.length === 0) return;
        if (selectedKeys.length === unpaidConfigKeys.length) {
            setSelectedKeys([]);
        } else {
            setSelectedKeys(unpaidConfigKeys);
        }
    };

    const handleSelectTodayUnpaid = () => {
        const now = new Date();
        const istOffset = 5.5 * 60 * 60 * 1000;
        const todayStr = new Date(now.getTime() + istOffset).toISOString().slice(0, 10);
        const todayDay = allowedDays.find(d => d.date === todayStr);
        if (!todayDay) {
            toast.info('Today is outside this event config date range.');
            return;
        }
        const todayUnpaidKeys = todayDay.meals
            .map(m => `${todayDay.date}_${m.label}`)
            .filter(k => !paidKeySet.has(k));
        if (todayUnpaidKeys.length === 0) {
            toast.info('All meals for today are already paid for this mobile number.');
            return;
        }
        setSelectedKeys(todayUnpaidKeys);
    };

    const selectedPayableTotal = useMemo(() => {
        if (!activeConfig) return 0;
        const prices = {
            breakfast: Number(activeConfig.mealPrices?.breakfast ?? 50),
            lunch: Number(activeConfig.mealPrices?.lunch ?? 100),
            dinner: Number(activeConfig.mealPrices?.dinner ?? 100)
        };
        return selectedKeys.reduce((sum, key) => {
            if (paidKeySet.has(key)) return sum;
            const mealType = key.split('_')[1] || '';
            return sum + (prices[mealType.toLowerCase()] || 0);
        }, 0);
    }, [activeConfig, selectedKeys, paidKeySet]);

    const handleSyncPending = async () => {
        setSyncing(true);
        try {
            const res = await mealsPaymentAPI.syncPending(selectedConfigId);
            const data = await res.json();
            if (!res.ok || !data.success) {
                toast.error(data.error || 'Failed to sync pending meals payments.');
                return;
            }
            if ((data.updatedOrders || 0) > 0) {
                const syncedIds = Array.isArray(data.syncedOrders)
                    ? data.syncedOrders.map(s => s.orderId).filter(Boolean)
                    : [];
                setJustSyncedOrderIds(syncedIds);
                toast.success(data.message);
            } else {
                setJustSyncedOrderIds([]);
                toast.info(data.message);
            }
            await loadData(selectedConfigId);
            if (isMobileValid && selectedConfigId) {
                await checkMobilePaymentStatus(selectedConfigId, mobileNo, true);
            }
        } catch (err) {
            toast.error(err?.message || 'Failed to sync pending payments with Razorpay.');
        } finally {
            setSyncing(false);
        }
    };

    const handlePayViaRazorpay = async () => {
        if (!activeConfig) return;
        if (!isMobileValid) {
            toast.error('Please enter a valid 10-digit student mobile number.');
            return;
        }
        if (selectedKeys.length === 0) {
            toast.error('Please select at least one unpaid meal option.');
            return;
        }

        const selections = selectedKeys
            .filter(k => !paidKeySet.has(k))
            .map(k => {
                const [mealDate, mealType] = k.split('_');
                return { mealDate, mealType };
            });

        if (selections.length === 0) {
            toast.error('All selected meal options are already paid for this mobile number.');
            return;
        }

        setPaying(true);
        try {
            const result = await processMealsCouponRazorpayPayment({
                mealConfigId: activeConfig._id,
                mobileNo,
                participantName: participantName.trim() || `Student ${mobileNo}`,
                organization: organization.trim(),
                selections,
                onVerifying: () => setVerifyingPayment(true)
            });

            toast.success(`Payment successful (₹${result.amount})! ${result.coupons?.length || selections.length} coupon(s) issued.`);
            setSelectedKeys([]);
            await checkMobilePaymentStatus(activeConfig._id, mobileNo, true);
            await loadData(activeConfig._id);

            if (Array.isArray(result.printPayloads) && result.printPayloads.length > 0) {
                await printMultipleFoodTokens(result.printPayloads);
                if (result.paymentDocId) {
                    setPrintConfirmModal({
                        open: true,
                        paymentId: result.paymentDocId,
                        mobileNo,
                        couponCount: result.printPayloads.length,
                        confirming: false
                    });
                }
            }
        } catch (err) {
            if (err?.message === 'PAYMENT_CANCELLED') {
                toast.info('Payment was cancelled.');
            } else {
                toast.error(err?.message || 'Meals payment failed. Please try again.');
            }
        } finally {
            setVerifyingPayment(false);
            setPaying(false);
        }
    };

    const handlePrintPaymentCoupons = async (paymentRow) => {
        if (paymentRow?.printed) {
            toast.info('Coupons for this payment have already been printed.');
            return;
        }
        try {
            const res = await mealsPaymentAPI.getStatusByMobile(paymentRow.mealConfigId, paymentRow.mobileNo);
            const data = await res.json();
            if (!res.ok) {
                toast.error(data.error || 'Failed to load coupons for printing.');
                return;
            }
            const codeSet = new Set(paymentRow.issuedCouponCodes || []);
            const matched = (data.coupons || []).filter(c => codeSet.has(c.code));
            if (matched.length === 0) {
                toast.info('No active coupons found for this transaction.');
                return;
            }
            const payloads = matched.map(doc => ({
                code: doc.code,
                name: doc.participantName,
                identifier: doc.mobileNo || doc.organization || doc.eventName,
                teamOrSport: doc.organization || doc.eventName,
                block: '',
                room: '',
                mealType: doc.mealType,
                mealDate: doc.mealDate,
                eventName: doc.eventName,
                issuedAt: doc.issuedAt
            }));
            await printMultipleFoodTokens(payloads);
            setPrintConfirmModal({
                open: true,
                paymentId: paymentRow._id,
                mobileNo: paymentRow.mobileNo || '',
                couponCount: payloads.length,
                confirming: false
            });
        } catch (err) {
            toast.error(err?.message || 'Unable to print coupons.');
        }
    };

    const handleConfirmPrinted = async () => {
        if (!printConfirmModal.paymentId) return;
        setPrintConfirmModal(prev => ({ ...prev, confirming: true }));
        try {
            const markRes = await mealsPaymentAPI.markPrinted(printConfirmModal.paymentId);
            if (markRes.ok) {
                const markData = await markRes.json();
                if (markData?.payment) {
                    setPayments(prev => prev.map(p => (p._id === printConfirmModal.paymentId ? markData.payment : p)));
                }
                toast.success('Coupon marked as Printed.');
            } else {
                toast.error('Failed to mark coupon as printed.');
            }
        } catch (err) {
            toast.error(err?.message || 'Failed to update print status.');
        } finally {
            setPrintConfirmModal({ open: false, paymentId: '', mobileNo: '', couponCount: 0, confirming: false });
        }
    };

    const filteredPayments = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return payments;
        return payments.filter(p => (
            String(p.mobileNo || '').toLowerCase().includes(q) ||
            String(p.participantName || '').toLowerCase().includes(q) ||
            String(p.organization || '').toLowerCase().includes(q) ||
            String(p.orderId || '').toLowerCase().includes(q) ||
            String(p.paymentId || '').toLowerCase().includes(q)
        ));
    }, [payments, searchQuery]);

    const paginatedPayments = useMemo(() => {
        const start = page * rowsPerPage;
        return filteredPayments.slice(start, start + rowsPerPage);
    }, [filteredPayments, page, rowsPerPage]);

    const handleDownloadExcel = () => {
        if (filteredPayments.length === 0) {
            toast.info('No paid meals transactions to export.');
            return;
        }
        const rows = filteredPayments.map((r, idx) => ({
            'S.No': idx + 1,
            'Event Name': r.eventName || activeConfig?.eventName || '',
            'Student Mobile': r.mobileNo || '',
            'Student Name': r.participantName || `Student ${r.mobileNo}`,
            'University / Dept': r.organization || '',
            'Paid Meal Options': (r.paidMealKeys || []).map((k) => {
                const [d, m] = k.split('_');
                return `${formatDisplayDate(d)} (${m})`;
            }).join(', '),
            'Total Meals': Array.isArray(r.paidMealKeys) ? r.paidMealKeys.length : 0,
            'Amount (INR)': Number(r.amount || 0),
            'Razorpay Order ID': r.orderId || '',
            'Razorpay Payment ID': r.paymentId || '',
            'Status': r.status || 'PAID',
            'Confirmed Via': r.confirmedVia === 'SYNC' ? 'Synced' : 'Direct',
            'Coupon Print Status': r.printed ? 'Printed' : 'Not Printed',
            'Paid At': r.paidAt ? new Date(r.paidAt).toLocaleString('en-IN') : ''
        }));

        const worksheet = XLSX.utils.json_to_sheet(rows);
        worksheet['!cols'] = [
            { wch: 6 },
            { wch: 24 },
            { wch: 15 },
            { wch: 22 },
            { wch: 20 },
            { wch: 36 },
            { wch: 12 },
            { wch: 12 },
            { wch: 22 },
            { wch: 22 },
            { wch: 10 },
            { wch: 14 },
            { wch: 18 },
            { wch: 20 }
        ];
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, 'Paid Meals Transactions');

        const today = new Date().toISOString().slice(0, 10);
        XLSX.writeFile(workbook, `Paid_Meals_Transactions_${today}.xlsx`);
        toast.success(`Downloaded Excel (${filteredPayments.length} records).`);
    };

    if (loading) {
        return (
            <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh' }}>
                <CircularProgress />
            </Box>
        );
    }

    if (configs.length === 0) {
        return (
            <Box sx={{ maxWidth: 820, mx: 'auto', py: 4, px: 2 }}>
                <Paper sx={{ p: 4, borderRadius: 3, textAlign: 'center', border: '1px solid #e2e8f0' }}>
                    <TuneIcon sx={{ fontSize: 48, color: '#94a3b8', mb: 1.5 }} />
                    <Typography variant="h6" sx={{ fontWeight: 700, color: '#0f172a', mb: 0.75 }}>
                        No Meals Config Assigned
                    </Typography>
                    <Typography variant="body2" sx={{ color: '#64748b' }}>
                        Ask your SuperAdmin to configure an Event in <strong>Meals Config</strong> and assign your account to start collecting Razorpay meal payments.
                    </Typography>
                </Paper>
            </Box>
        );
    }

    const allOptionsPaid = isMobileValid && checkedMobile === mobileNo && allConfigKeys.length > 0 && unpaidConfigKeys.length === 0;

    return (
        <Box sx={{ maxWidth: 1200, mx: 'auto', pb: 4 }}>
            {/* Header */}
            <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 2, mb: 3 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                    <Box sx={{ p: 1.2, borderRadius: 2.5, bgcolor: '#eff6ff', color: '#0b5299', display: 'flex' }}>
                        <PaymentsIcon />
                    </Box>
                    <Box>
                        <Typography variant="h5" sx={{ fontWeight: 800, color: '#0f172a', lineHeight: 1.2 }}>
                            Meals Payment
                        </Typography>
                        <Typography variant="body2" sx={{ color: '#64748b' }}>
                            Collect secure one-time Razorpay meal coupon payments per student mobile number
                        </Typography>
                    </Box>
                </Box>

                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
                    <FormControl size="small" sx={{ minWidth: 260, bgcolor: '#ffffff' }}>
                        <InputLabel id="meals-payment-event-label">Assigned Event Config</InputLabel>
                        <Select
                            labelId="meals-payment-event-label"
                            value={selectedConfigId}
                            label="Assigned Event Config"
                            onChange={(e) => handleConfigChange(e.target.value)}
                            sx={{ borderRadius: 2, fontWeight: 600 }}
                        >
                            {configs.map(cfg => (
                                <MenuItem key={cfg._id} value={cfg._id}>
                                    {cfg.eventName} ({formatDisplayDate(cfg.startDate)} – {formatDisplayDate(cfg.endDate)})
                                </MenuItem>
                            ))}
                        </Select>
                    </FormControl>
                    <Button
                        variant="outlined"
                        size="small"
                        startIcon={<SyncIcon className={syncing ? 'spin' : ''} />}
                        onClick={handleSyncPending}
                        disabled={syncing || paying}
                        sx={{
                            textTransform: 'none',
                            fontWeight: 600,
                            borderRadius: 2,
                            borderColor: '#10b981',
                            color: '#047857',
                            bgcolor: '#ecfdf5',
                            height: 40,
                            px: 1.75,
                            '&:hover': { borderColor: '#059669', bgcolor: '#d1fae5' }
                        }}
                    >
                        {syncing ? 'Syncing...' : 'Sync Razorpay'}
                    </Button>
                    <Tooltip title="Refresh">
                        <IconButton onClick={() => loadData()} sx={{ border: '1px solid #e2e8f0', borderRadius: 2, bgcolor: '#ffffff' }}>
                            <RefreshIcon />
                        </IconButton>
                    </Tooltip>
                </Box>
            </Box>

            {/* KPI Summary Cards */}
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' }, gap: 2, mb: 3 }}>
                <Paper sx={{ p: 2.25, borderRadius: 3, border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Box>
                        <Typography variant="caption" sx={{ fontWeight: 700, color: '#64748b', letterSpacing: 0.5 }}>
                            PAID TRANSACTIONS
                        </Typography>
                        <Typography variant="h4" sx={{ fontWeight: 800, color: '#0f172a', mt: 0.5 }}>
                            {stats.totalTransactions || 0}
                        </Typography>
                        <Typography variant="caption" sx={{ color: '#059669', fontWeight: 600 }}>
                            {stats.totalMealsPaid || 0} Meal Coupons Paid
                        </Typography>
                    </Box>
                    <Box sx={{ p: 1.5, borderRadius: 2.5, bgcolor: '#eff6ff', color: '#0b5299' }}>
                        <ReceiptLongIcon />
                    </Box>
                </Paper>

                <Paper sx={{ p: 2.25, borderRadius: 3, border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Box>
                        <Typography variant="caption" sx={{ fontWeight: 700, color: '#64748b', letterSpacing: 0.5 }}>
                            TOTAL RAZORPAY COLLECTED
                        </Typography>
                        <Typography variant="h4" sx={{ fontWeight: 800, color: '#047857', mt: 0.5 }}>
                            ₹{Number(stats.totalCollected || 0).toLocaleString('en-IN')}
                        </Typography>
                        <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 600 }}>
                            Verified Online Meal Payments
                        </Typography>
                    </Box>
                    <Box sx={{ p: 1.5, borderRadius: 2.5, bgcolor: '#dcfce7', color: '#047857' }}>
                        <CurrencyRupeeIcon />
                    </Box>
                </Paper>

                <Paper sx={{ p: 2.25, borderRadius: 3, border: '1px solid #e2e8f0' }}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: '#64748b', letterSpacing: 0.5, display: 'block', mb: 1 }}>
                        EVENT PRICING RATES
                    </Typography>
                    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                        <Chip
                            size="small"
                            label={`Breakfast: ₹${activeConfig?.mealPrices?.breakfast ?? 50}`}
                            sx={{ bgcolor: '#fef3c7', color: '#b45309', fontWeight: 700 }}
                        />
                        <Chip
                            size="small"
                            label={`Lunch: ₹${activeConfig?.mealPrices?.lunch ?? 100}`}
                            sx={{ bgcolor: '#dcfce7', color: '#047857', fontWeight: 700 }}
                        />
                        <Chip
                            size="small"
                            label={`Dinner: ₹${activeConfig?.mealPrices?.dinner ?? 100}`}
                            sx={{ bgcolor: '#dbeafe', color: '#1d4ed8', fontWeight: 700 }}
                        />
                    </Box>
                </Paper>
            </Box>

            {/* Student Mobile Lookup & Razorpay Payment Card */}
            <Paper sx={{ p: { xs: 2, sm: 3 }, borderRadius: 3, border: '1px solid #e2e8f0', mb: 3 }}>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 1.5, mb: 2 }}>
                    <Box>
                        <Typography variant="h6" sx={{ fontWeight: 700, color: '#0f172a' }}>
                            Student Meal Payment — {activeConfig?.eventName}
                        </Typography>
                        <Typography variant="caption" sx={{ color: '#64748b' }}>
                            Valid Dates: {formatDisplayDate(activeConfig?.startDate)} → {formatDisplayDate(activeConfig?.endDate)} • Each meal option can only be paid once per mobile number
                        </Typography>
                    </Box>
                    <Box sx={{ display: 'flex', gap: 1 }}>
                        <Button
                            size="small"
                            variant="outlined"
                            onClick={handleSelectTodayUnpaid}
                            disabled={unpaidConfigKeys.length === 0}
                            sx={{ textTransform: 'none', fontWeight: 600, borderRadius: 2 }}
                        >
                            Select Today
                        </Button>
                        <Button
                            size="small"
                            variant="outlined"
                            onClick={handleSelectAllUnpaid}
                            disabled={unpaidConfigKeys.length === 0}
                            sx={{ textTransform: 'none', fontWeight: 600, borderRadius: 2 }}
                        >
                            {selectedKeys.length === unpaidConfigKeys.length && unpaidConfigKeys.length > 0 ? 'Clear All' : 'Select All Unpaid'}
                        </Button>
                    </Box>
                </Box>

                {/* Student Fields */}
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1.2fr 1.2fr 1fr' }, gap: 2, mb: 2.5 }}>
                    <TextField
                        label="Student Unique Mobile Number *"
                        placeholder="10-digit mobile number"
                        size="small"
                        value={mobileNo}
                        onChange={(e) => {
                            const nextMob = normalizeMobile10(e.target.value);
                            if (nextMob !== mobileNo) {
                                setMobileNo(nextMob);
                                setParticipantName('');
                                setOrganization('');
                                setSelectedKeys([]);
                            }
                        }}
                        error={mobileNo.length > 0 && !isMobileValid}
                        helperText={
                            mobileNo.length > 0 && !isMobileValid
                                ? 'Enter a valid 10-digit mobile number (starting with 6-9)'
                                : checkedMobile === mobileNo && isMobileValid
                                    ? `${paidMealKeys.length} option(s) already paid • ${unpaidConfigKeys.length} remaining`
                                    : 'Enter student 10-digit mobile number to load paid/unpaid meal options'
                        }
                        slotProps={{
                            input: {
                                startAdornment: (
                                    <InputAdornment position="start">
                                        <PhoneAndroidIcon fontSize="small" color="action" />
                                    </InputAdornment>
                                ),
                                endAdornment: checkingStatus ? (
                                    <InputAdornment position="end">
                                        <CircularProgress size={16} />
                                    </InputAdornment>
                                ) : null
                            }
                        }}
                    />
                    <TextField
                        label="Student / Participant Name (Optional)"
                        placeholder="Optional"
                        size="small"
                        value={participantName}
                        onChange={(e) => setParticipantName(e.target.value)}
                    />
                    <TextField
                        label="University / Team / Dept (Optional)"
                        placeholder="Optional"
                        size="small"
                        value={organization}
                        onChange={(e) => setOrganization(e.target.value)}
                    />
                </Box>

                {allOptionsPaid && (
                    <Box sx={{
                        mb: 2,
                        p: 1.5,
                        borderRadius: 2,
                        bgcolor: '#ecfdf5',
                        border: '1px solid #6ee7b7',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1
                    }}>
                        <CheckCircleIcon sx={{ color: '#059669', fontSize: 20 }} />
                        <Typography variant="body2" sx={{ color: '#065f46', fontWeight: 700 }}>
                            All meal options for mobile number {mobileNo} are already paid. Duplicate payments are blocked.
                        </Typography>
                    </Box>
                )}

                {/* Date-wise Meal Options */}
                <Box sx={{ border: '1px solid #e2e8f0', borderRadius: 2.5, overflow: 'hidden', mb: 2.5 }}>
                    {allowedDays.map((day, idx) => (
                        <Box
                            key={day.date}
                            sx={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                alignItems: 'center',
                                gap: 2,
                                px: 2,
                                py: 1.4,
                                borderBottom: idx < allowedDays.length - 1 ? '1px solid #f1f5f9' : 'none',
                                bgcolor: idx % 2 === 0 ? '#ffffff' : '#fafbfc'
                            }}
                        >
                            <Box sx={{ minWidth: 185, display: 'flex', alignItems: 'center', gap: 1 }}>
                                <Typography sx={{ fontWeight: 700, fontSize: '0.88rem', color: '#0f172a' }}>
                                    {formatDisplayDate(day.date)}
                                </Typography>
                                <Chip
                                    size="small"
                                    label={day.tag}
                                    sx={{ height: 22, fontSize: '0.7rem', fontWeight: 700, bgcolor: '#e0f2fe', color: '#0369a1' }}
                                />
                            </Box>

                            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.25 }}>
                                {day.meals.map(meal => {
                                    const key = `${day.date}_${meal.label}`;
                                    const isPaid = paidKeySet.has(key);
                                    const isChecked = isPaid || selectedKeys.includes(key);

                                    return (
                                        <Box
                                            key={key}
                                            onClick={() => !isPaid && toggleKey(key)}
                                            sx={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                gap: 0.75,
                                                px: 1.4,
                                                py: 0.55,
                                                borderRadius: 2,
                                                border: '1px solid',
                                                borderColor: isPaid
                                                    ? '#86efac'
                                                    : isChecked
                                                        ? '#0b5299'
                                                        : '#e2e8f0',
                                                bgcolor: isPaid
                                                    ? '#ecfdf5'
                                                    : isChecked
                                                        ? '#eff6ff'
                                                        : '#ffffff',
                                                cursor: isPaid ? 'not-allowed' : 'pointer',
                                                opacity: isPaid ? 0.92 : 1,
                                                transition: 'all 0.15s ease'
                                            }}
                                        >
                                            <Checkbox
                                                size="small"
                                                checked={isChecked}
                                                disabled={isPaid}
                                                sx={{
                                                    p: 0.25,
                                                    color: isPaid ? '#059669' : '#0b5299',
                                                    '&.Mui-checked': { color: isPaid ? '#059669' : '#0b5299' }
                                                }}
                                            />
                                            <Box sx={{ color: isPaid ? '#059669' : meal.color, display: 'flex' }}>
                                                {meal.icon}
                                            </Box>
                                            <Typography sx={{ fontSize: '0.84rem', fontWeight: 700, color: isPaid ? '#065f46' : '#1e293b' }}>
                                                {meal.label} ₹{meal.price}
                                            </Typography>
                                            {isPaid && (
                                                <Chip
                                                    size="small"
                                                    icon={<LockIcon sx={{ fontSize: '12px !important' }} />}
                                                    label="Paid"
                                                    sx={{
                                                        height: 20,
                                                        fontSize: '0.68rem',
                                                        fontWeight: 800,
                                                        bgcolor: '#10b981',
                                                        color: '#ffffff',
                                                        '& .MuiChip-icon': { color: '#ffffff' }
                                                    }}
                                                />
                                            )}
                                        </Box>
                                    );
                                })}
                            </Box>
                        </Box>
                    ))}
                </Box>

                {/* Bottom Action Bar */}
                <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 2 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
                        <Chip
                            icon={<CheckCircleIcon sx={{ fontSize: 16 }} />}
                            label={`${selectedKeys.length} Meal Option${selectedKeys.length === 1 ? '' : 's'} Selected`}
                            sx={{ bgcolor: '#eff6ff', color: '#0b5299', fontWeight: 700 }}
                        />
                        <Typography sx={{ fontWeight: 800, fontSize: '1.05rem', color: '#0f172a' }}>
                            Total Payable: ₹{selectedPayableTotal.toLocaleString('en-IN')}
                        </Typography>
                    </Box>

                    <Button
                        variant="contained"
                        size="large"
                        startIcon={paying ? <CircularProgress size={18} color="inherit" /> : <PaymentsIcon />}
                        disabled={!isMobileValid || selectedKeys.length === 0 || selectedPayableTotal <= 0 || paying || checkingStatus}
                        onClick={handlePayViaRazorpay}
                        sx={{
                            borderRadius: 2.5,
                            px: 3,
                            py: 1.1,
                            textTransform: 'none',
                            fontWeight: 700,
                            bgcolor: '#0b5299',
                            '&:hover': { bgcolor: '#083d73' },
                            boxShadow: '0 4px 14px rgba(11,82,153,0.28)'
                        }}
                    >
                        {paying
                            ? 'Processing Razorpay...'
                            : `Pay ₹${selectedPayableTotal.toLocaleString('en-IN')} via Razorpay`}
                    </Button>
                </Box>
            </Paper>

            {/* Paid Transactions History */}
            <Paper sx={{ p: { xs: 2, sm: 2.5 }, borderRadius: 3, border: '1px solid #e2e8f0' }}>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 2, mb: 2 }}>
                    <Box>
                        <Typography variant="h6" sx={{ fontWeight: 700, color: '#0f172a' }}>
                            Paid Meals Transactions
                        </Typography>
                        <Typography variant="caption" sx={{ color: '#64748b' }}>
                            Razorpay-verified student meal payments &amp; issued food coupons
                        </Typography>
                    </Box>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, flexWrap: 'wrap', width: { xs: '100%', sm: 'auto' } }}>
                        <TextField
                            size="small"
                            placeholder="Search mobile, name, order ID..."
                            value={searchQuery}
                            onChange={(e) => {
                                setSearchQuery(e.target.value);
                                setPage(0);
                            }}
                            sx={{ minWidth: { xs: '100%', sm: 260 }, flex: { xs: 1, sm: 'none' } }}
                            slotProps={{
                                input: {
                                    startAdornment: (
                                        <InputAdornment position="start">
                                            <SearchIcon fontSize="small" color="action" />
                                        </InputAdornment>
                                    )
                                }
                            }}
                        />
                        <Button
                            variant="contained"
                            size="small"
                            startIcon={<DownloadIcon />}
                            onClick={handleDownloadExcel}
                            disabled={filteredPayments.length === 0}
                            sx={{
                                textTransform: 'none',
                                fontWeight: 700,
                                borderRadius: 2,
                                height: 40,
                                px: 2,
                                bgcolor: '#059669',
                                '&:hover': { bgcolor: '#047857' }
                            }}
                        >
                            Download Excel
                        </Button>
                    </Box>
                </Box>

                <TableContainer sx={{ border: '1px solid #e2e8f0', borderRadius: 2 }}>
                    <Table size="small">
                        <TableHead sx={{ bgcolor: '#f8fafc' }}>
                            <TableRow>
                                <TableCell sx={{ fontWeight: 700, color: '#334155' }}>Student &amp; Mobile</TableCell>
                                <TableCell sx={{ fontWeight: 700, color: '#334155' }}>Paid Meal Options</TableCell>
                                <TableCell sx={{ fontWeight: 700, color: '#334155' }}>Razorpay Order / Payment</TableCell>
                                <TableCell align="right" sx={{ fontWeight: 700, color: '#334155' }}>Amount</TableCell>
                                <TableCell align="center" sx={{ fontWeight: 700, color: '#334155' }}>Status</TableCell>
                                <TableCell align="center" sx={{ fontWeight: 700, color: '#334155' }}>Coupons</TableCell>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {paginatedPayments.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={6} align="center" sx={{ py: 4, color: '#64748b' }}>
                                        No paid meals transactions found for this event.
                                    </TableCell>
                                </TableRow>
                            ) : (
                                paginatedPayments.map((row) => {
                                    const isJustSynced = justSyncedOrderIds.includes(row.orderId);
                                    const isSynced = row.confirmedVia === 'SYNC' || isJustSynced;
                                    return (
                                    <TableRow
                                        key={row._id}
                                        hover
                                        sx={isJustSynced ? {
                                            bgcolor: '#ecfeff',
                                            '& td:first-of-type': { borderLeft: '4px solid #0891b2' }
                                        } : undefined}
                                    >
                                        <TableCell>
                                            <Typography sx={{ fontWeight: 700, fontSize: '0.86rem', color: '#0f172a' }}>
                                                {row.participantName || `Student ${row.mobileNo}`}
                                            </Typography>
                                            <Typography variant="caption" sx={{ color: '#475569', display: 'block' }}>
                                                {row.mobileNo}{row.organization ? ` • ${row.organization}` : ''}
                                            </Typography>
                                        </TableCell>
                                        <TableCell>
                                            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, maxWidth: 340 }}>
                                                {(row.paidMealKeys || []).map((k) => {
                                                    const [d, m] = k.split('_');
                                                    return (
                                                        <Chip
                                                            key={k}
                                                            size="small"
                                                            label={`${formatDisplayDate(d)} • ${m}`}
                                                            sx={{ height: 22, fontSize: '0.7rem', fontWeight: 600, bgcolor: '#eff6ff', color: '#1e40af' }}
                                                        />
                                                    );
                                                })}
                                            </Box>
                                        </TableCell>
                                        <TableCell>
                                            <Typography variant="caption" sx={{ fontFamily: 'monospace', display: 'block', color: '#0f172a', fontWeight: 600 }}>
                                                {row.orderId}
                                            </Typography>
                                            <Typography variant="caption" sx={{ fontFamily: 'monospace', color: '#64748b' }}>
                                                {row.paymentId || '—'}
                                            </Typography>
                                        </TableCell>
                                        <TableCell align="right">
                                            <Typography sx={{ fontWeight: 800, color: '#047857' }}>
                                                ₹{Number(row.amount || 0).toLocaleString('en-IN')}
                                            </Typography>
                                        </TableCell>
                                        <TableCell align="center">
                                            <Box sx={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 0.5 }}>
                                                <Chip
                                                    size="small"
                                                    label={row.status || 'PAID'}
                                                    sx={{ fontWeight: 800, fontSize: '0.7rem', bgcolor: '#dcfce7', color: '#15803d' }}
                                                />
                                                {isSynced && (
                                                    <Tooltip
                                                        title={
                                                            row.syncedAt
                                                                ? `Confirmed from Pending via Sync on ${new Date(row.syncedAt).toLocaleString('en-IN')}`
                                                                : 'Confirmed from Pending via Razorpay Sync'
                                                        }
                                                    >
                                                        <Chip
                                                            size="small"
                                                            icon={<SyncIcon sx={{ fontSize: '12px !important' }} />}
                                                            label={isJustSynced ? 'Just Synced' : 'Synced'}
                                                            sx={{
                                                                height: 20,
                                                                fontSize: '0.66rem',
                                                                fontWeight: 700,
                                                                bgcolor: '#e0f2fe',
                                                                color: '#0369a1',
                                                                border: '1px solid #bae6fd',
                                                                '& .MuiChip-icon': { color: '#0369a1' }
                                                            }}
                                                        />
                                                    </Tooltip>
                                                )}
                                            </Box>
                                        </TableCell>
                                        <TableCell align="center">
                                            <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
                                                {row.printed ? (
                                                    <Tooltip
                                                        title={
                                                            row.printedAt
                                                                ? `Printed by ${row.printedBy || 'Admin'} at ${new Date(row.printedAt).toLocaleString('en-IN')} (Reprint disabled)`
                                                                : 'Already Printed (Reprint disabled)'
                                                        }
                                                    >
                                                        <Chip
                                                            size="small"
                                                            icon={<CheckCircleIcon sx={{ fontSize: '13px !important' }} />}
                                                            label="Printed"
                                                            sx={{
                                                                height: 22,
                                                                fontSize: '0.68rem',
                                                                fontWeight: 700,
                                                                bgcolor: '#dcfce7',
                                                                color: '#15803d',
                                                                '& .MuiChip-icon': { color: '#15803d' }
                                                            }}
                                                        />
                                                    </Tooltip>
                                                ) : (
                                                    <>
                                                        <Chip
                                                            size="small"
                                                            label="Not Printed"
                                                            sx={{
                                                                height: 22,
                                                                fontSize: '0.68rem',
                                                                fontWeight: 700,
                                                                bgcolor: '#fef3c7',
                                                                color: '#b45309'
                                                            }}
                                                        />
                                                        <Tooltip title="Print Meal Coupons">
                                                            <IconButton size="small" color="primary" onClick={() => handlePrintPaymentCoupons(row)}>
                                                                <PrintIcon fontSize="small" />
                                                            </IconButton>
                                                        </Tooltip>
                                                    </>
                                                )}
                                            </Box>
                                        </TableCell>
                                    </TableRow>
                                    );
                                })
                            )}
                        </TableBody>
                    </Table>
                </TableContainer>

                <TablePagination
                    component="div"
                    count={filteredPayments.length}
                    page={page}
                    onPageChange={(_, newPage) => setPage(newPage)}
                    rowsPerPage={rowsPerPage}
                    onRowsPerPageChange={(e) => {
                        setRowsPerPage(parseInt(e.target.value, 10));
                        setPage(0);
                    }}
                    rowsPerPageOptions={[10, 25, 50]}
                />
            </Paper>

            {/* Print Confirmation Dialog */}
            <Dialog
                open={printConfirmModal.open}
                onClose={() => !printConfirmModal.confirming && setPrintConfirmModal(prev => ({ ...prev, open: false }))}
                maxWidth="xs"
                fullWidth
            >
                <DialogTitle sx={{ fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 1 }}>
                    <PrintIcon color="primary" />
                    Confirm Coupon Print
                </DialogTitle>
                <DialogContent>
                    <Typography variant="body2" sx={{ color: '#475569' }}>
                        Did <strong>{printConfirmModal.couponCount}</strong> meal coupon(s) for mobile{' '}
                        <strong>{printConfirmModal.mobileNo}</strong> print successfully?
                    </Typography>
                    <Typography variant="caption" sx={{ color: '#64748b', display: 'block', mt: 1 }}>
                        Click <strong>Yes, Printed</strong> only after the thermal print completes. If you cancelled the print preview, click <strong>No / Cancelled</strong> to keep it as Not Printed.
                    </Typography>
                </DialogContent>
                <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
                    <Button
                        variant="outlined"
                        disabled={printConfirmModal.confirming}
                        onClick={() => setPrintConfirmModal({ open: false, paymentId: '', mobileNo: '', couponCount: 0, confirming: false })}
                        sx={{ textTransform: 'none', fontWeight: 600, borderRadius: 2 }}
                    >
                        No / Cancelled
                    </Button>
                    <Button
                        variant="contained"
                        disabled={printConfirmModal.confirming}
                        onClick={handleConfirmPrinted}
                        sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2, bgcolor: '#059669', '&:hover': { bgcolor: '#047857' } }}
                    >
                        {printConfirmModal.confirming ? 'Updating...' : 'Yes, Printed'}
                    </Button>
                </DialogActions>
            </Dialog>

            {/* Payment Verification Loader Overlay */}
            <Backdrop
                open={verifyingPayment}
                sx={{
                    zIndex: (theme) => theme.zIndex.modal + 20,
                    bgcolor: 'rgba(15, 23, 42, 0.78)',
                    backdropFilter: 'blur(4px)',
                    p: 2
                }}
            >
                <Paper
                    elevation={8}
                    sx={{
                        maxWidth: 420,
                        width: '100%',
                        p: { xs: 3, sm: 3.5 },
                        borderRadius: 3.5,
                        textAlign: 'center',
                        bgcolor: '#ffffff',
                        border: '1px solid #e2e8f0'
                    }}
                >
                    <CircularProgress size={44} thickness={4.2} sx={{ color: '#0b5299', mb: 2 }} />
                    <Typography variant="h6" sx={{ fontWeight: 700, color: '#0f172a', mb: 1 }}>
                        Confirming Meals Payment...
                    </Typography>
                    <Typography variant="body2" sx={{ color: '#475569', mb: 2 }}>
                        Verifying Razorpay transaction and issuing food coupons. Please wait.
                    </Typography>
                    <Box
                        sx={{
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: 1.25,
                            bgcolor: '#fffbeb',
                            border: '1px solid #fcd34d',
                            borderRadius: 2,
                            p: 1.5,
                            textAlign: 'left'
                        }}
                    >
                        <WarningAmberIcon sx={{ color: '#d97706', fontSize: 22, mt: 0.1, flexShrink: 0 }} />
                        <Typography variant="caption" sx={{ color: '#92400e', fontWeight: 700, lineHeight: 1.45 }}>
                            Do NOT refresh, press Back, or close this page until the payment confirmation response is received.
                        </Typography>
                    </Box>
                </Paper>
            </Backdrop>
        </Box>
    );
};

export default MealsPayment;
