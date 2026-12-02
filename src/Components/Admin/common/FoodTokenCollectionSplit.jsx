import React, { useState, useMemo } from 'react';
import { Box, Paper, Typography, Select, MenuItem, FormControl, Button, TextField } from '@mui/material';
import FileUploadOutlinedIcon from '@mui/icons-material/FileUploadOutlined';
import { computePaidFoodTotals } from '../../../utils/paymentSummary';

const toLocalYmd = (dateInput) => {
    if (!dateInput) return '';
    const d = new Date(dateInput);
    if (Number.isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
};

const getOffsetYmd = (daysAgo) => {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    return toLocalYmd(d);
};

const polarToCartesian = (cx, cy, r, angleDeg) => {
    const rad = ((angleDeg - 90) * Math.PI) / 180.0;
    return {
        x: cx + r * Math.cos(rad),
        y: cy + r * Math.sin(rad)
    };
};

const describeArc = (cx, cy, r, startAngle, endAngle) => {
    const start = polarToCartesian(cx, cy, r, endAngle);
    const end = polarToCartesian(cx, cy, r, startAngle);
    const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
    return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
};

const getDateWindow = (mode) => {
    const todayYmd = toLocalYmd(new Date());
    if (mode === 'today') return { todayYmd, cutoffYmd: todayYmd };
    if (mode === 'last7') return { todayYmd, cutoffYmd: getOffsetYmd(6) };
    return { todayYmd: '', cutoffYmd: '' };
};

const FoodTokenCollectionSplit = ({ paymentsData = {} }) => {
    const [timeframe, setTimeframe] = useState('all'); // 'all' | 'today' | 'last7' | 'custom'
    const [dateWindow, setDateWindow] = useState({ todayYmd: '', cutoffYmd: '' });
    const [customFromDate, setCustomFromDate] = useState(() => toLocalYmd(new Date()));
    const [customToDate, setCustomToDate] = useState(() => toLocalYmd(new Date()));
    const [hoveredSegment, setHoveredSegment] = useState(null); // 'online' | 'offline' | null

    const handleTimeframeChange = (nextMode) => {
        setTimeframe(nextMode);
        if (nextMode === 'custom') {
            const todayYmd = toLocalYmd(new Date());
            setCustomFromDate((prev) => prev || todayYmd);
            setCustomToDate((prev) => prev || todayYmd);
        } else {
            setDateWindow(getDateWindow(nextMode));
        }
    };

    const stats = useMemo(() => {
        const onlineList = Array.isArray(paymentsData.onlinePayments) ? paymentsData.onlinePayments : [];
        const offlineList = Array.isArray(paymentsData.offlineFoodPayments) ? paymentsData.offlineFoodPayments : [];

        if (timeframe === 'all') {
            return computePaidFoodTotals({ onlinePayments: onlineList, offlineFoodPayments: offlineList });
        }

        const startYmd = timeframe === 'custom' ? customFromDate : dateWindow.cutoffYmd;
        const endYmd = timeframe === 'custom' ? customToDate : dateWindow.todayYmd;

        if (timeframe !== 'custom' && (!startYmd || !endYmd)) {
            return computePaidFoodTotals({ onlinePayments: onlineList, offlineFoodPayments: offlineList });
        }

        const matchesRange = (ymd) => {
            if (!ymd) return false;
            if (startYmd && ymd < startYmd) return false;
            if (endYmd && ymd > endYmd) return false;
            return true;
        };

        const filteredOnline = onlineList.filter((p) => matchesRange(toLocalYmd(p?.paidAt || p?.createdAt)));
        const filteredOffline = offlineList.filter((p) => matchesRange(toLocalYmd(p?.mealPaidAt || p?.updatedAt)));

        return computePaidFoodTotals({ onlinePayments: filteredOnline, offlineFoodPayments: filteredOffline });
    }, [paymentsData, timeframe, dateWindow, customFromDate, customToDate]);

    const total = stats.combinedPaidTotal || 0;
    const onlinePct = total > 0 ? (stats.onlinePaidTotal / total) * 100 : 0;
    const offlinePct = total > 0 ? Math.max(0, 100 - onlinePct) : 0;

    const onlineAngle = total > 0 ? Math.min(359.8, (stats.onlinePaidTotal / total) * 360) : 0;
    const size = 186;
    const cx = size / 2;
    const cy = size / 2;
    const radius = 70;
    const strokeWidth = 20;

    const onlineMidAngle = onlineAngle / 2;
    const offlineMidAngle = onlineAngle + (360 - onlineAngle) / 2;
    const onlineKnob = onlineAngle > 8 ? polarToCartesian(cx, cy, radius, onlineMidAngle) : null;
    const offlineKnob = (360 - onlineAngle) > 8 && offlinePct > 0 ? polarToCartesian(cx, cy, radius, offlineMidAngle) : null;

    const handleExportCsv = () => {
        const rows = [
            ['Category', 'Count', 'Amount (INR)', 'Share (%)'],
            ['Online Paid (Razorpay)', stats.onlinePaidCount, stats.onlinePaidTotal, onlinePct.toFixed(1)],
            ['Offline Paid (Cash / Desk)', stats.offlinePaidCount, stats.offlinePaidTotal, offlinePct.toFixed(1)],
            ['Total Collected', stats.combinedPaidCount, stats.combinedPaidTotal, total > 0 ? '100.0' : '0.0']
        ];
        const csv = 'data:text/csv;charset=utf-8,' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
        const link = document.createElement('a');
        link.setAttribute('href', encodeURI(csv));
        link.setAttribute('download', `Food_Token_Collection_Split_${timeframe}_${toLocalYmd(new Date())}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    return (
        <Paper
            sx={{
                p: { xs: 2, sm: 2.5 },
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                boxSizing: 'border-box',
                minWidth: 0,
                borderRadius: 3.5,
                border: '1px solid #e2e8f0',
                bgcolor: '#ffffff',
                boxShadow: '0 4px 20px rgba(15, 23, 42, 0.05)'
            }}
        >
            {/* Header Row */}
            <Box
                sx={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    flexWrap: 'wrap',
                    gap: 1.5,
                    mb: 2
                }}
            >
                <Box>
                    <Typography sx={{ fontWeight: 800, color: '#0f172a', fontSize: { xs: '1.1rem', sm: '1.3rem' }, mb: 0.75 }}>
                        Food Token Collection Split
                    </Typography>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                        <Box
                            sx={{
                                px: 1.25,
                                py: 0.35,
                                borderRadius: 1.5,
                                bgcolor: '#eff6ff',
                                color: '#1d4ed8',
                                fontWeight: 700,
                                fontSize: '0.78rem'
                            }}
                        >
                            {stats.combinedPaidCount} Paid Collections
                        </Box>
                        <Typography variant="caption" sx={{ color: '#64748b', fontSize: '0.82rem', fontWeight: 500 }}>
                            (Online &amp; Offline Desk)
                        </Typography>
                    </Box>
                </Box>

                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                    <FormControl size="small" sx={{ minWidth: 118 }}>
                        <Select
                            value={timeframe}
                            onChange={(e) => handleTimeframeChange(e.target.value)}
                            sx={{
                                fontSize: '0.8rem',
                                fontWeight: 600,
                                borderRadius: 2,
                                color: '#334155',
                                bgcolor: '#f8fafc',
                                '& .MuiSelect-select': { py: 0.65, px: 1.25 }
                            }}
                        >
                            <MenuItem value="all" sx={{ fontSize: '0.82rem', fontWeight: 600 }}>All Time</MenuItem>
                            <MenuItem value="today" sx={{ fontSize: '0.82rem', fontWeight: 600 }}>Today</MenuItem>
                            <MenuItem value="last7" sx={{ fontSize: '0.82rem', fontWeight: 600 }}>Last 7 Days</MenuItem>
                            <MenuItem value="custom" sx={{ fontSize: '0.82rem', fontWeight: 600 }}>Custom</MenuItem>
                        </Select>
                    </FormControl>

                    {timeframe === 'custom' && (
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                            <TextField
                                type="date"
                                size="small"
                                label="From"
                                value={customFromDate}
                                onChange={(e) => setCustomFromDate(e.target.value)}
                                slotProps={{ inputLabel: { shrink: true } }}
                                sx={{ width: 138, '& .MuiOutlinedInput-root': { borderRadius: 2, fontSize: '0.78rem' } }}
                            />
                            <Typography sx={{ color: '#64748b', fontWeight: 600, fontSize: '0.82rem' }}>→</Typography>
                            <TextField
                                type="date"
                                size="small"
                                label="To"
                                value={customToDate}
                                onChange={(e) => setCustomToDate(e.target.value)}
                                slotProps={{ inputLabel: { shrink: true } }}
                                sx={{ width: 138, '& .MuiOutlinedInput-root': { borderRadius: 2, fontSize: '0.78rem' } }}
                            />
                        </Box>
                    )}

                    <Button
                        size="small"
                        variant="outlined"
                        startIcon={<FileUploadOutlinedIcon sx={{ fontSize: 16 }} />}
                        onClick={handleExportCsv}
                        sx={{
                            textTransform: 'none',
                            fontWeight: 600,
                            fontSize: '0.8rem',
                            borderRadius: 2,
                            color: '#334155',
                            borderColor: '#cbd5e1',
                            bgcolor: '#f8fafc',
                            px: 1.4,
                            py: 0.55,
                            '&:hover': { bgcolor: '#f1f5f9', borderColor: '#94a3b8' }
                        }}
                    >
                        Export
                    </Button>
                </Box>
            </Box>

            {/* Donut Chart & Progress Breakdown */}
            <Box
                sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', sm: '196px minmax(0, 1fr)', lg: '190px minmax(0, 1fr)' },
                    gap: { xs: 2, sm: 2.5 },
                    alignItems: 'center',
                    my: 'auto'
                }}
            >
                {/* Interactive SVG Donut */}
                <Box sx={{ position: 'relative', width: size, height: size, mx: 'auto' }}>
                    <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} style={{ display: 'block', overflow: 'visible' }}>
                        {/* Base track when empty */}
                        <circle
                            cx={cx}
                            cy={cy}
                            r={radius}
                            fill="none"
                            stroke="#e2e8f0"
                            strokeWidth={strokeWidth}
                        />

                        {/* Offline Amber Arc */}
                        {offlinePct > 0 && (
                            offlinePct >= 99.9 ? (
                                <circle
                                    cx={cx}
                                    cy={cy}
                                    r={radius}
                                    fill="none"
                                    stroke="#ea8c00"
                                    strokeWidth={hoveredSegment === 'offline' ? strokeWidth + 3 : strokeWidth}
                                    style={{ cursor: 'pointer', transition: 'stroke-width 0.2s' }}
                                    onMouseEnter={() => setHoveredSegment('offline')}
                                    onMouseLeave={() => setHoveredSegment(null)}
                                />
                            ) : (
                                <path
                                    d={describeArc(cx, cy, radius, onlineAngle, 360)}
                                    fill="none"
                                    stroke="#ea8c00"
                                    strokeWidth={hoveredSegment === 'offline' ? strokeWidth + 3 : strokeWidth}
                                    style={{ cursor: 'pointer', transition: 'stroke-width 0.2s' }}
                                    onMouseEnter={() => setHoveredSegment('offline')}
                                    onMouseLeave={() => setHoveredSegment(null)}
                                />
                            )
                        )}

                        {/* Online Green Arc */}
                        {onlinePct > 0 && (
                            onlinePct >= 99.9 ? (
                                <circle
                                    cx={cx}
                                    cy={cy}
                                    r={radius}
                                    fill="none"
                                    stroke="#059669"
                                    strokeWidth={hoveredSegment === 'online' ? strokeWidth + 3 : strokeWidth}
                                    style={{ cursor: 'pointer', transition: 'stroke-width 0.2s' }}
                                    onMouseEnter={() => setHoveredSegment('online')}
                                    onMouseLeave={() => setHoveredSegment(null)}
                                />
                            ) : (
                                <path
                                    d={describeArc(cx, cy, radius, 0, onlineAngle)}
                                    fill="none"
                                    stroke="#059669"
                                    strokeWidth={hoveredSegment === 'online' ? strokeWidth + 3 : strokeWidth}
                                    style={{ cursor: 'pointer', transition: 'stroke-width 0.2s' }}
                                    onMouseEnter={() => setHoveredSegment('online')}
                                    onMouseLeave={() => setHoveredSegment(null)}
                                />
                            )
                        )}

                        {/* Subtle arc midpoint highlight dots matching reference */}
                        {onlineKnob && (
                            <g style={{ pointerEvents: 'none' }}>
                                <circle cx={onlineKnob.x} cy={onlineKnob.y} r="9" fill="#10b981" fillOpacity="0.32" />
                                <circle cx={onlineKnob.x} cy={onlineKnob.y} r="4.5" fill="#6ee7b7" />
                            </g>
                        )}
                        {offlineKnob && (
                            <g style={{ pointerEvents: 'none' }}>
                                <circle cx={offlineKnob.x} cy={offlineKnob.y} r="9" fill="#f59e0b" fillOpacity="0.34" />
                                <circle cx={offlineKnob.x} cy={offlineKnob.y} r="4.5" fill="#fcd34d" />
                            </g>
                        )}
                    </svg>

                    {/* Center Total Readout */}
                    <Box
                        sx={{
                            position: 'absolute',
                            inset: 0,
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            pointerEvents: 'none',
                            textAlign: 'center',
                            px: 3
                        }}
                    >
                        <Typography sx={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 500, mb: 0.2 }}>
                            {hoveredSegment === 'online'
                                ? 'Online Paid'
                                : hoveredSegment === 'offline'
                                    ? 'Offline Paid'
                                    : 'Total Collected'}
                        </Typography>
                        <Typography sx={{ fontSize: '1.25rem', fontWeight: 800, color: '#0f172a', lineHeight: 1.1 }}>
                            ₹{(hoveredSegment === 'online'
                                ? stats.onlinePaidTotal
                                : hoveredSegment === 'offline'
                                    ? stats.offlinePaidTotal
                                    : total
                            ).toLocaleString('en-IN')}
                        </Typography>
                    </Box>
                </Box>

                {/* Right-side Breakdown Bars */}
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.25, minWidth: 0 }}>
                    {/* Online Paid Row */}
                    <Box>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 1, mb: 0.9 }}>
                            <Typography sx={{ fontSize: '0.92rem', fontWeight: 700, color: '#1e293b' }}>
                                Online Paid (Razorpay)
                            </Typography>
                            <Typography sx={{ fontSize: '0.98rem', fontWeight: 800, color: '#0f172a' }}>
                                ₹{stats.onlinePaidTotal.toLocaleString('en-IN')}{' '}
                                <Box component="span" sx={{ color: '#059669', fontWeight: 700, fontSize: '0.85rem' }}>
                                    ({stats.onlinePaidCount} Orders, {onlinePct.toFixed(1)}%)
                                </Box>
                            </Typography>
                        </Box>
                        <Box
                            sx={{
                                width: '100%',
                                height: 15,
                                borderRadius: 999,
                                bgcolor: '#e5e7eb',
                                overflow: 'hidden',
                                position: 'relative'
                            }}
                        >
                            <Box
                                sx={{
                                    width: `${Math.min(100, Math.max(0, onlinePct))}%`,
                                    height: '100%',
                                    borderRadius: 999,
                                    background: 'linear-gradient(90deg, #059669 0%, #10b981 100%)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    transition: 'width 0.45s ease'
                                }}
                            >
                                {onlinePct >= 14 && (
                                    <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, color: '#ffffff', lineHeight: 1 }}>
                                        {onlinePct.toFixed(1)}%
                                    </Typography>
                                )}
                            </Box>
                        </Box>
                    </Box>

                    <Box sx={{ height: '1px', bgcolor: '#f1f5f9' }} />

                    {/* Offline Paid Row */}
                    <Box>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 1, mb: 0.9 }}>
                            <Typography sx={{ fontSize: '0.92rem', fontWeight: 700, color: '#1e293b' }}>
                                Offline Paid (Cash / Desk)
                            </Typography>
                            <Typography sx={{ fontSize: '0.98rem', fontWeight: 800, color: '#0f172a' }}>
                                ₹{stats.offlinePaidTotal.toLocaleString('en-IN')}{' '}
                                <Box component="span" sx={{ color: '#d97706', fontWeight: 700, fontSize: '0.85rem' }}>
                                    ({stats.offlinePaidCount} Collections, {offlinePct.toFixed(1)}%)
                                </Box>
                            </Typography>
                        </Box>
                        <Box
                            sx={{
                                width: '100%',
                                height: 15,
                                borderRadius: 999,
                                bgcolor: '#e5e7eb',
                                overflow: 'hidden',
                                position: 'relative'
                            }}
                        >
                            <Box
                                sx={{
                                    width: `${Math.min(100, Math.max(0, offlinePct))}%`,
                                    height: '100%',
                                    borderRadius: 999,
                                    background: 'linear-gradient(90deg, #d97706 0%, #f59e0b 100%)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    transition: 'width 0.45s ease'
                                }}
                            >
                                {offlinePct >= 14 && (
                                    <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, color: '#ffffff', lineHeight: 1 }}>
                                        {offlinePct.toFixed(1)}%
                                    </Typography>
                                )}
                            </Box>
                        </Box>
                    </Box>
                </Box>
            </Box>
        </Paper>
    );
};

export default FoodTokenCollectionSplit;
