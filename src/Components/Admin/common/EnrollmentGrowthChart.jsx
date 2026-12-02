import React, { useState, useMemo, useRef } from 'react';
import { Box, Paper, Typography, TextField, Button } from '@mui/material';
import { formatDateDDMMYYYY } from '../../../utils/dateUtils';

const DEFAULT_FROM_DATE = '2025-11-30';
const DEFAULT_TO_DATE = '2026-12-05';

const toLocalYmd = (dateInput) => {
    if (!dateInput) return '';
    const d = new Date(dateInput);
    if (Number.isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
};

const toLocalHour = (dateInput) => {
    const d = new Date(dateInput);
    if (Number.isNaN(d.getTime())) return null;
    return d.getHours();
};

const formatHourLabel = (hour) => {
    const h = ((Number(hour) % 24) + 24) % 24;
    if (h === 0) return '12 AM';
    if (h === 12) return '12 PM';
    return h < 12 ? `${h} AM` : `${h - 12} PM`;
};

const formatHourRangeTooltip = (hour) => `${formatHourLabel(hour)} - ${formatHourLabel((hour + 1) % 24)}`;

const formatShortDateAxis = (ymd, includeYear = false) => {
    if (!ymd) return '';
    const [y, m, d] = ymd.split('-').map(Number);
    if (!y || !m || !d) return ymd;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const mon = months[m - 1] || '';
    return includeYear ? `${String(d).padStart(2, '0')} ${mon} '${String(y).slice(-2)}` : `${String(d).padStart(2, '0')} ${mon}`;
};

const buildSmoothSvgPath = (points, baselineY) => {
    if (!points || points.length === 0) return '';
    if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

    let path = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
    const clampY = (val) => Math.min(baselineY, Math.max(8, val));

    for (let i = 0; i < points.length - 1; i++) {
        const p0 = points[Math.max(i - 1, 0)];
        const p1 = points[i];
        const p2 = points[i + 1];
        const p3 = points[Math.min(i + 2, points.length - 1)];

        const cp1x = p1.x + (p2.x - p0.x) / 6;
        const cp1y = clampY(p1.y + (p2.y - p0.y) / 6);
        const cp2x = p2.x - (p3.x - p1.x) / 6;
        const cp2y = clampY(p2.y - (p3.y - p1.y) / 6);

        path += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
    }
    return path;
};

const listCalendarDatesBetween = (startYmd, endYmd, maxDays = 45) => {
    if (!startYmd || !endYmd || startYmd > endYmd) return [];
    const [sy, sm, sd] = startYmd.split('-').map(Number);
    const [ey, em, ed] = endYmd.split('-').map(Number);
    const curr = new Date(sy, sm - 1, sd);
    const end = new Date(ey, em - 1, ed);
    const result = [];
    while (curr <= end && result.length < maxDays) {
        result.push(toLocalYmd(curr));
        curr.setDate(curr.getDate() + 1);
    }
    return result;
};

const EnrollmentGrowthChart = ({ registrations = [] }) => {
    const [viewMode, setViewMode] = useState('date'); // 'date' | 'time'
    const [fromDate, setFromDate] = useState(DEFAULT_FROM_DATE);
    const [toDate, setToDate] = useState(DEFAULT_TO_DATE);
    const [hoveredIndex, setHoveredIndex] = useState(null);
    const svgRef = useRef(null);

    const filteredRegs = useMemo(() => {
        return (Array.isArray(registrations) ? registrations : []).filter((reg) => {
            const regYmd = toLocalYmd(reg?.createdAt);
            if (!regYmd) return false;
            if (fromDate && regYmd < fromDate) return false;
            if (toDate && regYmd > toDate) return false;
            return true;
        });
    }, [registrations, fromDate, toDate]);

    const summaryTotals = useMemo(() => {
        let players = 0;
        for (const reg of filteredRegs) {
            players += Array.isArray(reg?.players) ? reg.players.length : 0;
        }
        return {
            players,
            universities: filteredRegs.length
        };
    }, [filteredRegs]);

    const chartPoints = useMemo(() => {
        if (viewMode === 'time') {
            const hourBuckets = Array.from({ length: 24 }, (_, hour) => ({
                key: hour,
                label: formatHourLabel(hour),
                tooltipLabel: formatHourRangeTooltip(hour),
                players: 0,
                universities: 0
            }));
            for (const reg of filteredRegs) {
                const h = toLocalHour(reg?.createdAt);
                if (h === null || !hourBuckets[h]) continue;
                hourBuckets[h].universities += 1;
                hourBuckets[h].players += Array.isArray(reg?.players) ? reg.players.length : 0;
            }
            return hourBuckets;
        }

        // Date-wise aggregation within [fromDate, toDate]
        const byDateMap = new Map();
        for (const reg of filteredRegs) {
            const ymd = toLocalYmd(reg?.createdAt);
            if (!ymd) continue;
            if (!byDateMap.has(ymd)) {
                byDateMap.set(ymd, { players: 0, universities: 0 });
            }
            const bucket = byDateMap.get(ymd);
            bucket.universities += 1;
            bucket.players += Array.isArray(reg?.players) ? reg.players.length : 0;
        }

        const activeDates = Array.from(byDateMap.keys()).sort();
        const spanDays = fromDate && toDate
            ? Math.round((new Date(toDate) - new Date(fromDate)) / 86400000) + 1
            : 0;

        let displayDates = [];
        if (spanDays > 0 && spanDays <= 45) {
            displayDates = listCalendarDatesBetween(fromDate, toDate, 45);
        } else if (activeDates.length > 0) {
            const firstActive = activeDates[0];
            const lastActive = activeDates[activeDates.length - 1];
            const activeSpan = Math.round((new Date(lastActive) - new Date(firstActive)) / 86400000) + 1;
            if (activeSpan <= 35) {
                // Pad up to toDate (capped reasonably) or show continuous days around active registrations
                const paddedEnd = toDate && toDate >= lastActive && (Math.round((new Date(toDate) - new Date(firstActive)) / 86400000) <= 35)
                    ? toDate
                    : lastActive;
                displayDates = listCalendarDatesBetween(firstActive, paddedEnd, 36);
            } else {
                displayDates = activeDates;
            }
        } else {
            displayDates = [fromDate || DEFAULT_FROM_DATE, toDate || DEFAULT_TO_DATE].filter(Boolean);
        }

        const showYear = displayDates.some(d => d.slice(0, 4) !== displayDates[0]?.slice(0, 4));
        return displayDates.map((ymd) => {
            const bucket = byDateMap.get(ymd) || { players: 0, universities: 0 };
            return {
                key: ymd,
                label: formatShortDateAxis(ymd, showYear),
                tooltipLabel: formatDateDDMMYYYY(ymd),
                players: bucket.players,
                universities: bucket.universities
            };
        });
    }, [filteredRegs, viewMode, fromDate, toDate]);

    // SVG dimensions & scales
    const width = 640;
    const height = 275;
    const pad = { top: 20, right: 20, bottom: 36, left: 42 };
    const innerW = width - pad.left - pad.right;
    const innerH = height - pad.top - pad.bottom;
    const baselineY = pad.top + innerH;

    const rawMaxVal = Math.max(
        10,
        ...chartPoints.map(p => Math.max(p.players, p.universities))
    );
    const step = rawMaxVal <= 50 ? 10 : rawMaxVal <= 200 ? 50 : rawMaxVal <= 500 ? 100 : Math.ceil(rawMaxVal / 5 / 50) * 50;
    const yMax = Math.ceil(rawMaxVal / step) * step;
    const yTicks = Array.from({ length: Math.floor(yMax / step) + 1 }, (_, i) => i * step);

    const plotCoords = chartPoints.map((pt, idx) => {
        const x = chartPoints.length <= 1
            ? pad.left + innerW / 2
            : pad.left + (idx / (chartPoints.length - 1)) * innerW;
        const yPlayers = baselineY - (pt.players / (yMax || 1)) * innerH;
        const yUniversities = baselineY - (pt.universities / (yMax || 1)) * innerH;
        return { ...pt, x, yPlayers, yUniversities };
    });

    const playersLinePts = plotCoords.map(p => ({ x: p.x, y: p.yPlayers }));
    const universitiesLinePts = plotCoords.map(p => ({ x: p.x, y: p.yUniversities }));

    const playersLinePath = buildSmoothSvgPath(playersLinePts, baselineY);
    const universitiesLinePath = buildSmoothSvgPath(universitiesLinePts, baselineY);

    const buildAreaPath = (linePath, pts) => {
        if (!linePath || pts.length === 0) return '';
        const first = pts[0];
        const last = pts[pts.length - 1];
        return `${linePath} L ${last.x.toFixed(2)} ${baselineY.toFixed(2)} L ${first.x.toFixed(2)} ${baselineY.toFixed(2)} Z`;
    };

    const playersAreaPath = buildAreaPath(playersLinePath, playersLinePts);
    const universitiesAreaPath = buildAreaPath(universitiesLinePath, universitiesLinePts);

    const xTickStep = plotCoords.length > 14 ? Math.ceil(plotCoords.length / 10) : 1;

    const handlePointerMove = (clientX) => {
        if (!svgRef.current || plotCoords.length === 0) return;
        const rect = svgRef.current.getBoundingClientRect();
        if (!rect.width) return;
        const svgX = ((clientX - rect.left) / rect.width) * width;
        let closestIdx = 0;
        let minDist = Infinity;
        for (let i = 0; i < plotCoords.length; i++) {
            const dist = Math.abs(plotCoords[i].x - svgX);
            if (dist < minDist) {
                minDist = dist;
                closestIdx = i;
            }
        }
        setHoveredIndex(closestIdx);
    };

    const activePoint = hoveredIndex !== null && plotCoords[hoveredIndex] ? plotCoords[hoveredIndex] : null;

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
            {/* Header Row: Title, Totals Pills, View Toggle & Date Filter */}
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
                    <Typography
                        sx={{
                            fontWeight: 800,
                            color: '#0f172a',
                            fontSize: { xs: '1.1rem', sm: '1.3rem' },
                            mb: 1
                        }}
                    >
                        Enrollment Growth Overview
                    </Typography>

                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, flexWrap: 'wrap' }}>
                        <Box
                            sx={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 0.75,
                                px: 1.25,
                                py: 0.45,
                                borderRadius: 1.5,
                                bgcolor: '#eff6ff',
                                border: '1px solid #dbeafe'
                            }}
                        >
                            <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: '#1e40af' }} />
                            <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, color: '#1e293b' }}>
                                Total Players: {summaryTotals.players.toLocaleString('en-IN')}
                            </Typography>
                        </Box>

                        <Box
                            sx={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 0.75,
                                px: 1.25,
                                py: 0.45,
                                borderRadius: 1.5,
                                bgcolor: '#fff7ed',
                                border: '1px solid #fed7aa'
                            }}
                        >
                            <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: '#c2410c' }} />
                            <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, color: '#1e293b' }}>
                                Total Universities: {summaryTotals.universities.toLocaleString('en-IN')}
                            </Typography>
                        </Box>
                    </Box>
                </Box>

                {/* Controls: Date Wise / Time Wise & Date Pickers */}
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                    <TextField
                        type="date"
                        size="small"
                        label="From"
                        value={fromDate}
                        onChange={(e) => {
                            setFromDate(e.target.value);
                            setHoveredIndex(null);
                        }}
                        slotProps={{ inputLabel: { shrink: true } }}
                        sx={{ width: { xs: 132, sm: 134 }, '& .MuiOutlinedInput-root': { borderRadius: 2, fontSize: '0.78rem' } }}
                    />
                    <TextField
                        type="date"
                        size="small"
                        label="To"
                        value={toDate}
                        onChange={(e) => {
                            setToDate(e.target.value);
                            setHoveredIndex(null);
                        }}
                        slotProps={{ inputLabel: { shrink: true } }}
                        sx={{ width: { xs: 132, sm: 134 }, '& .MuiOutlinedInput-root': { borderRadius: 2, fontSize: '0.78rem' } }}
                    />

                    <Box
                        sx={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            p: 0.4,
                            borderRadius: 2,
                            bgcolor: '#f1f5f9',
                            border: '1px solid #e2e8f0'
                        }}
                    >
                        {[
                            { id: 'date', label: 'Date Wise' },
                            { id: 'time', label: 'Time Wise' }
                        ].map((tab) => {
                            const active = viewMode === tab.id;
                            return (
                                <Button
                                    key={tab.id}
                                    size="small"
                                    onClick={() => {
                                        setViewMode(tab.id);
                                        setHoveredIndex(null);
                                    }}
                                    sx={{
                                        px: 1.5,
                                        py: 0.45,
                                        minWidth: 0,
                                        borderRadius: 1.5,
                                        textTransform: 'none',
                                        fontSize: '0.78rem',
                                        fontWeight: 700,
                                        bgcolor: active ? '#1e3a8a' : 'transparent',
                                        color: active ? '#ffffff' : '#64748b',
                                        boxShadow: active ? '0 2px 6px rgba(30, 58, 138, 0.28)' : 'none',
                                        '&:hover': {
                                            bgcolor: active ? '#1e3a8a' : 'rgba(15, 23, 42, 0.05)'
                                        }
                                    }}
                                >
                                    {tab.label}
                                </Button>
                            );
                        })}
                    </Box>
                </Box>
            </Box>

            {/* Interactive SVG Spline Area Chart */}
            <Box sx={{ position: 'relative', width: '100%', overflowX: 'auto' }}>
                <Box sx={{ minWidth: { xs: 420, md: 0 }, width: '100%', position: 'relative' }}>
                    <svg
                        ref={svgRef}
                        viewBox={`0 0 ${width} ${height}`}
                        style={{ width: '100%', height: 'auto', display: 'block', userSelect: 'none', cursor: 'crosshair' }}
                        onMouseMove={(e) => handlePointerMove(e.clientX)}
                        onMouseLeave={() => setHoveredIndex(null)}
                        onTouchMove={(e) => {
                            if (e.touches && e.touches[0]) handlePointerMove(e.touches[0].clientX);
                        }}
                        onTouchEnd={() => setHoveredIndex(null)}
                    >
                        <defs>
                            <linearGradient id="playersAreaGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.48" />
                                <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.02" />
                            </linearGradient>
                            <linearGradient id="universitiesAreaGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="#ea580c" stopOpacity="0.42" />
                                <stop offset="100%" stopColor="#ea580c" stopOpacity="0.02" />
                            </linearGradient>
                        </defs>

                        {/* Horizontal dashed grid lines & Y axis labels */}
                        {yTicks.map((tickVal) => {
                            const y = baselineY - (tickVal / (yMax || 1)) * innerH;
                            return (
                                <g key={tickVal}>
                                    <line
                                        x1={pad.left}
                                        y1={y}
                                        x2={width - pad.right}
                                        y2={y}
                                        stroke="#e2e8f0"
                                        strokeDasharray="3 4"
                                        strokeWidth="1"
                                    />
                                    <text
                                        x={pad.left - 10}
                                        y={y + 4}
                                        textAnchor="end"
                                        fill="#94a3b8"
                                        fontSize="11"
                                        fontWeight="600"
                                    >
                                        {tickVal}
                                    </text>
                                </g>
                            );
                        })}

                        {/* Areas */}
                        {playersAreaPath && <path d={playersAreaPath} fill="url(#playersAreaGrad)" />}
                        {universitiesAreaPath && <path d={universitiesAreaPath} fill="url(#universitiesAreaGrad)" />}

                        {/* Smooth Spline Strokes */}
                        {playersLinePath && (
                            <path
                                d={playersLinePath}
                                fill="none"
                                stroke="#1e40af"
                                strokeWidth="2.5"
                                strokeLinecap="round"
                            />
                        )}
                        {universitiesLinePath && (
                            <path
                                d={universitiesLinePath}
                                fill="none"
                                stroke="#c2410c"
                                strokeWidth="2.5"
                                strokeLinecap="round"
                            />
                        )}

                        {/* X-Axis Labels */}
                        {plotCoords.map((pt, idx) => {
                            if (idx % xTickStep !== 0 && idx !== plotCoords.length - 1) return null;
                            return (
                                <text
                                    key={pt.key}
                                    x={pt.x}
                                    y={baselineY + 22}
                                    textAnchor="middle"
                                    fill="#64748b"
                                    fontSize="11"
                                    fontWeight="600"
                                >
                                    {pt.label}
                                </text>
                            );
                        })}

                        {/* Hover Crosshair & Active Dots */}
                        {activePoint && (
                            <g>
                                <line
                                    x1={activePoint.x}
                                    y1={pad.top}
                                    x2={activePoint.x}
                                    y2={baselineY}
                                    stroke="#475569"
                                    strokeDasharray="4 4"
                                    strokeWidth="1.25"
                                />
                                <circle
                                    cx={activePoint.x}
                                    cy={activePoint.yPlayers}
                                    r="5.5"
                                    fill="#1e40af"
                                    stroke="#ffffff"
                                    strokeWidth="2.5"
                                />
                                <circle
                                    cx={activePoint.x}
                                    cy={activePoint.yUniversities}
                                    r="5.5"
                                    fill="#c2410c"
                                    stroke="#ffffff"
                                    strokeWidth="2.5"
                                />
                            </g>
                        )}
                    </svg>

                    {/* Floating Hover Tooltip Card */}
                    {activePoint && (
                        <Box
                            sx={{
                                position: 'absolute',
                                top: { xs: 8, sm: 16 },
                                left: activePoint.x > width * 0.65
                                    ? `calc(${(activePoint.x / width) * 100}% - 178px)`
                                    : `calc(${(activePoint.x / width) * 100}% + 14px)`,
                                minWidth: 162,
                                p: 1.25,
                                borderRadius: 2,
                                bgcolor: '#ffffff',
                                border: '1px solid #e2e8f0',
                                boxShadow: '0 8px 24px rgba(15, 23, 42, 0.14)',
                                pointerEvents: 'none',
                                zIndex: 5
                            }}
                        >
                            <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, color: '#0f172a', mb: 0.6 }}>
                                {activePoint.tooltipLabel}
                            </Typography>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mb: 0.35 }}>
                                <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: '#1e40af' }} />
                                <Typography sx={{ fontSize: '0.76rem', color: '#475569', fontWeight: 600 }}>
                                    Players:{' '}
                                    <Box component="span" sx={{ color: '#0f172a', fontWeight: 800 }}>
                                        {activePoint.players}
                                    </Box>
                                </Typography>
                            </Box>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                                <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: '#c2410c' }} />
                                <Typography sx={{ fontSize: '0.76rem', color: '#475569', fontWeight: 600 }}>
                                    Universities:{' '}
                                    <Box component="span" sx={{ color: '#0f172a', fontWeight: 800 }}>
                                        {activePoint.universities}
                                    </Box>
                                </Typography>
                            </Box>
                        </Box>
                    )}
                </Box>
            </Box>
        </Paper>
    );
};

export default EnrollmentGrowthChart;
