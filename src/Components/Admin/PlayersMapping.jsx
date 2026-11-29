import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
    Box, Typography, Paper, Button, TextField, InputAdornment,
    Chip, Table, TableBody, TableCell, TableContainer, TableHead,
    TableRow, Dialog, DialogTitle, DialogContent, DialogActions,
    IconButton, CircularProgress, MenuItem, Tooltip, Alert,
    Card, CardContent
} from '@mui/material';
import AssignmentIndIcon from '@mui/icons-material/AssignmentInd';
import CloudUploadOutlinedIcon from '@mui/icons-material/CloudUploadOutlined';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import SyncIcon from '@mui/icons-material/Sync';
import SearchIcon from '@mui/icons-material/Search';
import DeleteOutlineOutlinedIcon from '@mui/icons-material/DeleteOutlineOutlined';
import SchoolIcon from '@mui/icons-material/School';
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined';
import HourglassEmptyIcon from '@mui/icons-material/HourglassEmpty';
import GroupsIcon from '@mui/icons-material/Groups';
import CloseIcon from '@mui/icons-material/Close';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import GridViewRoundedIcon from '@mui/icons-material/GridViewRounded';
import TableRowsRoundedIcon from '@mui/icons-material/TableRowsRounded';
import { toast } from 'sonner';
import { io } from 'socket.io-client';
import * as XLSX from 'xlsx';
import { playerMappingAPI, SOCKET_URL } from '../../utils/api';
import { formatDateDDMMYYYY } from '../../utils/dateUtils';
import { AnimatedCard, AnimatedText } from '../animations';

const cleanText = (val) => {
    if (val === undefined || val === null) return '';
    return String(val).replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
};

