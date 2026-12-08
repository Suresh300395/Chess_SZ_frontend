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
    Divider,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    IconButton,
    Tooltip,
    InputAdornment,
    FormControl,
    InputLabel,
    Select,
    MenuItem,
    ListItemText
} from '@mui/material';
import TuneIcon from '@mui/icons-material/Tune';
import AddIcon from '@mui/icons-material/Add';
import SaveIcon from '@mui/icons-material/Save';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import CloseIcon from '@mui/icons-material/Close';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import EventNoteIcon from '@mui/icons-material/EventNote';
import CurrencyRupeeIcon from '@mui/icons-material/CurrencyRupee';
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings';
import FreeBreakfastIcon from '@mui/icons-material/FreeBreakfast';
import LunchDiningIcon from '@mui/icons-material/LunchDining';
import DinnerDiningIcon from '@mui/icons-material/DinnerDining';
import RestaurantMenuIcon from '@mui/icons-material/RestaurantMenu';
import { toast } from 'sonner';
import { foodTokenAPI, authAPI } from '../../utils/api';

const DEFAULT_MEALS = { breakfast: true, lunch: true, dinner: true };
const DEFAULT_PRICES = { breakfast: 50, lunch: 100, dinner: 100 };

const MEAL_OPTIONS = [
    { key: 'breakfast', label: 'Breakfast', icon: <FreeBreakfastIcon sx={{ fontSize: 18 }} />, color: '#b45309', bg: '#fef3c7', border: '#fde68a' },
    { key: 'lunch', label: 'Lunch', icon: <LunchDiningIcon sx={{ fontSize: 18 }} />, color: '#047857', bg: '#dcfce7', border: '#86efac' },
    { key: 'dinner', label: 'Dinner', icon: <DinnerDiningIcon sx={{ fontSize: 18 }} />, color: '#1d4ed8', bg: '#dbeafe', border: '#93c5fd' }
];

