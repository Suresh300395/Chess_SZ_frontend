import React, { useState, useEffect, useMemo } from 'react';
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
    InputAdornment
} from '@mui/material';
import ConfirmationNumberIcon from '@mui/icons-material/ConfirmationNumber';
import PrintIcon from '@mui/icons-material/Print';
import CancelIcon from '@mui/icons-material/Cancel';
import SearchIcon from '@mui/icons-material/Search';
import RefreshIcon from '@mui/icons-material/Refresh';
import TuneIcon from '@mui/icons-material/Tune';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CurrencyRupeeIcon from '@mui/icons-material/CurrencyRupee';
import FreeBreakfastIcon from '@mui/icons-material/FreeBreakfast';
import LunchDiningIcon from '@mui/icons-material/LunchDining';
import DinnerDiningIcon from '@mui/icons-material/DinnerDining';
import io from 'socket.io-client';
import { toast } from 'sonner';
import { foodTokenAPI, SOCKET_URL } from '../../utils/api';
import { printFoodToken, printMultipleFoodTokens } from './FoodTokens/FoodTokenPrint';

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

const MealsCoupons = () => {
    const [loading, setLoading] = useState(true);
    const [issuing, setIssuing] = useState(false);
    const [configs, setConfigs] = useState([]);
    const [selectedConfigId, setSelectedConfigId] = useState('');

    // Issue form fields
    const [participantName, setParticipantName] = useState('');
    const [mobileNo, setMobileNo] = useState('');
    const [organization, setOrganization] = useState('');
    const [quantity, setQuantity] = useState(1);
    const [selectedKeys, setSelectedKeys] = useState([]); // Array of `${mealDate}_${MealType}`

    // History table state
    const [coupons, setCoupons] = useState([]);
    const [stats, setStats] = useState({ totalIssued: 0, totalRedeemed: 0, totalCancelled: 0, totalAmount: 0 });
    const [searchQuery, setSearchQuery] = useState('');
    const [filterMealType, setFilterMealType] = useState('ALL');
    const [filterStatus, setFilterStatus] = useState('ALL');
    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(10);

    const loadData = async (configIdOverride = null) => {
        try {
            const cfgRes = await foodTokenAPI.getMealsConfig();
            if (!cfgRes.ok) throw new Error('Failed to load assigned meal configs');
            const cfgData = await cfgRes.json();
            const list = Array.isArray(cfgData.configs) ? cfgData.configs : [];
            setConfigs(list);

            const effId = configIdOverride || (list.some(c => c._id === selectedConfigId) ? selectedConfigId : (list[0]?._id || ''));
            setSelectedConfigId(effId);

            if (effId) {
                const cpRes = await foodTokenAPI.getEventCoupons({ mealConfigId: effId });
                if (cpRes.ok) {
                    const cpData = await cpRes.json();
                    setCoupons(Array.isArray(cpData.coupons) ? cpData.coupons : []);
                    setStats(cpData.stats || { totalIssued: 0, totalRedeemed: 0, totalCancelled: 0, totalAmount: 0 });
                }
            } else {
                setCoupons([]);
                setStats({ totalIssued: 0, totalRedeemed: 0, totalCancelled: 0, totalAmount: 0 });
            }
        } catch (err) {
            console.error('Error loading Meals Coupons data:', err);
            toast.error('Failed to load meals coupons data.');
        } finally {
            setLoading(false);
        }
    };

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
                    const cpRes = await foodTokenAPI.getEventCoupons({ mealConfigId: firstId });
                    if (cpRes.ok && mounted) {
                        const cpData = await cpRes.json();
                        setCoupons(Array.isArray(cpData.coupons) ? cpData.coupons : []);
                        setStats(cpData.stats || { totalIssued: 0, totalRedeemed: 0, totalCancelled: 0, totalAmount: 0 });
                    }
                }
            } catch (err) {
                console.error('Error initializing Meals Coupons:', err);
                toast.error('Failed to load meals coupons data.');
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
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const activeConfig = useMemo(
        () => configs.find(c => String(c._id) === String(selectedConfigId)) || null,
        [configs, selectedConfigId]
    );

    const scheduleDays = useMemo(
        () => getAllowedDaysFromConfig(activeConfig),
        [activeConfig]
    );

    const allAvailableKeyMap = useMemo(() => {
        const map = new Map();
        for (const day of scheduleDays) {
            for (const m of day.meals) {
                const key = `${day.date}_${m.label}`;
                map.set(key, { mealDate: day.date, mealType: m.label, price: m.price });
            }
        }
        return map;
    }, [scheduleDays]);

    const handleConfigChange = async (newId) => {
        setSelectedConfigId(newId);
        setSelectedKeys([]);
        setPage(0);
        try {
            const cpRes = await foodTokenAPI.getEventCoupons({ mealConfigId: newId });
            if (cpRes.ok) {
                const cpData = await cpRes.json();
                setCoupons(Array.isArray(cpData.coupons) ? cpData.coupons : []);
                setStats(cpData.stats || { totalIssued: 0, totalRedeemed: 0, totalCancelled: 0, totalAmount: 0 });
            }
        } catch (err) {
            console.error('Failed to fetch event coupons:', err);
        }
    };

    const handleToggleKey = (key) => {
        setSelectedKeys(prev =>
            prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
        );
    };

    const handleSelectAll = () => {
        setSelectedKeys(Array.from(allAvailableKeyMap.keys()));
    };

    const handleSelectToday = () => {
        const todayIso = new Date().toISOString().slice(0, 10);
        const todayKeys = Array.from(allAvailableKeyMap.keys()).filter(k => k.startsWith(`${todayIso}_`));
        if (todayKeys.length === 0) {
            toast.info('Today is outside this event date range.');
            return;
        }
        setSelectedKeys(todayKeys);
    };

    const selectionSummary = useMemo(() => {
        const valid = selectedKeys.filter(k => allAvailableKeyMap.has(k));
        const perPersonAmount = valid.reduce((sum, k) => sum + Number(allAvailableKeyMap.get(k)?.price || 0), 0);
        const qty = Math.max(1, Math.min(50, Number(quantity) || 1));
        return {
            selectedCount: valid.length,
            totalCoupons: valid.length * qty,
            totalAmount: perPersonAmount * qty,
            selections: valid.map(k => ({
                mealDate: allAvailableKeyMap.get(k).mealDate,
                mealType: allAvailableKeyMap.get(k).mealType
            }))
        };
    }, [selectedKeys, allAvailableKeyMap, quantity]);

    const handleIssueAndPrint = async () => {
        if (!activeConfig) return;
        if (selectionSummary.selections.length === 0) {
            toast.error('Please select at least one date & meal to issue tokens.');
            return;
        }
        try {
            setIssuing(true);
            const res = await foodTokenAPI.issueEventMealCoupons({
                mealConfigId: activeConfig._id,
                participantName: participantName.trim() || 'Guest Participant',
                mobileNo: mobileNo.trim(),
                organization: organization.trim(),
                quantity: Math.max(1, Math.min(50, Number(quantity) || 1)),
                selections: selectionSummary.selections
            });
            const data = await res.json();
            if (!res.ok) {
                toast.error(data.message || 'Failed to issue meal tokens.');
                return;
            }
            toast.success(data.message || `Issued ${data.issuedCount} coupon(s)!`);
            if (Array.isArray(data.printPayloads) && data.printPayloads.length > 0) {
                try {
                    await printMultipleFoodTokens(data.printPayloads);
                } catch (printErr) {
                    console.error('Thermal print error:', printErr);
                    toast.error('Coupons created, but print dialog failed to open.');
                }
            }
            setParticipantName('');
            setMobileNo('');
            setOrganization('');
            setQuantity(1);
            setSelectedKeys([]);
            await loadData(activeConfig._id);
        } catch (err) {
            console.error('Error issuing event coupons:', err);
            toast.error('Failed to issue meal coupons.');
        } finally {
            setIssuing(false);
        }
    };

    const handleReprint = async (coupon) => {
        try {
            const res = await foodTokenAPI.reprintEventCoupon(coupon._id);
            const data = await res.json();
            if (!res.ok) {
                toast.error(data.message || 'Cannot reprint coupon.');
                return;
            }
            await printFoodToken(data.printPayload);
        } catch (err) {
            console.error('Reprint error:', err);
            toast.error('Failed to reprint coupon.');
        }
    };

    const handleCancelCoupon = async (coupon) => {
        if (!window.confirm(`Cancel coupon ${coupon.code} for ${coupon.participantName}?`)) return;
        try {
            const res = await foodTokenAPI.cancelEventCoupon(coupon._id, 'Cancelled by admin');
            const data = await res.json();
            if (!res.ok) {
                toast.error(data.message || 'Failed to cancel coupon.');
                return;
            }
            toast.success('Coupon cancelled.');
            await loadData(activeConfig?._id);
        } catch (err) {
            console.error('Cancel error:', err);
            toast.error('Failed to cancel coupon.');
        }
    };

    const filteredCoupons = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return coupons.filter(c => {
            if (filterMealType !== 'ALL' && c.mealType !== filterMealType) return false;
            if (filterStatus !== 'ALL' && c.status !== filterStatus) return false;
            if (q) {
                const hay = `${c.code || ''} ${c.participantName || ''} ${c.mobileNo || ''} ${c.organization || ''} ${c.mealDate || ''}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }, [coupons, searchQuery, filterMealType, filterStatus]);

    const paginatedCoupons = useMemo(
        () => filteredCoupons.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage),
        [filteredCoupons, page, rowsPerPage]
    );

    if (loading) {
        return (
            <Box sx={{ width: '100%' }}>
                <Paper elevation={0} sx={{ p: 6, borderRadius: 3, border: '1px solid #e2e8f0', textAlign: 'center' }}>
                    <CircularProgress size={32} />
                    <Typography variant="body2" color="#64748b" sx={{ mt: 1.5 }}>
                        Loading Meal Configs &amp; Coupons...
                    </Typography>
                </Paper>
            </Box>
        );
    }

    if (configs.length === 0) {
        return (
            <Box sx={{ width: '100%' }}>
                <Box sx={{ mb: 3, display: 'flex', alignItems: 'center', gap: 1.5 }}>
                    <Box sx={{ width: 44, height: 44, borderRadius: 2, bgcolor: '#eff6ff', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0b5299' }}>
                        <ConfirmationNumberIcon />
                    </Box>
                    <Box>
                        <Typography variant="h4" fontWeight="bold" color="#1e293b">
                            Meals Coupons
                        </Typography>
                        <Typography variant="body2" color="#64748b">
                            Issue and print event meal coupons configured for your admin account
                        </Typography>
                    </Box>
                </Box>
                <Paper
                    elevation={0}
                    sx={{
                        p: 6,
                        borderRadius: 3,
                        border: '1px dashed #cbd5e1',
                        bgcolor: '#ffffff',
                        textAlign: 'center',
                        minHeight: 300,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center'
                    }}
                >
                    <TuneIcon sx={{ fontSize: 48, color: '#94a3b8', mb: 1.5 }} />
                    <Typography variant="h6" fontWeight="700" color="#334155">
                        No Meal Config Assigned
                    </Typography>
                    <Typography variant="body2" color="#64748b" sx={{ mt: 0.5, maxWidth: 440 }}>
                        There are currently no Meal Configs assigned to your admin account in Meals Config. Ask Superadmin to add or assign an event config to issue tokens here.
                    </Typography>
                </Paper>
            </Box>
        );
    }

    const activePrices = {
        breakfast: Number(activeConfig?.mealPrices?.breakfast ?? 50),
        lunch: Number(activeConfig?.mealPrices?.lunch ?? 100),
        dinner: Number(activeConfig?.mealPrices?.dinner ?? 100)
    };

    return (
        <Box sx={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 3 }}>
            {/* Header & Event Switcher */}
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                    <Box sx={{ width: 44, height: 44, borderRadius: 2, bgcolor: '#eff6ff', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0b5299' }}>
                        <ConfirmationNumberIcon />
                    </Box>
                    <Box>
                        <Typography variant="h4" fontWeight="bold" color="#1e293b">
                            Meals Coupons
                        </Typography>
                        <Typography variant="body2" color="#64748b">
                            Issue &amp; print thermal food coupons from your assigned Meals Configs
                        </Typography>
                    </Box>
                </Box>

                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
                    <FormControl size="small" sx={{ minWidth: 280, bgcolor: '#ffffff' }}>
                        <InputLabel id="meals-coupons-event-label">Assigned Event Config</InputLabel>
                        <Select
                            labelId="meals-coupons-event-label"
                            label="Assigned Event Config"
                            value={selectedConfigId}
                            onChange={(e) => handleConfigChange(e.target.value)}
                        >
                            {configs.map(cfg => (
                                <MenuItem key={cfg._id} value={cfg._id}>
                                    {cfg.eventName} ({formatDisplayDate(cfg.startDate)} – {formatDisplayDate(cfg.endDate)})
                                </MenuItem>
                            ))}
                        </Select>
                    </FormControl>
                    <Tooltip title="Refresh">
                        <IconButton onClick={() => loadData(selectedConfigId)} sx={{ bgcolor: '#ffffff', border: '1px solid #e2e8f0' }}>
                            <RefreshIcon fontSize="small" />
                        </IconButton>
                    </Tooltip>
                </Box>
            </Box>

            {/* KPI Summary Row */}
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' }, gap: 2 }}>
                <Paper elevation={0} sx={{ p: 2.25, borderRadius: 3, border: '1px solid #e2e8f0', bgcolor: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Box>
                        <Typography variant="caption" fontWeight="700" color="#64748b">COUPONS ISSUED</Typography>
                        <Typography variant="h4" fontWeight="800" color="#0b5299">{stats.totalActive || 0}</Typography>
                        <Typography variant="caption" color="#64748b">{stats.totalRedeemed || 0} Redeemed</Typography>
                    </Box>
                    <Box sx={{ width: 44, height: 44, borderRadius: 2, bgcolor: '#eff6ff', color: '#0b5299', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <ConfirmationNumberIcon />
                    </Box>
                </Paper>
                <Paper elevation={0} sx={{ p: 2.25, borderRadius: 3, border: '1px solid #e2e8f0', bgcolor: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Box>
                        <Typography variant="caption" fontWeight="700" color="#64748b">TOTAL COLLECTION</Typography>
                        <Typography variant="h4" fontWeight="800" color="#059669">₹{Number(stats.totalAmount || 0).toLocaleString('en-IN')}</Typography>
                        <Typography variant="caption" color="#64748b">Event Meal Coupon Revenue</Typography>
                    </Box>
                    <Box sx={{ width: 44, height: 44, borderRadius: 2, bgcolor: '#ecfdf5', color: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <CurrencyRupeeIcon />
                    </Box>
                </Paper>
                <Paper elevation={0} sx={{ p: 2.25, borderRadius: 3, border: '1px solid #e2e8f0', bgcolor: '#ffffff', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 0.75 }}>
                    <Typography variant="caption" fontWeight="700" color="#64748b">EVENT PRICING RATES</Typography>
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.6 }}>
                        {MEAL_META.map(m => (
                            <Chip
                                key={m.key}
                                label={`${m.label}: ₹${activePrices[m.key]}`}
                                size="small"
                                sx={{ height: 22, fontSize: '0.72rem', fontWeight: 700, bgcolor: m.bg, color: m.color }}
                            />
                        ))}
                    </Box>
                </Paper>
            </Box>

            {/* Issue Meal Tokens Form */}
            {activeConfig && (
                <Paper elevation={0} sx={{ p: 3, borderRadius: 3, border: '1px solid #e2e8f0', bgcolor: '#ffffff' }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1.5, mb: 2 }}>
                        <Box>
                            <Typography variant="h6" fontWeight="700" color="#1e293b">
                                Issue Meal Tokens — {activeConfig.eventName}
                            </Typography>
                            <Typography variant="caption" color="#64748b">
                                Valid Dates: {formatDisplayDate(activeConfig.startDate)} → {formatDisplayDate(activeConfig.endDate)}
                            </Typography>
                        </Box>
                        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                            <Button size="small" variant="outlined" onClick={handleSelectToday} sx={{ textTransform: 'none', borderRadius: 1.5 }}>
                                Select Today
                            </Button>
                            <Button size="small" variant="outlined" onClick={handleSelectAll} sx={{ textTransform: 'none', borderRadius: 1.5 }}>
                                Select All Meals
                            </Button>
                            {selectedKeys.length > 0 && (
                                <Button size="small" color="inherit" onClick={() => setSelectedKeys([])} sx={{ textTransform: 'none', borderRadius: 1.5 }}>
                                    Clear
                                </Button>
                            )}
                        </Box>
                    </Box>

                    {/* Recipient Inputs */}
                    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: '1.3fr 1fr 1.2fr 0.6fr' }, gap: 2, mb: 2.5 }}>
                        <TextField
                            label="Participant / Guest Name"
                            placeholder="e.g. Guest Player"
                            size="small"
                            value={participantName}
                            onChange={(e) => setParticipantName(e.target.value)}
                        />
                        <TextField
                            label="Mobile Number (Optional)"
                            placeholder="e.g. 9876543210"
                            size="small"
                            value={mobileNo}
                            onChange={(e) => setMobileNo(e.target.value)}
                        />
                        <TextField
                            label="University / Team / Dept (Optional)"
                            placeholder="e.g. JNTUK Team"
                            size="small"
                            value={organization}
                            onChange={(e) => setOrganization(e.target.value)}
                        />
                        <TextField
                            label="Coupon Qty"
                            type="number"
                            size="small"
                            value={quantity}
                            onChange={(e) => {
                                const v = Number(e.target.value);
                                setQuantity(v >= 1 && v <= 50 ? Math.floor(v) : (e.target.value === '' ? '' : 1));
                            }}
                            slotProps={{ htmlInput: { min: 1, max: 50 } }}
                        />
                    </Box>

                    {/* Configured Date-wise Meals Selection Grid */}
                    <Paper variant="outlined" sx={{ borderRadius: 2.5, overflow: 'hidden', borderColor: '#e2e8f0', mb: 2.5 }}>
                        {scheduleDays.length === 0 ? (
                            <Box sx={{ p: 3, textAlign: 'center', color: '#94a3b8' }}>
                                <Typography variant="body2">No meals enabled in this date range.</Typography>
                            </Box>
                        ) : scheduleDays.map((day, idx) => (
                            <Box
                                key={day.date}
                                sx={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    flexWrap: 'wrap',
                                    gap: 1.5,
                                    px: 2,
                                    py: 1.25,
                                    bgcolor: idx % 2 === 0 ? '#f8fafc' : '#ffffff',
                                    borderBottom: idx < scheduleDays.length - 1 ? '1px solid #e2e8f0' : 'none'
                                }}
                            >
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 195 }}>
                                    <Typography variant="body2" fontWeight="700" color="#1e293b">
                                        {formatDisplayDate(day.date)}
                                    </Typography>
                                    <Chip
                                        label={day.tag}
                                        size="small"
                                        sx={{
                                            height: 20,
                                            fontSize: '0.68rem',
                                            fontWeight: 700,
                                            bgcolor: day.tag === 'Full Day' ? '#f1f5f9' : '#e0f2fe',
                                            color: day.tag === 'Full Day' ? '#475569' : '#0369a1'
                                        }}
                                    />
                                </Box>
                                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, flex: 1 }}>
                                    {day.meals.map(m => {
                                        const key = `${day.date}_${m.label}`;
                                        const isChecked = selectedKeys.includes(key);
                                        return (
                                            <Box
                                                key={key}
                                                onClick={() => handleToggleKey(key)}
                                                sx={{
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    gap: 0.75,
                                                    px: 1.25,
                                                    py: 0.5,
                                                    borderRadius: 2,
                                                    cursor: 'pointer',
                                                    border: isChecked ? `1.5px solid ${m.color}` : '1px solid #cbd5e1',
                                                    bgcolor: isChecked ? m.bg : '#ffffff',
                                                    transition: 'all 0.15s ease'
                                                }}
                                            >
                                                <Checkbox
                                                    checked={isChecked}
                                                    size="small"
                                                    sx={{ p: 0, color: '#94a3b8', '&.Mui-checked': { color: m.color } }}
                                                />
                                                <Box sx={{ color: isChecked ? m.color : '#64748b', display: 'flex', alignItems: 'center' }}>
                                                    {m.icon}
                                                </Box>
                                                <Typography variant="body2" fontWeight="700" color={isChecked ? '#0f172a' : '#475569'}>
                                                    {m.label}
                                                </Typography>
                                                <Typography variant="caption" fontWeight="700" color={m.color}>
                                                    ₹{m.price}
                                                </Typography>
                                            </Box>
                                        );
                                    })}
                                </Box>
                            </Box>
                        ))}
                    </Paper>

                    {/* Footer Total & Issue Button */}
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
                            <Chip
                                icon={<CheckCircleIcon sx={{ fontSize: '16px !important' }} />}
                                label={`${selectionSummary.totalCoupons} ${selectionSummary.totalCoupons === 1 ? 'Coupon' : 'Coupons'} Selected`}
                                sx={{ bgcolor: '#eff6ff', color: '#0b5299', fontWeight: 700 }}
                            />
                            <Typography variant="h6" fontWeight="800" color="#059669">
                                Total: ₹{selectionSummary.totalAmount.toLocaleString('en-IN')}
                            </Typography>
                        </Box>
                        <Button
                            variant="contained"
                            startIcon={issuing ? <CircularProgress size={18} sx={{ color: '#fff' }} /> : <PrintIcon />}
                            onClick={handleIssueAndPrint}
                            disabled={issuing || selectionSummary.totalCoupons === 0}
                            sx={{
                                bgcolor: '#059669',
                                textTransform: 'none',
                                borderRadius: 2,
                                fontWeight: 700,
                                px: 3,
                                py: 1.1,
                                '&:hover': { bgcolor: '#047857' }
                            }}
                        >
                            {issuing ? 'Issuing & Printing...' : `Issue & Print Tokens (${selectionSummary.totalCoupons})`}
                        </Button>
                    </Box>
                </Paper>
            )}

            {/* Issued Coupons History Table */}
            <Paper elevation={0} sx={{ p: 3, borderRadius: 3, border: '1px solid #e2e8f0', bgcolor: '#ffffff' }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1.5, mb: 2 }}>
                    <Typography variant="h6" fontWeight="700" color="#1e293b">
                        Issued Meal Coupons ({filteredCoupons.length})
                    </Typography>
                    <Box sx={{ display: 'flex', gap: 1.25, flexWrap: 'wrap' }}>
                        <TextField
                            size="small"
                            placeholder="Search code, name, mobile..."
                            value={searchQuery}
                            onChange={(e) => { setSearchQuery(e.target.value); setPage(0); }}
                            slotProps={{
                                input: {
                                    startAdornment: (
                                        <InputAdornment position="start">
                                            <SearchIcon fontSize="small" sx={{ color: '#94a3b8' }} />
                                        </InputAdornment>
                                    )
                                }
                            }}
                            sx={{ minWidth: 220 }}
                        />
                        <FormControl size="small" sx={{ minWidth: 130 }}>
                            <InputLabel>Meal</InputLabel>
                            <Select label="Meal" value={filterMealType} onChange={(e) => { setFilterMealType(e.target.value); setPage(0); }}>
                                <MenuItem value="ALL">All Meals</MenuItem>
                                <MenuItem value="Breakfast">Breakfast</MenuItem>
                                <MenuItem value="Lunch">Lunch</MenuItem>
                                <MenuItem value="Dinner">Dinner</MenuItem>
                            </Select>
                        </FormControl>
                        <FormControl size="small" sx={{ minWidth: 130 }}>
                            <InputLabel>Status</InputLabel>
                            <Select label="Status" value={filterStatus} onChange={(e) => { setFilterStatus(e.target.value); setPage(0); }}>
                                <MenuItem value="ALL">All Statuses</MenuItem>
                                <MenuItem value="ISSUED">Issued</MenuItem>
                                <MenuItem value="REDEEMED">Redeemed</MenuItem>
                                <MenuItem value="CANCELLED">Cancelled</MenuItem>
                            </Select>
                        </FormControl>
                    </Box>
                </Box>

                <TableContainer sx={{ border: '1px solid #e2e8f0', borderRadius: 2 }}>
                    <Table size="small">
                        <TableHead sx={{ bgcolor: '#f8fafc' }}>
                            <TableRow>
                                <TableCell sx={{ fontWeight: 700 }}>Code</TableCell>
                                <TableCell sx={{ fontWeight: 700 }}>Participant / Org</TableCell>
                                <TableCell sx={{ fontWeight: 700 }}>Meal Date &amp; Type</TableCell>
                                <TableCell sx={{ fontWeight: 700 }}>Amount</TableCell>
                                <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                                <TableCell sx={{ fontWeight: 700 }}>Issued By</TableCell>
                                <TableCell align="right" sx={{ fontWeight: 700 }}>Actions</TableCell>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {paginatedCoupons.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={7} align="center" sx={{ py: 4, color: '#94a3b8' }}>
                                        No coupons found for this event.
                                    </TableCell>
                                </TableRow>
                            ) : paginatedCoupons.map(c => (
                                <TableRow key={c._id} hover>
                                    <TableCell sx={{ fontFamily: 'monospace', fontWeight: 700, color: '#0b5299' }}>{c.code}</TableCell>
                                    <TableCell>
                                        <Typography variant="body2" fontWeight="600" color="#1e293b">{c.participantName}</Typography>
                                        {(c.mobileNo || c.organization) && (
                                            <Typography variant="caption" color="#64748b">
                                                {[c.mobileNo, c.organization].filter(Boolean).join(' • ')}
                                            </Typography>
                                        )}
                                    </TableCell>
                                    <TableCell>
                                        <Typography variant="body2" fontWeight="600">{formatDisplayDate(c.mealDate)}</Typography>
                                        <Typography variant="caption" color="#64748b">{c.mealType}</Typography>
                                    </TableCell>
                                    <TableCell sx={{ fontWeight: 700 }}>₹{Number(c.price || 0).toLocaleString('en-IN')}</TableCell>
                                    <TableCell>
                                        <Chip
                                            label={c.status}
                                            size="small"
                                            color={c.status === 'REDEEMED' ? 'success' : (c.status === 'CANCELLED' ? 'error' : 'primary')}
                                            sx={{ fontWeight: 700, height: 22, fontSize: '0.7rem' }}
                                        />
                                    </TableCell>
                                    <TableCell>
                                        <Typography variant="body2">{c.issuedBy}</Typography>
                                        <Typography variant="caption" color="#64748b">
                                            {c.issuedAt ? new Date(c.issuedAt).toLocaleString('en-IN') : ''}
                                        </Typography>
                                    </TableCell>
                                    <TableCell align="right">
                                        {c.status !== 'CANCELLED' && (
                                            <Tooltip title="Print Coupon">
                                                <IconButton size="small" color="primary" onClick={() => handleReprint(c)}>
                                                    <PrintIcon fontSize="small" />
                                                </IconButton>
                                            </Tooltip>
                                        )}
                                        {c.status === 'ISSUED' && (
                                            <Tooltip title="Cancel Coupon">
                                                <IconButton size="small" color="error" onClick={() => handleCancelCoupon(c)}>
                                                    <CancelIcon fontSize="small" />
                                                </IconButton>
                                            </Tooltip>
                                        )}
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </TableContainer>

                <TablePagination
                    component="div"
                    count={filteredCoupons.length}
                    page={page}
                    onPageChange={(_e, newPage) => setPage(newPage)}
                    rowsPerPage={rowsPerPage}
                    onRowsPerPageChange={(e) => { setRowsPerPage(parseInt(e.target.value, 10)); setPage(0); }}
                    rowsPerPageOptions={[10, 25, 50]}
                />
            </Paper>
        </Box>
    );
};

export default MealsCoupons;