const cleanAiuPreview = (val) => {
    if (val === undefined || val === null) return '';
    return String(val)
        .replace(/-\s*[\r\n]+\s*/g, '-')
        .replace(/[\r\n]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
};

const formatPreviewDob = (raw) => {
    if (raw === undefined || raw === null || raw === '') return '—';
    if (typeof raw === 'number' && Number.isFinite(raw)) {
        const parsed = XLSX.SSF.parse_date_code(raw);
        if (parsed && parsed.y && parsed.m && parsed.d) {
            return `${String(parsed.d).padStart(2, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.y).padStart(4, '0')}`;
        }
    }
    return formatDateDDMMYYYY(cleanText(raw));
};

const extractRowField = (row, keys) => {
    for (const k of keys) {
        if (row[k] !== undefined && row[k] !== '') return row[k];
    }
    const normMap = {};
    for (const [k, v] of Object.entries(row)) {
        normMap[String(k || '').toLowerCase().replace(/[^a-z0-9]/g, '')] = v;
    }
    for (const k of keys) {
        const nk = k.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (normMap[nk] !== undefined && normMap[nk] !== '') return normMap[nk];
    }
    return '';
};

const PlayersMapping = () => {
    const [mappings, setMappings] = useState([]);
    const [stats, setStats] = useState({
        totalMappedPlayers: 0,
        mappedUniversitiesCount: 0,
        registeredPlayersCount: 0,
        syncedPlayersCount: 0,
        pendingSyncCount: 0
    });
    const [loading, setLoading] = useState(true);
    const [syncing, setSyncing] = useState(false);

    // Search & filter
    const [searchQuery, setSearchQuery] = useState('');
    const [syncFilter, setSyncFilter] = useState('ALL');
    const [viewMode, setViewMode] = useState('table'); // 'table' | 'cards'
    const [selectedUniversityKey, setSelectedUniversityKey] = useState(null);

    // Import dialog state
    const [importModalOpen, setImportModalOpen] = useState(false);
    const [importFile, setImportFile] = useState(null);
    const [parsedRows, setParsedRows] = useState([]);
    const [importing, setImporting] = useState(false);
    const [importSummary, setImportSummary] = useState(null);
    const fileInputRef = useRef(null);

    // Confirm delete dialog
    const [confirmTarget, setConfirmTarget] = useState(null);
    const [deleting, setDeleting] = useState(false);

    const fetchMappings = useCallback(async () => {
        try {
            const res = await playerMappingAPI.getAll();
            if (res.ok) {
                const data = await res.json();
                setMappings(Array.isArray(data.mappings) ? data.mappings : []);
                if (data.stats) setStats(data.stats);
            } else {
                toast.error('Failed to load player mappings');
            }
        } catch (err) {
            console.error('Error loading player mappings:', err);
            toast.error('Error loading player mappings');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let isMounted = true;
        const loadInitial = async () => {
            try {
                const res = await playerMappingAPI.getAll();
                if (!isMounted) return;
                if (res.ok) {
                    const data = await res.json();
                    setMappings(Array.isArray(data.mappings) ? data.mappings : []);
                    if (data.stats) setStats(data.stats);
                } else {
                    toast.error('Failed to load player mappings');
                }
            } catch (err) {
                if (isMounted) {
                    console.error('Error loading player mappings:', err);
                    toast.error('Error loading player mappings');
                }
            } finally {
                if (isMounted) setLoading(false);
            }
        };

        void loadInitial();
        const socket = io(SOCKET_URL);
        socket.on('playerMappingUpdated', fetchMappings);
        socket.on('dataUpdated', fetchMappings);
        return () => {
            isMounted = false;
            socket.off('playerMappingUpdated', fetchMappings);
            socket.off('dataUpdated', fetchMappings);
            socket.disconnect();
        };
    }, [fetchMappings]);

    const handleOpenImportModal = () => {
        setImportFile(null);
        setParsedRows([]);
        setImportSummary(null);
        setImportModalOpen(true);
    };

    const handleFileSelect = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setImportFile(file);
        setImportSummary(null);

        const reader = new FileReader();
        reader.onload = (evt) => {
            try {
                const data = new Uint8Array(evt.target.result);
                const wb = XLSX.read(data, { type: 'array', cellDates: false });
                const ws = wb.Sheets[wb.SheetNames[0]];
                const rows = XLSX.utils.sheet_to_json(ws, { defval: '', raw: true });
                const nonEmpty = rows.filter(r => Object.values(r).some(v => cleanText(v) !== ''));
                setParsedRows(nonEmpty);
                if (nonEmpty.length === 0) {
                    toast.warning('The selected file has no data rows.');
                }
            } catch (err) {
                console.error('Parse error:', err);
                toast.error('Could not parse file. Please upload a valid .xlsx, .xls, or .csv file.');
                setImportFile(null);
                setParsedRows([]);
            }
        };
        reader.readAsArrayBuffer(file);
    };

    const handleExecuteImport = async () => {
        if (!importFile || parsedRows.length === 0) {
            toast.error('Please select a valid Excel or CSV file with player rows.');
            return;
        }

        setImporting(true);
        try {
            const res = await playerMappingAPI.bulkImport({ rows: parsedRows });
            const data = await res.json();
            if (res.ok && data.success) {
                setImportSummary(data.summary);
                toast.success(data.message || 'Players mapped successfully!');
                fetchMappings();
            } else {
                toast.error(data.message || 'Failed to map players');
            }
        } catch (err) {
            console.error('Import error:', err);
            toast.error('Server error while mapping players');
        } finally {
            setImporting(false);
        }
    };

    const handleDownloadUnmatchedExcel = () => {
        if (!importSummary?.unmatched?.length) {
            toast.info('No unmatched players to export.');
            return;
        }

        const dataToExport = importSummary.unmatched.map((u, idx) => {
            let dobVal = u.dob || '';
            if (!dobVal && Array.isArray(parsedRows) && u.row && parsedRows[u.row - 2]) {
                const origRow = parsedRows[u.row - 2];
                const rawDob = origRow['DOB'] ?? origRow['dob'] ?? origRow['Date of Birth'] ?? '';
                dobVal = formatPreviewDob(rawDob);
                if (dobVal === '—') dobVal = '';
            }

            return {
                'S.No': idx + 1,
                'Row': u.row || idx + 2,
                'University': u.university || '',
                'Name': u.name || '',
                'AIU_ID': u.aiuId || '',
                'DOB': dobVal,
                'Reason': u.reason || 'University not found in database'
            };
        });

        const worksheet = XLSX.utils.json_to_sheet(dataToExport);

        worksheet['!cols'] = [
            { wch: 6 },  // S.No
            { wch: 8 },  // Row
            { wch: 45 }, // University
            { wch: 32 }, // Name
            { wch: 24 }, // AIU_ID
            { wch: 16 }, // DOB
            { wch: 40 }  // Reason
        ];

        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, 'Unmatched Players');

        const fileBase = importFile?.name ? importFile.name.replace(/\.[^/.]+$/, '') : 'unmatched_players';
        const dateStr = new Date().toISOString().slice(0, 10);
        XLSX.writeFile(workbook, `${fileBase}_unmatched_${dateStr}.xlsx`);
        toast.success(`Exported ${dataToExport.length} unmatched player(s) to Excel!`);
    };

    const handleSyncWithRegistrations = async () => {
        setSyncing(true);
        try {
            const res = await playerMappingAPI.syncWithRegistrations();
            const data = await res.json();
            if (res.ok && data.success) {
                toast.success(data.message || 'Synced with registered teams');
                fetchMappings();
            } else {
                toast.error(data.message || 'Sync failed');
            }
        } catch (err) {
            console.error('Sync error:', err);
            toast.error('Failed to sync with registrations');
        } finally {
            setSyncing(false);
        }
    };

    const handleConfirmDelete = async () => {
        if (!confirmTarget) return;
        setDeleting(true);
        try {
            const res = confirmTarget.type === 'university'
                ? await playerMappingAPI.deleteUniversityMappings(confirmTarget.normalizedUniversityName)
                : await playerMappingAPI.deleteMapping(confirmTarget.id);
            const data = await res.json();
            if (res.ok && data.success) {
                toast.success(data.message || 'Removed successfully');
                setConfirmTarget(null);
                fetchMappings();
            } else {
                toast.error(data.message || 'Failed to delete');
            }
        } catch (err) {
            console.error('Delete error:', err);
            toast.error('Server error during deletion');
        } finally {
            setDeleting(false);
        }
    };

    // Group filtered mappings by university
    const groupedUniversities = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        const filtered = mappings.filter(m => {
            if (syncFilter === 'REGISTERED_SYNC' && !(m.isRegistered && m.isSynced)) return false;
            if (syncFilter === 'NOT_REGISTERED_SYNC' && !(!m.isRegistered && m.isSynced)) return false;
            if (syncFilter === 'REGISTERED' && !m.isRegistered) return false;
            if (syncFilter === 'NOT_REGISTERED' && m.isRegistered) return false;
            if (syncFilter === 'SYNCED' && !m.isSynced) return false;
            if (syncFilter === 'PENDING' && m.isSynced) return false;
            if (!q) return true;
            return (
                (m.universityName || '').toLowerCase().includes(q) ||
                (m.playerName || '').toLowerCase().includes(q) ||
                (m.aiuId || '').toLowerCase().includes(q)
            );
        });

        const groupsMap = new Map();
        for (const item of filtered) {
            const key = item.normalizedUniversityName || item.universityName;
            if (!groupsMap.has(key)) {
                groupsMap.set(key, {
                    key,
                    normalizedUniversityName: item.normalizedUniversityName,
                    universityName: item.universityName,
                    hasRegistration: item.hasRegistration,
                    registeredCount: 0,
                    syncedCount: 0,
                    players: []
                });
            }
            const grp = groupsMap.get(key);
            if (item.isRegistered) grp.registeredCount++;
            if (item.isSynced) grp.syncedCount++;
            grp.players.push(item);
        }

        return Array.from(groupsMap.values());
    }, [mappings, searchQuery, syncFilter]);

    const selectedUniversityGroup = useMemo(() => {
        if (!selectedUniversityKey) return null;
        return groupedUniversities.find(g => g.key === selectedUniversityKey) || null;
    }, [groupedUniversities, selectedUniversityKey]);

    return (
        <Box sx={{ width: '100%', maxWidth: '100%', minWidth: 0, boxSizing: 'border-box' }}>
            {/* Header Row */}
            <Box
                sx={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: { xs: 'flex-start', md: 'center' },
                    flexDirection: { xs: 'column', md: 'row' },
                    gap: 2,
                    mb: 3,
                    width: '100%',
                    minWidth: 0
                }}
            >
                <Box sx={{ flex: { md: '1 1 0%' }, width: { xs: '100%', md: 'auto' }, minWidth: 0 }}>
                    <AnimatedText direction="down" delay={0.03}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 0 }}>
                            <AssignmentIndIcon sx={{ color: '#0b5299', fontSize: { xs: 28, md: 34 }, flexShrink: 0 }} />
                            <Box sx={{ minWidth: 0 }}>
                                <Typography variant="h5" sx={{ color: '#0b5299', fontWeight: 700, fontSize: { xs: '1.25rem', md: '1.75rem' }, lineHeight: 1.2 }}>
                                    Player Mapping
                                </Typography>
                                <Typography variant="body2" sx={{ color: '#64748b', fontSize: '13px', mt: 0.3 }}>
                                    Upload AIU player rosters (.xlsx / .csv) to map players to existing universities and sync AIU IDs
                                </Typography>
                            </Box>
                        </Box>
                    </AnimatedText>
                </Box>

                <Box
                    sx={{
                        display: { xs: 'grid', md: 'flex' },
                        gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'none' },
                        gap: 1,
                        flexWrap: { md: 'nowrap' },
                        flexShrink: 0,
                        alignItems: 'center',
                        width: { xs: '100%', md: 'auto' }
                    }}
                >
                    <Button
                        variant="outlined"
                        size="small"
                        startIcon={<FileDownloadOutlinedIcon />}
                        href={playerMappingAPI.getTemplateUrl()}
                        sx={{
                            borderColor: '#cbd5e1',
                            color: '#334155',
                            fontWeight: 600,
                            textTransform: 'none',
                            whiteSpace: 'nowrap',
                            width: { xs: '100%', md: 'auto' },
                            fontSize: { xs: '12px', sm: '13px' },
                            px: { xs: 1, sm: 1.5 },
                            '&:hover': { borderColor: '#94a3b8', bgcolor: '#f8fafc' }
                        }}
                    >
                        Sample Template
                    </Button>
                    <Button
                        variant="outlined"
                        size="small"
                        startIcon={syncing ? <CircularProgress size={16} color="inherit" /> : <SyncIcon />}
                        onClick={handleSyncWithRegistrations}
                        disabled={syncing || mappings.length === 0}
                        sx={{
                            borderColor: '#0b5299',
                            color: '#0b5299',
                            fontWeight: 600,
                            textTransform: 'none',
                            whiteSpace: 'nowrap',
                            width: { xs: '100%', md: 'auto' },
                            fontSize: { xs: '12px', sm: '13px' },
                            px: { xs: 1, sm: 1.5 }
                        }}
                    >
                        {syncing ? 'Syncing...' : 'Sync AIU IDs'}
                    </Button>
                    <Button
                        variant="contained"
                        size="small"
                        startIcon={<CloudUploadOutlinedIcon />}
                        onClick={handleOpenImportModal}
                        sx={{
                            gridColumn: { xs: '1 / -1', md: 'auto' },
                            width: { xs: '100%', md: 'auto' },
                            bgcolor: '#d06c38',
                            '&:hover': { bgcolor: '#b95929' },
                            fontWeight: 600,
                            textTransform: 'none',
                            whiteSpace: 'nowrap',
                            px: 1.75
                        }}
                    >
                        Upload Excel / CSV
                    </Button>
                </Box>
            </Box>

            {/* Stats Row (Dashboard KPI Card Design + Responsive Breakpoints) */}
            <Box
                sx={{
                    display: 'grid',
                    gridTemplateColumns: {
                        xs: 'minmax(0, 1fr)',
                        sm: 'repeat(2, minmax(0, 1fr))',
                        md: 'repeat(2, minmax(0, 1fr))',
                        lg: 'repeat(4, minmax(0, 1fr))'
                    },
                    gap: { xs: 1.5, sm: 2, xl: 2.5 },
                    width: '100%',
                    maxWidth: '100%',
                    minWidth: 0,
                    boxSizing: 'border-box',
                    mb: 3
                }}
            >
                {[
                    {
                        title: 'Mapped Players',
                        count: stats.totalMappedPlayers,
                        subtitle: 'Total AIU Roster Entries',
                        badge: 'Roster',
                        icon: <GroupsIcon sx={{ fontSize: 24, color: '#ffffff' }} />,
                        bgIcon: <GroupsIcon sx={{ fontSize: 84, color: '#0b5299' }} />,
                        gradient: 'linear-gradient(135deg, #0b5299 0%, #1e40af 100%)',
                        shadow: 'rgba(11, 82, 153, 0.22)',
                        bgGradient: 'linear-gradient(145deg, #ffffff 0%, #f0f7ff 100%)',
                        borderColor: '#e2e8f0',
                        hoverBorder: '#93c5fd',
                        badgeBg: '#eff6ff',
                        badgeColor: '#1d4ed8'
                    },
                    {
                        title: 'Registered Players',
                        count: stats.registeredPlayersCount || 0,
                        subtitle: 'Enrolled in Portal',
                        badge: 'Enrolled',
                        icon: <CheckCircleOutlinedIcon sx={{ fontSize: 24, color: '#ffffff' }} />,
                        bgIcon: <CheckCircleOutlinedIcon sx={{ fontSize: 84, color: '#15803d' }} />,
                        gradient: 'linear-gradient(135deg, #15803d 0%, #16a34a 100%)',
                        shadow: 'rgba(21, 128, 61, 0.22)',
                        bgGradient: 'linear-gradient(145deg, #ffffff 0%, #f0fdf4 100%)',
                        borderColor: '#e2e8f0',
                        hoverBorder: '#86efac',
                        badgeBg: '#dcfce7',
                        badgeColor: '#15803d'
                    },
                    {
                        title: 'Synced to Team',
                        count: stats.syncedPlayersCount,
                        subtitle: 'Linked to Registrations',
                        badge: 'Synced',
                        icon: <SyncIcon sx={{ fontSize: 24, color: '#ffffff' }} />,
                        bgIcon: <SyncIcon sx={{ fontSize: 84, color: '#0284c7' }} />,
                        gradient: 'linear-gradient(135deg, #0284c7 0%, #0ea5e9 100%)',
                        shadow: 'rgba(2, 132, 199, 0.22)',
                        bgGradient: 'linear-gradient(145deg, #ffffff 0%, #f0f9ff 100%)',
                        borderColor: '#e2e8f0',
                        hoverBorder: '#7dd3fc',
                        badgeBg: '#e0f2fe',
                        badgeColor: '#0369a1'
                    },
                    {
                        title: 'Pending Sync',
                        count: stats.pendingSyncCount,
                        subtitle: 'Awaiting Team Sync',
                        badge: 'Pending',
                        icon: <HourglassEmptyIcon sx={{ fontSize: 24, color: '#ffffff' }} />,
                        bgIcon: <HourglassEmptyIcon sx={{ fontSize: 84, color: '#d97706' }} />,
                        gradient: 'linear-gradient(135deg, #d97706 0%, #f59e0b 100%)',
                        shadow: 'rgba(217, 119, 6, 0.22)',
                        bgGradient: 'linear-gradient(145deg, #ffffff 0%, #fffbeb 100%)',
                        borderColor: '#e2e8f0',
                        hoverBorder: '#fde68a',
                        badgeBg: '#fef3c7',
                        badgeColor: '#b45309'
                    }
                ].map((stat, index) => (
                    <AnimatedCard key={stat.title} delay={0.05 + index * 0.04} style={{ height: '100%', width: '100%', minWidth: 0 }}>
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
                            <Box sx={{
                                position: 'absolute',
                                right: -8,
                                bottom: -8,
                                opacity: 0.04,
                                pointerEvents: 'none',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center'
                            }}>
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

                                <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1.5, xl: 2 }, mb: 1.25, minWidth: 0 }}>
                                    {/* Icon badge */}
                                    <Box sx={{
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
                                    }}>
                                        {stat.icon}
                                    </Box>

                                    <Box sx={{ minWidth: 0, flex: 1 }}>
                                        <Typography
                                            sx={{
                                                fontWeight: 800,
                                                color: '#0f172a',
                                                fontSize: { xs: '1.6rem', sm: '1.75rem', lg: '1.65rem', xl: '2rem' },
                                                lineHeight: 1.1
                                            }}
                                        >
                                            {stat.count}
                                        </Typography>
                                    </Box>
                                </Box>

                                {/* Subtitle */}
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

            {/* Search & Filter Bar */}
            <Paper elevation={0} sx={{ p: 2, mb: 3, borderRadius: 2.5, border: '1px solid #e2e8f0', display: 'flex', gap: 2, flexDirection: { xs: 'column', sm: 'row' }, alignItems: { xs: 'stretch', sm: 'center' } }}>
                <TextField
                    fullWidth
                    size="small"
                    placeholder="Search by university name, player name, or AIU ID..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    slotProps={{
                        input: {
                            startAdornment: (
                                <InputAdornment position="start">
                                    <SearchIcon sx={{ color: '#94a3b8', fontSize: 20 }} />
                                </InputAdornment>
                            )
                        }
                    }}
                />
                <TextField
                    select
                    size="small"
                    label="Status Filter"
                    value={syncFilter}
                    onChange={(e) => setSyncFilter(e.target.value)}
                    sx={{ minWidth: { xs: '100%', sm: 220 } }}
                >
                    <MenuItem value="ALL">All Players</MenuItem>
                    <MenuItem value="REGISTERED_SYNC">Register / Sync</MenuItem>
                    <MenuItem value="NOT_REGISTERED_SYNC">Not Register / Sync</MenuItem>
                    <MenuItem value="REGISTERED">All Registered Only</MenuItem>
                    <MenuItem value="NOT_REGISTERED">All Not Registered</MenuItem>
                    <MenuItem value="SYNCED">All Synced</MenuItem>
                    <MenuItem value="PENDING">Pending Sync</MenuItem>
                </TextField>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, bgcolor: '#f1f5f9', p: 0.4, borderRadius: 2, alignSelf: { xs: 'flex-end', sm: 'center' } }}>
                    <Tooltip title="Table View">
                        <IconButton
                            size="small"
                            onClick={() => setViewMode('table')}
                            sx={{
                                p: 0.7,
                                borderRadius: 1.5,
                                bgcolor: viewMode === 'table' ? '#0b5299' : 'transparent',
                                color: viewMode === 'table' ? '#ffffff' : '#64748b',
                                '&:hover': {
                                    bgcolor: viewMode === 'table' ? '#0b5299' : 'rgba(0,0,0,0.06)',
                                    color: viewMode === 'table' ? '#ffffff' : '#0b5299'
                                }
                            }}
                        >
                            <TableRowsRoundedIcon sx={{ fontSize: 18 }} />
                        </IconButton>
                    </Tooltip>
                    <Tooltip title="Cards View">
                        <IconButton
                            size="small"
                            onClick={() => setViewMode('cards')}
                            sx={{
                                p: 0.7,
                                borderRadius: 1.5,
                                bgcolor: viewMode === 'cards' ? '#0b5299' : 'transparent',
                                color: viewMode === 'cards' ? '#ffffff' : '#64748b',
                                '&:hover': {
                                    bgcolor: viewMode === 'cards' ? '#0b5299' : 'rgba(0,0,0,0.06)',
                                    color: viewMode === 'cards' ? '#ffffff' : '#0b5299'
                                }
                            }}
                        >
                            <GridViewRoundedIcon sx={{ fontSize: 18 }} />
                        </IconButton>
                    </Tooltip>
                </Box>
            </Paper>

            {/* Content List: University-wise */}
            {loading ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
                    <CircularProgress />
                </Box>
            ) : groupedUniversities.length === 0 ? (
                <Paper elevation={0} sx={{ p: 5, textAlign: 'center', borderRadius: 3, border: '1.5px dashed #cbd5e1', bgcolor: '#fff' }}>
                    <AssignmentIndIcon sx={{ fontSize: 48, color: '#94a3b8', mb: 1 }} />
                    <Typography variant="h6" sx={{ fontWeight: 700, color: '#0f172a', mb: 0.5 }}>
                        {mappings.length === 0 ? 'No Players Mapped Yet' : 'No Matching Results'}
                    </Typography>
                    <Typography variant="body2" sx={{ color: '#64748b', maxWidth: 460, mx: 'auto', mb: 2.5 }}>
                        {mappings.length === 0
                            ? 'Upload an Excel (.xlsx / .xls) or CSV file with columns University, Name, AIU_ID, and DOB to map players into existing universities.'
                            : 'Try adjusting your search text or sync status filter.'}
                    </Typography>
                    {mappings.length === 0 && (
                        <Button
                            variant="contained"
                            startIcon={<CloudUploadOutlinedIcon />}
                            onClick={handleOpenImportModal}
                            sx={{ bgcolor: '#0b5299', textTransform: 'none', fontWeight: 600 }}
                        >
                            Upload Excel / CSV
                        </Button>
                    )}
                </Paper>
            ) : viewMode === 'cards' ? (
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(3, minmax(0, 1fr))' }, gap: 2, width: '100%', minWidth: 0 }}>
                    {groupedUniversities.map((group) => (
                        <Paper
                            key={group.key}
                            elevation={0}
                            sx={{
                                p: 2.25,
                                width: '100%',
                                minWidth: 0,
                                boxSizing: 'border-box',
                                borderRadius: 3,
                                border: '1px solid #e2e8f0',
                                bgcolor: '#fff',
                                display: 'flex',
                                flexDirection: 'column',
                                justifyContent: 'space-between',
                                gap: 2,
                                transition: 'box-shadow 0.2s ease, border-color 0.2s ease',
                                '&:hover': { borderColor: '#cbd5e1', boxShadow: '0 4px 16px rgba(15,23,42,0.06)' }
                            }}
                        >
                            <Box>
                                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1, mb: 1.2 }}>
                                    <Chip
                                        label={group.hasRegistration ? 'Registered Team' : 'Master University'}
                                        size="small"
                                        sx={{
                                            bgcolor: group.hasRegistration ? '#dcfce7' : '#fef3c7',
                                            color: group.hasRegistration ? '#15803d' : '#b45309',
                                            fontWeight: 700,
                                            fontSize: '11px',
                                            height: 22
                                        }}
                                    />
                                    <Tooltip title="Remove all mapped players for this university">
                                        <IconButton
                                            size="small"
                                            color="error"
                                            onClick={() => setConfirmTarget({
                                                type: 'university',
                                                normalizedUniversityName: group.normalizedUniversityName,
                                                label: group.universityName
                                            })}
                                        >
                                            <DeleteOutlineOutlinedIcon fontSize="small" />
                                        </IconButton>
                                    </Tooltip>
                                </Box>

                                <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, mb: 1.5 }}>
                                    <SchoolIcon sx={{ color: '#0b5299', fontSize: 22, mt: 0.2, flexShrink: 0 }} />
                                    <Typography sx={{ fontWeight: 700, color: '#0f172a', fontSize: '1rem', lineHeight: 1.35 }}>
                                        {group.universityName}
                                    </Typography>
                                </Box>

                                <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 1 }}>
                                    <Box sx={{ bgcolor: '#f8fafc', p: 1, borderRadius: 1.5, textAlign: 'center', border: '1px solid #f1f5f9' }}>
                                        <Typography variant="caption" sx={{ color: '#64748b', display: 'block', fontWeight: 600, fontSize: '10.5px' }}>
                                            MAPPED
                                        </Typography>
                                        <Typography sx={{ fontWeight: 700, color: '#0b5299', fontSize: '1.1rem' }}>
                                            {group.players.length}
                                        </Typography>
                                    </Box>
                                    <Box sx={{ bgcolor: '#f0fdf4', p: 1, borderRadius: 1.5, textAlign: 'center', border: '1px solid #dcfce7' }}>
                                        <Typography variant="caption" sx={{ color: '#166534', display: 'block', fontWeight: 600, fontSize: '10.5px' }}>
                                            REGISTERED
                                        </Typography>
                                        <Typography sx={{ fontWeight: 700, color: '#15803d', fontSize: '1.1rem' }}>
                                            {group.registeredCount}
                                        </Typography>
                                    </Box>
                                    <Box sx={{ bgcolor: '#f0f9ff', p: 1, borderRadius: 1.5, textAlign: 'center', border: '1px solid #e0f2fe' }}>
                                        <Typography variant="caption" sx={{ color: '#0369a1', display: 'block', fontWeight: 600, fontSize: '10.5px' }}>
                                            SYNCED
                                        </Typography>
                                        <Typography sx={{ fontWeight: 700, color: '#0284c7', fontSize: '1.1rem' }}>
                                            {group.syncedCount}
                                        </Typography>
                                    </Box>
                                </Box>
                            </Box>

                            <Button
                                fullWidth
                                variant="outlined"
                                size="small"
                                startIcon={<VisibilityOutlinedIcon />}
                                onClick={() => setSelectedUniversityKey(group.key)}
                                sx={{
                                    textTransform: 'none',
                                    fontWeight: 600,
                                    borderColor: '#0b5299',
                                    color: '#0b5299',
                                    borderRadius: 1.5,
                                    '&:hover': { bgcolor: '#0b5299', color: '#fff', borderColor: '#0b5299' }
                                }}
                            >
                                View
                            </Button>
                        </Paper>
                    ))}
                </Box>
            ) : (
                <Paper elevation={0} sx={{ borderRadius: 3, border: '1px solid #e2e8f0', overflow: 'hidden', bgcolor: '#fff' }}>
                    <TableContainer>
                        <Table sx={{ minWidth: 650 }}>
                            <TableHead sx={{ bgcolor: '#f8fafc' }}>
                                <TableRow>
                                    <TableCell sx={{ fontWeight: 700, color: '#334155', width: 60 }}>S.No</TableCell>
                                    <TableCell sx={{ fontWeight: 700, color: '#334155' }}>University Name</TableCell>
                                    <TableCell sx={{ fontWeight: 700, color: '#334155' }}>Team Status</TableCell>
                                    <TableCell align="center" sx={{ fontWeight: 700, color: '#334155' }}>Mapped</TableCell>
                                    <TableCell align="center" sx={{ fontWeight: 700, color: '#334155' }}>Registered</TableCell>
                                    <TableCell align="center" sx={{ fontWeight: 700, color: '#334155' }}>Synced</TableCell>
                                    <TableCell align="right" sx={{ fontWeight: 700, color: '#334155' }}>Actions</TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {groupedUniversities.map((group, idx) => (
                                    <TableRow key={group.key} hover>
                                        <TableCell sx={{ color: '#64748b', fontWeight: 600 }}>{idx + 1}</TableCell>
                                        <TableCell>
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                                <SchoolIcon sx={{ color: '#0b5299', fontSize: 20, flexShrink: 0 }} />
                                                <Typography sx={{ fontWeight: 600, color: '#0f172a', fontSize: '0.92rem' }}>
                                                    {group.universityName}
                                                </Typography>
                                            </Box>
                                        </TableCell>
                                        <TableCell>
                                            <Chip
                                                label={group.hasRegistration ? 'Registered Team' : 'Master University'}
                                                size="small"
                                                sx={{
                                                    bgcolor: group.hasRegistration ? '#dcfce7' : '#fef3c7',
                                                    color: group.hasRegistration ? '#15803d' : '#b45309',
                                                    fontWeight: 700,
                                                    fontSize: '11px',
                                                    height: 22
                                                }}
                                            />
                                        </TableCell>
                                        <TableCell align="center">
                                            <Chip
                                                label={`${group.players.length} Player${group.players.length === 1 ? '' : 's'}`}
                                                size="small"
                                                sx={{ bgcolor: '#e0f2fe', color: '#0369a1', fontWeight: 700, fontSize: '11px', height: 22 }}
                                            />
                                        </TableCell>
                                        <TableCell align="center">
                                            <Typography sx={{ fontWeight: 700, color: group.registeredCount > 0 ? '#15803d' : '#b45309', fontSize: '0.88rem' }}>
                                                {group.registeredCount} / {group.players.length}
                                            </Typography>
                                        </TableCell>
                                        <TableCell align="center">
                                            <Typography sx={{ fontWeight: 700, color: group.syncedCount > 0 ? '#0284c7' : '#64748b', fontSize: '0.88rem' }}>
                                                {group.syncedCount} / {group.players.length}
                                            </Typography>
                                        </TableCell>
                                        <TableCell align="right">
                                            <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
                                                <Button
                                                    variant="outlined"
                                                    size="small"
                                                    startIcon={<VisibilityOutlinedIcon />}
                                                    onClick={() => setSelectedUniversityKey(group.key)}
                                                    sx={{
                                                        textTransform: 'none',
                                                        fontWeight: 600,
                                                        borderColor: '#0b5299',
                                                        color: '#0b5299',
                                                        height: '32px',
                                                        '&:hover': { bgcolor: '#0b5299', color: '#fff', borderColor: '#0b5299' }
                                                    }}
                                                >
                                                    View
                                                </Button>
                                                <Tooltip title="Remove all mapped players for this university">
                                                    <IconButton
                                                        size="small"
                                                        color="error"
                                                        onClick={() => setConfirmTarget({
                                                            type: 'university',
                                                            normalizedUniversityName: group.normalizedUniversityName,
                                                            label: group.universityName
                                                        })}
                                                    >
                                                        <DeleteOutlineOutlinedIcon fontSize="small" />
                                                    </IconButton>
                                                </Tooltip>
                                            </Box>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </TableContainer>
                </Paper>
            )}

            {/* University Mapped Players Dialog */}
            <Dialog
                open={Boolean(selectedUniversityGroup)}
                onClose={() => setSelectedUniversityKey(null)}
                maxWidth="md"
                fullWidth
            >
                <DialogTitle
                    sx={{
                        bgcolor: '#0b5299',
                        color: '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 1.5,
                        py: 1.75
                    }}
                >
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, minWidth: 0 }}>
                        <SchoolIcon sx={{ color: '#fbbf24', flexShrink: 0 }} />
                        <Box sx={{ minWidth: 0 }}>
                            <Typography sx={{ fontWeight: 700, fontSize: { xs: '0.95rem', sm: '1.1rem' }, lineHeight: 1.3 }}>
                                {selectedUniversityGroup?.universityName}
                            </Typography>
                            <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.85)' }}>
                                {selectedUniversityGroup?.players.length || 0} Mapped Player(s) • {selectedUniversityGroup?.registeredCount || 0} Registered • {selectedUniversityGroup?.syncedCount || 0} Synced
                            </Typography>
                        </Box>
                    </Box>
                    <IconButton size="small" onClick={() => setSelectedUniversityKey(null)} sx={{ color: '#ffffff' }}>
                        <CloseIcon fontSize="small" />
                    </IconButton>
                </DialogTitle>
                <DialogContent dividers sx={{ p: 0 }}>
                    {selectedUniversityGroup && (
                        <TableContainer>
                            <Table size="small">
                                <TableHead sx={{ bgcolor: '#f8fafc' }}>
                                    <TableRow>
                                        <TableCell sx={{ fontWeight: 700, color: '#475569', width: 60 }}>#</TableCell>
                                        <TableCell sx={{ fontWeight: 700, color: '#475569' }}>Name</TableCell>
                                        <TableCell sx={{ fontWeight: 700, color: '#475569' }}>AIU - ID</TableCell>
                                        <TableCell sx={{ fontWeight: 700, color: '#475569' }}>DOB</TableCell>
                                        <TableCell sx={{ fontWeight: 700, color: '#475569' }}>Registration Status</TableCell>
                                        <TableCell align="right" sx={{ fontWeight: 700, color: '#475569', width: 80 }}>Action</TableCell>
                                    </TableRow>
                                </TableHead>
                                <TableBody>
                                    {selectedUniversityGroup.players.map((p, idx) => (
                                        <TableRow key={p._id} hover>
                                            <TableCell sx={{ color: '#64748b', fontWeight: 600 }}>{idx + 1}</TableCell>
                                            <TableCell sx={{ fontWeight: 600, color: '#0f172a' }}>{p.playerName}</TableCell>
                                            <TableCell sx={{ fontFamily: 'monospace', fontWeight: 600, color: '#0b5299' }}>{p.aiuId}</TableCell>
                                            <TableCell>{formatDateDDMMYYYY(p.dob)}</TableCell>
                                            <TableCell>
                                                <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 0.3 }}>
                                                    <Chip
                                                        label={
                                                            p.isRegistered && p.isSynced
                                                                ? 'Register / Sync'
                                                                : !p.isRegistered && p.isSynced
                                                                    ? 'Not Register / Sync'
                                                                    : p.isRegistered && !p.isSynced
                                                                        ? 'Register / Pending Sync'
                                                                        : 'Not Register / Pending Sync'
                                                        }
                                                        size="small"
                                                        sx={{
                                                            height: 22,
                                                            fontSize: '11px',
                                                            fontWeight: 700,
                                                            bgcolor:
                                                                p.isRegistered && p.isSynced
                                                                    ? '#dcfce7'
                                                                    : !p.isRegistered && p.isSynced
                                                                        ? '#fef3c7'
                                                                        : p.isRegistered && !p.isSynced
                                                                            ? '#e0f2fe'
                                                                            : '#f1f5f9',
                                                            color:
                                                                p.isRegistered && p.isSynced
                                                                    ? '#15803d'
                                                                    : !p.isRegistered && p.isSynced
                                                                        ? '#b45309'
                                                                        : p.isRegistered && !p.isSynced
                                                                            ? '#0369a1'
                                                                            : '#64748b'
                                                        }}
                                                    />
                                                    {p.playerMobile && (
                                                        <Typography variant="caption" sx={{ color: '#64748b', fontSize: '10.5px', pl: 0.5 }}>
                                                            Mob: {p.playerMobile}
                                                        </Typography>
                                                    )}
                                                </Box>
                                            </TableCell>
                                            <TableCell align="right">
                                                <IconButton
                                                    size="small"
                                                    color="error"
                                                    onClick={() => setConfirmTarget({
                                                        type: 'single',
                                                        id: p._id,
                                                        label: p.playerName
                                                    })}
                                                >
                                                    <DeleteOutlineOutlinedIcon fontSize="small" />
                                                </IconButton>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </TableContainer>
                    )}
                </DialogContent>
                <DialogActions sx={{ px: 2.5, py: 1.5 }}>
                    <Button onClick={() => setSelectedUniversityKey(null)} sx={{ textTransform: 'none', fontWeight: 600, color: '#475569' }}>
                        Close
                    </Button>
                </DialogActions>
            </Dialog>

            {/* Upload Excel / CSV Dialog */}
            <Dialog open={importModalOpen} onClose={() => !importing && setImportModalOpen(false)} maxWidth="md" fullWidth>
                <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 700 }}>
                    Upload Player Mapping (Excel / CSV)
                    <IconButton size="small" onClick={() => !importing && setImportModalOpen(false)}>
                        <CloseIcon />
                    </IconButton>
                </DialogTitle>
                <DialogContent dividers>
                    <Alert severity="info" sx={{ mb: 2 }}>
                        Supported columns: <b>University</b>, <b>Name</b>, <b>AIU_ID</b>, <b>DOB</b> (DD-MM-YYYY or Excel Date).
                        Players are mapped into existing universities matching the <b>University</b> column.
                    </Alert>

                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".xlsx,.xls,.csv"
                        style={{ display: 'none' }}
                        onChange={handleFileSelect}
                    />

                    <Box
                        onClick={() => !importing && fileInputRef.current?.click()}
                        sx={{
                            border: '2px dashed #cbd5e1',
                            borderRadius: 2.5,
                            p: 3.5,
                            textAlign: 'center',
                            cursor: importing ? 'not-allowed' : 'pointer',
                            bgcolor: '#f8fafc',
                            '&:hover': { borderColor: '#0b5299', bgcolor: '#eff6ff' },
                            transition: 'all 0.2s ease'
                        }}
                    >
                        <CloudUploadOutlinedIcon sx={{ fontSize: 40, color: '#0b5299', mb: 1 }} />
                        <Typography sx={{ fontWeight: 700, color: '#0f172a' }}>
                            {importFile ? importFile.name : 'Click to choose Excel (.xlsx, .xls) or CSV (.csv) file'}
                        </Typography>
                        <Typography variant="caption" sx={{ color: '#64748b', display: 'block', mt: 0.5 }}>
                            {importFile
                                ? `${(importFile.size / 1024).toFixed(1)} KB • ${parsedRows.length} row(s) detected`
                                : 'Expected columns: University | Name | AIU_ID | DOB'}
                        </Typography>
                    </Box>

                    {/* Preview Table */}
                    {parsedRows.length > 0 && !importSummary && (
                        <Box sx={{ mt: 2.5 }}>
                            <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1, color: '#334155' }}>
                                Preview (showing {Math.min(10, parsedRows.length)} of {parsedRows.length} rows):
                            </Typography>
                            <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 280 }}>
                                <Table size="small" stickyHeader>
                                    <TableHead>
                                        <TableRow>
                                            <TableCell sx={{ fontWeight: 700 }}>University</TableCell>
                                            <TableCell sx={{ fontWeight: 700 }}>Name</TableCell>
                                            <TableCell sx={{ fontWeight: 700 }}>AIU_ID</TableCell>
                                            <TableCell sx={{ fontWeight: 700 }}>DOB</TableCell>
                                        </TableRow>
                                    </TableHead>
                                    <TableBody>
                                        {parsedRows.slice(0, 10).map((row, idx) => (
                                            <TableRow key={idx}>
                                                <TableCell>{cleanText(extractRowField(row, ['University', 'University Name', 'university', 'universityName'])) || '—'}</TableCell>
                                                <TableCell>{cleanText(extractRowField(row, ['Name', 'Player Name', 'name', 'playerName'])) || '—'}</TableCell>
                                                <TableCell sx={{ fontFamily: 'monospace' }}>{cleanAiuPreview(extractRowField(row, ['AIU_ID', 'AIU - ID', 'AIU ID', 'aiuId', 'AIUID'])) || '—'}</TableCell>
                                                <TableCell>{formatPreviewDob(extractRowField(row, ['DOB', 'dob', 'Date of Birth']))}</TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </TableContainer>
                        </Box>
                    )}

                    {/* Import Result Summary */}
                    {importSummary && (
                        <Box sx={{ mt: 2.5 }}>
                            <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1.5, color: '#0f172a' }}>
                                Mapping Summary
                            </Typography>
                            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 1.5, mb: 2 }}>
                                <Paper variant="outlined" sx={{ p: 1.5, textAlign: 'center', bgcolor: '#f0fdf4' }}>
                                    <Typography variant="h6" sx={{ fontWeight: 700, color: '#15803d' }}>{importSummary.addedCount}</Typography>
                                    <Typography variant="caption" sx={{ color: '#166534' }}>Added</Typography>
                                </Paper>
                                <Paper variant="outlined" sx={{ p: 1.5, textAlign: 'center', bgcolor: '#eff6ff' }}>
                                    <Typography variant="h6" sx={{ fontWeight: 700, color: '#0b5299' }}>{importSummary.updatedCount}</Typography>
                                    <Typography variant="caption" sx={{ color: '#1e40af' }}>Updated</Typography>
                                </Paper>
                                <Paper variant="outlined" sx={{ p: 1.5, textAlign: 'center', bgcolor: '#ecfdf5' }}>
                                    <Typography variant="h6" sx={{ fontWeight: 700, color: '#047857' }}>{importSummary.syncedCount}</Typography>
                                    <Typography variant="caption" sx={{ color: '#065f46' }}>Synced to Team</Typography>
                                </Paper>
                                <Paper variant="outlined" sx={{ p: 1.5, textAlign: 'center', bgcolor: '#fffbeb' }}>
                                    <Typography variant="h6" sx={{ fontWeight: 700, color: '#b45309' }}>{importSummary.unmatchedCount}</Typography>
                                    <Typography variant="caption" sx={{ color: '#92400e' }}>Unmatched Uni</Typography>
                                </Paper>
                                <Paper variant="outlined" sx={{ p: 1.5, textAlign: 'center', bgcolor: '#fef2f2' }}>
                                    <Typography variant="h6" sx={{ fontWeight: 700, color: '#dc2626' }}>{importSummary.errorCount}</Typography>
                                    <Typography variant="caption" sx={{ color: '#991b1b' }}>Errors</Typography>
                                </Paper>
                            </Box>

                            {importSummary.unmatched?.length > 0 && (
                                <Alert
                                    severity="warning"
                                    sx={{
                                        mb: 1.5,
                                        alignItems: 'flex-start',
                                        '& .MuiAlert-message': { width: '100%' }
                                    }}
                                >
                                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1, mb: 1 }}>
                                        <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#92400e' }}>
                                            Unmatched Universities ({importSummary.unmatched.length} player{importSummary.unmatched.length === 1 ? '' : 's'} not found in database):
                                        </Typography>
                                        <Button
                                            variant="contained"
                                            size="small"
                                            startIcon={<FileDownloadOutlinedIcon sx={{ fontSize: 16 }} />}
                                            onClick={handleDownloadUnmatchedExcel}
                                            sx={{
                                                bgcolor: '#d97706',
                                                color: '#ffffff',
                                                fontWeight: 700,
                                                fontSize: '12px',
                                                textTransform: 'none',
                                                borderRadius: 1.5,
                                                px: 1.5,
                                                py: 0.4,
                                                boxShadow: '0 2px 6px rgba(217, 119, 6, 0.25)',
                                                '&:hover': { bgcolor: '#b45309' }
                                            }}
                                        >
                                            Download Excel ({importSummary.unmatched.length})
                                        </Button>
                                    </Box>
                                    <Box sx={{ maxHeight: 150, overflowY: 'auto', pr: 0.5 }}>
                                        {importSummary.unmatched.slice(0, 10).map((u, i) => (
                                            <Typography key={i} variant="caption" sx={{ display: 'block', color: '#78350f', lineHeight: 1.6 }}>
                                                Row {u.row}: <strong>{u.university}</strong> — {u.name} ({u.aiuId})
                                            </Typography>
                                        ))}
                                        {importSummary.unmatched.length > 10 && (
                                            <Typography variant="caption" sx={{ color: '#b45309', fontStyle: 'italic', display: 'block', mt: 0.5 }}>
                                                + {importSummary.unmatched.length - 10} more unmapped player(s) (click "Download Excel" to get all rows)
                                            </Typography>
                                        )}
                                    </Box>
                                </Alert>
                            )}

                            {importSummary.errors?.length > 0 && (
                                <Alert severity="error">
                                    <Typography variant="caption" sx={{ fontWeight: 700, display: 'block', mb: 0.5 }}>
                                        Row Errors:
                                    </Typography>
                                    {importSummary.errors.slice(0, 8).map((er, i) => (
                                        <Typography key={i} variant="caption" sx={{ display: 'block' }}>
                                            Row {er.row}: {er.reason}
                                        </Typography>
                                    ))}
                                </Alert>
                            )}
                        </Box>
                    )}
                </DialogContent>
                <DialogActions sx={{ px: 3, py: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Box>
                        {importSummary?.unmatched?.length > 0 && (
                            <Button
                                variant="outlined"
                                color="warning"
                                size="small"
                                startIcon={<FileDownloadOutlinedIcon />}
                                onClick={handleDownloadUnmatchedExcel}
                                sx={{
                                    fontWeight: 700,
                                    textTransform: 'none',
                                    borderRadius: 1.5,
                                    borderColor: '#d97706',
                                    color: '#b45309',
                                    '&:hover': { borderColor: '#b45309', bgcolor: '#fffbeb' }
                                }}
                            >
                                Download Unmatched Excel ({importSummary.unmatched.length})
                            </Button>
                        )}
                    </Box>
                    <Box sx={{ display: 'flex', gap: 1 }}>
                        <Button onClick={() => setImportModalOpen(false)} disabled={importing} sx={{ textTransform: 'none', color: '#64748b' }}>
                            {importSummary ? 'Close' : 'Cancel'}
                        </Button>
                        {!importSummary && (
                            <Button
                                variant="contained"
                                onClick={handleExecuteImport}
                                disabled={importing || parsedRows.length === 0}
                                sx={{ bgcolor: '#0b5299', textTransform: 'none', fontWeight: 600 }}
                            >
                                {importing ? <CircularProgress size={20} color="inherit" /> : `Map ${parsedRows.length} Player(s)`}
                            </Button>
                        )}
                    </Box>
                </DialogActions>
            </Dialog>

            {/* Delete Confirmation Dialog */}
            <Dialog open={Boolean(confirmTarget)} onClose={() => !deleting && setConfirmTarget(null)} maxWidth="xs" fullWidth>
                <DialogTitle sx={{ fontWeight: 700 }}>Confirm Removal</DialogTitle>
                <DialogContent>
                    <Typography variant="body2" sx={{ color: '#475569' }}>
                        {confirmTarget?.type === 'university'
                            ? `Are you sure you want to remove all mapped players for "${confirmTarget.label}"?`
                            : `Are you sure you want to remove mapped player "${confirmTarget?.label}"?`}
                    </Typography>
                </DialogContent>
                <DialogActions sx={{ px: 3, pb: 2 }}>
                    <Button onClick={() => setConfirmTarget(null)} disabled={deleting} sx={{ textTransform: 'none', color: '#64748b' }}>
                        Cancel
                    </Button>
                    <Button variant="contained" color="error" onClick={handleConfirmDelete} disabled={deleting} sx={{ textTransform: 'none', fontWeight: 600 }}>
                        {deleting ? 'Removing...' : 'Remove'}
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
};

export default PlayersMapping;
