import React, { useState, useEffect, useMemo } from 'react';
import {
    Box,
    Typography,
    Paper,
    Card,
    CardContent,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    Chip,
    TextField,
    InputAdornment,
    IconButton,
    Button,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    FormControl,
    InputLabel,
    Select,
    MenuItem,
    CircularProgress,
    Tooltip,
    Divider,
    TablePagination
} from '@mui/material';
import AccountBalanceWalletIcon from '@mui/icons-material/AccountBalanceWallet';
import CreditCardIcon from '@mui/icons-material/CreditCard';
import RestaurantMenuIcon from '@mui/icons-material/RestaurantMenu';
import SecurityIcon from '@mui/icons-material/Security';
import SearchIcon from '@mui/icons-material/Search';
import ClearIcon from '@mui/icons-material/Clear';
import RefreshIcon from '@mui/icons-material/Refresh';
import SyncIcon from '@mui/icons-material/Sync';
import DownloadIcon from '@mui/icons-material/Download';
import VisibilityIcon from '@mui/icons-material/Visibility';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import FilterListIcon from '@mui/icons-material/FilterList';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import PaymentsIcon from '@mui/icons-material/Payments';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import HotelIcon from '@mui/icons-material/Hotel';
import io from 'socket.io-client';
import { toast } from 'sonner';

import { paymentAPI, SOCKET_URL } from '../../utils/api';
import { AnimatedCard, AnimatedText } from '../animations';

const sumOfflineCollected = (records) => records.reduce(
    (acc, p) => {
        if (p.mealPaymentStatus === 'PAID') {
            acc.count += 1;
            acc.total += Number(p.mealTotalAmount || 0);
        } else if (p.mealPaymentStatus === 'PARTIAL' && Number(p.mealPaidAmount || 0) > 0) {
            acc.count += 1;
            acc.total += Number(p.mealPaidAmount || 0);
        }
        return acc;
    },
    { total: 0, count: 0 }
);

const MEAL_ORDER = { Breakfast: 0, Lunch: 1, Dinner: 2 };
const MEAL_PRICES = { Breakfast: 50, Lunch: 100, Dinner: 100 };

const formatShortMealDate = (dateStr) => {
    if (!dateStr) return '—';
    const d = new Date(`${String(dateStr).split('T')[0]}T00:00:00`);
    if (Number.isNaN(d.getTime())) return String(dateStr);
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const groupMealKeysByDate = (mealKeys = []) => {
    const byDate = new Map();
    for (const raw of (Array.isArray(mealKeys) ? mealKeys : [])) {
        const key = String(raw || '').trim();
        const idx = key.lastIndexOf('_');
        if (idx <= 0) continue;
        const date = key.slice(0, idx);
        const mealRaw = key.slice(idx + 1).toLowerCase();
        const meal = mealRaw.charAt(0).toUpperCase() + mealRaw.slice(1);
        if (!MEAL_PRICES[meal]) continue;
        if (!byDate.has(date)) byDate.set(date, new Set());
        byDate.get(date).add(meal);
    }
    return Array.from(byDate.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, mealSet]) => {
            const meals = Array.from(mealSet).sort((a, b) => (MEAL_ORDER[a] ?? 9) - (MEAL_ORDER[b] ?? 9));
            const amount = meals.reduce((sum, m) => sum + (MEAL_PRICES[m] || 0), 0);
            return { date, meals, amount };
        });
};

const getOfflineDisplayAmount = (item) => (
    (item?.mealPaymentStatus === 'PAID' || item?.mealPaymentStatus === 'PARTIAL')
        ? Number(item?.mealPaidAmount || item?.mealTotalAmount || 0)
        : Number(item?.mealTotalAmount || 0)
);