const formatDisplayDate = (dateStr) => {
    if (!dateStr) return 'Not Selected';
    const d = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const normalizePrices = (raw = {}) => ({
    breakfast: Number.isFinite(Number(raw?.breakfast)) && raw?.breakfast !== '' && Number(raw?.breakfast) >= 0 ? Number(raw.breakfast) : DEFAULT_PRICES.breakfast,
    lunch: Number.isFinite(Number(raw?.lunch)) && raw?.lunch !== '' && Number(raw?.lunch) >= 0 ? Number(raw.lunch) : DEFAULT_PRICES.lunch,
    dinner: Number.isFinite(Number(raw?.dinner)) && raw?.dinner !== '' && Number(raw?.dinner) >= 0 ? Number(raw.dinner) : DEFAULT_PRICES.dinner
});

const buildScheduleDays = (startDate, endDate, startDateMeals, endDateMeals, mealPrices = DEFAULT_PRICES) => {
    if (!startDate || !endDate || endDate < startDate) return [];
    const list = [];
    const cur = new Date(`${startDate}T00:00:00Z`);
    const end = new Date(`${endDate}T00:00:00Z`);
    if (Number.isNaN(cur.getTime()) || Number.isNaN(end.getTime())) return [];

    const prices = normalizePrices(mealPrices);
    while (cur <= end && list.length < 31) {
        const iso = cur.toISOString().slice(0, 10);
        let toggles = DEFAULT_MEALS;
        let tag = 'Full Day';
        if (iso === startDate && iso === endDate) {
            toggles = startDateMeals || DEFAULT_MEALS;
            tag = 'Start & End Date';
        } else if (iso === startDate) {
            toggles = startDateMeals || DEFAULT_MEALS;
            tag = 'Starting Date';
        } else if (iso === endDate) {
            toggles = endDateMeals || DEFAULT_MEALS;
            tag = 'Ending Date';
        }
        const meals = MEAL_OPTIONS
            .filter(m => toggles[m.key] !== false)
            .map(m => ({ ...m, price: prices[m.key] }));
        const dayTotal = meals.reduce((sum, m) => sum + m.price, 0);
        list.push({ date: iso, tag, meals, dayTotal });
        cur.setUTCDate(cur.getUTCDate() + 1);
    }
    return list;
};

const MealsConfig = () => {
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [deletingId, setDeletingId] = useState(null);
    const [configs, setConfigs] = useState([]);
    const [admins, setAdmins] = useState([]);

    const [modalOpen, setModalOpen] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [eventName, setEventName] = useState('');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [startDateMeals, setStartDateMeals] = useState({ ...DEFAULT_MEALS });
    const [endDateMeals, setEndDateMeals] = useState({ ...DEFAULT_MEALS });
    const [mealPrices, setMealPrices] = useState({ ...DEFAULT_PRICES });
    const [assignedAdmins, setAssignedAdmins] = useState([]);

    const fetchConfigs = async () => {
        try {
            const res = await foodTokenAPI.getMealsConfig();
            if (!res.ok) throw new Error('Failed to load meals configs');
            const data = await res.json();
            setConfigs(Array.isArray(data.configs) ? data.configs : []);
        } catch (err) {
            console.error('Error loading meals configs:', err);
            toast.error('Failed to load meal configurations.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        let mounted = true;
        const init = async () => {
            try {
                const [cfgRes, adminsRes] = await Promise.all([
                    foodTokenAPI.getMealsConfig(),
                    authAPI.getAdmins()
                ]);
                if (!cfgRes.ok) throw new Error('Failed to load meals configs');
                const cfgData = await cfgRes.json();
                const adminsData = adminsRes.ok ? await adminsRes.json() : [];
                if (mounted) {
                    setConfigs(Array.isArray(cfgData.configs) ? cfgData.configs : []);
                    setAdmins(Array.isArray(adminsData) ? adminsData : []);
                }
            } catch (err) {
                console.error('Error loading meals configs:', err);
                toast.error('Failed to load meal configurations.');
            } finally {
                if (mounted) setLoading(false);
            }
        };
        init();
        return () => {
            mounted = false;
        };
    }, []);

    const adminLabelMap = useMemo(() => {
        const map = new Map();
        for (const adm of admins) {
            if (!adm) continue;
            const label = adm.username || adm.mobile || String(adm._id);
            if (adm._id) map.set(String(adm._id), label);
            if (adm.username) map.set(String(adm.username), label);
        }
        return map;
    }, [admins]);

    const resolveAdminLabel = (val) => adminLabelMap.get(String(val)) || String(val);

    const isSameDay = Boolean(startDate && endDate && startDate === endDate);

    const handleOpenAddModal = () => {
        setEditingId(null);
        setEventName('');
        setStartDate('');
        setEndDate('');
        setStartDateMeals({ ...DEFAULT_MEALS });
        setEndDateMeals({ ...DEFAULT_MEALS });
        setMealPrices({ ...DEFAULT_PRICES });
        setAssignedAdmins([]);
        setModalOpen(true);
    };

    const handleOpenEditModal = (cfg) => {
        setEditingId(cfg._id);
        setEventName(cfg.eventName || '');
        setStartDate(cfg.startDate || '');
        setEndDate(cfg.endDate || '');
        setStartDateMeals({
            breakfast: cfg.startDateMeals?.breakfast !== false,
            lunch: cfg.startDateMeals?.lunch !== false,
            dinner: cfg.startDateMeals?.dinner !== false
        });
        setEndDateMeals({
            breakfast: cfg.endDateMeals?.breakfast !== false,
            lunch: cfg.endDateMeals?.lunch !== false,
            dinner: cfg.endDateMeals?.dinner !== false
        });
        setMealPrices(normalizePrices(cfg.mealPrices));
        setAssignedAdmins(Array.isArray(cfg.assignedAdmins) ? cfg.assignedAdmins : []);
        setModalOpen(true);
    };

    const handleCloseModal = () => {
        if (saving) return;
        setModalOpen(false);
    };

    const handleToggleMeal = (whichDate, mealKey) => {
        if (whichDate === 'start') {
            setStartDateMeals(prev => {
                const updated = { ...prev, [mealKey]: !prev[mealKey] };
                if (isSameDay) setEndDateMeals(updated);
                return updated;
            });
        } else {
            setEndDateMeals(prev => ({ ...prev, [mealKey]: !prev[mealKey] }));
        }
    };

    const handlePriceChange = (mealKey, rawValue) => {
        if (rawValue === '') {
            setMealPrices(prev => ({ ...prev, [mealKey]: '' }));
            return;
        }
        const num = Number(rawValue);
        if (!Number.isFinite(num) || num < 0) return;
        setMealPrices(prev => ({ ...prev, [mealKey]: num }));
    };

    const handleAssignedAdminsChange = (e) => {
        const val = e.target.value;
        const arr = typeof val === 'string' ? val.split(',') : val;
        if (arr.includes('__ALL__')) {
            setAssignedAdmins([]);
            return;
        }
        setAssignedAdmins(arr.filter(Boolean));
    };

    const handleSave = async () => {
        if (!eventName.trim()) {
            toast.error('Please enter Event Name.');
            return;
        }
        if (!startDate) {
            toast.error('Please select a Starting Date.');
            return;
        }
        if (!endDate) {
            toast.error('Please select an Ending Date.');
            return;
        }
        if (endDate < startDate) {
            toast.error('Ending Date cannot be earlier than Starting Date.');
            return;
        }

        const cleanPrices = {
            breakfast: mealPrices.breakfast === '' ? 0 : Number(mealPrices.breakfast),
            lunch: mealPrices.lunch === '' ? 0 : Number(mealPrices.lunch),
            dinner: mealPrices.dinner === '' ? 0 : Number(mealPrices.dinner)
        };
        if (
            !Number.isFinite(cleanPrices.breakfast) || cleanPrices.breakfast < 0 ||
            !Number.isFinite(cleanPrices.lunch) || cleanPrices.lunch < 0 ||
            !Number.isFinite(cleanPrices.dinner) || cleanPrices.dinner < 0
        ) {
            toast.error('Please enter valid non-negative amounts for Breakfast, Lunch, and Dinner.');
            return;
        }

        const payload = {
            eventName: eventName.trim(),
            startDate,
            endDate,
            startDateMeals,
            endDateMeals: isSameDay ? startDateMeals : endDateMeals,
            mealPrices: cleanPrices,
            assignedAdmins
        };

        try {
            setSaving(true);
            const res = editingId
                ? await foodTokenAPI.updateMealsConfig(editingId, payload)
                : await foodTokenAPI.createMealsConfig(payload);
            const data = await res.json();
            if (!res.ok) {
                toast.error(data.message || 'Failed to save meal configuration.');
                return;
            }
            toast.success(editingId ? 'Meal config updated successfully!' : 'Meal config added successfully!');
            setModalOpen(false);
            await fetchConfigs();
        } catch (err) {
            console.error('Error saving meal config:', err);
            toast.error('Error saving meal configuration.');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (cfg) => {
        if (!cfg?._id || deletingId) return;
        if (!window.confirm(`Delete meal config "${cfg.eventName}"?`)) return;
        try {
            setDeletingId(cfg._id);
            const res = await foodTokenAPI.deleteMealsConfig(cfg._id);
            const data = await res.json();
            if (!res.ok) {
                toast.error(data.message || 'Failed to delete meal configuration.');
                return;
            }
            toast.success('Meal config deleted.');
            await fetchConfigs();
        } catch (err) {
            console.error('Error deleting meal config:', err);
            toast.error('Error deleting meal configuration.');
        } finally {
            setDeletingId(null);
        }
    };

    const effectiveModalPrices = useMemo(() => ({
        breakfast: mealPrices.breakfast === '' ? 0 : Number(mealPrices.breakfast || 0),
        lunch: mealPrices.lunch === '' ? 0 : Number(mealPrices.lunch || 0),
        dinner: mealPrices.dinner === '' ? 0 : Number(mealPrices.dinner || 0)
    }), [mealPrices]);

    const schedulePreview = useMemo(
        () => buildScheduleDays(startDate, endDate, startDateMeals, endDateMeals, effectiveModalPrices),
        [startDate, endDate, startDateMeals, endDateMeals, effectiveModalPrices]
    );

    const previewTotalAmount = useMemo(
        () => schedulePreview.reduce((s, d) => s + d.dayTotal, 0),
        [schedulePreview]
    );

    const renderBoundaryMealCard = (title, dateValue, mealsState, whichDate, disabled = false) => (
        <Paper
            elevation={0}
            sx={{
                p: 2,
                borderRadius: 2.5,
                border: '1px solid #e2e8f0',
                bgcolor: '#ffffff',
                flex: 1,
                minWidth: 0
            }}
        >
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.25, flexWrap: 'wrap', gap: 1 }}>
                <Box>
                    <Typography variant="subtitle2" fontWeight="700" color="#1e293b">
                        {title}
                    </Typography>
                    <Typography variant="caption" color="#64748b">
                        {dateValue ? `Date: ${formatDisplayDate(dateValue)}` : 'Select date above to preview'}
                    </Typography>
                </Box>
                <Chip
                    label={`${MEAL_OPTIONS.filter(m => mealsState[m.key]).length} Selected`}
                    size="small"
                    sx={{ bgcolor: '#eff6ff', color: '#0b5299', fontWeight: 700, height: 22 }}
                />
            </Box>

            <Divider sx={{ mb: 1.25 }} />

            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                {MEAL_OPTIONS.map((meal) => {
                    const checked = Boolean(mealsState[meal.key]);
                    const unitPrice = effectiveModalPrices[meal.key] ?? 0;
                    return (
                        <Box
                            key={meal.key}
                            onClick={() => !disabled && handleToggleMeal(whichDate, meal.key)}
                            sx={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                px: 1.25,
                                py: 0.75,
                                borderRadius: 2,
                                border: checked ? `1.5px solid ${meal.border}` : '1px solid #e2e8f0',
                                bgcolor: checked ? meal.bg : '#f8fafc',
                                cursor: disabled ? 'default' : 'pointer',
                                transition: 'all 0.15s ease',
                                opacity: disabled ? 0.65 : 1,
                                '&:hover': disabled ? undefined : {
                                    borderColor: meal.color
                                }
                            }}
                        >
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                <Checkbox
                                    checked={checked}
                                    disabled={disabled}
                                    size="small"
                                    sx={{
                                        p: 0.25,
                                        color: '#94a3b8',
                                        '&.Mui-checked': { color: meal.color }
                                    }}
                                />
                                <Box sx={{ color: checked ? meal.color : '#64748b', display: 'flex', alignItems: 'center' }}>
                                    {meal.icon}
                                </Box>
                                <Typography variant="body2" fontWeight="700" color={checked ? '#0f172a' : '#64748b'}>
                                    {meal.label}
                                </Typography>
                            </Box>
                            <Chip
                                label={`₹${unitPrice.toLocaleString('en-IN')}`}
                                size="small"
                                sx={{
                                    height: 20,
                                    fontSize: '0.7rem',
                                    fontWeight: 700,
                                    bgcolor: checked ? '#ffffff' : '#e2e8f0',
                                    color: checked ? meal.color : '#64748b'
                                }}
                            />
                        </Box>
                    );
                })}
            </Box>
        </Paper>
    );

    return (
        <Box sx={{ width: '100%' }}>
            {/* Page Header */}
            <Box sx={{ mb: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                    <Box
                        sx={{
                            width: 44,
                            height: 44,
                            borderRadius: 2,
                            bgcolor: '#eff6ff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: '#0b5299'
                        }}
                    >
                        <TuneIcon />
                    </Box>
                    <Box>
                        <Typography variant="h4" fontWeight="bold" color="#1e293b">
                            Meals Config
                        </Typography>
                        <Typography variant="body2" color="#64748b">
                            Configure event-wise meal dates, Breakfast / Lunch / Dinner pricing &amp; admin visibility
                        </Typography>
                    </Box>
                </Box>
                <Button
                    variant="contained"
                    startIcon={<AddIcon />}
                    onClick={handleOpenAddModal}
                    sx={{
                        bgcolor: '#0b5299',
                        textTransform: 'none',
                        borderRadius: 2,
                        fontWeight: 700,
                        px: 2.5,
                        py: 1,
                        '&:hover': { bgcolor: '#083f77' }
                    }}
                >
                    Add Meal Config
                </Button>
            </Box>

            {/* Configs List */}
            {loading ? (
                <Paper elevation={0} sx={{ p: 6, borderRadius: 3, border: '1px solid #e2e8f0', textAlign: 'center' }}>
                    <CircularProgress size={32} />
                    <Typography variant="body2" color="#64748b" sx={{ mt: 1.5 }}>
                        Loading meal configurations...
                    </Typography>
                </Paper>
            ) : configs.length === 0 ? (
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
                        No Meal Configs Added Yet
                    </Typography>
                    <Typography variant="body2" color="#64748b" sx={{ mt: 0.5, mb: 2.5 }}>
                        Click &ldquo;Add Meal Config&rdquo; to set up an event&apos;s meal dates, boundary meals, prices, and admin access.
                    </Typography>
                    <Button
                        variant="contained"
                        startIcon={<AddIcon />}
                        onClick={handleOpenAddModal}
                        sx={{ bgcolor: '#0b5299', textTransform: 'none', borderRadius: 2, fontWeight: 700 }}
                    >
                        Add Meal Config
                    </Button>
                </Paper>
            ) : (
                <Box
                    sx={{
                        display: 'grid',
                        gridTemplateColumns: { xs: '1fr', lg: 'repeat(2, minmax(0, 1fr))' },
                        gap: 2.5
                    }}
                >
                    {configs.map((cfg) => {
                        const cfgPrices = normalizePrices(cfg.mealPrices);
                        const days = buildScheduleDays(cfg.startDate, cfg.endDate, cfg.startDateMeals, cfg.endDateMeals, cfgPrices);
                        const totalMeals = days.reduce((s, d) => s + d.meals.length, 0);
                        const totalAmount = days.reduce((s, d) => s + d.dayTotal, 0);
                        const startMealList = MEAL_OPTIONS.filter(m => cfg.startDateMeals?.[m.key] !== false);
                        const endMealList = MEAL_OPTIONS.filter(m => cfg.endDateMeals?.[m.key] !== false);
                        const cfgAdmins = Array.isArray(cfg.assignedAdmins) ? cfg.assignedAdmins : [];

                        return (
                            <Paper
                                key={cfg._id}
                                elevation={0}
                                sx={{
                                    p: 2.5,
                                    borderRadius: 3,
                                    border: '1px solid #e2e8f0',
                                    bgcolor: '#ffffff',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: 1.75
                                }}
                            >
                                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 1.5 }}>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
                                        <Box
                                            sx={{
                                                width: 40,
                                                height: 40,
                                                borderRadius: 2,
                                                bgcolor: '#eff6ff',
                                                color: '#0b5299',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                flexShrink: 0
                                            }}
                                        >
                                            <EventNoteIcon />
                                        </Box>
                                        <Box>
                                            <Typography variant="h6" fontWeight="800" color="#0f172a" sx={{ lineHeight: 1.25 }}>
                                                {cfg.eventName}
                                            </Typography>
                                            <Typography variant="caption" color="#64748b" sx={{ fontWeight: 600 }}>
                                                {formatDisplayDate(cfg.startDate)} → {formatDisplayDate(cfg.endDate)} ({days.length} {days.length === 1 ? 'Day' : 'Days'} • {totalMeals} Meals • ₹{totalAmount.toLocaleString('en-IN')})
                                            </Typography>
                                        </Box>
                                    </Box>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                        <Tooltip title="Edit Config">
                                            <IconButton size="small" onClick={() => handleOpenEditModal(cfg)} sx={{ color: '#0b5299' }}>
                                                <EditIcon fontSize="small" />
                                            </IconButton>
                                        </Tooltip>
                                        <Tooltip title="Delete Config">
                                            <IconButton
                                                size="small"
                                                disabled={deletingId === cfg._id}
                                                onClick={() => handleDelete(cfg)}
                                                sx={{ color: '#dc2626' }}
                                            >
                                                {deletingId === cfg._id ? <CircularProgress size={16} /> : <DeleteIcon fontSize="small" />}
                                            </IconButton>
                                        </Tooltip>
                                    </Box>
                                </Box>

                                {/* Visible Admins & Meal Pricing Strip */}
                                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, alignItems: 'center' }}>
                                    {MEAL_OPTIONS.map(m => (
                                        <Chip
                                            key={m.key}
                                            label={`${m.label}: ₹${cfgPrices[m.key].toLocaleString('en-IN')}`}
                                            size="small"
                                            sx={{ height: 22, fontSize: '0.72rem', fontWeight: 700, bgcolor: m.bg, color: m.color, border: `1px solid ${m.border}` }}
                                        />
                                    ))}
                                    <Chip
                                        icon={<AdminPanelSettingsIcon sx={{ fontSize: '14px !important' }} />}
                                        label={cfgAdmins.length === 0
                                            ? 'Visible: All Admins'
                                            : `Visible: ${cfgAdmins.map(resolveAdminLabel).join(', ')}`}
                                        size="small"
                                        sx={{ height: 22, fontSize: '0.72rem', fontWeight: 700, bgcolor: '#f1f5f9', color: '#334155', border: '1px solid #cbd5e1' }}
                                    />
                                </Box>

                                <Box
                                    sx={{
                                        display: 'grid',
                                        gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
                                        gap: 1.5,
                                        bgcolor: '#f8fafc',
                                        p: 1.75,
                                        borderRadius: 2,
                                        border: '1px solid #e2e8f0'
                                    }}
                                >
                                    <Box>
                                        <Typography variant="caption" color="#64748b" fontWeight="700" display="block" sx={{ mb: 0.75 }}>
                                            Starting Date ({formatDisplayDate(cfg.startDate)})
                                        </Typography>
                                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.6 }}>
                                            {startMealList.length > 0 ? startMealList.map(m => (
                                                <Chip
                                                    key={m.key}
                                                    label={`${m.label} (₹${cfgPrices[m.key]})`}
                                                    size="small"
                                                    sx={{ height: 22, fontSize: '0.72rem', fontWeight: 700, bgcolor: m.bg, color: m.color }}
                                                />
                                            )) : (
                                                <Typography variant="caption" color="#94a3b8">None selected</Typography>
                                            )}
                                        </Box>
                                    </Box>
                                    <Box>
                                        <Typography variant="caption" color="#64748b" fontWeight="700" display="block" sx={{ mb: 0.75 }}>
                                            Ending Date ({formatDisplayDate(cfg.endDate)})
                                        </Typography>
                                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.6 }}>
                                            {endMealList.length > 0 ? endMealList.map(m => (
                                                <Chip
                                                    key={m.key}
                                                    label={`${m.label} (₹${cfgPrices[m.key]})`}
                                                    size="small"
                                                    sx={{ height: 22, fontSize: '0.72rem', fontWeight: 700, bgcolor: m.bg, color: m.color }}
                                                />
                                            )) : (
                                                <Typography variant="caption" color="#94a3b8">None selected</Typography>
                                            )}
                                        </Box>
                                    </Box>
                                </Box>
                            </Paper>
                        );
                    })}
                </Box>
            )}

            {/* Add / Edit Meal Config Modal */}
            <Dialog
                open={modalOpen}
                onClose={handleCloseModal}
                maxWidth="md"
                fullWidth
                slotProps={{ paper: { sx: { borderRadius: 3 } } }}
            >
                <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e2e8f0', bgcolor: '#f8fafc', py: 1.75 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <TuneIcon sx={{ color: '#0b5299' }} />
                        <Typography variant="h6" fontWeight="700" color="#0f172a">
                            {editingId ? 'Edit Meal Config' : 'Add Meal Config'}
                        </Typography>
                    </Box>
                    <IconButton size="small" onClick={handleCloseModal} disabled={saving}>
                        <CloseIcon fontSize="small" />
                    </IconButton>
                </DialogTitle>

                <DialogContent sx={{ p: 3, display: 'flex', flexDirection: 'column', gap: 2.5, mt: 0.5 }}>
                    {/* Event Name & Visible Admins */}
                    <Box
                        sx={{
                            display: 'grid',
                            gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
                            gap: 2
                        }}
                    >
                        <TextField
                            label="Event Name"
                            placeholder="e.g. South Zone Inter-University Chess (Men)"
                            fullWidth
                            required
                            value={eventName}
                            onChange={(e) => setEventName(e.target.value)}
                            autoFocus
                        />
                        <FormControl fullWidth>
                            <InputLabel id="visible-admins-label" shrink>Visible to Admin(s)</InputLabel>
                            <Select
                                labelId="visible-admins-label"
                                label="Visible to Admin(s)"
                                multiple
                                displayEmpty
                                value={assignedAdmins}
                                onChange={handleAssignedAdminsChange}
                                renderValue={(selected) => {
                                    if (!selected || selected.length === 0) {
                                        return (
                                            <Typography variant="body2" color="#64748b">
                                                All Admins (Everyone)
                                            </Typography>
                                        );
                                    }
                                    return (
                                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                                            {selected.map((val) => (
                                                <Chip
                                                    key={val}
                                                    label={resolveAdminLabel(val)}
                                                    size="small"
                                                    sx={{ height: 22, fontSize: '0.72rem', fontWeight: 700, bgcolor: '#eff6ff', color: '#0b5299' }}
                                                />
                                            ))}
                                        </Box>
                                    );
                                }}
                            >
                                <MenuItem value="__ALL__">
                                    <Checkbox checked={assignedAdmins.length === 0} size="small" />
                                    <ListItemText
                                        primary="All Admins (Visible to Everyone)"
                                        primaryTypographyProps={{ fontWeight: 700, fontSize: '0.88rem' }}
                                    />
                                </MenuItem>
                                {admins.length === 0 ? (
                                    <MenuItem disabled>
                                        <ListItemText primary="No admin accounts found in DB" />
                                    </MenuItem>
                                ) : admins.map((adm) => {
                                    const idStr = String(adm._id);
                                    const isChecked = assignedAdmins.includes(idStr);
                                    return (
                                        <MenuItem key={idStr} value={idStr}>
                                            <Checkbox checked={isChecked} size="small" />
                                            <ListItemText
                                                primary={adm.username}
                                                secondary={adm.mobile ? `Mobile: ${adm.mobile}` : undefined}
                                                primaryTypographyProps={{ fontWeight: 600, fontSize: '0.88rem' }}
                                            />
                                        </MenuItem>
                                    );
                                })}
                            </Select>
                        </FormControl>
                    </Box>

                    {/* Individual Meal Pricing */}
                    <Box>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mb: 1.25 }}>
                            <CurrencyRupeeIcon sx={{ color: '#0b5299', fontSize: 18 }} />
                            <Typography variant="subtitle2" fontWeight="700" color="#1e293b">
                                Meal Pricing (Per Token / Meal)
                            </Typography>
                        </Box>
                        <Box
                            sx={{
                                display: 'grid',
                                gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' },
                                gap: 2
                            }}
                        >
                            {MEAL_OPTIONS.map((meal) => (
                                <TextField
                                    key={meal.key}
                                    label={`${meal.label} Amount`}
                                    type="number"
                                    fullWidth
                                    size="small"
                                    value={mealPrices[meal.key]}
                                    onChange={(e) => handlePriceChange(meal.key, e.target.value)}
                                    slotProps={{
                                        inputLabel: { shrink: true },
                                        htmlInput: { min: 0, step: 10 },
                                        input: {
                                            startAdornment: (
                                                <InputAdornment position="start">
                                                    <Typography fontWeight="700" color={meal.color}>₹</Typography>
                                                </InputAdornment>
                                            )
                                        }
                                    }}
                                />
                            ))}
                        </Box>
                    </Box>

                    {/* Starting & Ending Dates */}
                    <Box>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mb: 1.25 }}>
                            <CalendarMonthIcon sx={{ color: '#0b5299', fontSize: 18 }} />
                            <Typography variant="subtitle2" fontWeight="700" color="#1e293b">
                                Starting Date &amp; Ending Date
                            </Typography>
                        </Box>
                        <Box
                            sx={{
                                display: 'grid',
                                gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
                                gap: 2
                            }}
                        >
                            <TextField
                                label="Starting Date"
                                type="date"
                                fullWidth
                                required
                                value={startDate}
                                onChange={(e) => {
                                    const nextStart = e.target.value;
                                    setStartDate(nextStart);
                                    if (endDate && nextStart && endDate < nextStart) {
                                        setEndDate(nextStart);
                                    }
                                }}
                                slotProps={{ inputLabel: { shrink: true } }}
                            />
                            <TextField
                                label="Ending Date"
                                type="date"
                                fullWidth
                                required
                                value={endDate}
                                onChange={(e) => setEndDate(e.target.value)}
                                slotProps={{
                                    inputLabel: { shrink: true },
                                    htmlInput: { min: startDate || undefined }
                                }}
                            />
                        </Box>
                    </Box>

                    {/* Specific Meal Toggles for Starting Date & Ending Date */}
                    <Box
                        sx={{
                            display: 'grid',
                            gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
                            gap: 2
                        }}
                    >
                        {renderBoundaryMealCard(
                            'Starting Date Meals',
                            startDate,
                            startDateMeals,
                            'start',
                            false
                        )}
                        {renderBoundaryMealCard(
                            isSameDay ? 'Ending Date Meals (Same Day)' : 'Ending Date Meals',
                            endDate,
                            isSameDay ? startDateMeals : endDateMeals,
                            'end',
                            isSameDay
                        )}
                    </Box>

                    {/* Live Preview */}
                    {schedulePreview.length > 0 && (
                        <Box>
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1, flexWrap: 'wrap', gap: 1 }}>
                                <Typography variant="subtitle2" fontWeight="700" color="#1e293b" sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                                    <RestaurantMenuIcon sx={{ color: '#0b5299', fontSize: 18 }} />
                                    Schedule Preview
                                </Typography>
                                <Chip
                                    label={`${schedulePreview.length} ${schedulePreview.length === 1 ? 'Day' : 'Days'} • ${schedulePreview.reduce((s, d) => s + d.meals.length, 0)} Meals • ₹${previewTotalAmount.toLocaleString('en-IN')}`}
                                    size="small"
                                    sx={{ bgcolor: '#eff6ff', color: '#0b5299', fontWeight: 700, height: 22 }}
                                />
                            </Box>
                            <Paper variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden', borderColor: '#e2e8f0', maxHeight: 210, overflowY: 'auto' }}>
                                {schedulePreview.map((day, idx) => (
                                    <Box
                                        key={day.date}
                                        sx={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            flexWrap: 'wrap',
                                            gap: 1,
                                            px: 1.75,
                                            py: 1,
                                            bgcolor: idx % 2 === 0 ? '#f8fafc' : '#ffffff',
                                            borderBottom: idx < schedulePreview.length - 1 ? '1px solid #e2e8f0' : 'none'
                                        }}
                                    >
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 190 }}>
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
                                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, flex: 1 }}>
                                            {day.meals.length > 0 ? day.meals.map((m) => (
                                                <Chip
                                                    key={m.key}
                                                    label={`${m.label} (₹${m.price})`}
                                                    size="small"
                                                    sx={{ height: 20, fontSize: '0.7rem', fontWeight: 700, bgcolor: m.bg, color: m.color }}
                                                />
                                            )) : (
                                                <Typography variant="caption" color="#94a3b8" sx={{ fontStyle: 'italic' }}>
                                                    No meals selected
                                                </Typography>
                                            )}
                                        </Box>
                                        <Typography variant="body2" fontWeight="800" color="#0b5299">
                                            ₹{day.dayTotal.toLocaleString('en-IN')}
                                        </Typography>
                                    </Box>
                                ))}
                            </Paper>
                        </Box>
                    )}
                </DialogContent>

                <DialogActions sx={{ p: 2, px: 3, borderTop: '1px solid #e2e8f0', bgcolor: '#f8fafc' }}>
                    <Button onClick={handleCloseModal} variant="outlined" disabled={saving} sx={{ textTransform: 'none', borderRadius: 2 }}>
                        Cancel
                    </Button>
                    <Button
                        variant="contained"
                        startIcon={saving ? <CircularProgress size={16} sx={{ color: '#fff' }} /> : <SaveIcon />}
                        onClick={handleSave}
                        disabled={saving}
                        sx={{ bgcolor: '#0b5299', textTransform: 'none', borderRadius: 2, fontWeight: 700, px: 2.5, '&:hover': { bgcolor: '#083f77' } }}
                    >
                        {saving ? 'Saving...' : (editingId ? 'Update Meal Config' : 'Save Meal Config')}
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
};

export default MealsConfig;
