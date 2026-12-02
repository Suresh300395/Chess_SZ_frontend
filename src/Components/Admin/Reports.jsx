import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
    Box,
    Typography,
    Paper,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    TablePagination,
    Button,
    Dialog,
    DialogTitle,
    DialogContent,
    Chip,
    IconButton,
    Tooltip,
    TextField,
    InputAdornment,
    CircularProgress
} from '@mui/material';
import AssessmentIcon from '@mui/icons-material/Assessment';
import EmojiEventsIcon from '@mui/icons-material/EmojiEvents';
import SearchIcon from '@mui/icons-material/Search';
import ClearIcon from '@mui/icons-material/Clear';
import CloseIcon from '@mui/icons-material/Close';
import GridViewRoundedIcon from '@mui/icons-material/GridViewRounded';
import TableRowsRoundedIcon from '@mui/icons-material/TableRowsRounded';
import TableChartIcon from '@mui/icons-material/TableChart';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import RestaurantIcon from '@mui/icons-material/Restaurant';
import RefreshIcon from '@mui/icons-material/Refresh';
import io from 'socket.io-client';
import { toast } from 'sonner';

import { registrationAPI, SOCKET_URL } from '../../utils/api';
import { formatDateDDMMYYYY } from '../../utils/dateUtils';
import { exportTeamsToExcel, exportTeamsToPDF, exportSingleTeamToPDF } from '../../utils/exportUtils';
import { AnimatedCard, AnimatedText } from '../animations';
import EnrollmentGrowthChart from './common/EnrollmentGrowthChart';

const isPlayerRegistered = (player) => Boolean(
    player?.mobileNo &&
    String(player.mobileNo).trim() &&
    (player.foodWilling === 'Yes' || player.foodWilling === 'No') &&
    Boolean(player.hasLoginCredentials)
);

const isCoachRegistered = (coach) => Boolean(
    coach?.mobileNo &&
    String(coach.mobileNo).trim() &&
    Boolean(coach.hasLoginCredentials)
);

