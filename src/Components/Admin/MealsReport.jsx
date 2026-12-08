import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
    Box,
    Typography,
    Paper,
    TextField,
    Button,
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
import AssessmentIcon from '@mui/icons-material/Assessment';
import DownloadIcon from '@mui/icons-material/Download';
import RefreshIcon from '@mui/icons-material/Refresh';
import SearchIcon from '@mui/icons-material/Search';
import ClearIcon from '@mui/icons-material/Clear';
import RestaurantIcon from '@mui/icons-material/Restaurant';
import CurrencyRupeeIcon from '@mui/icons-material/CurrencyRupee';
import FreeBreakfastIcon from '@mui/icons-material/FreeBreakfast';
import LunchDiningIcon from '@mui/icons-material/LunchDining';
import DinnerDiningIcon from '@mui/icons-material/DinnerDining';
import * as XLSX from 'xlsx';
import io from 'socket.io-client';
import { toast } from 'sonner';
import { foodTokenAPI, mealsPaymentAPI, SOCKET_URL } from '../../utils/api';

const formatDisplayDate = (dateStr) => {
    if (!dateStr) return '—';
    const d = new Date(`${String(dateStr).split('T')[0]}T00:00:00`);
    if (Number.isNaN(d.getTime())) return String(dateStr);
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const MEAL_CHIP_STYLE = {
    Breakfast: { bgcolor: '#fef3c7', color: '#b45309', icon: <FreeBreakfastIcon sx={{ fontSize: '14px !important' }} /> },
    Lunch: { bgcolor: '#dcfce7', color: '#047857', icon: <LunchDiningIcon sx={{ fontSize: '14px !important' }} /> },
    Dinner: { bgcolor: '#dbeafe', color: '#1d4ed8', icon: <DinnerDiningIcon sx={{ fontSize: '14px !important' }} /> }
};

const MealsReport = () => {
    const [loading, setLoading] = useState(true);
    const [configs, setConfigs] = useState([]);
    const [selectedConfigId, setSelectedConfigId] = useState('ALL');

    // Filters
    const [fromDate, setFromDate] = useState('');
    const [toDate, setToDate] = useState('');
    const [mealType, setMealType] = useState('ALL');
    const [searchQuery, setSearchQuery] = useState('');

    // Data
    const [records, setRecords] = useState([]);
    const [summary, setSummary] = useState({
        totalRecords: 0,
        totalAmount: 0,
        breakfastCount: 0,
        breakfastAmount: 0,
        lunchCount: 0,
        lunchAmount: 0,
        dinnerCount: 0,
        dinnerAmount: 0,
        issuedCount: 0,
        redeemedCount: 0
    });

    // Pagination
    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(15);

    const fetchReport = useCallback(async (quiet = false) => {
        if (!quiet) setLoading(true);
        try {
            const res = await mealsPaymentAPI.getReport({
                mealConfigId: selectedConfigId,
                fromDate,
                toDate,
                mealType,
                search: searchQuery.trim()
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                toast.error(data.error || 'Failed to load meals report.');
                return;
            }
            setRecords(Array.isArray(data.records) ? data.records : []);
            setSummary(data.summary || {});
        } catch (err) {
            toast.error(err?.message || 'Failed to load meals report.');
        } finally {
            if (!quiet) setLoading(false);
        }
    }, [selectedConfigId, fromDate, toDate, mealType, searchQuery]);

    useEffect(() => {
        let mounted = true;
        const init = async () => {
            try {
                const cfgRes = await foodTokenAPI.getMealsConfig();
                if (cfgRes.ok && mounted) {
                    const cfgData = await cfgRes.json();
                    const list = Array.isArray(cfgData.configs) ? cfgData.configs : [];
                    setConfigs(list);
                    if (list.length === 1) {
                        setSelectedConfigId(list[0]._id);
                    }
                }
            } catch {
                // Non-fatal
            }
        };
        init();

        const socket = io(SOCKET_URL);
        socket.on('foodTokenUpdated', () => {
            fetchReport(true);
        });
        return () => {
            mounted = false;
            socket.disconnect();
        };
    }, [fetchReport]);

    useEffect(() => {
        const timer = setTimeout(() => {
            fetchReport();
        }, 200);
        return () => clearTimeout(timer);
    }, [fetchReport]);

    const paginatedRecords = useMemo(() => {
        const start = page * rowsPerPage;
        return records.slice(start, start + rowsPerPage);
    }, [records, page, rowsPerPage]);

    const handleClearFilters = () => {
        setFromDate('');
        setToDate('');
        setMealType('ALL');
        setSearchQuery('');
        setPage(0);
    };

    const handleDownloadExcel = () => {
        if (records.length === 0) {
            toast.info('No student meals records to export.');
            return;
        }
        const rows = records.map((r, idx) => ({
            'S.No': idx + 1,
            'Event Name': r.eventName || '',
            'Meal Date': formatDisplayDate(r.mealDate),
            'Meal Type': r.mealType || '',
            'Student Mobile': r.mobileNo || '',
            'Student Name': r.participantName || '',
            'University / Dept': r.organization || '',
            'Amount (INR)': Number(r.price || 0),
            'Coupon Code': r.code || '',
            'Coupon Status': r.status || '',
            'Print Status': r.printed ? 'Printed' : 'Not Printed',
            'Razorpay Order ID': r.orderId || '',
            'Razorpay Payment ID': r.paymentId || '',
            'Issued At': r.issuedAt ? new Date(r.issuedAt).toLocaleString('en-IN') : '',
            'Redeemed At': r.redeemedAt ? new Date(r.redeemedAt).toLocaleString('en-IN') : ''
        }));

        const worksheet = XLSX.utils.json_to_sheet(rows);
        worksheet['!cols'] = [
            { wch: 6 },
            { wch: 24 },
            { wch: 14 },
            { wch: 12 },
            { wch: 15 },
            { wch: 22 },
            { wch: 20 },
            { wch: 12 },
            { wch: 14 },
            { wch: 12 },
            { wch: 12 },
            { wch: 22 },
            { wch: 22 },
            { wch: 20 },
            { wch: 20 }
        ];
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, 'Meals Report');

        const today = new Date().toISOString().slice(0, 10);
        XLSX.writeFile(workbook, `Meals_Report_${today}.xlsx`);
        toast.success(`Downloaded Excel (${records.length} records).`);
    };

    return (
        <Box sx={{ maxWidth: 1250, mx: 'auto', pb: 4 }}>
            {/* Header */}
            <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 2, mb: 3 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                    <Box sx={{ p: 1.2, borderRadius: 2.5, bgcolor: '#eff6ff', color: '#0b5299', display: 'flex' }}>
                        <AssessmentIcon />
                    </Box>
                    <Box>
                        <Typography variant="h5" sx={{ fontWeight: 800, color: '#0f172a', lineHeight: 1.2 }}>
                            Meals Report
                        </Typography>
                        <Typography variant="body2" sx={{ color: '#64748b' }}>
                            Student-wise meal coupons report with date, meal type &amp; mobile filters
                        </Typography>
                    </Box>
                </Box>

                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, flexWrap: 'wrap' }}>
                    {configs.length > 0 && (
                        <FormControl size="small" sx={{ minWidth: 230, bgcolor: '#ffffff' }}>
                            <InputLabel id="meals-report-event-label">Event Config</InputLabel>
                            <Select
                                labelId="meals-report-event-label"
                                value={selectedConfigId}
                                label="Event Config"
                                onChange={(e) => {
                                    setSelectedConfigId(e.target.value);
                                    setPage(0);
                                }}
                                sx={{ borderRadius: 2, fontWeight: 600 }}
                            >
                                <MenuItem value="ALL">All Assigned Events</MenuItem>
                                {configs.map(cfg => (
                                    <MenuItem key={cfg._id} value={cfg._id}>
                                        {cfg.eventName}
                                    </MenuItem>
                                ))}
                            </Select>
                        </FormControl>
                    )}

                    <Button
                        variant="contained"
                        size="small"
                        startIcon={<DownloadIcon />}
                        onClick={handleDownloadExcel}
                        disabled={records.length === 0 || loading}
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

                    <Tooltip title="Refresh">
                        <IconButton
                            onClick={() => fetchReport()}
                            disabled={loading}
                            sx={{ border: '1px solid #e2e8f0', borderRadius: 2, bgcolor: '#ffffff' }}
                        >
                            <RefreshIcon />
                        </IconButton>
                    </Tooltip>
                </Box>
            </Box>

            {/* Summary KPI Cards */}
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' }, gap: 2, mb: 3 }}>
                <Paper sx={{ p: 2.25, borderRadius: 3, border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Box>
                        <Typography variant="caption" sx={{ fontWeight: 700, color: '#64748b', letterSpacing: 0.5 }}>
                            TOTAL MEALS / COUPONS
                        </Typography>
                        <Typography variant="h4" sx={{ fontWeight: 800, color: '#0f172a', mt: 0.5 }}>
                            {summary.totalRecords || 0}
                        </Typography>
                        <Typography variant="caption" sx={{ color: '#0b5299', fontWeight: 600 }}>
                            {summary.issuedCount || 0} Issued • {summary.redeemedCount || 0} Redeemed
                        </Typography>
                    </Box>
                    <Box sx={{ p: 1.5, borderRadius: 2.5, bgcolor: '#eff6ff', color: '#0b5299' }}>
                        <RestaurantIcon />
                    </Box>
                </Paper>

                <Paper sx={{ p: 2.25, borderRadius: 3, border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Box>
                        <Typography variant="caption" sx={{ fontWeight: 700, color: '#64748b', letterSpacing: 0.5 }}>
                            TOTAL AMOUNT
                        </Typography>
                        <Typography variant="h4" sx={{ fontWeight: 800, color: '#047857', mt: 0.5 }}>
                            ₹{Number(summary.totalAmount || 0).toLocaleString('en-IN')}
                        </Typography>
                        <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 600 }}>
                            Filtered Meals Revenue
                        </Typography>
                    </Box>
                    <Box sx={{ p: 1.5, borderRadius: 2.5, bgcolor: '#dcfce7', color: '#047857' }}>
                        <CurrencyRupeeIcon />
                    </Box>
                </Paper>

                <Paper sx={{ p: 2.25, borderRadius: 3, border: '1px solid #e2e8f0' }}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: '#64748b', letterSpacing: 0.5, display: 'block', mb: 1 }}>
                        MEAL-WISE BREAKDOWN
                    </Typography>
                    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                        <Chip
                            size="small"
                            label={`Breakfast: ${summary.breakfastCount || 0} (₹${Number(summary.breakfastAmount || 0).toLocaleString('en-IN')})`}
                            sx={{ bgcolor: '#fef3c7', color: '#b45309', fontWeight: 700 }}
                        />
                        <Chip
                            size="small"
                            label={`Lunch: ${summary.lunchCount || 0} (₹${Number(summary.lunchAmount || 0).toLocaleString('en-IN')})`}
                            sx={{ bgcolor: '#dcfce7', color: '#047857', fontWeight: 700 }}
                        />
                        <Chip
                            size="small"
                            label={`Dinner: ${summary.dinnerCount || 0} (₹${Number(summary.dinnerAmount || 0).toLocaleString('en-IN')})`}
                            sx={{ bgcolor: '#dbeafe', color: '#1d4ed8', fontWeight: 700 }}
                        />
                    </Box>
                </Paper>
            </Box>

            {/* Filters Bar */}
            <Paper sx={{ p: 2, borderRadius: 3, border: '1px solid #e2e8f0', mb: 2.5 }}>
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: '1fr 1fr 1fr 1.5fr auto' }, gap: 1.5, alignItems: 'center' }}>
                    <TextField
                        type="date"
                        size="small"
                        label="From Date"
                        value={fromDate}
                        onChange={(e) => {
                            setFromDate(e.target.value);
                            setPage(0);
                        }}
                        slotProps={{ inputLabel: { shrink: true } }}
                    />
                    <TextField
                        type="date"
                        size="small"
                        label="To Date"
                        value={toDate}
                        onChange={(e) => {
                            setToDate(e.target.value);
                            setPage(0);
                        }}
                        slotProps={{ inputLabel: { shrink: true } }}
                    />
                    <FormControl size="small">
                        <InputLabel id="meals-report-type-label">Meal Type</InputLabel>
                        <Select
                            labelId="meals-report-type-label"
                            value={mealType}
                            label="Meal Type"
                            onChange={(e) => {
                                setMealType(e.target.value);
                                setPage(0);
                            }}
                        >
                            <MenuItem value="ALL">All Meals</MenuItem>
                            <MenuItem value="Breakfast">Breakfast</MenuItem>
                            <MenuItem value="Lunch">Lunch</MenuItem>
                            <MenuItem value="Dinner">Dinner</MenuItem>
                        </Select>
                    </FormControl>
                    <TextField
                        size="small"
                        placeholder="Search student mobile number, name, code..."
                        value={searchQuery}
                        onChange={(e) => {
                            setSearchQuery(e.target.value);
                            setPage(0);
                        }}
                        slotProps={{
                            input: {
                                startAdornment: (
                                    <InputAdornment position="start">
                                        <SearchIcon fontSize="small" color="action" />
                                    </InputAdornment>
                                ),
                                endAdornment: searchQuery ? (
                                    <InputAdornment position="end">
                                        <IconButton size="small" onClick={() => setSearchQuery('')}>
                                            <ClearIcon fontSize="small" />
                                        </IconButton>
                                    </InputAdornment>
                                ) : null
                            }
                        }}
                    />
                    <Button
                        size="small"
                        variant="outlined"
                        startIcon={<ClearIcon />}
                        onClick={handleClearFilters}
                        disabled={!fromDate && !toDate && mealType === 'ALL' && !searchQuery}
                        sx={{ textTransform: 'none', fontWeight: 600, borderRadius: 2, height: 40 }}
                    >
                        Clear
                    </Button>
                </Box>
            </Paper>

            {/* Students Meals Report Table */}
            <Paper sx={{ borderRadius: 3, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
                {loading ? (
                    <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
                        <CircularProgress />
                    </Box>
                ) : (
                    <>
                        <TableContainer>
                            <Table size="small">
                                <TableHead sx={{ bgcolor: '#f8fafc' }}>
                                    <TableRow>
                                        <TableCell sx={{ fontWeight: 700, color: '#334155' }}>S.No</TableCell>
                                        <TableCell sx={{ fontWeight: 700, color: '#334155' }}>Meal Date</TableCell>
                                        <TableCell sx={{ fontWeight: 700, color: '#334155' }}>Student Mobile &amp; Name</TableCell>
                                        <TableCell sx={{ fontWeight: 700, color: '#334155' }}>Meal Type</TableCell>
                                        <TableCell align="right" sx={{ fontWeight: 700, color: '#334155' }}>Amount</TableCell>
                                        <TableCell sx={{ fontWeight: 700, color: '#334155' }}>Coupon Code</TableCell>
                                        <TableCell align="center" sx={{ fontWeight: 700, color: '#334155' }}>Status</TableCell>
                                    </TableRow>
                                </TableHead>
                                <TableBody>
                                    {paginatedRecords.length === 0 ? (
                                        <TableRow>
                                            <TableCell colSpan={7} align="center" sx={{ py: 5, color: '#64748b' }}>
                                                No student meals data found for the selected filters.
                                            </TableCell>
                                        </TableRow>
                                    ) : (
                                        paginatedRecords.map((row, idx) => {
                                            const mealStyle = MEAL_CHIP_STYLE[row.mealType] || {};
                                            return (
                                                <TableRow key={row._id} hover>
                                                    <TableCell sx={{ color: '#64748b', fontWeight: 600 }}>
                                                        {page * rowsPerPage + idx + 1}
                                                    </TableCell>
                                                    <TableCell sx={{ fontWeight: 600, color: '#0f172a', whiteSpace: 'nowrap' }}>
                                                        {formatDisplayDate(row.mealDate)}
                                                    </TableCell>
                                                    <TableCell>
                                                        <Typography sx={{ fontWeight: 700, fontSize: '0.86rem', color: '#0f172a' }}>
                                                            {row.mobileNo || '—'}
                                                        </Typography>
                                                        <Typography variant="caption" sx={{ color: '#64748b', display: 'block' }}>
                                                            {row.participantName}{row.organization ? ` • ${row.organization}` : ''}
                                                        </Typography>
                                                    </TableCell>
                                                    <TableCell>
                                                        <Chip
                                                            size="small"
                                                            icon={mealStyle.icon}
                                                            label={row.mealType}
                                                            sx={{
                                                                fontWeight: 700,
                                                                fontSize: '0.72rem',
                                                                bgcolor: mealStyle.bgcolor || '#f1f5f9',
                                                                color: mealStyle.color || '#334155',
                                                                '& .MuiChip-icon': { color: mealStyle.color || '#334155' }
                                                            }}
                                                        />
                                                    </TableCell>
                                                    <TableCell align="right" sx={{ fontWeight: 800, color: '#047857' }}>
                                                        ₹{Number(row.price || 0).toLocaleString('en-IN')}
                                                    </TableCell>
                                                    <TableCell sx={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.8rem', color: '#1e293b' }}>
                                                        {row.code}
                                                    </TableCell>
                                                    <TableCell align="center">
                                                        <Chip
                                                            size="small"
                                                            label={row.status}
                                                            sx={{
                                                                fontWeight: 800,
                                                                fontSize: '0.7rem',
                                                                bgcolor: row.status === 'REDEEMED' ? '#dcfce7' : '#e0f2fe',
                                                                color: row.status === 'REDEEMED' ? '#15803d' : '#0369a1'
                                                            }}
                                                        />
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
                            count={records.length}
                            page={page}
                            onPageChange={(_, newPage) => setPage(newPage)}
                            rowsPerPage={rowsPerPage}
                            onRowsPerPageChange={(e) => {
                                setRowsPerPage(parseInt(e.target.value, 10));
                                setPage(0);
                            }}
                            rowsPerPageOptions={[15, 25, 50, 100]}
                        />
                    </>
                )}
            </Paper>
        </Box>
    );
};

export default MealsReport;