const Payments = () => {
    // Data state
    const [loading, setLoading] = useState(true);
    const [syncing, setSyncing] = useState(false);
    const [summary, setSummary] = useState({
        grandTotalCollected: 0,
        foodTokenOnline: { totalAmount: 0, paidCount: 0, totalOrders: 0 },
        foodTokenOffline: { paidTotal: 0, paidCount: 0, pendingTotal: 0, pendingCount: 0 },
        cautionDeposit: { totalCollected: 0, totalRefunded: 0, netHolding: 0, paidCount: 0, refundedCount: 0, pendingRefundCount: 0 }
    });
    const [onlinePayments, setOnlinePayments] = useState([]);
    const [offlineFoodPayments, setOfflineFoodPayments] = useState([]);
    const [cautionDeposits, setCautionDeposits] = useState([]);

    // Filters
    // 1. Primary Filter: 'food_tokens' | 'caution_deposit' | 'all'
    const [categoryFilter, setCategoryFilter] = useState('food_tokens');
    // 2. Secondary Filter for Food Tokens: 'all' | 'online' | 'offline'
    const [foodModeFilter, setFoodModeFilter] = useState('all');
    // 3. Secondary Filter for Caution Deposit: 'all' | 'team' | 'coach'
    const [cautionTargetFilter, setCautionTargetFilter] = useState('all');
    // 4. Status Filter: 'all' | 'PAID' | 'PENDING' | 'FAILED' / 'Refunded'
    const [statusFilter, setStatusFilter] = useState('all');
    // 5. Search query
    const [searchQuery, setSearchQuery] = useState('');

    // Pagination
    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(10);

    // Detail Modal State
    const [detailModalOpen, setDetailModalOpen] = useState(false);
    const [selectedDetail, setSelectedDetail] = useState(null);
    const [detailType, setDetailType] = useState(''); // 'online' | 'offline' | 'caution'

    // Fetch payments overview
    const fetchPayments = async (quiet = false) => {
        if (!quiet) setLoading(true);
        try {
            const res = await paymentAPI.getAll();
            const data = await res.json();
            if (res.ok && data.success) {
                setSummary(data.summary || {});
                setOnlinePayments(data.onlinePayments || []);
                setOfflineFoodPayments(data.offlineFoodPayments || []);
                setCautionDeposits(data.cautionDeposits || []);
            } else {
                toast.error(data.error || 'Failed to load payments data');
            }
        } catch (err) {
            console.error('Error fetching payments:', err);
            toast.error(err.message || 'Failed to load payments data');
        } finally {
            if (!quiet) setLoading(false);
        }
    };

    const handleSyncRazorpay = async () => {
        setSyncing(true);
        try {
            const res = await paymentAPI.syncPending();
            const data = await res.json();
            if (!res.ok || !data.success) {
                toast.error(data.error || 'Failed to sync pending payments with Razorpay');
                return;
            }
            const totalUpdated = (data.updatedOrders || 0) + (data.updatedPlayers || 0);
            if (totalUpdated > 0) {
                toast.success(data.message);
            } else {
                toast.info(data.message);
            }
            await fetchPayments(true);
        } catch (err) {
            console.error('Error syncing payments:', err);
            toast.error(err.message || 'Failed to sync payments with Razorpay');
        } finally {
            setSyncing(false);
        }
    };

    useEffect(() => {
        fetchPayments();

        // Socket for live updates
        try {
            const socket = io(SOCKET_URL, { reconnectionAttempts: 3, timeout: 5000 });
            socket.on('foodTokenUpdated', () => fetchPayments(true));
            socket.on('cautionDepositUpdated', () => fetchPayments(true));
            return () => socket.disconnect();
        } catch {
            // Socket optional
        }
    }, []);

    // Reset pagination when any filter changes
    useEffect(() => {
        setPage(0);
    }, [categoryFilter, foodModeFilter, cautionTargetFilter, statusFilter, searchQuery]);

    // Copy helper
    const handleCopy = (text, label = 'ID') => {
        if (!text) return;
        navigator.clipboard.writeText(text);
        toast.success(`${label} copied to clipboard!`);
    };

    // Filtered data calculation
    const filteredRecords = useMemo(() => {
        const query = searchQuery.trim().toLowerCase();

        // 1. Food Tokens Records
        let foodList = [];
        if (categoryFilter === 'food_tokens' || categoryFilter === 'all') {
            // Online food payments
            if (foodModeFilter === 'all' || foodModeFilter === 'online') {
                const onlineMapped = onlinePayments.map(p => ({
                    ...p,
                    recordType: 'online',
                    searchableText: `${p.orderId || ''} ${p.paymentId || ''} ${p.universityName || ''} ${(p.playersSummary || []).map(x => `${x.playerName} ${x.mobileNo}`).join(' ')}`.toLowerCase()
                }));
                foodList.push(...onlineMapped);
            }
            // Offline food payments
            if (foodModeFilter === 'all' || foodModeFilter === 'offline') {
                const offlineMapped = offlineFoodPayments.map(p => ({
                    ...p,
                    recordType: 'offline',
                    searchableText: `${p.universityName || ''} ${p.playerName || ''} ${p.mobileNo || ''} ${p.aiuId || ''} ${p.mealCollectedBy || ''}`.toLowerCase()
                }));
                foodList.push(...offlineMapped);
            }

            // Apply status filter for food tokens: default ('all') shows only paid collections matching KPI cards
            if (statusFilter === 'all') {
                foodList = foodList.filter(item => {
                    if (item.recordType === 'online') {
                        return item.status === 'PAID';
                    }
                    return item.mealPaymentStatus === 'PAID' ||
                        (item.mealPaymentStatus === 'PARTIAL' && Number(item.mealPaidAmount || 0) > 0);
                });
            } else {
                const targetStatus = statusFilter.toUpperCase();
                foodList = foodList.filter(item => {
                    if (item.recordType === 'online') {
                        return item.status === targetStatus;
                    }
                    return item.mealPaymentStatus === targetStatus;
                });
            }
        }

        // 2. Caution Deposit Records (Team caution deposits only)
        let cautionList = [];
        if (categoryFilter === 'caution_deposit' || categoryFilter === 'all') {
            cautionList = cautionDeposits
                .filter(cd => (cd.targetType || 'team').toLowerCase() !== 'coach')
                .map(cd => ({
                    ...cd,
                    recordType: 'caution',
                    searchableText: `${cd.universityName || ''} ${cd.paidBy?.name || ''} ${cd.paidBy?.phone || ''} ${cd.receiptNo || ''} ${cd.collectedBy || ''} ${cd.notes || ''}`.toLowerCase()
                }));

            // Filter by status
            if (statusFilter !== 'all') {
                cautionList = cautionList.filter(cd => {
                    const st = statusFilter.toLowerCase();
                    if (st === 'paid') return cd.paid && cd.refundStatus !== 'Refunded';
                    if (st === 'refunded') return cd.refundStatus === 'Refunded';
                    if (st === 'refund_pending') return cd.refundStatus === 'Refund Pending';
                    if (st === 'pending') return !cd.paid;
                    return true;
                });
            }
        }

        // Combine according to active primary category
        let combined = [];
        if (categoryFilter === 'food_tokens') {
            combined = foodList;
        } else if (categoryFilter === 'caution_deposit') {
            combined = cautionList;
        } else {
            combined = [...foodList, ...cautionList];
        }

        // Apply text search
        if (query) {
            combined = combined.filter(item => item.searchableText?.includes(query));
        }

        // Sort by date descending
        return combined.sort((a, b) => {
            const dateA = new Date(a.paidAt || a.mealPaidAt || a.createdAt || a.updatedAt || 0);
            const dateB = new Date(b.paidAt || b.mealPaidAt || b.createdAt || b.updatedAt || 0);
            return dateB - dateA;
        });
    }, [categoryFilter, foodModeFilter, cautionTargetFilter, statusFilter, searchQuery, onlinePayments, offlineFoodPayments, cautionDeposits]);

    // Dynamic Dashboard-style KPI stats configuration based on active filters
    const stats = useMemo(() => {
        const query = searchQuery.trim().toLowerCase();

        // 1. DYNAMIC STATS FOR CAUTION DEPOSIT (Teams only)
        if (categoryFilter === 'caution_deposit') {
            let targetList = cautionDeposits.filter(cd => (cd.targetType || 'team').toLowerCase() !== 'coach');
            if (query) {
                targetList = targetList.filter(cd => {
                    const text = `${cd.universityName || ''} ${cd.paidBy?.name || ''} ${cd.paidBy?.phone || ''} ${cd.receiptNo || ''} ${cd.collectedBy || ''} ${cd.notes || ''}`.toLowerCase();
                    return text.includes(query);
                });
            }

            let totalCollected = 0;
            let paidCount = 0;
            let pendingCount = 0;
            let refundedCount = 0;
            let refundedTotal = 0;

            targetList.forEach(cd => {
                const amt = Number(cd.amount || 2000);
                if (cd.paid) {
                    if (cd.refundStatus === 'Refunded') {
                        refundedCount++;
                        refundedTotal += Number(cd.refundedAmount || amt);
                    } else {
                        paidCount++;
                        totalCollected += amt;
                    }
                } else {
                    pendingCount++;
                }
            });

            const targetLabel = 'universities';

            return [
                {
                    title: 'TOTAL COLLECTED (CASH)',
                    count: `₹${totalCollected.toLocaleString('en-IN')}`,
                    subtitle: `From ${paidCount} ${targetLabel}`,
                    badge: 'Collected',
                    icon: <PaymentsIcon sx={{ fontSize: { xs: 22, sm: 26 }, color: '#ffffff' }} />,
                    bgIcon: <PaymentsIcon sx={{ fontSize: 90, color: '#059669' }} />,
                    gradient: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
                    shadow: 'rgba(5, 150, 105, 0.22)',
                    bgGradient: 'linear-gradient(145deg, #ffffff 0%, #f6fdf9 100%)',
                    borderColor: '#e2e8f0',
                    hoverBorder: '#a7f3d0',
                    badgeBg: '#ecfdf5',
                    badgeColor: '#047857'
                },
                {
                    title: 'DEPOSITS PAID',
                    count: paidCount,
                    subtitle: `Active holding deposit (₹${totalCollected.toLocaleString('en-IN')})`,
                    badge: 'Paid',
                    icon: <CheckCircleIcon sx={{ fontSize: { xs: 22, sm: 26 }, color: '#ffffff' }} />,
                    bgIcon: <CheckCircleIcon sx={{ fontSize: 90, color: '#0b5299' }} />,
                    gradient: 'linear-gradient(135deg, #0b5299 0%, #1e40af 100%)',
                    shadow: 'rgba(11, 82, 153, 0.22)',
                    bgGradient: 'linear-gradient(145deg, #ffffff 0%, #f0f7ff 100%)',
                    borderColor: '#e2e8f0',
                    hoverBorder: '#93c5fd',
                    badgeBg: '#eff6ff',
                    badgeColor: '#1d4ed8'
                },
                {
                    title: 'PENDING COLLECTION',
                    count: pendingCount,
                    subtitle: `${pendingCount} unpaid deposit(s) (₹${(pendingCount * 2000).toLocaleString('en-IN')})`,
                    badge: 'Pending',
                    icon: <HotelIcon sx={{ fontSize: { xs: 22, sm: 26 }, color: '#ffffff' }} />,
                    bgIcon: <HotelIcon sx={{ fontSize: 90, color: '#d97706' }} />,
                    gradient: 'linear-gradient(135deg, #d97706 0%, #f59e0b 100%)',
                    shadow: 'rgba(217, 119, 6, 0.22)',
                    bgGradient: 'linear-gradient(145deg, #ffffff 0%, #fffbeb 100%)',
                    borderColor: '#e2e8f0',
                    hoverBorder: '#fed7aa',
                    badgeBg: '#fff7ed',
                    badgeColor: '#c2410c'
                },
                {
                    title: 'REFUNDED DEPOSITS',
                    count: `₹${refundedTotal.toLocaleString('en-IN')}`,
                    subtitle: `${refundedCount} successfully returned`,
                    badge: 'Refunded',
                    icon: <SecurityIcon sx={{ fontSize: { xs: 22, sm: 26 }, color: '#ffffff' }} />,
                    bgIcon: <SecurityIcon sx={{ fontSize: 90, color: '#7c3aed' }} />,
                    gradient: 'linear-gradient(135deg, #7c3aed 0%, #9333ea 100%)',
                    shadow: 'rgba(124, 58, 237, 0.22)',
                    bgGradient: 'linear-gradient(145deg, #ffffff 0%, #faf5ff 100%)',
                    borderColor: '#e2e8f0',
                    hoverBorder: '#d8b4fe',
                    badgeBg: '#f5f3ff',
                    badgeColor: '#7c3aed'
                }
            ];
        }

        // 2. DYNAMIC STATS FOR FOOD TOKENS
        if (categoryFilter === 'food_tokens') {
            let targetOnline = onlinePayments;
            let targetOffline = offlineFoodPayments;

            if (foodModeFilter === 'online') {
                targetOffline = [];
            } else if (foodModeFilter === 'offline') {
                targetOnline = [];
            }

            if (query) {
                targetOnline = targetOnline.filter(p => {
                    const text = `${p.orderId || ''} ${p.paymentId || ''} ${p.universityName || ''} ${(p.playersSummary || []).map(x => `${x.playerName} ${x.mobileNo}`).join(' ')}`.toLowerCase();
                    return text.includes(query);
                });
                targetOffline = targetOffline.filter(p => {
                    const text = `${p.universityName || ''} ${p.playerName || ''} ${p.mobileNo || ''} ${p.aiuId || ''} ${p.mealCollectedBy || ''}`.toLowerCase();
                    return text.includes(query);
                });
            }

            let onlineTotal = 0;
            let onlinePaidCount = 0;
            targetOnline.forEach(p => {
                if (p.status === 'PAID') {
                    onlinePaidCount++;
                    onlineTotal += Number(p.actualAmount || p.chargedAmount || 0);
                }
            });

            const { total: offlinePaidTotal, count: offlinePaidCount } = sumOfflineCollected(targetOffline);

            const totalFoodCollected = onlineTotal + offlinePaidTotal;

            return [
                {
                    title: 'TOTAL FOOD COLLECTED',
                    count: `₹${totalFoodCollected.toLocaleString('en-IN')}`,
                    subtitle: `${onlinePaidCount + offlinePaidCount} paid meals (Online & Offline Desk)`,
                    badge: 'Food Total',
                    icon: <RestaurantMenuIcon sx={{ fontSize: { xs: 22, sm: 26 }, color: '#ffffff' }} />,
                    bgIcon: <RestaurantMenuIcon sx={{ fontSize: 90, color: '#0b5299' }} />,
                    gradient: 'linear-gradient(135deg, #0b5299 0%, #1e40af 100%)',
                    shadow: 'rgba(11, 82, 153, 0.22)',
                    bgGradient: 'linear-gradient(145deg, #ffffff 0%, #f0f7ff 100%)',
                    borderColor: '#e2e8f0',
                    hoverBorder: '#93c5fd',
                    badgeBg: '#eff6ff',
                    badgeColor: '#1d4ed8'
                },
                {
                    title: 'FOOD TOKENS (ONLINE)',
                    count: `₹${onlineTotal.toLocaleString('en-IN')}`,
                    subtitle: `${onlinePaidCount} Successful Razorpay Orders`,
                    badge: 'Online',
                    icon: <CreditCardIcon sx={{ fontSize: { xs: 22, sm: 26 }, color: '#ffffff' }} />,
                    bgIcon: <CreditCardIcon sx={{ fontSize: 90, color: '#059669' }} />,
                    gradient: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
                    shadow: 'rgba(5, 150, 105, 0.22)',
                    bgGradient: 'linear-gradient(145deg, #ffffff 0%, #f6fdf9 100%)',
                    borderColor: '#e2e8f0',
                    hoverBorder: '#a7f3d0',
                    badgeBg: '#ecfdf5',
                    badgeColor: '#047857'
                },
                {
                    title: 'FOOD TOKENS (OFFLINE)',
                    count: `₹${offlinePaidTotal.toLocaleString('en-IN')}`,
                    subtitle: `${offlinePaidCount} Paid Cash/Desk Collections`,
                    badge: 'Offline Desk',
                    icon: <RestaurantMenuIcon sx={{ fontSize: { xs: 22, sm: 26 }, color: '#ffffff' }} />,
                    bgIcon: <RestaurantMenuIcon sx={{ fontSize: 90, color: '#d97706' }} />,
                    gradient: 'linear-gradient(135deg, #d97706 0%, #f59e0b 100%)',
                    shadow: 'rgba(217, 119, 6, 0.22)',
                    bgGradient: 'linear-gradient(145deg, #ffffff 0%, #fffbeb 100%)',
                    borderColor: '#e2e8f0',
                    hoverBorder: '#fed7aa',
                    badgeBg: '#fff7ed',
                    badgeColor: '#c2410c'
                }
            ];
        }

        // 3. DYNAMIC STATS FOR ALL PAYMENTS (COMBINED)
        let dynOnlineTotal = 0;
        let dynOnlinePaidCount = 0;
        let dynCautionTotal = 0;
        let dynCautionPaidCount = 0;
        let dynCautionRefundedTotal = 0;
        let dynCautionRefundedCount = 0;

        onlinePayments.forEach(p => {
            if (query && !`${p.orderId || ''} ${p.paymentId || ''} ${p.universityName || ''} ${(p.playersSummary || []).map(x => `${x.playerName} ${x.mobileNo}`).join(' ')}`.toLowerCase().includes(query)) {
                return;
            }
            if (p.status === 'PAID') {
                dynOnlinePaidCount++;
                dynOnlineTotal += Number(p.actualAmount || p.chargedAmount || 0);
            }
        });

        const filteredOfflineForAll = query
            ? offlineFoodPayments.filter(p => `${p.universityName || ''} ${p.playerName || ''} ${p.mobileNo || ''} ${p.aiuId || ''} ${p.mealCollectedBy || ''}`.toLowerCase().includes(query))
            : offlineFoodPayments;
        const { total: dynOfflinePaidTotal, count: dynOfflinePaidCount } = sumOfflineCollected(filteredOfflineForAll);

        cautionDeposits.forEach(cd => {
            if (query && !`${cd.universityName || ''} ${cd.paidBy?.name || ''} ${cd.paidBy?.phone || ''} ${cd.receiptNo || ''} ${cd.collectedBy || ''} ${cd.notes || ''}`.toLowerCase().includes(query)) {
                return;
            }
            const amt = Number(cd.amount || 2000);
            if (cd.paid) {
                if (cd.refundStatus === 'Refunded') {
                    dynCautionRefundedCount++;
                    dynCautionRefundedTotal += Number(cd.refundedAmount || amt);
                } else {
                    dynCautionPaidCount++;
                    dynCautionTotal += amt;
                }
            }
        });

        const grandTotal = dynOnlineTotal + dynOfflinePaidTotal + dynCautionTotal;

        return [
            {
                title: 'TOTAL COLLECTED (ALL)',
                count: `₹${grandTotal.toLocaleString('en-IN')}`,
                subtitle: 'Across Meals & Caution Deposits',
                badge: 'Overview',
                icon: <AccountBalanceWalletIcon sx={{ fontSize: { xs: 22, sm: 26 }, color: '#ffffff' }} />,
                bgIcon: <AccountBalanceWalletIcon sx={{ fontSize: 90, color: '#0b5299' }} />,
                gradient: 'linear-gradient(135deg, #0b5299 0%, #1e40af 100%)',
                shadow: 'rgba(11, 82, 153, 0.22)',
                bgGradient: 'linear-gradient(145deg, #ffffff 0%, #f0f7ff 100%)',
                borderColor: '#e2e8f0',
                hoverBorder: '#93c5fd',
                badgeBg: '#eff6ff',
                badgeColor: '#1d4ed8'
            },
            {
                title: 'FOOD TOKENS (ONLINE)',
                count: `₹${dynOnlineTotal.toLocaleString('en-IN')}`,
                subtitle: `${dynOnlinePaidCount} Successful Razorpay Orders`,
                badge: 'Online',
                icon: <CreditCardIcon sx={{ fontSize: { xs: 22, sm: 26 }, color: '#ffffff' }} />,
                bgIcon: <CreditCardIcon sx={{ fontSize: 90, color: '#059669' }} />,
                gradient: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
                shadow: 'rgba(5, 150, 105, 0.22)',
                bgGradient: 'linear-gradient(145deg, #ffffff 0%, #f6fdf9 100%)',
                borderColor: '#e2e8f0',
                hoverBorder: '#a7f3d0',
                badgeBg: '#ecfdf5',
                badgeColor: '#047857'
            },
            {
                title: 'FOOD TOKENS (OFFLINE)',
                count: `₹${dynOfflinePaidTotal.toLocaleString('en-IN')}`,
                subtitle: `${dynOfflinePaidCount} Paid Cash/Desk Collections`,
                badge: 'Offline Desk',
                icon: <RestaurantMenuIcon sx={{ fontSize: { xs: 22, sm: 26 }, color: '#ffffff' }} />,
                bgIcon: <RestaurantMenuIcon sx={{ fontSize: 90, color: '#d97706' }} />,
                gradient: 'linear-gradient(135deg, #d97706 0%, #f59e0b 100%)',
                shadow: 'rgba(217, 119, 6, 0.22)',
                bgGradient: 'linear-gradient(145deg, #ffffff 0%, #fffbeb 100%)',
                borderColor: '#e2e8f0',
                hoverBorder: '#fed7aa',
                badgeBg: '#fff7ed',
                badgeColor: '#c2410c'
            },
            {
                title: 'CAUTION DEPOSIT',
                count: `₹${dynCautionTotal.toLocaleString('en-IN')}`,
                subtitle: `Holding: ₹${dynCautionTotal.toLocaleString('en-IN')} | Ref: ₹${dynCautionRefundedTotal.toLocaleString('en-IN')}`,
                badge: 'Security',
                icon: <SecurityIcon sx={{ fontSize: { xs: 22, sm: 26 }, color: '#ffffff' }} />,
                bgIcon: <SecurityIcon sx={{ fontSize: 90, color: '#7c3aed' }} />,
                gradient: 'linear-gradient(135deg, #7c3aed 0%, #9333ea 100%)',
                shadow: 'rgba(124, 58, 237, 0.22)',
                bgGradient: 'linear-gradient(145deg, #ffffff 0%, #faf5ff 100%)',
                borderColor: '#e2e8f0',
                hoverBorder: '#d8b4fe',
                badgeBg: '#f5f3ff',
                badgeColor: '#7c3aed'
            }
        ];
    }, [categoryFilter, foodModeFilter, cautionTargetFilter, searchQuery, onlinePayments, offlineFoodPayments, cautionDeposits]);

    // Export to CSV
    const handleExportCSV = () => {
        if (!filteredRecords.length) {
            toast.error('No records to export');
            return;
        }

        let headers = [];
        let rows = [];

        if (categoryFilter === 'food_tokens') {
            headers = ['Record Type', 'University', 'Player / Summary', 'Contact', 'Amount (₹)', 'Payment Mode', 'Status', 'Transaction / Order ID', 'Date & Time'];
            rows = filteredRecords.map(item => {
                if (item.recordType === 'online') {
                    const playersStr = (item.playersSummary || []).map(p => `${p.playerName} (${p.actualAmount})`).join('; ');
                    return [
                        'Food Token (Online)',
                        item.universityName || '',
                        playersStr || 'Multiple Players',
                        item.gatewayPayload?.contact || '',
                        item.actualAmount || item.chargedAmount || 0,
                        'Razorpay Online',
                        item.status || '',
                        item.paymentId || item.orderId || '',
                        item.paidAt ? new Date(item.paidAt).toLocaleString('en-IN') : new Date(item.createdAt).toLocaleString('en-IN')
                    ];
                } else {
                    return [
                        'Food Token (Offline)',
                        item.universityName || '',
                        item.playerName || '',
                        item.mobileNo || '',
                        getOfflineDisplayAmount(item),
                        'Offline Desk',
                        item.mealPaymentStatus || 'PENDING',
                        item.aiuId || '',
                        item.mealPaidAt ? new Date(item.mealPaidAt).toLocaleString('en-IN') : ''
                    ];
                }
            });
        } else if (categoryFilter === 'caution_deposit') {
            headers = ['University', 'Paid By Name', 'Contact', 'Amount (₹)', 'Payment Mode', 'Receipt No', 'Deposit Paid', 'Refund Status', 'Date'];
            rows = filteredRecords.map(item => [
                item.universityName || '',
                item.paidBy?.name || '',
                item.paidBy?.phone || '',
                item.amount || 2000,
                item.paymentMode || 'Cash',
                item.receiptNo || '',
                item.paid ? 'Yes' : 'No',
                item.refundStatus || 'N/A',
                item.paidAt ? new Date(item.paidAt).toLocaleString('en-IN') : ''
            ]);
        } else {
            headers = ['Category', 'University', 'Name / Summary', 'Amount (₹)', 'Payment Mode', 'Status', 'Reference ID', 'Date'];
            rows = filteredRecords.map(item => {
                if (item.recordType === 'online') {
                    return ['Food Token Online', item.universityName, (item.playersSummary || []).map(p => p.playerName).join(', '), item.actualAmount || 0, 'Razorpay Online', item.status, item.paymentId || item.orderId, item.paidAt ? new Date(item.paidAt).toLocaleString('en-IN') : ''];
                } else if (item.recordType === 'offline') {
                    return ['Food Token Offline', item.universityName, item.playerName, getOfflineDisplayAmount(item), 'Offline Desk', item.mealPaymentStatus, item.aiuId || '', item.mealPaidAt ? new Date(item.mealPaidAt).toLocaleString('en-IN') : ''];
                } else {
                    return ['Caution Deposit', item.universityName, `${item.targetType || 'Team'} - ${item.paidBy?.name || ''}`, item.amount || 2000, item.paymentMode, item.paid ? (item.refundStatus === 'Refunded' ? 'Refunded' : 'Paid') : 'Unpaid', item.receiptNo || '', item.paidAt ? new Date(item.paidAt).toLocaleString('en-IN') : ''];
                }
            });
        }

        const csvContent = 'data:text/csv;charset=utf-8,' +
            [headers.join(','), ...rows.map(r => r.map(val => `"${String(val).replace(/"/g, '""')}"`).join(','))].join('\n');

        const encodedUri = encodeURI(csvContent);
        const link = document.createElement('a');
        link.setAttribute('href', encodedUri);
        link.setAttribute('download', `Payments_Report_${categoryFilter}_${new Date().toISOString().slice(0, 10)}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast.success('Payments CSV report downloaded successfully!');
    };

    // Open detail dialog
    const handleOpenDetail = (item, type) => {
        setSelectedDetail(item);
        setDetailType(type);
        setDetailModalOpen(true);
    };

    return (
        <Box sx={{ width: '100%', maxWidth: '100%', minWidth: 0, boxSizing: 'border-box', pb: 4 }}>
            {/* Header */}
            <Box sx={{ mb: 3 }}>
                <AnimatedText direction="down" delay={0.03}>
                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1.5, mb: 0.5 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                            <AccountBalanceWalletIcon sx={{ color: '#0b5299', fontSize: { xs: 28, md: 34 } }} />
                            <Typography variant="h5" sx={{ color: '#0b5299', fontWeight: 700, fontSize: { xs: '1.35rem', md: '1.75rem' }, lineHeight: 1.2 }}>
                                Payments
                            </Typography>
                        </Box>
                        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', width: { xs: '100%', sm: 'auto' }, justifyContent: { xs: 'flex-start', sm: 'flex-end' } }}>
                            {categoryFilter !== 'caution_deposit' && foodModeFilter !== 'offline' && (
                                <Button
                                    variant="outlined"
                                    size="small"
                                    startIcon={<SyncIcon className={syncing ? 'spin' : ''} />}
                                    onClick={handleSyncRazorpay}
                                    disabled={syncing || loading}
                                    sx={{
                                        textTransform: 'none',
                                        fontWeight: 600,
                                        borderRadius: 2,
                                        borderColor: '#10b981',
                                        color: '#047857',
                                        bgcolor: '#ecfdf5',
                                        flex: { xs: 1, sm: 'none' },
                                        '&:hover': { borderColor: '#059669', bgcolor: '#d1fae5' }
                                    }}
                                >
                                    {syncing ? 'Syncing...' : 'Sync Razorpay'}
                                </Button>
                            )}
                            <Button
                                variant="outlined"
                                size="small"
                                startIcon={<DownloadIcon />}
                                onClick={handleExportCSV}
                                sx={{
                                    textTransform: 'none',
                                    fontWeight: 600,
                                    borderRadius: 2,
                                    borderColor: '#cbd5e1',
                                    color: '#475569',
                                    flex: { xs: 1, sm: 'none' },
                                    '&:hover': { borderColor: '#94a3b8', bgcolor: '#f8fafc' }
                                }}
                            >
                                Export CSV
                            </Button>
                            <Button
                                variant="contained"
                                size="small"
                                startIcon={<RefreshIcon className={loading ? 'spin' : ''} />}
                                onClick={() => fetchPayments()}
                                disabled={loading || syncing}
                                sx={{
                                    textTransform: 'none',
                                    fontWeight: 600,
                                    borderRadius: 2,
                                    bgcolor: '#0b5299',
                                    flex: { xs: 1, sm: 'none' },
                                    '&:hover': { bgcolor: '#083c70' }
                                }}
                            >
                                Refresh
                            </Button>
                        </Box>
                    </Box>
                </AnimatedText>
                <AnimatedText delay={0.06}>
                    <Typography sx={{ color: 'text.secondary', fontSize: '14px', mt: 0.5 }}>
                        Unified financial overview of Food Token payments (Online & Offline Desk) and Caution Deposits.
                    </Typography>
                </AnimatedText>
            </Box>

            {/* Dashboard-Style KPI Cards Grid (Bootstrap breakpoints: 1 col xs, 2 cols sm/md, 4 cols lg/xl) */}
            <Box
                sx={{
                    display: 'grid',
                    gridTemplateColumns: {
                        xs: 'minmax(0, 1fr)',
                        sm: 'repeat(2, minmax(0, 1fr))',
                        md: 'repeat(2, minmax(0, 1fr))',
                        lg: `repeat(${Math.min(Math.max(stats.length, 1), 4)}, minmax(0, 1fr))`
                    },
                    gap: { xs: 1.5, sm: 2, xl: 2.5 },
                    mb: 3,
                    width: '100%',
                    maxWidth: '100%',
                    minWidth: 0,
                    boxSizing: 'border-box'
                }}
            >
                {stats.map((stat, index) => (
                    <AnimatedCard key={index} delay={index * 0.06} style={{ height: '100%', width: '100%', minWidth: 0 }}>
                        <Card
                            sx={{
                                position: 'relative',
                                overflow: 'hidden',
                                borderRadius: '16px',
                                background: stat.bgGradient,
                                border: `1px solid ${stat.borderColor}`,
                                boxShadow: '0 2px 12px rgba(15, 23, 42, 0.04)',
                                transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
                                height: '100%',
                                width: '100%',
                                minWidth: 0,
                                p: '0 !important',
                                boxSizing: 'border-box',
                                '&:hover': {
                                    transform: 'translateY(-3px)',
                                    boxShadow: '0 10px 24px rgba(15, 23, 42, 0.08)',
                                    borderColor: stat.hoverBorder
                                }
                            }}
                        >
                            {/* Subtle decorative watermark icon in bottom-right corner */}
                            <Box
                                sx={{
                                    position: 'absolute',
                                    right: -8,
                                    bottom: -8,
                                    opacity: 0.04,
                                    pointerEvents: 'none',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center'
                                }}
                            >
                                {stat.bgIcon}
                            </Box>

                            <CardContent
                                sx={{
                                    p: { xs: 2, sm: 2, lg: 1.75, xl: 2.25 },
                                    '&:last-child': { pb: { xs: 2, sm: 2, lg: 1.75, xl: 2.25 } },
                                    height: '100%',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    justifyContent: 'space-between',
                                    boxSizing: 'border-box',
                                    position: 'relative',
                                    zIndex: 1
                                }}
                            >
                                {/* Top Header Row with Badge */}
                                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 1, mb: 1.25 }}>
                                    <Typography
                                        variant="caption"
                                        sx={{
                                            color: '#64748b',
                                            fontWeight: 700,
                                            fontSize: { xs: '0.72rem', lg: '0.7rem', xl: '0.75rem' },
                                            letterSpacing: '0.4px',
                                            textTransform: 'uppercase',
                                            lineHeight: 1.3,
                                            minWidth: 0,
                                            wordBreak: 'break-word'
                                        }}
                                    >
                                        {stat.title}
                                    </Typography>
                                    <Chip
                                        label={stat.badge}
                                        size="small"
                                        sx={{
                                            bgcolor: stat.badgeBg,
                                            color: stat.badgeColor,
                                            fontWeight: 600,
                                            fontSize: '0.7rem',
                                            height: '22px',
                                            borderRadius: '6px',
                                            flexShrink: 0
                                        }}
                                    />
                                </Box>

                                {/* Middle Row with Icon Badge & Enlarged Counter */}
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1.5, xl: 2 }, mb: 1.25, minWidth: 0 }}>
                                    <Box
                                        sx={{
                                            width: { xs: 44, sm: 46, xl: 52 },
                                            height: { xs: 44, sm: 46, xl: 52 },
                                            borderRadius: '12px',
                                            background: stat.gradient,
                                            boxShadow: `0 4px 12px ${stat.shadow}`,
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            flexShrink: 0,
                                            transition: 'transform 0.2s',
                                            '&:hover': { transform: 'scale(1.05)' }
                                        }}
                                    >
                                        {stat.icon}
                                    </Box>

                                    <Box sx={{ minWidth: 0, flex: 1 }}>
                                        <Typography
                                            sx={{
                                                fontWeight: 800,
                                                color: '#0f172a',
                                                fontSize: { xs: '1.45rem', sm: '1.6rem', lg: '1.45rem', xl: '1.85rem' },
                                                lineHeight: 1.1,
                                                whiteSpace: 'nowrap',
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis'
                                            }}
                                        >
                                            {stat.count}
                                        </Typography>
                                    </Box>
                                </Box>

                                {/* Bottom Subtitle */}
                                <Typography
                                    variant="caption"
                                    sx={{
                                        color: '#94a3b8',
                                        fontSize: { xs: '0.75rem', xl: '0.8rem' },
                                        fontWeight: 500,
                                        display: 'block',
                                        lineHeight: 1.35
                                    }}
                                >
                                    {stat.subtitle}
                                </Typography>
                            </CardContent>
                        </Card>
                    </AnimatedCard>
                ))}
            </Box>

            {/* Fully Responsive Filter Bar (6*6 on mobile, single row on desktop) */}
            <Paper
                variant="outlined"
                sx={{
                    p: { xs: 1.5, sm: 2 },
                    mb: 3,
                    borderRadius: 2.5,
                    borderColor: '#e2e8f0',
                    bgcolor: '#ffffff',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
                    width: '100%',
                    maxWidth: '100%',
                    minWidth: 0,
                    boxSizing: 'border-box'
                }}
            >
                <Box
                    sx={{
                        display: 'grid',
                        gridTemplateColumns: {
                            xs: 'repeat(2, minmax(0, 1fr))', // 6*6 on mobile
                            sm: 'repeat(2, minmax(0, 1fr))',
                            md: categoryFilter === 'all'
                                ? 'minmax(200px, 1.2fr) minmax(180px, 1fr) minmax(240px, 2fr)'
                                : 'minmax(200px, 1.2fr) minmax(180px, 1fr) minmax(160px, 0.9fr) minmax(220px, 2fr)'
                        },
                        gap: { xs: 1.25, sm: 1.5, md: 1.75 },
                        alignItems: 'center',
                        width: '100%'
                    }}
                >
                    {/* Primary Dropdown: Payment Category */}
                    <Box
                        sx={{
                            gridColumn: {
                                xs: categoryFilter === 'all' ? 'span 2' : 'span 1',
                                sm: categoryFilter === 'all' ? 'span 2' : 'span 1',
                                md: 'auto'
                            }
                        }}
                    >
                        <FormControl fullWidth size="small">
                            <InputLabel id="category-filter-label" sx={{ fontWeight: 600, color: '#0b5299' }}>
                                Payment Category
                            </InputLabel>
                            <Select
                                labelId="category-filter-label"
                                value={categoryFilter}
                                label="Payment Category"
                                onChange={(e) => {
                                    setCategoryFilter(e.target.value);
                                    setStatusFilter('all');
                                }}
                                sx={{
                                    borderRadius: 2,
                                    fontWeight: 600,
                                    bgcolor: '#f8fafc',
                                    fontSize: { xs: '0.82rem', sm: '0.88rem' }
                                }}
                            >
                                <MenuItem value="food_tokens">
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                        <RestaurantMenuIcon fontSize="small" sx={{ color: '#d97706' }} />
                                        <span>Food Tokens</span>
                                    </Box>
                                </MenuItem>
                                <MenuItem value="caution_deposit">
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                        <SecurityIcon fontSize="small" sx={{ color: '#7c3aed' }} />
                                        <span>Caution Deposit</span>
                                    </Box>
                                </MenuItem>
                                <MenuItem value="all">
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                        <AccountBalanceWalletIcon fontSize="small" sx={{ color: '#0b5299' }} />
                                        <span>All Payments (Combined)</span>
                                    </Box>
                                </MenuItem>
                            </Select>
                        </FormControl>
                    </Box>

                    {/* Secondary Conditional Dropdown: When Food Tokens is selected */}
                    {categoryFilter === 'food_tokens' && (
                        <Box sx={{ gridColumn: { xs: 'span 1', sm: 'span 1', md: 'auto' } }}>
                            <FormControl fullWidth size="small">
                                <InputLabel id="food-mode-filter-label" sx={{ fontWeight: 600 }}>
                                    Payment Mode
                                </InputLabel>
                                <Select
                                    labelId="food-mode-filter-label"
                                    value={foodModeFilter}
                                    label="Payment Mode"
                                    onChange={(e) => setFoodModeFilter(e.target.value)}
                                    sx={{ borderRadius: 2, bgcolor: '#ffffff', fontSize: { xs: '0.82rem', sm: '0.88rem' } }}
                                >
                                    <MenuItem value="all">All Modes</MenuItem>
                                    <MenuItem value="online">Online (Razorpay)</MenuItem>
                                    <MenuItem value="offline">Offline (Cash/Desk)</MenuItem>
                                </Select>
                            </FormControl>
                        </Box>
                    )}

                    {/* Status Filter Dropdown */}
                    <Box
                        sx={{
                            gridColumn: {
                                xs: categoryFilter === 'food_tokens' ? 'span 1' : 'span 2',
                                sm: 'span 1',
                                md: 'auto'
                            }
                        }}
                    >
                        <FormControl fullWidth size="small">
                            <InputLabel id="status-filter-label" sx={{ fontSize: '0.88rem', color: '#64748b' }}>
                                Status
                            </InputLabel>
                            <Select
                                labelId="status-filter-label"
                                value={statusFilter}
                                label="Status"
                                onChange={(e) => setStatusFilter(e.target.value)}
                                startAdornment={
                                    <InputAdornment position="start">
                                        <FilterListIcon sx={{ color: '#64748b', fontSize: 18 }} />
                                    </InputAdornment>
                                }
                                sx={{ borderRadius: 2, bgcolor: '#ffffff', fontSize: { xs: '0.82rem', sm: '0.88rem' } }}
                            >
                                <MenuItem value="all">All Statuses</MenuItem>
                                {categoryFilter === 'caution_deposit' ? (
                                    [
                                        <MenuItem key="paid" value="paid">Paid</MenuItem>,
                                        <MenuItem key="pending" value="pending">Pending</MenuItem>,
                                        <MenuItem key="refund_pending" value="refund_pending">Refund Pending</MenuItem>,
                                        <MenuItem key="refunded" value="refunded">Refunded</MenuItem>
                                    ]
                                ) : (
                                    [
                                        <MenuItem key="paid" value="paid">Paid</MenuItem>,
                                        <MenuItem key="partial" value="partial">Partial</MenuItem>,
                                        <MenuItem key="pending" value="pending">Pending</MenuItem>,
                                        <MenuItem key="failed" value="failed">Failed</MenuItem>
                                    ]
                                )}
                            </Select>
                        </FormControl>
                    </Box>

                    {/* Live Search Input (Full width on mobile/tablet, flexible on desktop) */}
                    <Box
                        sx={{
                            gridColumn: {
                                xs: categoryFilter === 'all' ? 'span 2' : 'span 1',
                                sm: 'span 1',
                                md: 'auto'
                            }
                        }}
                    >
                        <TextField
                            fullWidth
                            size="small"
                            placeholder="Search University, Player, Phone, ID..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            InputProps={{
                                startAdornment: (
                                    <InputAdornment position="start">
                                        <SearchIcon fontSize="small" sx={{ color: '#94a3b8' }} />
                                    </InputAdornment>
                                ),
                                endAdornment: searchQuery && (
                                    <InputAdornment position="end">
                                        <IconButton size="small" onClick={() => setSearchQuery('')}>
                                            <ClearIcon fontSize="small" />
                                        </IconButton>
                                    </InputAdornment>
                                ),
                                sx: { borderRadius: 2, bgcolor: '#ffffff', fontSize: { xs: '0.82rem', sm: '0.88rem' } }
                            }}
                        />
                    </Box>
                </Box>
            </Paper>

            {/* Results Table */}
            <Paper
                variant="outlined"
                sx={{
                    borderRadius: 3,
                    borderColor: '#e2e8f0',
                    bgcolor: '#ffffff',
                    overflow: 'hidden'
                }}
            >
                {loading ? (
                    <Box sx={{ p: 6, textAlign: 'center' }}>
                        <CircularProgress size={36} sx={{ color: '#0b5299', mb: 2 }} />
                        <Typography variant="body2" sx={{ color: '#64748b' }}>
                            Loading payment records...
                        </Typography>
                    </Box>
                ) : filteredRecords.length === 0 ? (
                    <Box sx={{ p: 6, textAlign: 'center' }}>
                        <AccountBalanceWalletIcon sx={{ fontSize: 48, color: '#cbd5e1', mb: 1.5 }} />
                        <Typography variant="h6" sx={{ fontWeight: 700, color: '#475569', mb: 0.5 }}>
                            No Payment Records Found
                        </Typography>
                        <Typography variant="body2" sx={{ color: '#94a3b8' }}>
                            {searchQuery ? 'Try adjusting your search query or filter options.' : 'No transactions recorded under this selection yet.'}
                        </Typography>
                    </Box>
                ) : (
                    <>
                        <TableContainer sx={{ maxHeight: 650 }}>
                            <Table stickyHeader size="small">
                                <TableHead>
                                    <TableRow sx={{ '& th': { bgcolor: '#f8fafc', color: '#475569', fontWeight: 700, fontSize: '0.78rem', py: 1.5 } }}>
                                        <TableCell>TYPE</TableCell>
                                        <TableCell>UNIVERSITY / INSTITUTION</TableCell>
                                        <TableCell>DETAILS / PARTICIPANTS</TableCell>
                                        <TableCell align="right">AMOUNT</TableCell>
                                        <TableCell>MODE / GATEWAY</TableCell>
                                        <TableCell>STATUS</TableCell>
                                        <TableCell>DATE & TIME</TableCell>
                                        <TableCell align="center">ACTION</TableCell>
                                    </TableRow>
                                </TableHead>
                                <TableBody>
                                    {filteredRecords
                                        .slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage)
                                        .map((record, index) => {
                                            const isOnline = record.recordType === 'online';
                                            const isOffline = record.recordType === 'offline';
                                            const isCaution = record.recordType === 'caution';

                                            return (
                                                <TableRow
                                                    key={record._id || record.orderId || index}
                                                    hover
                                                    sx={{
                                                        '&:last-child td, &:last-child th': { border: 0 },
                                                        '&:hover': { bgcolor: '#f8fafc' }
                                                    }}
                                                >
                                                    {/* TYPE */}
                                                    <TableCell>
                                                        {isOnline && (
                                                            <Chip
                                                                icon={<CreditCardIcon fontSize="small" />}
                                                                label="Food (Online)"
                                                                size="small"
                                                                sx={{ bgcolor: '#ecfdf5', color: '#047857', fontWeight: 600, fontSize: '0.72rem' }}
                                                            />
                                                        )}
                                                        {isOffline && (
                                                            <Chip
                                                                icon={<RestaurantMenuIcon fontSize="small" />}
                                                                label="Food (Offline)"
                                                                size="small"
                                                                sx={{ bgcolor: '#fffbeb', color: '#b45309', fontWeight: 600, fontSize: '0.72rem' }}
                                                            />
                                                        )}
                                                        {isCaution && (
                                                            <Chip
                                                                icon={<SecurityIcon fontSize="small" />}
                                                                label="Caution Deposit"
                                                                size="small"
                                                                sx={{ bgcolor: '#f5f3ff', color: '#6d28d9', fontWeight: 600, fontSize: '0.72rem' }}
                                                            />
                                                        )}
                                                    </TableCell>

                                                    {/* UNIVERSITY */}
                                                    <TableCell sx={{ maxWidth: 220 }}>
                                                        <Typography variant="body2" sx={{ fontWeight: 600, color: '#1e293b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                            {record.universityName || '—'}
                                                        </Typography>
                                                        {isOnline && record.orderId && (
                                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.3 }}>
                                                                <Typography variant="caption" sx={{ color: '#64748b', fontFamily: 'monospace' }}>
                                                                    {record.orderId}
                                                                </Typography>
                                                                <Tooltip title="Copy Order ID">
                                                                    <IconButton size="small" onClick={() => handleCopy(record.orderId, 'Order ID')} sx={{ p: 0.2 }}>
                                                                        <ContentCopyIcon sx={{ fontSize: 13, color: '#94a3b8' }} />
                                                                    </IconButton>
                                                                </Tooltip>
                                                            </Box>
                                                        )}
                                                        {isCaution && record.receiptNo && (
                                                            <Typography variant="caption" sx={{ color: '#64748b', display: 'block' }}>
                                                                Rcpt: {record.receiptNo}
                                                            </Typography>
                                                        )}
                                                    </TableCell>

                                                    {/* DETAILS / PARTICIPANTS */}
                                                    <TableCell sx={{ maxWidth: 240 }}>
                                                        {isOnline && (
                                                            <Box>
                                                                <Typography variant="body2" sx={{ color: '#334155', fontWeight: 500 }}>
                                                                    {(record.playersSummary || []).length} Player(s) Opted
                                                                </Typography>
                                                                <Typography variant="caption" sx={{ color: '#64748b', display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                                    {(record.playersSummary || []).map(p => p.playerName).join(', ') || 'Online meal plan'}
                                                                </Typography>
                                                            </Box>
                                                        )}
                                                        {isOffline && (
                                                            <Box>
                                                                <Typography variant="body2" sx={{ fontWeight: 600, color: '#1e293b' }}>
                                                                    {record.playerName}
                                                                </Typography>
                                                                <Typography variant="caption" sx={{ color: '#64748b', display: 'block' }}>
                                                                    {record.mobileNo} {record.aiuId ? `• AIU: ${record.aiuId}` : ''}
                                                                </Typography>
                                                            </Box>
                                                        )}
                                                        {isCaution && (
                                                            <Box>
                                                                <Typography variant="body2" sx={{ fontWeight: 600, color: '#1e293b' }}>
                                                                    {record.paidBy?.name || '—'} {record.paidBy?.role ? `(${record.paidBy.role})` : ''}
                                                                </Typography>
                                                                <Typography variant="caption" sx={{ color: '#64748b', display: 'block' }}>
                                                                    {record.paidBy?.phone || 'No phone'} {record.paidBy?.roomNumber ? `• Rm: ${record.paidBy.roomNumber}` : ''}
                                                                </Typography>
                                                            </Box>
                                                        )}
                                                    </TableCell>

                                                    {/* AMOUNT */}
                                                    <TableCell align="right">
                                                        {isOnline && (
                                                            <Box>
                                                                <Typography variant="body2" sx={{ fontWeight: 700, color: '#0f172a' }}>
                                                                    ₹{Number(record.actualAmount || record.chargedAmount || 0).toLocaleString('en-IN')}
                                                                </Typography>
                                                                {record.isTestingMode && (
                                                                    <Chip label="₹1 Test" size="small" sx={{ height: 18, fontSize: '0.65rem', bgcolor: '#fef3c7', color: '#92400e', fontWeight: 700 }} />
                                                                )}
                                                            </Box>
                                                        )}
                                                        {isOffline && (
                                                            <Typography variant="body2" sx={{ fontWeight: 700, color: '#0f172a' }}>
                                                                ₹{getOfflineDisplayAmount(record).toLocaleString('en-IN')}
                                                            </Typography>
                                                        )}
                                                        {isCaution && (
                                                            <Typography variant="body2" sx={{ fontWeight: 700, color: '#0f172a' }}>
                                                                ₹{Number(record.amount || 2000).toLocaleString('en-IN')}
                                                            </Typography>
                                                        )}
                                                    </TableCell>

                                                    {/* MODE / GATEWAY */}
                                                    <TableCell>
                                                        {isOnline && (
                                                            <Box>
                                                                <Typography variant="body2" sx={{ fontWeight: 600, color: '#0b5299' }}>
                                                                    Razorpay
                                                                </Typography>
                                                                <Typography variant="caption" sx={{ color: '#64748b', textTransform: 'capitalize' }}>
                                                                    {record.gatewayPayload?.method || 'UPI/Card/Netbanking'}
                                                                </Typography>
                                                            </Box>
                                                        )}
                                                        {isOffline && (
                                                            <Box>
                                                                <Typography variant="body2" sx={{ fontWeight: 600, color: '#b45309' }}>
                                                                    Desk Collection
                                                                </Typography>
                                                                <Typography variant="caption" sx={{ color: '#64748b' }}>
                                                                    {record.mealCollectedBy ? `By: ${record.mealCollectedBy}` : 'Cash at counter'}
                                                                </Typography>
                                                            </Box>
                                                        )}
                                                        {isCaution && (
                                                            <Box>
                                                                <Typography variant="body2" sx={{ fontWeight: 600, color: '#475569' }}>
                                                                    {record.paymentMode || 'Cash'}
                                                                </Typography>
                                                                <Typography variant="caption" sx={{ color: '#64748b' }}>
                                                                    {record.collectedBy ? `By: ${record.collectedBy}` : 'Admin'}
                                                                </Typography>
                                                            </Box>
                                                        )}
                                                    </TableCell>

                                                    {/* STATUS */}
                                                    <TableCell>
                                                        {isOnline && (
                                                            record.status === 'PAID' ? (
                                                                <Chip label="PAID" size="small" sx={{ bgcolor: '#dcfce7', color: '#15803d', fontWeight: 700, fontSize: '0.72rem' }} />
                                                            ) : record.status === 'FAILED' ? (
                                                                <Chip label="FAILED" size="small" sx={{ bgcolor: '#fee2e2', color: '#b91c1c', fontWeight: 700, fontSize: '0.72rem' }} />
                                                            ) : (
                                                                <Chip label={record.status || 'CREATED'} size="small" sx={{ bgcolor: '#f1f5f9', color: '#475569', fontWeight: 700, fontSize: '0.72rem' }} />
                                                            )
                                                        )}
                                                        {isOffline && (
                                                            record.mealPaymentStatus === 'PAID' ? (
                                                                <Chip label="PAID" size="small" sx={{ bgcolor: '#dcfce7', color: '#15803d', fontWeight: 700, fontSize: '0.72rem' }} />
                                                            ) : record.mealPaymentStatus === 'PARTIAL' ? (
                                                                <Chip label="PARTIAL" size="small" sx={{ bgcolor: '#dbeafe', color: '#1d4ed8', fontWeight: 700, fontSize: '0.72rem' }} />
                                                            ) : (
                                                                <Chip label="PENDING" size="small" sx={{ bgcolor: '#fef3c7', color: '#b45309', fontWeight: 700, fontSize: '0.72rem' }} />
                                                            )
                                                        )}
                                                        {isCaution && (
                                                            record.refundStatus === 'Refunded' ? (
                                                                <Chip label="REFUNDED" size="small" sx={{ bgcolor: '#e0f2fe', color: '#0369a1', fontWeight: 700, fontSize: '0.72rem' }} />
                                                            ) : record.refundStatus === 'Refund Pending' ? (
                                                                <Chip label="REFUND PENDING" size="small" sx={{ bgcolor: '#fef3c7', color: '#b45309', fontWeight: 700, fontSize: '0.72rem' }} />
                                                            ) : record.paid ? (
                                                                <Chip label="PAID" size="small" sx={{ bgcolor: '#dcfce7', color: '#15803d', fontWeight: 700, fontSize: '0.72rem' }} />
                                                            ) : (
                                                                <Chip label="UNPAID" size="small" sx={{ bgcolor: '#f1f5f9', color: '#64748b', fontWeight: 700, fontSize: '0.72rem' }} />
                                                            )
                                                        )}
                                                    </TableCell>

                                                    {/* DATE & TIME */}
                                                    <TableCell>
                                                        <Typography variant="body2" sx={{ color: '#334155', fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
                                                            {(() => {
                                                                const dt = record.paidAt || record.mealPaidAt || record.createdAt || record.updatedAt;
                                                                return dt ? new Date(dt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
                                                            })()}
                                                        </Typography>
                                                        <Typography variant="caption" sx={{ color: '#94a3b8', display: 'block', fontSize: '0.72rem' }}>
                                                            {(() => {
                                                                const dt = record.paidAt || record.mealPaidAt || record.createdAt || record.updatedAt;
                                                                return dt ? new Date(dt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '';
                                                            })()}
                                                        </Typography>
                                                    </TableCell>

                                                    {/* ACTION */}
                                                    <TableCell align="center">
                                                        <Tooltip title="View Transaction Details">
                                                            <IconButton
                                                                size="small"
                                                                onClick={() => handleOpenDetail(record, record.recordType)}
                                                                sx={{ color: '#0b5299', bgcolor: '#f0f7ff', '&:hover': { bgcolor: '#e0effe' } }}
                                                            >
                                                                <VisibilityIcon fontSize="small" />
                                                            </IconButton>
                                                        </Tooltip>
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })}
                                </TableBody>
                            </Table>
                        </TableContainer>

                        {/* Pagination */}
                        <TablePagination
                            rowsPerPageOptions={[10, 25, 50]}
                            component="div"
                            count={filteredRecords.length}
                            rowsPerPage={rowsPerPage}
                            page={page}
                            onPageChange={(e, newPage) => setPage(newPage)}
                            onRowsPerPageChange={(e) => {
                                setRowsPerPage(parseInt(e.target.value, 10));
                                setPage(0);
                            }}
                            sx={{ borderTop: '1px solid #e2e8f0' }}
                        />
                    </>
                )}
            </Paper>

            {/* Detail Dialog */}
            <Dialog
                open={detailModalOpen}
                onClose={() => setDetailModalOpen(false)}
                maxWidth="sm"
                fullWidth
                PaperProps={{ sx: { borderRadius: 3, p: 1 } }}
            >
                <DialogTitle sx={{ pb: 1 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                        <ReceiptLongIcon sx={{ color: '#0b5299', fontSize: 28 }} />
                        <Typography variant="h6" sx={{ fontWeight: 700, color: '#0f172a' }}>
                            {detailType === 'online' && 'Online Meal Payment Details'}
                            {detailType === 'offline' && 'Offline Food Payment Details'}
                            {detailType === 'caution' && 'Caution Deposit Receipt Details'}
                        </Typography>
                    </Box>
                </DialogTitle>
                <Divider />
                <DialogContent sx={{ pt: 2 }}>
                    {selectedDetail && (
                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                            {/* University Banner */}
                            <Paper variant="outlined" sx={{ p: 2, bgcolor: '#f8fafc', borderRadius: 2 }}>
                                <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
                                    University
                                </Typography>
                                <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#1e293b' }}>
                                    {selectedDetail.universityName || '—'}
                                </Typography>
                            </Paper>

                            {/* Online Razorpay Details */}
                            {detailType === 'online' && (
                                <>
                                    <Box
                                        sx={{
                                            display: 'grid',
                                            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                                            gap: 2
                                        }}
                                    >
                                        <Box>
                                            <Typography variant="caption" sx={{ color: '#64748b' }}>Order ID</Typography>
                                            <Typography variant="body2" sx={{ fontWeight: 600, fontFamily: 'monospace' }}>
                                                {selectedDetail.orderId || '—'}
                                            </Typography>
                                        </Box>
                                        <Box>
                                            <Typography variant="caption" sx={{ color: '#64748b' }}>Payment ID</Typography>
                                            <Typography variant="body2" sx={{ fontWeight: 600, fontFamily: 'monospace' }}>
                                                {selectedDetail.paymentId || '—'}
                                            </Typography>
                                        </Box>
                                        <Box>
                                            <Typography variant="caption" sx={{ color: '#64748b' }}>Actual Amount</Typography>
                                            <Typography variant="body2" sx={{ fontWeight: 700, color: '#0f172a' }}>
                                                ₹{Number(selectedDetail.actualAmount || 0).toLocaleString('en-IN')}
                                            </Typography>
                                        </Box>
                                        <Box>
                                            <Typography variant="caption" sx={{ color: '#64748b' }}>Charged Amount</Typography>
                                            <Typography variant="body2" sx={{ fontWeight: 700, color: '#0f172a' }}>
                                                ₹{Number(selectedDetail.chargedAmount || 0).toLocaleString('en-IN')}
                                                {selectedDetail.isTestingMode && ' (Testing ₹1 Mode)'}
                                            </Typography>
                                        </Box>
                                        <Box>
                                            <Typography variant="caption" sx={{ color: '#64748b' }}>Status</Typography>
                                            <Box sx={{ mt: 0.3 }}>
                                                <Chip
                                                    label={selectedDetail.status}
                                                    size="small"
                                                    color={selectedDetail.status === 'PAID' ? 'success' : 'error'}
                                                    sx={{ fontWeight: 700 }}
                                                />
                                            </Box>
                                        </Box>
                                        <Box>
                                            <Typography variant="caption" sx={{ color: '#64748b' }}>Paid At</Typography>
                                            <Typography variant="body2">
                                                {selectedDetail.paidAt ? new Date(selectedDetail.paidAt).toLocaleString('en-IN') : '—'}
                                            </Typography>
                                        </Box>
                                    </Box>

                                    {/* Players Breakdown */}
                                    <Box sx={{ mt: 1 }}>
                                        <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
                                            Players Included ({ (selectedDetail.playersSummary || []).length })
                                        </Typography>
                                        <Paper variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden' }}>
                                            <Table size="small">
                                                <TableHead sx={{ bgcolor: '#f8fafc' }}>
                                                    <TableRow>
                                                        <TableCell sx={{ fontWeight: 600, fontSize: '0.75rem' }}>PLAYER</TableCell>
                                                        <TableCell sx={{ fontWeight: 600, fontSize: '0.75rem' }}>MOBILE</TableCell>
                                                        <TableCell align="right" sx={{ fontWeight: 600, fontSize: '0.75rem' }}>AMOUNT</TableCell>
                                                    </TableRow>
                                                </TableHead>
                                                <TableBody>
                                                    {(selectedDetail.playersSummary || []).map((pl, idx) => {
                                                        const plGroups = groupMealKeysByDate(pl.paidMealKeys || pl.mealKeys || []);
                                                        return (
                                                            <TableRow key={idx}>
                                                                <TableCell sx={{ fontSize: '0.8rem' }}>
                                                                    <Typography variant="body2" sx={{ fontSize: '0.8rem', fontWeight: 600 }}>
                                                                        {pl.playerName}
                                                                    </Typography>
                                                                    {plGroups.length > 0 && (
                                                                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 0.5 }}>
                                                                            {plGroups.map(g => (
                                                                                <Chip
                                                                                    key={g.date}
                                                                                    label={`${formatShortMealDate(g.date)}: ${g.meals.join(', ')}`}
                                                                                    size="small"
                                                                                    sx={{ height: 20, fontSize: '0.68rem', bgcolor: '#eff6ff', color: '#1d4ed8', fontWeight: 600 }}
                                                                                />
                                                                            ))}
                                                                        </Box>
                                                                    )}
                                                                </TableCell>
                                                                <TableCell sx={{ fontSize: '0.8rem' }}>{pl.mobileNo}</TableCell>
                                                                <TableCell align="right" sx={{ fontSize: '0.8rem', fontWeight: 600 }}>
                                                                    ₹{Number(pl.actualAmount || 0).toLocaleString('en-IN')}
                                                                </TableCell>
                                                            </TableRow>
                                                        );
                                                    })}
                                                </TableBody>
                                            </Table>
                                        </Paper>
                                    </Box>
                                </>
                            )}

                            {/* Offline Food Payment Details */}
                            {detailType === 'offline' && (() => {
                                const isPaidOrPartial = selectedDetail.mealPaymentStatus === 'PAID' || selectedDetail.mealPaymentStatus === 'PARTIAL';
                                const tokenSchedule = isPaidOrPartial
                                    ? groupMealKeysByDate(Array.isArray(selectedDetail.paidMealKeys) ? selectedDetail.paidMealKeys : [])
                                    : [];

                                return (
                                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                        <Box
                                            sx={{
                                                display: 'grid',
                                                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                                                gap: 2
                                            }}
                                        >
                                            <Box>
                                                <Typography variant="caption" sx={{ color: '#64748b' }}>Player Name</Typography>
                                                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                                                    {selectedDetail.playerName}
                                                </Typography>
                                            </Box>
                                            <Box>
                                                <Typography variant="caption" sx={{ color: '#64748b' }}>Mobile Number</Typography>
                                                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                                                    {selectedDetail.mobileNo || '—'}
                                                </Typography>
                                            </Box>
                                            <Box>
                                                <Typography variant="caption" sx={{ color: '#64748b' }}>AIU ID</Typography>
                                                <Typography variant="body2">
                                                    {selectedDetail.aiuId || '—'}
                                                </Typography>
                                            </Box>
                                            <Box>
                                                <Typography variant="caption" sx={{ color: '#64748b' }}>Amount</Typography>
                                                <Typography variant="body2" sx={{ fontWeight: 700, color: '#0f172a' }}>
                                                    ₹{getOfflineDisplayAmount(selectedDetail).toLocaleString('en-IN')}
                                                </Typography>
                                            </Box>
                                            <Box>
                                                <Typography variant="caption" sx={{ color: '#64748b' }}>Payment Status</Typography>
                                                <Box sx={{ mt: 0.3 }}>
                                                    <Chip
                                                        label={selectedDetail.mealPaymentStatus || 'PENDING'}
                                                        size="small"
                                                        color={selectedDetail.mealPaymentStatus === 'PAID' ? 'success' : 'warning'}
                                                        sx={{ fontWeight: 700 }}
                                                    />
                                                </Box>
                                            </Box>
                                            <Box>
                                                <Typography variant="caption" sx={{ color: '#64748b' }}>Collected By</Typography>
                                                <Typography variant="body2">
                                                    {selectedDetail.mealCollectedBy || 'Admin Desk'}
                                                </Typography>
                                            </Box>
                                            <Box sx={{ gridColumn: 'span 2' }}>
                                                <Typography variant="caption" sx={{ color: '#64748b' }}>Paid Date & Time</Typography>
                                                <Typography variant="body2">
                                                    {selectedDetail.mealPaidAt ? new Date(selectedDetail.mealPaidAt).toLocaleString('en-IN') : 'Pending Collection'}
                                                </Typography>
                                            </Box>
                                        </Box>

                                        {tokenSchedule.length > 0 && (
                                            <Box sx={{ borderTop: '1px solid #e2e8f0', pt: 1.75 }}>
                                                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1, flexWrap: 'wrap', gap: 1 }}>
                                                    <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 0.75 }}>
                                                        <RestaurantMenuIcon sx={{ fontSize: 17, color: '#0b5299' }} />
                                                        Paid Food Tokens (Date-wise)
                                                    </Typography>
                                                    <Typography variant="caption" sx={{ fontWeight: 700, color: '#64748b' }}>
                                                        {tokenSchedule.reduce((s, g) => s + g.meals.length, 0)} Meals ({tokenSchedule.length} {tokenSchedule.length === 1 ? 'Day' : 'Days'})
                                                    </Typography>
                                                </Box>
                                                <Paper variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden', borderColor: '#e2e8f0' }}>
                                                    <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                                                        {tokenSchedule.map((grp, idx) => (
                                                            <Box
                                                                key={grp.date}
                                                                sx={{
                                                                    display: 'flex',
                                                                    justifyContent: 'space-between',
                                                                    alignItems: 'center',
                                                                    flexWrap: 'wrap',
                                                                    gap: 1,
                                                                    px: 1.75,
                                                                    py: 1.1,
                                                                    bgcolor: idx % 2 === 0 ? '#f8fafc' : '#ffffff',
                                                                    borderBottom: idx < tokenSchedule.length - 1 ? '1px solid #e2e8f0' : 'none'
                                                                }}
                                                            >
                                                                <Typography variant="body2" sx={{ fontWeight: 700, color: '#1e293b', minWidth: 105 }}>
                                                                    {formatShortMealDate(grp.date)}
                                                                </Typography>
                                                                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.6, flex: 1 }}>
                                                                    {grp.meals.map(m => (
                                                                        <Chip
                                                                            key={m}
                                                                            label={`${m} (₹${MEAL_PRICES[m]})`}
                                                                            size="small"
                                                                            sx={{
                                                                                height: 22,
                                                                                fontSize: '0.72rem',
                                                                                fontWeight: 700,
                                                                                bgcolor: '#dcfce7',
                                                                                color: '#166534'
                                                                            }}
                                                                        />
                                                                    ))}
                                                                </Box>
                                                                <Typography variant="body2" sx={{ fontWeight: 800, color: '#0b5299' }}>
                                                                    ₹{grp.amount.toLocaleString('en-IN')}
                                                                </Typography>
                                                            </Box>
                                                        ))}
                                                    </Box>
                                                </Paper>
                                            </Box>
                                        )}
                                    </Box>
                                );
                            })()}

                            {/* Caution Deposit Details */}
                            {detailType === 'caution' && (
                                <Box
                                    sx={{
                                        display: 'grid',
                                        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                                        gap: 2
                                    }}
                                >
                                    <Box>
                                        <Typography variant="caption" sx={{ color: '#64748b' }}>Target Type</Typography>
                                        <Typography variant="body2" sx={{ fontWeight: 600 }}>
                                            {selectedDetail.targetType || 'Team'}
                                        </Typography>
                                    </Box>
                                    <Box>
                                        <Typography variant="caption" sx={{ color: '#64748b' }}>Receipt Number</Typography>
                                        <Typography variant="body2" sx={{ fontWeight: 600 }}>
                                            {selectedDetail.receiptNo || '—'}
                                        </Typography>
                                    </Box>
                                    <Box>
                                        <Typography variant="caption" sx={{ color: '#64748b' }}>Paid By Person</Typography>
                                        <Typography variant="body2" sx={{ fontWeight: 600 }}>
                                            {selectedDetail.paidBy?.name || '—'} ({selectedDetail.paidBy?.role || 'Representative'})
                                        </Typography>
                                    </Box>
                                    <Box>
                                        <Typography variant="caption" sx={{ color: '#64748b' }}>Contact Phone</Typography>
                                        <Typography variant="body2">
                                            {selectedDetail.paidBy?.phone || '—'}
                                        </Typography>
                                    </Box>
                                    <Box>
                                        <Typography variant="caption" sx={{ color: '#64748b' }}>Deposit Amount</Typography>
                                        <Typography variant="body2" sx={{ fontWeight: 700, color: '#0f172a' }}>
                                            ₹{Number(selectedDetail.amount || 2000).toLocaleString('en-IN')}
                                        </Typography>
                                    </Box>
                                    <Box>
                                        <Typography variant="caption" sx={{ color: '#64748b' }}>Deposit Mode</Typography>
                                        <Typography variant="body2">
                                            {selectedDetail.paymentMode || 'Cash'}
                                        </Typography>
                                    </Box>
                                    <Box>
                                        <Typography variant="caption" sx={{ color: '#64748b' }}>Deposit Status</Typography>
                                        <Box sx={{ mt: 0.3 }}>
                                            <Chip
                                                label={selectedDetail.paid ? 'PAID' : 'UNPAID'}
                                                size="small"
                                                color={selectedDetail.paid ? 'success' : 'default'}
                                                sx={{ fontWeight: 700 }}
                                            />
                                        </Box>
                                    </Box>
                                    <Box>
                                        <Typography variant="caption" sx={{ color: '#64748b' }}>Refund Status</Typography>
                                        <Box sx={{ mt: 0.3 }}>
                                            <Chip
                                                label={selectedDetail.refundStatus || 'N/A'}
                                                size="small"
                                                color={selectedDetail.refundStatus === 'Refunded' ? 'info' : selectedDetail.refundStatus === 'Refund Pending' ? 'warning' : 'default'}
                                                sx={{ fontWeight: 700 }}
                                            />
                                        </Box>
                                    </Box>
                                    {selectedDetail.notes && (
                                        <Box sx={{ gridColumn: 'span 2' }}>
                                            <Typography variant="caption" sx={{ color: '#64748b' }}>Notes</Typography>
                                            <Typography variant="body2" sx={{ bgcolor: '#f8fafc', p: 1, borderRadius: 1.5 }}>
                                                {selectedDetail.notes}
                                            </Typography>
                                        </Box>
                                    )}
                                </Box>
                            )}
                        </Box>
                    )}
                </DialogContent>
                <DialogActions sx={{ p: 2 }}>
                    <Button
                        variant="outlined"
                        onClick={() => setDetailModalOpen(false)}
                        sx={{ textTransform: 'none', borderRadius: 2 }}
                    >
                        Close
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
};

export default Payments;