const Reports = () => {
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [registrations, setRegistrations] = useState([]);

    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(10);
    const [openDialog, setOpenDialog] = useState(false);
    const [selectedReg, setSelectedReg] = useState(null);
    const [playerViewMode, setPlayerViewMode] = useState('cards');
    const [coachViewMode, setCoachViewMode] = useState('cards');
    const [teamsViewMode, setTeamsViewMode] = useState('table');
    const [teamSearchQuery, setTeamSearchQuery] = useState('');
    const [updatingFoodKey, setUpdatingFoodKey] = useState('');

    const totalTeams = registrations.length;
    const totalPlayers = useMemo(
        () => registrations.reduce((acc, reg) => acc + (Array.isArray(reg.players) ? reg.players.length : 0), 0),
        [registrations]
    );

    const sortedRegistrations = useMemo(() => {
        return [...registrations].sort((a, b) =>
            String(a?.universityName || '').trim().localeCompare(
                String(b?.universityName || '').trim(),
                undefined,
                { sensitivity: 'base' }
            )
        );
    }, [registrations]);

    const filteredRegistrations = useMemo(() => {
        const q = teamSearchQuery.trim().toLowerCase();
        if (!q) return sortedRegistrations;
        return sortedRegistrations.filter(reg => {
            const uniMatch = String(reg?.universityName || '').toLowerCase().includes(q);
            const contactMatch = String(reg?.universityContact || '').toLowerCase().includes(q);
            const playerMatch = Array.isArray(reg?.players) && reg.players.some(p =>
                String(p?.playerName || '').toLowerCase().includes(q) ||
                String(p?.mobileNo || '').toLowerCase().includes(q)
            );
            const coachMatch = Array.isArray(reg?.coaches) && reg.coaches.some(c =>
                String(c?.name || '').toLowerCase().includes(q) ||
                String(c?.mobileNo || '').toLowerCase().includes(q)
            );
            return uniMatch || contactMatch || playerMatch || coachMatch;
        });
    }, [sortedRegistrations, teamSearchQuery]);

    const loadReports = useCallback(async ({ silent = false } = {}) => {
        if (!silent) setRefreshing(true);
        try {
            const regRes = await registrationAPI.getAll();

            if (regRes.ok) {
                const regData = await regRes.json();
                const regs = Array.isArray(regData) ? regData : [];
                setRegistrations(regs);
                setSelectedReg(prev => {
                    if (!prev?._id) return prev;
                    return regs.find(r => String(r._id) === String(prev._id)) || prev;
                });
            }
        } catch (err) {
            console.error('Error loading reports:', err);
            if (!silent) toast.error('Failed to load reports data');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    useEffect(() => {
        let active = true;
        (async () => {
            if (active) await loadReports({ silent: true });
        })();

        const socket = io(SOCKET_URL);
        const handleRefresh = () => loadReports({ silent: true });

        socket.on('dataUpdated', handleRefresh);
        socket.on('paymentUpdated', handleRefresh);
        socket.on('foodTokenUpdated', handleRefresh);
        socket.on('universityUpdated', handleRefresh);

        return () => {
            active = false;
            socket.disconnect();
        };
    }, [loadReports]);

    const handleOpenDialog = (reg) => {
        if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
        }
        setSelectedReg(reg);
        setOpenDialog(true);
    };

    const handleCloseDialog = () => {
        setOpenDialog(false);
        setSelectedReg(null);
    };

    const handleUpdateFoodWilling = async (registrationId, playerIds, nextFoodWilling, keyLabel) => {
        if (!registrationId) return;
        setUpdatingFoodKey(keyLabel);
        try {
            const res = await registrationAPI.updateFoodWilling(registrationId, {
                playerIds,
                foodWilling: nextFoodWilling
            });
            const data = await res.json();
            if (res.ok && data.registration) {
                setSelectedReg(data.registration);
                setRegistrations(prev =>
                    prev.map(r => (String(r._id) === String(data.registration._id) ? data.registration : r))
                );
                toast.success(data.message || `Updated food preference to ${nextFoodWilling}`);
            } else {
                toast.error(data.message || 'Failed to update food preference');
            }
        } catch (err) {
            console.error('Error updating food preference:', err);
            toast.error('Server error while updating food preference');
        } finally {
            setUpdatingFoodKey('');
        }
    };

    const renderPlayerFoodControl = (player, compact = false) => {
        const isFoodYes = String(player.foodWilling || '').trim().toLowerCase() === 'yes';
        const isPaidFood =
            ['paid', 'partial'].includes(String(player.mealPaymentStatus || '').trim().toLowerCase()) ||
            Number(player.mealPaidAmount || 0) > 0;
        const isBusy = updatingFoodKey === String(player._id) || updatingFoodKey === 'ALL';

        return (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: compact ? 'nowrap' : 'wrap' }}>
                <Chip
                    label={player.foodWilling || 'N/A'}
                    size="small"
                    sx={{
                        height: 20,
                        fontSize: '10.5px',
                        bgcolor: isFoodYes ? '#dcfce7' : '#fef3c7',
                        color: isFoodYes ? '#15803d' : '#b45309',
                        fontWeight: 700
                    }}
                />
                {!isFoodYes ? (
                    <Button
                        size="small"
                        variant="outlined"
                        disabled={isBusy}
                        onClick={() => handleUpdateFoodWilling(selectedReg._id, [player._id], 'Yes', String(player._id))}
                        sx={{
                            height: 22,
                            minWidth: 0,
                            px: 1,
                            py: 0,
                            fontSize: '10.5px',
                            fontWeight: 700,
                            textTransform: 'none',
                            borderColor: '#16a34a',
                            color: '#15803d',
                            bgcolor: '#ffffff',
                            '&:hover': { bgcolor: '#dcfce7', borderColor: '#15803d' }
                        }}
                    >
                        {isBusy ? 'Saving...' : 'Change to Yes'}
                    </Button>
                ) : !isPaidFood ? (
                    <Button
                        size="small"
                        variant="text"
                        disabled={isBusy}
                        onClick={() => handleUpdateFoodWilling(selectedReg._id, [player._id], 'No', String(player._id))}
                        sx={{
                            height: 22,
                            minWidth: 0,
                            px: 0.75,
                            py: 0,
                            fontSize: '10.5px',
                            fontWeight: 600,
                            textTransform: 'none',
                            color: '#64748b',
                            '&:hover': { color: '#b45309', bgcolor: '#fef3c7' }
                        }}
                    >
                        {isBusy ? 'Saving...' : 'Change to No'}
                    </Button>
                ) : null}
            </Box>
        );
    };

    const handleChangePage = (event, newPage) => {
        setPage(newPage);
    };

    const handleChangeRowsPerPage = (event) => {
        setRowsPerPage(parseInt(event.target.value, 10));
        setPage(0);
    };

    return (
        <Box sx={{ width: '100%' }}>
            <Box
                sx={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: { xs: 'flex-start', sm: 'center' },
                    flexDirection: { xs: 'column', sm: 'row' },
                    gap: 1.5,
                    mb: 3
                }}
            >
                <Box>
                    <AnimatedText direction="down" delay={0.02}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 0.5 }}>
                            <AssessmentIcon sx={{ color: '#0b5299', fontSize: { xs: 28, md: 34 } }} />
                            <Typography variant="h5" sx={{ color: '#0b5299', fontWeight: 700, fontSize: { xs: '1.25rem', md: '2rem' } }}>
                                Reports
                            </Typography>
                        </Box>
                    </AnimatedText>
                    <AnimatedText delay={0.06}>
                        <Typography sx={{ color: 'text.secondary' }}>
                            Registered teams overview, participant details, food preferences, and Excel / PDF exports.
                        </Typography>
                    </AnimatedText>
                </Box>

                <Button
                    variant="outlined"
                    size="small"
                    startIcon={refreshing ? <CircularProgress size={16} /> : <RefreshIcon />}
                    onClick={() => loadReports()}
                    disabled={refreshing}
                    sx={{
                        borderRadius: 2,
                        textTransform: 'none',
                        fontWeight: 700,
                        borderColor: '#cbd5e1',
                        color: '#0b5299',
                        bgcolor: '#ffffff',
                        '&:hover': { bgcolor: '#f8fafc', borderColor: '#0b5299' }
                    }}
                >
                    {refreshing ? 'Refreshing...' : 'Refresh'}
                </Button>
            </Box>

            {loading ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
                    <CircularProgress />
                </Box>
            ) : (
                <>
                    <EnrollmentGrowthChart registrations={registrations} />

                    {/* Registered Teams Overview */}
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2, flexWrap: 'wrap', gap: 1.5 }}>
                        <AnimatedText direction="down" whileInView>
                            <Typography variant="h5" sx={{ color: '#0b5299', fontWeight: '700', fontSize: { xs: '1.1rem', sm: '1.4rem', md: '1.8rem' } }}>
                                Registered Teams Overview
                            </Typography>
                        </AnimatedText>

                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, flexWrap: 'wrap', width: { xs: '100%', md: 'auto' }, justifyContent: { xs: 'space-between', md: 'flex-end' } }}>
                            <TextField
                                size="small"
                                placeholder="Search university or contact..."
                                value={teamSearchQuery}
                                onChange={(e) => {
                                    setTeamSearchQuery(e.target.value);
                                    setPage(0);
                                }}
                                sx={{
                                    width: { xs: '100%', sm: 250, md: 280 },
                                    bgcolor: '#ffffff',
                                    '& .MuiOutlinedInput-root': {
                                        borderRadius: 2,
                                        minHeight: '36px',
                                        fontSize: '13px'
                                    }
                                }}
                                slotProps={{
                                    input: {
                                        startAdornment: (
                                            <InputAdornment position="start">
                                                <SearchIcon sx={{ fontSize: 18, color: '#64748b' }} />
                                            </InputAdornment>
                                        ),
                                        endAdornment: teamSearchQuery ? (
                                            <InputAdornment position="end">
                                                <IconButton
                                                    size="small"
                                                    aria-label="Clear search"
                                                    onClick={() => {
                                                        setTeamSearchQuery('');
                                                        setPage(0);
                                                    }}
                                                    edge="end"
                                                >
                                                    <ClearIcon sx={{ fontSize: 16 }} />
                                                </IconButton>
                                            </InputAdornment>
                                        ) : null
                                    }
                                }}
                            />

                            {/* Excel Download Button */}
                            <Button
                                size="small"
                                variant="outlined"
                                onClick={() => exportTeamsToExcel(sortedRegistrations)}
                                startIcon={<TableChartIcon sx={{ fontSize: '18px !important', color: '#107c41' }} />}
                                sx={{
                                    textTransform: 'none',
                                    fontWeight: 600,
                                    fontSize: '13px',
                                    color: '#107c41',
                                    borderColor: '#86efac',
                                    bgcolor: '#f0fdf4',
                                    borderRadius: 2,
                                    px: 1.5,
                                    py: 0.6,
                                    boxShadow: '0 1px 2px rgba(16, 124, 65, 0.05)',
                                    '&:hover': {
                                        bgcolor: '#dcfce7',
                                        borderColor: '#107c41',
                                        color: '#0e6a37'
                                    }
                                }}
                            >
                                Excel
                            </Button>

                            {/* PDF Download Button */}
                            <Button
                                size="small"
                                variant="outlined"
                                onClick={() => exportTeamsToPDF(sortedRegistrations, { totalTeams, totalPlayers })}
                                startIcon={<PictureAsPdfIcon sx={{ fontSize: '18px !important', color: '#dc2626' }} />}
                                sx={{
                                    textTransform: 'none',
                                    fontWeight: 600,
                                    fontSize: '13px',
                                    color: '#dc2626',
                                    borderColor: '#fca5a5',
                                    bgcolor: '#fef2f2',
                                    borderRadius: 2,
                                    px: 1.5,
                                    py: 0.6,
                                    boxShadow: '0 1px 2px rgba(220, 38, 38, 0.05)',
                                    '&:hover': {
                                        bgcolor: '#fee2e2',
                                        borderColor: '#dc2626',
                                        color: '#b91c1c'
                                    }
                                }}
                            >
                                PDF
                            </Button>

                            {/* View Mode Toggle */}
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, bgcolor: '#ffffff', p: 0.4, borderRadius: 2, border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                                <Tooltip title="Cards View">
                                    <IconButton
                                        size="small"
                                        onClick={() => setTeamsViewMode('cards')}
                                        sx={{
                                            p: 0.6,
                                            borderRadius: 1.5,
                                            bgcolor: teamsViewMode === 'cards' ? '#0b5299' : 'transparent',
                                            color: teamsViewMode === 'cards' ? '#ffffff' : '#64748b',
                                            boxShadow: teamsViewMode === 'cards' ? '0 1px 3px rgba(11,82,153,0.3)' : 'none',
                                            '&:hover': {
                                                bgcolor: teamsViewMode === 'cards' ? '#0b5299' : 'rgba(0,0,0,0.06)',
                                                color: teamsViewMode === 'cards' ? '#ffffff' : '#0b5299'
                                            }
                                        }}
                                    >
                                        <GridViewRoundedIcon sx={{ fontSize: 18 }} />
                                    </IconButton>
                                </Tooltip>
                                <Tooltip title="Table View">
                                    <IconButton
                                        size="small"
                                        onClick={() => setTeamsViewMode('table')}
                                        sx={{
                                            p: 0.6,
                                            borderRadius: 1.5,
                                            bgcolor: teamsViewMode === 'table' ? '#0b5299' : 'transparent',
                                            color: teamsViewMode === 'table' ? '#ffffff' : '#64748b',
                                            boxShadow: teamsViewMode === 'table' ? '0 1px 3px rgba(11,82,153,0.3)' : 'none',
                                            '&:hover': {
                                                bgcolor: teamsViewMode === 'table' ? '#0b5299' : 'rgba(0,0,0,0.06)',
                                                color: teamsViewMode === 'table' ? '#ffffff' : '#0b5299'
                                            }
                                        }}
                                    >
                                        <TableRowsRoundedIcon sx={{ fontSize: 18 }} />
                                    </IconButton>
                                </Tooltip>
                            </Box>
                        </Box>
                    </Box>

                    <Paper sx={{ boxShadow: '0 4px 12px rgba(0,0,0,0.05)', borderRadius: 2, overflow: 'hidden', width: '100%' }}>
                        {teamsViewMode === 'cards' ? (
                            <Box sx={{ p: { xs: 1.5, sm: 2 } }}>
                                {filteredRegistrations.length === 0 ? (
                                    <Box sx={{ py: 6, textAlign: 'center', color: '#64748b' }}>
                                        <Typography>
                                            {teamSearchQuery.trim()
                                                ? `No teams matching "${teamSearchQuery.trim()}".`
                                                : 'No registrations found yet.'}
                                        </Typography>
                                    </Box>
                                ) : (
                                    <Box
                                        sx={{
                                            display: 'grid',
                                            gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(3, minmax(0, 1fr))' },
                                            gap: 2,
                                            width: '100%',
                                            minWidth: 0
                                        }}
                                    >
                                        {filteredRegistrations
                                            .slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage)
                                            .map((reg, index) => (
                                                <AnimatedCard key={reg._id} delay={Math.min(index * 0.04, 0.25)} style={{ height: '100%', width: '100%' }}>
                                                    <Paper
                                                        key={reg._id}
                                                        variant="outlined"
                                                        sx={{
                                                            p: 2,
                                                            borderRadius: 2.5,
                                                            bgcolor: '#ffffff',
                                                            borderColor: '#e2e8f0',
                                                            boxShadow: '0 2px 6px rgba(0,0,0,0.03)',
                                                            display: 'flex',
                                                            flexDirection: 'column',
                                                            justifyContent: 'space-between',
                                                            transition: 'all 0.2s ease-in-out',
                                                            '&:hover': {
                                                                borderColor: '#cbd5e1',
                                                                boxShadow: '0 6px 16px rgba(11,82,153,0.08)',
                                                                transform: 'translateY(-2px)'
                                                            }
                                                        }}
                                                    >
                                                        <Box>
                                                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.2 }}>
                                                                <Chip
                                                                    label={`#${page * rowsPerPage + index + 1}`}
                                                                    size="small"
                                                                    sx={{
                                                                        fontWeight: 700,
                                                                        fontSize: '11px',
                                                                        bgcolor: '#f1f5f9',
                                                                        color: '#475569',
                                                                        height: 22
                                                                    }}
                                                                />
                                                                <Typography variant="caption" sx={{ color: '#94a3b8', fontWeight: 500 }}>
                                                                    {formatDateDDMMYYYY(reg.createdAt)}
                                                                </Typography>
                                                            </Box>

                                                            <Typography sx={{ fontWeight: 700, color: '#0f172a', fontSize: '1.05rem', lineHeight: 1.3, mb: 0.5, wordBreak: 'break-word' }}>
                                                                {reg.universityName}
                                                            </Typography>

                                                            <Typography variant="body2" sx={{ color: '#64748b', fontSize: '13px', mb: 2 }}>
                                                                <b>Contact:</b> {reg.universityContact || 'N/A'}
                                                            </Typography>

                                                            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 1, mb: 2 }}>
                                                                <Box sx={{ bgcolor: '#f8fafc', p: 1, borderRadius: 1.5, textAlign: 'center', border: '1px solid #f1f5f9' }}>
                                                                    <Typography variant="caption" sx={{ color: '#64748b', display: 'block', fontWeight: 600, fontSize: '11px' }}>
                                                                        PLAYERS
                                                                    </Typography>
                                                                    <Typography sx={{ fontWeight: 700, color: '#0b5299', fontSize: '1.15rem' }}>
                                                                        {reg.players?.length || 0}
                                                                    </Typography>
                                                                </Box>
                                                                <Box sx={{ bgcolor: '#f8fafc', p: 1, borderRadius: 1.5, textAlign: 'center', border: '1px solid #f1f5f9' }}>
                                                                    <Typography variant="caption" sx={{ color: '#64748b', display: 'block', fontWeight: 600, fontSize: '11px' }}>
                                                                        COACHES
                                                                    </Typography>
                                                                    <Typography sx={{ fontWeight: 700, color: '#d06c38', fontSize: '1.15rem' }}>
                                                                        {reg.coaches?.length || 0}
                                                                    </Typography>
                                                                </Box>
                                                            </Box>
                                                        </Box>

                                                        <Button
                                                            fullWidth
                                                            variant="outlined"
                                                            size="small"
                                                            onClick={() => handleOpenDialog(reg)}
                                                            sx={{
                                                                mt: 1,
                                                                textTransform: 'none',
                                                                fontWeight: 600,
                                                                borderColor: '#0b5299',
                                                                color: '#0b5299',
                                                                borderRadius: 1.5,
                                                                py: 0.7,
                                                                '&:hover': {
                                                                    bgcolor: '#0b5299',
                                                                    color: '#ffffff',
                                                                    borderColor: '#0b5299'
                                                                }
                                                            }}
                                                        >
                                                            View Details
                                                        </Button>
                                                    </Paper>
                                                </AnimatedCard>
                                            ))}
                                    </Box>
                                )}
                            </Box>
                        ) : (
                            <TableContainer sx={{ overflowX: 'auto', width: '100%' }}>
                                <Table sx={{ minWidth: 650 }} aria-label="registered teams table">
                                    <TableHead sx={{ bgcolor: '#f1f5f9' }}>
                                        <TableRow>
                                            <TableCell><b>S.No</b></TableCell>
                                            <TableCell><b>University Name</b></TableCell>
                                            <TableCell><b>Contact Details</b></TableCell>
                                            <TableCell><b>Total Players</b></TableCell>
                                            <TableCell><b>Total Coaches</b></TableCell>
                                            <TableCell><b>Registration Date</b></TableCell>
                                            <TableCell><b>Actions</b></TableCell>
                                        </TableRow>
                                    </TableHead>
                                    <TableBody>
                                        {filteredRegistrations.length === 0 ? (
                                            <TableRow>
                                                <TableCell colSpan={7} align="center" sx={{ py: 3, color: '#64748b' }}>
                                                    {teamSearchQuery.trim()
                                                        ? `No teams matching "${teamSearchQuery.trim()}".`
                                                        : 'No registrations found yet.'}
                                                </TableCell>
                                            </TableRow>
                                        ) : (
                                            filteredRegistrations
                                                .slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage)
                                                .map((reg, index) => (
                                                    <TableRow key={reg._id} sx={{ '&:last-child td, &:last-child th': { border: 0 } }}>
                                                        <TableCell>{page * rowsPerPage + index + 1}</TableCell>
                                                        <TableCell sx={{ fontWeight: 500, color: '#0f172a' }}>{reg.universityName}</TableCell>
                                                        <TableCell>{reg.universityContact}</TableCell>
                                                        <TableCell>{reg.players?.length || 0}</TableCell>
                                                        <TableCell>{reg.coaches?.length || 0}</TableCell>
                                                        <TableCell>{formatDateDDMMYYYY(reg.createdAt)}</TableCell>
                                                        <TableCell>
                                                            <Button variant="outlined" size="small" sx={{ borderColor: '#0b5299', color: '#0b5299' }} onClick={() => handleOpenDialog(reg)}>
                                                                View
                                                            </Button>
                                                        </TableCell>
                                                    </TableRow>
                                                ))
                                        )}
                                    </TableBody>
                                </Table>
                            </TableContainer>
                        )}
                        <TablePagination
                            rowsPerPageOptions={[5, 10, 25]}
                            component="div"
                            count={filteredRegistrations.length}
                            rowsPerPage={rowsPerPage}
                            page={page}
                            onPageChange={handleChangePage}
                            onRowsPerPageChange={handleChangeRowsPerPage}
                            labelRowsPerPage={
                                <Box component="span" sx={{ fontSize: 'inherit' }}>
                                    <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>Rows per page:</Box>
                                    <Box component="span" sx={{ display: { xs: 'inline', sm: 'none' } }}>Rows:</Box>
                                </Box>
                            }
                            sx={{
                                borderTop: '1px solid #f1f5f9',
                                '& .MuiTablePagination-toolbar': {
                                    px: { xs: 1, sm: 2 },
                                    minHeight: { xs: 48, sm: 52 },
                                    justifyContent: { xs: 'space-between', sm: 'flex-end' },
                                    gap: { xs: 0.5, sm: 1 }
                                },
                                '& .MuiTablePagination-selectLabel': {
                                    m: 0,
                                    fontSize: { xs: '12px', sm: '14px' }
                                },
                                '& .MuiTablePagination-input': {
                                    m: { xs: '0 4px 0 2px', sm: '0 16px' }
                                },
                                '& .MuiTablePagination-displayedRows': {
                                    m: { xs: '0 4px', sm: '0 16px' },
                                    fontSize: { xs: '12px', sm: '14px' }
                                },
                                '& .MuiTablePagination-actions': {
                                    ml: { xs: 0.5, sm: 2 },
                                    '& .MuiIconButton-root': {
                                        p: { xs: 0.5, sm: 1 }
                                    }
                                }
                            }}
                        />
                    </Paper>

                    {/* View Details Dialog */}
                    <Dialog
                        open={openDialog}
                        onClose={handleCloseDialog}
                        maxWidth="lg"
                        fullWidth
                        disableRestoreFocus
                        slotProps={{
                            paper: {
                                sx: {
                                    m: { xs: 1, sm: 2 },
                                    width: { xs: 'calc(100% - 16px)', sm: 'calc(100% - 32px)', md: '90%' },
                                    maxWidth: { xs: 'calc(100% - 16px)', sm: '750px', md: '1100px' },
                                    borderRadius: { xs: 2.5, sm: 3 },
                                    maxHeight: { xs: '95vh', sm: '90vh' },
                                    boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
                                    display: 'flex',
                                    flexDirection: 'column'
                                }
                            }
                        }}
                    >
                        <DialogTitle
                            sx={{
                                bgcolor: '#0b5299',
                                color: 'white',
                                py: { xs: 1.5, sm: 2 },
                                px: { xs: 2, sm: 3 },
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 1.5
                            }}
                        >
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 0, flex: 1 }}>
                                <EmojiEventsIcon sx={{ color: '#f59e0b', fontSize: { xs: 22, sm: 26 }, flexShrink: 0 }} />
                                <Typography
                                    sx={{
                                        fontWeight: 700,
                                        fontSize: { xs: '0.95rem', sm: '1.2rem' },
                                        lineHeight: 1.3,
                                        color: '#ffffff',
                                        wordBreak: 'break-word'
                                    }}
                                >
                                    Team Details - {selectedReg?.universityName}
                                </Typography>
                            </Box>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexShrink: 0 }}>
                                <Tooltip title="Print / Download Team PDF">
                                    <Button
                                        size="small"
                                        variant="contained"
                                        onClick={() => exportSingleTeamToPDF(selectedReg)}
                                        startIcon={<PictureAsPdfIcon sx={{ fontSize: '16px !important' }} />}
                                        sx={{
                                            bgcolor: 'rgba(255, 255, 255, 0.15)',
                                            color: '#ffffff',
                                            fontWeight: 600,
                                            fontSize: '12px',
                                            textTransform: 'none',
                                            borderRadius: 1.5,
                                            py: 0.4,
                                            px: 1.2,
                                            boxShadow: 'none',
                                            border: '1px solid rgba(255, 255, 255, 0.3)',
                                            '&:hover': {
                                                bgcolor: 'rgba(255, 255, 255, 0.28)',
                                                boxShadow: 'none'
                                            }
                                        }}
                                    >
                                        Team PDF
                                    </Button>
                                </Tooltip>

                                <IconButton
                                    size="small"
                                    onClick={handleCloseDialog}
                                    sx={{
                                        color: '#ffffff',
                                        flexShrink: 0,
                                        p: 0.5,
                                        '&:hover': { bgcolor: 'rgba(255,255,255,0.15)' }
                                    }}
                                >
                                    <CloseIcon fontSize="small" />
                                </IconButton>
                            </Box>
                        </DialogTitle>

                        <DialogContent dividers sx={{ p: { xs: 1.5, sm: 3 }, bgcolor: '#ffffff' }}>
                            {selectedReg && (
                                <Box>
                                    {/* University Information Section */}
                                    <Typography
                                        variant="h6"
                                        sx={{
                                            color: '#d06c38',
                                            mb: 1.5,
                                            fontWeight: 'bold',
                                            fontSize: { xs: '1rem', sm: '1.15rem' }
                                        }}
                                    >
                                        University Information
                                    </Typography>
                                    <Box
                                        sx={{
                                            display: 'grid',
                                            gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' },
                                            gap: { xs: 1.5, sm: 2.5 },
                                            mb: 3,
                                            p: { xs: 1.5, sm: 2 },
                                            bgcolor: '#f8fafc',
                                            borderRadius: 2,
                                            border: '1px solid #e2e8f0'
                                        }}
                                    >
                                        <Box>
                                            <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 600, textTransform: 'uppercase', display: 'block', mb: 0.3 }}>
                                                University Name
                                            </Typography>
                                            <Typography sx={{ fontWeight: 600, color: '#1e293b', fontSize: { xs: '0.88rem', sm: '0.95rem' }, wordBreak: 'break-word' }}>
                                                {selectedReg.universityName}
                                            </Typography>
                                        </Box>
                                        <Box>
                                            <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 600, textTransform: 'uppercase', display: 'block', mb: 0.3 }}>
                                                University Email
                                            </Typography>
                                            <Typography sx={{ fontWeight: 600, color: '#1e293b', fontSize: { xs: '0.88rem', sm: '0.95rem' }, wordBreak: 'break-word' }}>
                                                {selectedReg.universityEmail || selectedReg.address || 'N/A'}
                                            </Typography>
                                        </Box>
                                        <Box>
                                            <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 600, textTransform: 'uppercase', display: 'block', mb: 0.3 }}>
                                                Contact
                                            </Typography>
                                            <Typography sx={{ fontWeight: 600, color: '#1e293b', fontSize: { xs: '0.88rem', sm: '0.95rem' }, wordBreak: 'break-word' }}>
                                                {selectedReg.universityContact || 'N/A'}
                                            </Typography>
                                        </Box>
                                    </Box>

                                    {/* Players List Header & Mode Switch */}
                                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 3, mb: 1.5, flexWrap: 'wrap', gap: 1 }}>
                                        <Typography
                                            variant="h6"
                                            sx={{
                                                color: '#d06c38',
                                                fontWeight: 'bold',
                                                fontSize: { xs: '1rem', sm: '1.15rem' }
                                            }}
                                        >
                                            Players List ({selectedReg.players?.length || 0})
                                        </Typography>
                                        {selectedReg.players && selectedReg.players.length > 0 && (
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                                                {(() => {
                                                    const noFoodIds = selectedReg.players
                                                        .filter(p => String(p.foodWilling || '').trim().toLowerCase() !== 'yes')
                                                        .map(p => p._id)
                                                        .filter(Boolean);
                                                    if (noFoodIds.length === 0) return null;
                                                    return (
                                                        <Button
                                                            size="small"
                                                            variant="outlined"
                                                            startIcon={<RestaurantIcon sx={{ fontSize: '15px !important' }} />}
                                                            disabled={updatingFoodKey === 'ALL'}
                                                            onClick={() => handleUpdateFoodWilling(selectedReg._id, noFoodIds, 'Yes', 'ALL')}
                                                            sx={{
                                                                height: 30,
                                                                fontSize: '12px',
                                                                fontWeight: 700,
                                                                textTransform: 'none',
                                                                borderColor: '#16a34a',
                                                                color: '#15803d',
                                                                bgcolor: '#f0fdf4',
                                                                borderRadius: 1.5,
                                                                px: 1.25,
                                                                '&:hover': { bgcolor: '#dcfce7', borderColor: '#15803d' }
                                                            }}
                                                        >
                                                            {updatingFoodKey === 'ALL' ? 'Updating...' : `Set All Food: Yes (${noFoodIds.length})`}
                                                        </Button>
                                                    );
                                                })()}
                                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, bgcolor: '#f1f5f9', p: 0.4, borderRadius: 2 }}>
                                                    <Tooltip title="Cards View">
                                                        <IconButton
                                                            size="small"
                                                            onClick={() => setPlayerViewMode('cards')}
                                                            sx={{
                                                                p: 0.6,
                                                                borderRadius: 1.5,
                                                                bgcolor: playerViewMode === 'cards' ? '#0b5299' : 'transparent',
                                                                color: playerViewMode === 'cards' ? '#ffffff' : '#64748b',
                                                                boxShadow: playerViewMode === 'cards' ? '0 1px 3px rgba(11,82,153,0.3)' : 'none',
                                                                '&:hover': {
                                                                    bgcolor: playerViewMode === 'cards' ? '#0b5299' : 'rgba(0,0,0,0.06)',
                                                                    color: playerViewMode === 'cards' ? '#ffffff' : '#0b5299'
                                                                }
                                                            }}
                                                        >
                                                            <GridViewRoundedIcon sx={{ fontSize: 18 }} />
                                                        </IconButton>
                                                    </Tooltip>
                                                    <Tooltip title="Table View">
                                                        <IconButton
                                                            size="small"
                                                            onClick={() => setPlayerViewMode('table')}
                                                            sx={{
                                                                p: 0.6,
                                                                borderRadius: 1.5,
                                                                bgcolor: playerViewMode === 'table' ? '#0b5299' : 'transparent',
                                                                color: playerViewMode === 'table' ? '#ffffff' : '#64748b',
                                                                boxShadow: playerViewMode === 'table' ? '0 1px 3px rgba(11,82,153,0.3)' : 'none',
                                                                '&:hover': {
                                                                    bgcolor: playerViewMode === 'table' ? '#0b5299' : 'rgba(0,0,0,0.06)',
                                                                    color: playerViewMode === 'table' ? '#ffffff' : '#0b5299'
                                                                }
                                                            }}
                                                        >
                                                            <TableRowsRoundedIcon sx={{ fontSize: 18 }} />
                                                        </IconButton>
                                                    </Tooltip>
                                                </Box>
                                            </Box>
                                        )}
                                    </Box>

                                    {selectedReg.players && selectedReg.players.length > 0 ? (
                                        <>
                                            {/* Cards View (Mobile & Desktop) */}
                                            <Box sx={{
                                                display: playerViewMode === 'cards' ? 'grid' : 'none',
                                                gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))', md: 'repeat(3, minmax(0, 1fr))' },
                                                gap: 1.5,
                                                mb: 3,
                                                width: '100%',
                                                minWidth: 0
                                            }}>
                                                {selectedReg.players.map((player, i) => {
                                                    const isRegistered = isPlayerRegistered(player);
                                                    return (
                                                        <Paper
                                                            key={i}
                                                            variant="outlined"
                                                            sx={{
                                                                p: 1.5,
                                                                borderRadius: 2,
                                                                bgcolor: '#f8fafc',
                                                                border: '2px solid',
                                                                borderColor: isRegistered ? '#198754' : '#ffc107',
                                                                boxShadow: '0 1px 3px rgba(0,0,0,0.04)'
                                                            }}
                                                        >
                                                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                                                                <Typography sx={{ fontWeight: 700, color: '#0f172a', fontSize: '0.95rem' }}>
                                                                    {i + 1}. {player.playerName}
                                                                </Typography>
                                                                <Chip
                                                                    label={player.gender}
                                                                    size="small"
                                                                    sx={{
                                                                        height: 22,
                                                                        fontSize: '11px',
                                                                        bgcolor: player.gender?.toLowerCase() === 'female' ? '#fce7f3' : '#dbeafe',
                                                                        color: player.gender?.toLowerCase() === 'female' ? '#9d174d' : '#1e40af',
                                                                        fontWeight: 600
                                                                    }}
                                                                />
                                                            </Box>
                                                            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 1, fontSize: '12px' }}>
                                                                <Box>
                                                                    <Typography variant="caption" sx={{ color: '#64748b', display: 'block', fontSize: '11px' }}>Mobile</Typography>
                                                                    <Typography sx={{ fontWeight: 600, color: '#334155', fontSize: '12.5px' }}>{player.mobileNo || 'N/A'}</Typography>
                                                                </Box>
                                                                <Box>
                                                                    <Typography variant="caption" sx={{ color: '#64748b', display: 'block', fontSize: '11px' }}>DOB</Typography>
                                                                    <Typography sx={{ fontWeight: 500, color: '#334155', fontSize: '12.5px' }}>{formatDateDDMMYYYY(player.dob)}</Typography>
                                                                </Box>
                                                                <Box>
                                                                    <Typography variant="caption" sx={{ color: '#64748b', display: 'block', fontSize: '11px' }}>Transport</Typography>
                                                                    <Typography sx={{ fontWeight: 500, color: '#334155', fontSize: '12.5px', wordBreak: 'break-word' }}>
                                                                        {player.transportMode || 'N/A'} {player.transportNumber ? `(${player.transportNumber})` : ''}
                                                                    </Typography>
                                                                </Box>
                                                                <Box>
                                                                    <Typography variant="caption" sx={{ color: '#64748b', display: 'block', fontSize: '11px' }}>Accommodation</Typography>
                                                                    <Chip
                                                                        label={player.accommodation || 'N/A'}
                                                                        size="small"
                                                                        sx={{
                                                                            height: 20,
                                                                            fontSize: '10.5px',
                                                                            bgcolor: player.accommodation?.toLowerCase() === 'yes' ? '#dcfce7' : '#f1f5f9',
                                                                            color: player.accommodation?.toLowerCase() === 'yes' ? '#15803d' : '#64748b',
                                                                            fontWeight: 600
                                                                        }}
                                                                    />
                                                                </Box>
                                                                <Box sx={{ gridColumn: 'span 2' }}>
                                                                    <Typography variant="caption" sx={{ color: '#64748b', display: 'block', fontSize: '11px', mb: 0.25 }}>Food</Typography>
                                                                    {renderPlayerFoodControl(player, false)}
                                                                </Box>
                                                                <Box>
                                                                    <Typography variant="caption" sx={{ color: '#64748b', display: 'block', fontSize: '11px' }}>Arrival</Typography>
                                                                    <Typography sx={{ fontWeight: 500, color: '#334155', fontSize: '12px' }}>
                                                                        {formatDateDDMMYYYY(player.arrivalDate)} {player.arrivalTime ? `(${player.arrivalTime})` : ''}
                                                                    </Typography>
                                                                </Box>
                                                                <Box>
                                                                    <Typography variant="caption" sx={{ color: '#64748b', display: 'block', fontSize: '11px' }}>Departure</Typography>
                                                                    <Typography sx={{ fontWeight: 500, color: '#334155', fontSize: '12px' }}>
                                                                        {formatDateDDMMYYYY(player.departureDate)} {player.departureTime ? `(${player.departureTime})` : ''}
                                                                    </Typography>
                                                                </Box>
                                                            </Box>
                                                        </Paper>
                                                    );
                                                })}
                                            </Box>

                                            {/* Table View (Mobile & Desktop) */}
                                            <Box sx={{ display: playerViewMode === 'table' ? 'block' : 'none' }}>
                                                <Typography
                                                    variant="caption"
                                                    sx={{
                                                        display: { xs: 'block', sm: 'none' },
                                                        color: '#64748b',
                                                        mb: 0.5,
                                                        fontStyle: 'italic',
                                                        fontSize: '11px'
                                                    }}
                                                >
                                                    👉 Swipe horizontally to view all columns
                                                </Typography>
                                                <TableContainer
                                                    component={Paper}
                                                    variant="outlined"
                                                    sx={{
                                                        mb: 3,
                                                        overflowX: 'auto',
                                                        WebkitOverflowScrolling: 'touch',
                                                        width: '100%',
                                                        borderRadius: 2,
                                                        borderColor: '#e2e8f0'
                                                    }}
                                                >
                                                    <Table size="small" sx={{ minWidth: 720 }}>
                                                        <TableHead sx={{ bgcolor: '#f1f5f9' }}>
                                                            <TableRow>
                                                                <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>Name</TableCell>
                                                                <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>Mobile</TableCell>
                                                                <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>Gender</TableCell>
                                                                <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>DOB</TableCell>
                                                                <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>Transport</TableCell>
                                                                <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>Arrival</TableCell>
                                                                <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>Departure</TableCell>
                                                                <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>Accommodation</TableCell>
                                                                <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>Food</TableCell>
                                                            </TableRow>
                                                        </TableHead>
                                                        <TableBody>
                                                            {selectedReg.players.map((player, i) => {
                                                                const isRegistered = isPlayerRegistered(player);
                                                                const rowTextColor = isRegistered ? '#198754' : '#ffc107';
                                                                return (
                                                                    <TableRow
                                                                        key={i}
                                                                        sx={{
                                                                            '& td': { color: rowTextColor, fontWeight: 600 },
                                                                            '&:hover': { bgcolor: '#f8fafc' }
                                                                        }}
                                                                    >
                                                                        <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>{player.playerName}</TableCell>
                                                                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{player.mobileNo || 'N/A'}</TableCell>
                                                                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{player.gender}</TableCell>
                                                                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDateDDMMYYYY(player.dob)}</TableCell>
                                                                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{player.transportMode} {player.transportNumber ? `(${player.transportNumber})` : ''}</TableCell>
                                                                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDateDDMMYYYY(player.arrivalDate)} <br /> <small>{player.arrivalTime}</small></TableCell>
                                                                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDateDDMMYYYY(player.departureDate)} <br /> <small>{player.departureTime}</small></TableCell>
                                                                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{player.accommodation}</TableCell>
                                                                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                                                                            {renderPlayerFoodControl(player, true)}
                                                                        </TableCell>
                                                                    </TableRow>
                                                                );
                                                            })}
                                                        </TableBody>
                                                    </Table>
                                                </TableContainer>
                                            </Box>
                                        </>
                                    ) : (
                                        <Typography color="textSecondary" sx={{ mb: 3 }}>No players added.</Typography>
                                    )}

                                    {/* Coaches List Header & Mode Switch */}
                                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 3, mb: 1.5, flexWrap: 'wrap', gap: 1 }}>
                                        <Typography
                                            variant="h6"
                                            sx={{
                                                color: '#d06c38',
                                                fontWeight: 'bold',
                                                fontSize: { xs: '1rem', sm: '1.15rem' }
                                            }}
                                        >
                                            Coaches List ({selectedReg.coaches?.length || 0})
                                        </Typography>
                                        {selectedReg.coaches && selectedReg.coaches.length > 0 && (
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, bgcolor: '#f1f5f9', p: 0.4, borderRadius: 2 }}>
                                                <Tooltip title="Cards View">
                                                    <IconButton
                                                        size="small"
                                                        onClick={() => setCoachViewMode('cards')}
                                                        sx={{
                                                            p: 0.6,
                                                            borderRadius: 1.5,
                                                            bgcolor: coachViewMode === 'cards' ? '#0b5299' : 'transparent',
                                                            color: coachViewMode === 'cards' ? '#ffffff' : '#64748b',
                                                            boxShadow: coachViewMode === 'cards' ? '0 1px 3px rgba(11,82,153,0.3)' : 'none',
                                                            '&:hover': {
                                                                bgcolor: coachViewMode === 'cards' ? '#0b5299' : 'rgba(0,0,0,0.06)',
                                                                color: coachViewMode === 'cards' ? '#ffffff' : '#0b5299'
                                                            }
                                                        }}
                                                    >
                                                        <GridViewRoundedIcon sx={{ fontSize: 18 }} />
                                                    </IconButton>
                                                </Tooltip>
                                                <Tooltip title="Table View">
                                                    <IconButton
                                                        size="small"
                                                        onClick={() => setCoachViewMode('table')}
                                                        sx={{
                                                            p: 0.6,
                                                            borderRadius: 1.5,
                                                            bgcolor: coachViewMode === 'table' ? '#0b5299' : 'transparent',
                                                            color: coachViewMode === 'table' ? '#ffffff' : '#64748b',
                                                            boxShadow: coachViewMode === 'table' ? '0 1px 3px rgba(11,82,153,0.3)' : 'none',
                                                            '&:hover': {
                                                                bgcolor: coachViewMode === 'table' ? '#0b5299' : 'rgba(0,0,0,0.06)',
                                                                color: coachViewMode === 'table' ? '#ffffff' : '#0b5299'
                                                            }
                                                        }}
                                                    >
                                                        <TableRowsRoundedIcon sx={{ fontSize: 18 }} />
                                                    </IconButton>
                                                </Tooltip>
                                            </Box>
                                        )}
                                    </Box>

                                    {selectedReg.coaches && selectedReg.coaches.length > 0 ? (
                                        <>
                                            {/* Cards View (Mobile & Desktop) */}
                                            <Box sx={{
                                                display: coachViewMode === 'cards' ? 'grid' : 'none',
                                                gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))', md: 'repeat(3, minmax(0, 1fr))' },
                                                gap: 1.5,
                                                mb: 3,
                                                width: '100%',
                                                minWidth: 0
                                            }}>
                                                {selectedReg.coaches.map((coach, i) => {
                                                    const isRegistered = isCoachRegistered(coach);
                                                    return (
                                                        <Paper
                                                            key={i}
                                                            variant="outlined"
                                                            sx={{
                                                                p: 1.5,
                                                                borderRadius: 2,
                                                                bgcolor: '#f8fafc',
                                                                border: '2px solid',
                                                                borderColor: isRegistered ? '#198754' : '#ffc107',
                                                                boxShadow: '0 1px 3px rgba(0,0,0,0.04)'
                                                            }}
                                                        >
                                                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                                                                <Typography sx={{ fontWeight: 700, color: '#0f172a', fontSize: '0.95rem' }}>
                                                                    {i + 1}. {coach.name}
                                                                </Typography>
                                                                <Chip
                                                                    label={coach.role || 'Coach'}
                                                                    size="small"
                                                                    sx={{
                                                                        height: 22,
                                                                        fontSize: '11px',
                                                                        bgcolor: '#e0e7ff',
                                                                        color: '#3730a3',
                                                                        fontWeight: 600
                                                                    }}
                                                                />
                                                            </Box>
                                                            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 1, fontSize: '12px' }}>
                                                                <Box>
                                                                    <Typography variant="caption" sx={{ color: '#64748b', display: 'block', fontSize: '11px' }}>Mobile</Typography>
                                                                    <Typography sx={{ fontWeight: 600, color: '#334155', fontSize: '12.5px' }}>{coach.mobileNo || 'N/A'}</Typography>
                                                                </Box>
                                                                <Box>
                                                                    <Typography variant="caption" sx={{ color: '#64748b', display: 'block', fontSize: '11px' }}>Email</Typography>
                                                                    <Typography sx={{ fontWeight: 500, color: '#334155', fontSize: '12px', wordBreak: 'break-all' }}>{coach.mailId || 'N/A'}</Typography>
                                                                </Box>
                                                                <Box>
                                                                    <Typography variant="caption" sx={{ color: '#64748b', display: 'block', fontSize: '11px' }}>Gender</Typography>
                                                                    <Typography sx={{ fontWeight: 500, color: '#334155', fontSize: '12.5px' }}>{coach.gender || 'N/A'}</Typography>
                                                                </Box>
                                                                <Box>
                                                                    <Typography variant="caption" sx={{ color: '#64748b', display: 'block', fontSize: '11px' }}>Food</Typography>
                                                                    <Typography sx={{ fontWeight: 500, color: '#334155', fontSize: '12.5px' }}>{coach.foodType || 'N/A'}</Typography>
                                                                </Box>
                                                                <Box sx={{ gridColumn: 'span 2' }}>
                                                                    <Typography variant="caption" sx={{ color: '#64748b', display: 'block', fontSize: '11px' }}>Accommodation</Typography>
                                                                    <Chip
                                                                        label={coach.accommodation || 'N/A'}
                                                                        size="small"
                                                                        sx={{
                                                                            height: 20,
                                                                            fontSize: '10.5px',
                                                                            bgcolor: coach.accommodation?.toLowerCase() === 'yes' ? '#dcfce7' : '#f1f5f9',
                                                                            color: coach.accommodation?.toLowerCase() === 'yes' ? '#15803d' : '#64748b',
                                                                            fontWeight: 600
                                                                        }}
                                                                    />
                                                                </Box>
                                                            </Box>
                                                        </Paper>
                                                    );
                                                })}
                                            </Box>

                                            {/* Table View (Mobile & Desktop) */}
                                            <Box sx={{ display: coachViewMode === 'table' ? 'block' : 'none' }}>
                                                <Typography
                                                    variant="caption"
                                                    sx={{
                                                        display: { xs: 'block', sm: 'none' },
                                                        color: '#64748b',
                                                        mb: 0.5,
                                                        fontStyle: 'italic',
                                                        fontSize: '11px'
                                                    }}
                                                >
                                                    👉 Swipe horizontally to view all columns
                                                </Typography>
                                                <TableContainer
                                                    component={Paper}
                                                    variant="outlined"
                                                    sx={{
                                                        overflowX: 'auto',
                                                        WebkitOverflowScrolling: 'touch',
                                                        width: '100%',
                                                        borderRadius: 2,
                                                        borderColor: '#e2e8f0'
                                                    }}
                                                >
                                                    <Table size="small" sx={{ minWidth: 650 }}>
                                                        <TableHead sx={{ bgcolor: '#f1f5f9' }}>
                                                            <TableRow>
                                                                <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>Name</TableCell>
                                                                <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>Role</TableCell>
                                                                <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>Mobile</TableCell>
                                                                <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>Email</TableCell>
                                                                <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>Gender</TableCell>
                                                                <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>Food</TableCell>
                                                                <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>Accommodation</TableCell>
                                                            </TableRow>
                                                        </TableHead>
                                                        <TableBody>
                                                            {selectedReg.coaches.map((coach, i) => {
                                                                const isRegistered = isCoachRegistered(coach);
                                                                const rowTextColor = isRegistered ? '#198754' : '#ffc107';
                                                                return (
                                                                    <TableRow
                                                                        key={i}
                                                                        sx={{
                                                                            '& td': { color: rowTextColor, fontWeight: 600 },
                                                                            '&:hover': { bgcolor: '#f8fafc' }
                                                                        }}
                                                                    >
                                                                        <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>{coach.name}</TableCell>
                                                                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{coach.role}</TableCell>
                                                                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{coach.mobileNo || 'N/A'}</TableCell>
                                                                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{coach.mailId}</TableCell>
                                                                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{coach.gender}</TableCell>
                                                                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{coach.foodType}</TableCell>
                                                                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{coach.accommodation}</TableCell>
                                                                    </TableRow>
                                                                );
                                                            })}
                                                        </TableBody>
                                                    </Table>
                                                </TableContainer>
                                            </Box>
                                        </>
                                    ) : (
                                        <Typography color="textSecondary">No coaches added.</Typography>
                                    )}
                                </Box>
                            )}
                        </DialogContent>
                    </Dialog>
                </>
            )}
        </Box>
    );
};

export default Reports;
