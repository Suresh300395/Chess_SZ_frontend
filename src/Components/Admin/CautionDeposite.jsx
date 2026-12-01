import React, { useState, useEffect, useMemo } from 'react';
import {
    Typography,
    Box,
    Paper,
    Card,
    CardContent,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    TablePagination,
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
    Alert,
    Divider,
    Grid
} from '@mui/material';
import PaymentsIcon from '@mui/icons-material/Payments';
import SearchIcon from '@mui/icons-material/Search';
import ClearIcon from '@mui/icons-material/Clear';
import PrintIcon from '@mui/icons-material/Print';
import ReceiptIcon from '@mui/icons-material/Receipt';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import HotelIcon from '@mui/icons-material/Hotel';
import RefreshIcon from '@mui/icons-material/Refresh';
import GroupsIcon from '@mui/icons-material/Groups';
import PersonIcon from '@mui/icons-material/Person';
import FilterListIcon from '@mui/icons-material/FilterList';
import SchoolIcon from '@mui/icons-material/School';
import CreditCardIcon from '@mui/icons-material/CreditCard';
import CalendarTodayOutlinedIcon from '@mui/icons-material/CalendarTodayOutlined';
import SecurityIcon from '@mui/icons-material/Security';
import io from 'socket.io-client';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { registrationAPI, SOCKET_URL } from '../../utils/api';
import CautionDepositReceiptModal from '../Common/CautionDepositReceiptModal';
import { AnimatedCard, AnimatedText } from '../animations';

const CautionDeposite = () => {
    const [searchParams] = useSearchParams();
    const urlSearch = searchParams.get('search') || '';

    const [registrations, setRegistrations] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState(urlSearch);
    const [filterStatus, setFilterStatus] = useState('all'); // all, paid, pending, refunded

    // Table Pagination
    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(10);

    const handleChangePage = (event, newPage) => {
        setPage(newPage);
    };

    const handleChangeRowsPerPage = (event) => {
        setRowsPerPage(parseInt(event.target.value, 10));
        setPage(0);
    };

    useEffect(() => {
        setPage(0);
    }, [searchQuery, filterStatus]);

    useEffect(() => {
        const s = searchParams.get('search');
        if (s !== null) {
            setSearchQuery(s);
        }
    }, [searchParams]);

    // Modal state for manual payment collection
    const [payModalOpen, setPayModalOpen] = useState(false);
    const [selectedPayItem, setSelectedPayItem] = useState(null);
    const [paidByPersonId, setPaidByPersonId] = useState('');
    const [paymentMode, setPaymentMode] = useState('Cash');
    const [depositAmount, setDepositAmount] = useState('2000');
    const [submitting, setSubmitting] = useState(false);

    // Modal state for viewing/printing receipt
    const [receiptModalOpen, setReceiptModalOpen] = useState(false);
    const [receiptData, setReceiptData] = useState(null);

    // Refund confirmation dialog & OTP states
    const [refundDialogOpen, setRefundDialogOpen] = useState(false);
    const [itemToRefund, setItemToRefund] = useState(null);
    const [refunding, setRefunding] = useState(false);
    const [sendingOtp, setSendingOtp] = useState(false);
    const [refundOtp, setRefundOtp] = useState('');
    const [otpInfo, setOtpInfo] = useState(null);
    const [otpCooldown, setOtpCooldown] = useState(0);

    // Resend OTP cooldown timer
    useEffect(() => {
        if (otpCooldown > 0) {
            const timer = setTimeout(() => setOtpCooldown(prev => prev - 1), 1000);
            return () => clearTimeout(timer);
        }
    }, [otpCooldown]);

    const fetchRegistrations = async () => {
        try {
            setLoading(true);
            const res = await registrationAPI.getAll();
            if (res.ok) {
                const data = await res.json();
                setRegistrations(data || []);
            } else {
                toast.error('Failed to load caution deposit records');
            }
        } catch (err) {
            console.error('Error fetching registrations for caution deposits:', err);
            toast.error('Failed to connect to server');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchRegistrations();

        const socket = io(SOCKET_URL);
        socket.on('dataUpdated', () => {
            fetchRegistrations();
        });
        socket.on('caution_deposit_updated', () => {
            fetchRegistrations();
        });

        return () => {
            socket.disconnect();
        };
    }, []);

    // Team / University Deposit List (Caution deposit applies only to Teams with Players - Coaches/Managers do not have caution deposit)
    const universityDepositList = useMemo(() => {
        return registrations
            .filter(reg => Array.isArray(reg.players) && reg.players.length > 0)
            .map(reg => {
            const allottedPlayers = (reg.players || []).filter(p => p.roomAllocation && p.roomAllocation.roomNumber);
            const allAllotted = allottedPlayers.map(p => ({ ...p, role: 'Player', name: p.playerName, phone: p.mobileNo, id: p._id }));

            const roomsSet = new Set();
            allAllotted.forEach(m => {
                if (m.roomAllocation?.roomNumber) {
                    roomsSet.add(`Room ${m.roomAllocation.roomNumber} (${m.roomAllocation.building || ''})`);
                }
            });

            const deposit = reg.cautionDeposit || {
                paid: false,
                amount: 0,
                refundStatus: 'N/A'
            };

            return {
                registrationId: reg._id,
                universityName: reg.universityName,
                universityContact: reg.universityContact,
                allottedMembers: allAllotted,
                rooms: Array.from(roomsSet),
                deposit
            };
        });
    }, [registrations]);

    // Team KPI Metrics
    const teamKpiMetrics = useMemo(() => {
        let totalCollected = 0;
        let paidCount = 0;
        let pendingCount = 0;
        let refundedCount = 0;

        universityDepositList.forEach(item => {
            if (item.deposit.paid) {
                if (item.deposit.refundStatus === 'Refunded') {
                    refundedCount++;
                } else {
                    paidCount++;
                    totalCollected += (item.deposit.amount || 2000);
                }
            } else if (item.allottedMembers.length > 0) {
                pendingCount++;
            }
        });

        return {
            totalCollected,
            paidCount,
            pendingCount,
            refundedCount,
            totalWithRooms: universityDepositList.filter(u => u.allottedMembers.length > 0).length
        };
    }, [universityDepositList]);

    const activeKpi = teamKpiMetrics;

    // Filtered Team list
    const filteredTeamList = useMemo(() => {
        const normalizeText = (val) => String(val || '').replace(/\s+/g, ' ').trim().toLowerCase();
        const query = normalizeText(searchQuery);

        return universityDepositList.filter(item => {
            const matchesQuery = !query ||
                normalizeText(item.universityName).includes(query) ||
                normalizeText(item.universityContact).includes(query) ||
                normalizeText(item.deposit?.paidBy?.name).includes(query) ||
                normalizeText(item.deposit?.paidByName).includes(query) ||
                normalizeText(item.deposit?.collectedBy).includes(query) ||
                normalizeText(item.deposit?.receiptNo).includes(query) ||
                (Array.isArray(item.rooms) && item.rooms.some(r => normalizeText(r).includes(query))) ||
                (Array.isArray(item.allottedMembers) && item.allottedMembers.some(m => normalizeText(m.name).includes(query) || normalizeText(m.phone).includes(query)));

            if (!matchesQuery) return false;

            if (filterStatus === 'paid') return item.deposit?.paid && item.deposit?.refundStatus !== 'Refunded';
            if (filterStatus === 'pending') return !item.deposit?.paid && item.allottedMembers.length > 0;
            if (filterStatus === 'refunded') return item.deposit?.refundStatus === 'Refunded';

            return true;
        });
    }, [universityDepositList, searchQuery, filterStatus]);

    // Paginated Team list
    const paginatedTeamList = useMemo(() => {
        const start = page * rowsPerPage;
        return filteredTeamList.slice(start, start + rowsPerPage);
    }, [filteredTeamList, page, rowsPerPage]);

    // Open Pay Modal for Team
    const handleOpenTeamPayModal = (item) => {
        setSelectedPayItem(item);
        if (item.allottedMembers.length > 0) {
            setPaidByPersonId(item.allottedMembers[0]._id || item.allottedMembers[0].id);
        } else {
            setPaidByPersonId('');
        }
        setPaymentMode('Cash');
        setDepositAmount('2000');
        setPayModalOpen(true);
    };

    // Confirm Payment
    const handleConfirmPayment = async () => {
        if (!selectedPayItem) return;

        const amtToPay = Number(depositAmount);
        if (!amtToPay || amtToPay <= 0) {
            toast.error('Please enter a valid deposit amount');
            return;
        }

        if (!paidByPersonId) {
            toast.error('Please select the member who paid in the "Paid by" dropdown');
            return;
        }

        const payingMember = selectedPayItem.allottedMembers.find(m => (m._id || m.id) === paidByPersonId);
        if (!payingMember) {
            toast.error('Selected member not found among room-allotted members');
            return;
        }

        setSubmitting(true);
        try {
            const payload = {
                registrationId: selectedPayItem.registrationId,
                universityName: selectedPayItem.universityName,
                paidBy: {
                    personId: payingMember._id || payingMember.id,
                    name: payingMember.name,
                    role: payingMember.role,
                    phone: payingMember.phone,
                    roomNumber: payingMember.roomAllocation?.roomNumber || ''
                },
                amount: amtToPay,
                paymentMode: paymentMode || 'Cash',
                notes: 'Manual cash collected at hostel desk'
            };

            const res = await registrationAPI.payCautionDeposit(payload);
            const data = await res.json();

            if (res.ok) {
                toast.success(`Caution deposit of ₹${amtToPay.toLocaleString('en-IN')} recorded from ${payingMember.name} (${selectedPayItem.universityName})!`);
                setPayModalOpen(false);
                await fetchRegistrations();
            } else {
                toast.error(data.message || 'Failed to record caution deposit');
            }
        } catch (err) {
            console.error(err);
            toast.error('Error recording caution deposit');
        } finally {
            setSubmitting(false);
        }
    };

    // Initiate Refund: Sends OTP to the payer before opening verification dialog
    const handleInitiateRefund = async (item) => {
        const stillOccupied = item.allottedMembers && item.allottedMembers.length > 0;
        if (stillOccupied) {
            toast.error('Cannot refund: All team rooms must be vacated before initiating caution deposit refund.');
            return;
        }

        setItemToRefund(item);
        setRefundOtp('');
        setOtpInfo(null);
        setRefundDialogOpen(true);
        setSendingOtp(true);

        try {
            const payload = {
                registrationId: item.registrationId,
                universityName: item.universityName
            };

            const res = await registrationAPI.sendCautionDepositRefundOtp(payload);
            const data = await res.json();
            if (res.ok && data.ok) {
                setOtpInfo(data);
                setOtpCooldown(30);
                toast.success(`Verification OTP sent to ${data.recipientName} (${data.maskedPhone})`);
            } else {
                toast.error(data.message || 'Failed to send OTP to payer');
            }
        } catch (err) {
            console.error('Error sending refund OTP:', err);
            toast.error('Error sending verification OTP. Please try again.');
        } finally {
            setSendingOtp(false);
        }
    };

    // Resend Refund OTP
    const handleResendOtp = async () => {
        if (!itemToRefund || otpCooldown > 0 || sendingOtp) return;
        setSendingOtp(true);
        try {
            const payload = {
                registrationId: itemToRefund.registrationId,
                universityName: itemToRefund.universityName
            };

            const res = await registrationAPI.sendCautionDepositRefundOtp(payload);
            const data = await res.json();
            if (res.ok && data.ok) {
                setOtpInfo(data);
                setOtpCooldown(30);
                setRefundOtp('');
                toast.success(`New OTP resent to ${data.recipientName} (${data.maskedPhone})`);
            } else {
                toast.error(data.message || 'Failed to resend OTP');
            }
        } catch (err) {
            console.error('Error resending refund OTP:', err);
            toast.error('Error resending OTP');
        } finally {
            setSendingOtp(false);
        }
    };

    // Verify OTP & Process Refund
    const handleProcessRefund = async () => {
        if (!itemToRefund) return;
        const stillOccupied = itemToRefund.allottedMembers && itemToRefund.allottedMembers.length > 0;
        if (stillOccupied) {
            toast.error('Cannot refund: All rooms must be vacated before processing refund.');
            setRefundDialogOpen(false);
            return;
        }

        if (!refundOtp || refundOtp.trim().length !== 6) {
            toast.error('Please enter the 6-digit OTP sent to the payer');
            return;
        }

        setRefunding(true);
        try {
            const payload = {
                registrationId: itemToRefund.registrationId,
                universityName: itemToRefund.universityName,
                otp: refundOtp.trim()
            };

            const res = await registrationAPI.refundCautionDeposit(payload);
            const data = await res.json();
            if (res.ok) {
                toast.success(`Caution deposit refunded for ${itemToRefund.universityName}!`);
                setRefundDialogOpen(false);
                setItemToRefund(null);
                setRefundOtp('');
                setOtpInfo(null);
                await fetchRegistrations();
            } else {
                toast.error(data.message || 'Invalid OTP or failed to process refund');
            }
        } catch (err) {
            console.error(err);
            toast.error('Error processing refund');
        } finally {
            setRefunding(false);
        }
    };

    // Reset Deposit
    const handleResetDeposit = async (item) => {
        try {
            const payload = {
                registrationId: item.registrationId,
                universityName: item.universityName
            };

            const res = await registrationAPI.resetCautionDeposit(payload);
            if (res.ok) {
                toast.info(`Caution deposit status reset for ${item.universityName}`);
                await fetchRegistrations();
            } else {
                toast.error('Failed to reset deposit');
            }
        } catch (err) {
            console.error(err);
            toast.error('Error resetting deposit');
        }
    };

    // Convert amount to words
    const getAmountInWords = (num) => {
        const n = Number(num);
        if (!n) return 'Rupees Zero Only';
        if (n === 2000) return 'Rupees Two Thousand Only';
        if (n === 1000) return 'Rupees One Thousand Only';
        if (n === 3000) return 'Rupees Three Thousand Only';
        if (n === 4000) return 'Rupees Four Thousand Only';
        if (n === 5000) return 'Rupees Five Thousand Only';
        const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
        const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
        const toWords = (val) => {
            if (val === 0) return '';
            if (val < 20) return a[val] + ' ';
            if (val < 100) return b[Math.floor(val / 10)] + (val % 10 !== 0 ? ' ' + a[val % 10] : '') + ' ';
            if (val < 1000) return toWords(Math.floor(val / 100)) + 'Hundred ' + toWords(val % 100);
            if (val < 100000) return toWords(Math.floor(val / 1000)) + 'Thousand ' + toWords(val % 1000);
            if (val < 10000000) return toWords(Math.floor(val / 100000)) + 'Lakh ' + toWords(val % 100000);
            return toWords(Math.floor(val / 10000000)) + 'Crore ' + toWords(val % 10000000);
        };
        return `Rupees ${toWords(n).trim()} Only`;
    };

    // Open Receipt
    const handleOpenReceipt = (item) => {
        const primaryRoom = item.deposit?.paidBy?.roomNumber || (item.rooms && item.rooms.length > 0 ? (item.rooms[0]?.roomNumber || item.rooms[0]) : null);
        setReceiptData({
            isCoach: false,
            universityName: item.universityName,
            deposit: item.deposit,
            rooms: item.rooms,
            roomNumber: primaryRoom
        });
        setReceiptModalOpen(true);
    };

    // Clean Receipt Printer (Controlled via @media print in index.css)
    const handlePrintReceipt = () => {
        window.print();
    };

    return (
        <Box sx={{ width: '100%', maxWidth: '100%', minWidth: 0, boxSizing: 'border-box', pb: 6 }}>
            {/* Header */}
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3, flexWrap: 'wrap', gap: 2 }}>
                <AnimatedText direction="down" delay={0.03}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                        <PaymentsIcon sx={{ color: '#0b5299', fontSize: { xs: 32, md: 38 } }} />
                        <Box>
                            <Typography variant="h5" sx={{ color: '#0f172a', fontWeight: '800', fontSize: { xs: '1.3rem', md: '1.75rem' } }}>
                                Team Caution Deposit Management
                            </Typography>
                            <Typography sx={{ color: '#64748b', fontSize: '0.88rem' }}>
                                Collect, track, and refund refundable security deposits for participating teams
                            </Typography>
                        </Box>
                    </Box>
                </AnimatedText>

                <Button
                    variant="outlined"
                    startIcon={<RefreshIcon />}
                    onClick={fetchRegistrations}
                    size="small"
                    sx={{ textTransform: 'none', borderRadius: 2 }}
                >
                    Refresh
                </Button>
            </Box>

            {/* KPI Cards (Bootstrap breakpoints: 1 col xs, 2 cols sm/md, 4 cols lg/xl) */}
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
                    mb: 3,
                    width: '100%',
                    maxWidth: '100%',
                    minWidth: 0,
                    boxSizing: 'border-box'
                }}
            >
                {[
                    {
                        title: 'Total Collected (Cash)',
                        count: `₹${teamKpiMetrics.totalCollected.toLocaleString('en-IN')}`,
                        subtitle: `From ${teamKpiMetrics.paidCount} universities`,
                        badge: 'Collected',
                        icon: <PaymentsIcon sx={{ fontSize: 24, color: '#ffffff' }} />,
                        bgIcon: <PaymentsIcon sx={{ fontSize: 84, color: '#059669' }} />,
                        gradient: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
                        shadow: 'rgba(5, 150, 105, 0.22)',
                        bgGradient: 'linear-gradient(145deg, #ffffff 0%, #f6fdf9 100%)',
                        borderColor: '#e2e8f0',
                        hoverBorder: '#a7f3d0',
                        badgeBg: '#ecfdf5',
                        badgeColor: '#047857'
                    },
                    {
                        title: 'Deposits Paid',
                        count: activeKpi.paidCount,
                        subtitle: 'Active holding deposit',
                        badge: 'Paid',
                        icon: <CheckCircleIcon sx={{ fontSize: 24, color: '#ffffff' }} />,
                        bgIcon: <CheckCircleIcon sx={{ fontSize: 84, color: '#0b5299' }} />,
                        gradient: 'linear-gradient(135deg, #0b5299 0%, #1e40af 100%)',
                        shadow: 'rgba(11, 82, 153, 0.22)',
                        bgGradient: 'linear-gradient(145deg, #ffffff 0%, #f0f7ff 100%)',
                        borderColor: '#e2e8f0',
                        hoverBorder: '#93c5fd',
                        badgeBg: '#eff6ff',
                        badgeColor: '#1d4ed8'
                    },
                    {
                        title: 'Pending Collection',
                        count: activeKpi.pendingCount,
                        subtitle: 'Hostel room allotted, cash unpaid',
                        badge: 'Pending',
                        icon: <HotelIcon sx={{ fontSize: 24, color: '#ffffff' }} />,
                        bgIcon: <HotelIcon sx={{ fontSize: 84, color: '#d97706' }} />,
                        gradient: 'linear-gradient(135deg, #d97706 0%, #f59e0b 100%)',
                        shadow: 'rgba(217, 119, 6, 0.22)',
                        bgGradient: 'linear-gradient(145deg, #ffffff 0%, #fffbeb 100%)',
                        borderColor: '#e2e8f0',
                        hoverBorder: '#fde68a',
                        badgeBg: '#fffbeb',
                        badgeColor: '#b45309'
                    },
                    {
                        title: 'Refunded on Checkout',
                        count: activeKpi.refundedCount,
                        subtitle: 'Successfully returned',
                        badge: 'Refunded',
                        icon: <ReceiptIcon sx={{ fontSize: 24, color: '#ffffff' }} />,
                        bgIcon: <ReceiptIcon sx={{ fontSize: 84, color: '#6366f1' }} />,
                        gradient: 'linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)',
                        shadow: 'rgba(79, 70, 229, 0.22)',
                        bgGradient: 'linear-gradient(145deg, #ffffff 0%, #f5f3ff 100%)',
                        borderColor: '#e2e8f0',
                        hoverBorder: '#ddd6fe',
                        badgeBg: '#f5f3ff',
                        badgeColor: '#4f46e5'
                    }
                ].map((stat, index) => (
                    <AnimatedCard key={index} style={{ height: '100%', width: '100%', minWidth: 0 }}>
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
                            {/* Subtle decorative watermark icon */}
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
                                {/* Top header row with Badge aligned cleanly */}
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
                                                fontSize: { xs: '1.5rem', sm: '1.6rem', lg: '1.45rem', xl: '1.85rem' },
                                                lineHeight: 1.1,
                                                wordBreak: 'break-word'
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

            {/* Filter Bar */}
            <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2 }, mb: 3, borderRadius: 2.5, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1.5, width: '100%', maxWidth: '100%', minWidth: 0, boxSizing: 'border-box' }}>
                <TextField
                    placeholder="Search by university, payer, admin, or receipt no..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    size="small"
                    sx={{ flex: { sm: '1 1 260px' }, width: { xs: '100%', sm: 'auto' }, minWidth: 0 }}
                    slotProps={{
                        input: {
                            startAdornment: (
                                <InputAdornment position="start">
                                    <SearchIcon sx={{ color: '#94a3b8' }} />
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

                <FormControl size="small" sx={{ minWidth: { xs: '100%', sm: 220 } }}>
                    <InputLabel id="filter-status-label" sx={{ fontSize: '0.88rem', color: '#64748b' }}>
                        Filter by Status
                    </InputLabel>
                    <Select
                        labelId="filter-status-label"
                        id="filter-status-select"
                        value={filterStatus}
                        label="Filter by Status"
                        onChange={(e) => setFilterStatus(e.target.value)}
                        startAdornment={
                            <InputAdornment position="start">
                                <FilterListIcon sx={{ color: '#64748b', fontSize: 20 }} />
                            </InputAdornment>
                        }
                        renderValue={(selected) => {
                            if (selected === 'all') return 'All Statuses';
                            if (selected === 'paid') return `Paid (${teamKpiMetrics.paidCount})`;
                            if (selected === 'pending') return `Pending (${teamKpiMetrics.pendingCount})`;
                            if (selected === 'refunded') return `Refunded (${teamKpiMetrics.refundedCount})`;
                            return selected;
                        }}
                        sx={{
                            borderRadius: 2,
                            bgcolor: '#ffffff',
                            fontWeight: 600,
                            fontSize: '0.88rem',
                            color: '#0f172a',
                            '& .MuiOutlinedInput-notchedOutline': {
                                borderColor: '#cbd5e1'
                            },
                            '&:hover .MuiOutlinedInput-notchedOutline': {
                                borderColor: '#94a3b8'
                            },
                            '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
                                borderColor: '#0b5299'
                            }
                        }}
                    >
                        <MenuItem value="all" sx={{ fontWeight: 600, fontSize: '0.88rem' }}>
                            All Statuses
                        </MenuItem>
                        <MenuItem value="paid" sx={{ fontWeight: 600, fontSize: '0.88rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span>Paid</span>
                            <Chip
                                label={teamKpiMetrics.paidCount}
                                size="small"
                                sx={{
                                    height: 20,
                                    fontSize: '0.72rem',
                                    fontWeight: 700,
                                    bgcolor: '#eff6ff',
                                    color: '#1d4ed8',
                                    ml: 1.5
                                }}
                            />
                        </MenuItem>
                        <MenuItem value="pending" sx={{ fontWeight: 600, fontSize: '0.88rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span>Pending</span>
                            <Chip
                                label={teamKpiMetrics.pendingCount}
                                size="small"
                                sx={{
                                    height: 20,
                                    fontSize: '0.72rem',
                                    fontWeight: 700,
                                    bgcolor: '#fffbeb',
                                    color: '#b45309',
                                    ml: 1.5
                                }}
                            />
                        </MenuItem>
                        <MenuItem value="refunded" sx={{ fontWeight: 600, fontSize: '0.88rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span>Refunded</span>
                            <Chip
                                label={teamKpiMetrics.refundedCount}
                                size="small"
                                sx={{
                                    height: 20,
                                    fontSize: '0.72rem',
                                    fontWeight: 700,
                                    bgcolor: '#f5f3ff',
                                    color: '#4f46e5',
                                    ml: 1.5
                                }}
                            />
                        </MenuItem>
                    </Select>
                </FormControl>
            </Paper>

            {/* Table & Pagination Container */}
            <Paper variant="outlined" sx={{ borderRadius: 2.5, width: '100%', maxWidth: '100%', minWidth: 0, overflow: 'hidden', boxSizing: 'border-box' }}>
                <TableContainer sx={{ overflowX: 'auto', width: '100%' }}>
                    <Table size="medium">
                        <TableHead sx={{ bgcolor: '#f8fafc' }}>
                            <TableRow>
                                <TableCell sx={{ fontWeight: 700, color: '#334155', width: 60 }}>S.No</TableCell>
                                <TableCell sx={{ fontWeight: 700, color: '#334155' }}>University</TableCell>
                                <TableCell sx={{ fontWeight: 700, color: '#334155' }}>Allotted Room(s)</TableCell>
                                <TableCell sx={{ fontWeight: 700, color: '#334155' }}>Paid by</TableCell>
                                <TableCell sx={{ fontWeight: 700, color: '#334155' }}>Paid to (Admin)</TableCell>
                                <TableCell sx={{ fontWeight: 700, color: '#334155' }}>Amount</TableCell>
                                <TableCell sx={{ fontWeight: 700, color: '#334155' }}>Receipt No</TableCell>
                                <TableCell sx={{ fontWeight: 700, color: '#334155' }}>Status</TableCell>
                                <TableCell sx={{ fontWeight: 700, color: '#334155', width: 190 }} align="center">Actions</TableCell>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {loading ? (
                                <TableRow>
                                    <TableCell colSpan={9} align="center" sx={{ py: 6 }}>
                                        <CircularProgress size={32} sx={{ color: '#0b5299', mb: 1 }} />
                                        <Typography sx={{ color: 'text.secondary' }}>Loading team caution deposits...</Typography>
                                    </TableCell>
                                </TableRow>
                            ) : filteredTeamList.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={9} align="center" sx={{ py: 6 }}>
                                        <Typography sx={{ color: 'text.secondary' }}>No team caution deposit records found matching your filters.</Typography>
                                    </TableCell>
                                </TableRow>
                            ) : (
                                paginatedTeamList.map((item, index) => {
                                    const isPaid = item.deposit.paid;
                                    const isRefunded = item.deposit.refundStatus === 'Refunded';
                                    const isAllVacated = !item.allottedMembers || item.allottedMembers.length === 0;

                                    return (
                                        <TableRow key={item.registrationId} sx={{ '&:hover': { bgcolor: '#f8fafc' } }}>
                                            <TableCell>{page * rowsPerPage + index + 1}</TableCell>
                                            <TableCell>
                                                <Typography sx={{ fontWeight: 700, color: '#0f172a', fontSize: '0.92rem' }}>
                                                    {item.universityName}
                                                </Typography>
                                                <Typography variant="caption" sx={{ color: '#64748b' }}>
                                                    Contact: {item.universityContact}
                                                </Typography>
                                            </TableCell>
                                            <TableCell>
                                                {item.rooms.length > 0 ? (
                                                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                                                        {item.rooms.map(r => (
                                                            <Chip
                                                                key={r}
                                                                icon={<HotelIcon sx={{ fontSize: '14px !important' }} />}
                                                                label={r}
                                                                size="small"
                                                                sx={{ height: 22, fontSize: '11px', width: 'fit-content', bgcolor: '#eff6ff', color: '#1d4ed8', fontWeight: 600 }}
                                                            />
                                                        ))}
                                                    </Box>
                                                ) : (
                                                    <Typography variant="caption" sx={{ color: item.deposit?.paid ? '#059669' : '#94a3b8', fontStyle: 'italic', fontWeight: item.deposit?.paid ? 600 : 400 }}>
                                                        {item.deposit?.paid ? 'Vacated' : 'No rooms allotted yet'}
                                                    </Typography>
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                {isPaid ? (
                                                    <Box>
                                                        <Typography sx={{ fontWeight: 600, color: '#1e293b', fontSize: '0.88rem' }}>
                                                            {item.deposit.paidBy?.name || 'Representative'}
                                                        </Typography>
                                                        <Typography variant="caption" sx={{ color: '#64748b' }}>
                                                            {item.deposit.paidBy?.role} • Room {item.deposit.paidBy?.roomNumber || 'N/A'}
                                                        </Typography>
                                                    </Box>
                                                ) : (
                                                    <Typography variant="caption" sx={{ color: '#94a3b8' }}>-</Typography>
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                {isPaid ? (
                                                    <Box>
                                                        <Typography sx={{ fontWeight: 600, color: '#0b5299', fontSize: '0.88rem' }}>
                                                            {item.deposit.collectedBy || 'Hostel Admin'}
                                                        </Typography>
                                                        <Typography variant="caption" sx={{ color: '#64748b' }}>
                                                            Admin{item.deposit.paidAt ? ` • ${new Date(item.deposit.paidAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}` : ''}
                                                        </Typography>
                                                    </Box>
                                                ) : (
                                                    <Typography variant="caption" sx={{ color: '#94a3b8' }}>-</Typography>
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                <Typography sx={{ fontWeight: 700, color: isPaid ? '#047857' : '#64748b' }}>
                                                    ₹{item.deposit.amount || 2000}
                                                </Typography>
                                                <Typography variant="caption" sx={{ color: '#64748b' }}>
                                                    {item.deposit.paymentMode || 'Cash'}
                                                </Typography>
                                            </TableCell>
                                            <TableCell>
                                                <Typography sx={{ fontWeight: 600, fontSize: '0.85rem', color: '#0f172a' }}>
                                                    {item.deposit.receiptNo || 'CD-MANUAL'}
                                                </Typography>
                                            </TableCell>
                                            <TableCell>
                                                {isRefunded ? (
                                                    <Chip label="Refund Completed" size="small" sx={{ bgcolor: '#dcfce7', color: '#166534', fontWeight: 700, height: 24, border: '1px solid #86efac' }} />
                                                ) : isPaid ? (
                                                    <Chip
                                                        icon={<CheckCircleIcon sx={{ fontSize: '14px !important' }} />}
                                                        label="Paid"
                                                        size="small"
                                                        sx={{ bgcolor: '#ecfdf5', color: '#065f46', fontWeight: 700, height: 24, border: '1px solid #a7f3d0' }}
                                                    />
                                                ) : item.allottedMembers.length > 0 ? (
                                                    <Chip label="Deposit Pending" size="small" sx={{ bgcolor: '#fef3c7', color: '#92400e', fontWeight: 700, height: 24 }} />
                                                ) : (
                                                    <Chip label="No Room Allotted" size="small" sx={{ bgcolor: '#f1f5f9', color: '#94a3b8', height: 24 }} />
                                                )}
                                            </TableCell>
                                            <TableCell align="center">
                                                {isPaid ? (
                                                    <Box sx={{ display: 'flex', gap: 0.8, justifyContent: 'center', alignItems: 'center' }}>
                                                        <Tooltip title="View / Print Receipt">
                                                            <IconButton
                                                                size="small"
                                                                onClick={() => handleOpenReceipt(item, false)}
                                                                sx={{ color: '#059669', bgcolor: '#ecfdf5' }}
                                                            >
                                                                <PrintIcon fontSize="small" />
                                                            </IconButton>
                                                        </Tooltip>

                                                        {!isRefunded && (
                                                            <Tooltip 
                                                                title={
                                                                    !isAllVacated 
                                                                        ? `Cannot refund: ${item.allottedMembers.length} player(s) still occupying room(s). All players must vacate before caution deposit can be refunded.`
                                                                        : "Process Refund on Checkout"
                                                                }
                                                                arrow
                                                            >
                                                                <span>
                                                                    <Button
                                                                        size="small"
                                                                        variant={isAllVacated ? "contained" : "outlined"}
                                                                        disabled={!isAllVacated}
                                                                        onClick={() => handleInitiateRefund(item, false)}
                                                                        sx={{
                                                                            textTransform: 'none',
                                                                            fontSize: '11px',
                                                                            py: 0.2,
                                                                            px: 1,
                                                                            borderRadius: 1.5,
                                                                            borderColor: isAllVacated ? '#0b5299' : '#cbd5e1',
                                                                            bgcolor: isAllVacated ? '#0b5299' : undefined,
                                                                            color: isAllVacated ? '#ffffff' : '#94a3b8',
                                                                            '&.Mui-disabled': {
                                                                                color: '#94a3b8',
                                                                                borderColor: '#e2e8f0',
                                                                                bgcolor: '#f8fafc'
                                                                            },
                                                                            '&:hover': {
                                                                                bgcolor: isAllVacated ? '#09427d' : undefined
                                                                            }
                                                                        }}
                                                                    >
                                                                        Refund
                                                                    </Button>
                                                                </span>
                                                            </Tooltip>
                                                        )}

                                                    </Box>
                                                ) : item.allottedMembers.length > 0 ? (
                                                    <Button
                                                        size="small"
                                                        variant="contained"
                                                        startIcon={<PaymentsIcon sx={{ fontSize: 16 }} />}
                                                        onClick={() => handleOpenTeamPayModal(item)}
                                                        sx={{
                                                            textTransform: 'none',
                                                            fontSize: '12px',
                                                            fontWeight: 700,
                                                            borderRadius: 1.5,
                                                            bgcolor: '#059669',
                                                            '&:hover': { bgcolor: '#047857' }
                                                        }}
                                                    >
                                                        Collect Deposit
                                                    </Button>
                                                ) : (
                                                    <Typography variant="caption" sx={{ color: '#94a3b8' }}>Allot room first</Typography>
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    );
                                })
                            )}
                        </TableBody>
                    </Table>
                </TableContainer>

                <TablePagination
                    rowsPerPageOptions={[5, 10, 25, 50]}
                    component="div"
                    count={filteredTeamList.length}
                    rowsPerPage={rowsPerPage}
                    page={page}
                    onPageChange={handleChangePage}
                    onRowsPerPageChange={handleChangeRowsPerPage}
                    sx={{
                        borderTop: '1px solid #e2e8f0',
                        bgcolor: '#ffffff',
                        '& .MuiTablePagination-toolbar': {
                            px: { xs: 1, sm: 2 },
                            minHeight: { xs: 48, sm: 52 },
                            justifyContent: { xs: 'space-between', sm: 'flex-end' },
                            gap: { xs: 0.5, sm: 1 }
                        },
                        '& .MuiTablePagination-selectLabel': {
                            m: 0,
                            fontSize: { xs: '12px', sm: '14px' },
                            color: '#64748b'
                        },
                        '& .MuiTablePagination-input': {
                            m: { xs: '0 4px 0 2px', sm: '0 16px' }
                        },
                        '& .MuiTablePagination-displayedRows': {
                            m: { xs: '0 4px', sm: '0 16px' },
                            fontSize: { xs: '12px', sm: '14px' },
                            color: '#64748b'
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

            {/* Collect Payment Modal (Team Caution Deposit) */}
            <Dialog
                open={payModalOpen}
                onClose={() => setPayModalOpen(false)}
                maxWidth="sm"
                fullWidth
                slotProps={{ paper: { sx: { borderRadius: 3, p: 1 } } }}
            >
                <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                        <PaymentsIcon sx={{ color: '#059669', fontSize: 26 }} />
                        <Typography variant="h6" sx={{ fontWeight: 700 }}>
                            Collect Caution Deposit - {selectedPayItem?.universityName}
                        </Typography>
                    </Box>
                    <IconButton size="small" onClick={() => setPayModalOpen(false)}>
                        <ClearIcon fontSize="small" />
                    </IconButton>
                </DialogTitle>
                <DialogContent dividers sx={{ p: 3 }}>
                    <Alert severity="info" sx={{ mb: 2.5, borderRadius: 2 }}>
                        Collect physical cash at the hostel desk from the room or university representative.
                    </Alert>

                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <FormControl fullWidth size="small">
                            <InputLabel id="admin-paid-by-label">Paid by *</InputLabel>
                            <Select
                                labelId="admin-paid-by-label"
                                value={paidByPersonId}
                                label="Paid by *"
                                onChange={(e) => setPaidByPersonId(e.target.value)}
                            >
                                {selectedPayItem?.allottedMembers.map((member) => (
                                    <MenuItem key={member._id || member.id} value={member._id || member.id}>
                                        <Box sx={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center', gap: 1 }}>
                                            <Typography sx={{ fontWeight: 600, fontSize: '0.85rem' }}>
                                                {member.name} ({member.role})
                                            </Typography>
                                            <Chip
                                                label={member.roomAllocation ? `Room ${member.roomAllocation.roomNumber}` : 'Allocated'}
                                                size="small"
                                                sx={{ height: 18, fontSize: '10px', bgcolor: '#e0f2fe', color: '#0369a1', fontWeight: 600 }}
                                            />
                                        </Box>
                                    </MenuItem>
                                ))}
                            </Select>
                        </FormControl>

                        {/* Amount */}
                        <TextField
                            label="Deposit Amount (₹) *"
                            type="number"
                            value={depositAmount}
                            onChange={(e) => setDepositAmount(e.target.value)}
                            size="small"
                            placeholder="e.g. 2000"
                            slotProps={{
                                input: {
                                    startAdornment: <InputAdornment position="start">₹</InputAdornment>,
                                    sx: { fontWeight: 700, bgcolor: '#ffffff' }
                                }
                            }}
                            helperText="Enter collected deposit amount"
                        />

                        {/* Payment Mode */}
                        <FormControl fullWidth size="small">
                            <InputLabel id="admin-mode-label">Payment Mode</InputLabel>
                            <Select
                                labelId="admin-mode-label"
                                value={paymentMode}
                                label="Payment Mode"
                                onChange={(e) => setPaymentMode(e.target.value)}
                            >
                                <MenuItem value="Cash">Cash (Manual Collection at Counter)</MenuItem>
                            </Select>
                        </FormControl>
                    </Box>
                </DialogContent>
                <DialogActions sx={{ p: 2, display: 'flex', justifyContent: 'space-between' }}>
                    <Button onClick={() => setPayModalOpen(false)} variant="outlined" sx={{ textTransform: 'none' }}>
                        Cancel
                    </Button>
                    <Button
                        variant="contained"
                        onClick={handleConfirmPayment}
                        disabled={submitting || !paidByPersonId}
                        startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : <PaymentsIcon />}
                        sx={{ bgcolor: '#059669', '&:hover': { bgcolor: '#047857' }, textTransform: 'none', fontWeight: 700 }}
                    >
                        {submitting ? 'Recording...' : `Record Payment (₹${Number(depositAmount || 0).toLocaleString('en-IN')})`}
                    </Button>
                </DialogActions>
            </Dialog>

            {/* Reusable Official Receipt Modal */}
            <CautionDepositReceiptModal
                open={receiptModalOpen}
                onClose={() => setReceiptModalOpen(false)}
                receiptData={receiptData}
            />

            {/* Refund OTP Authorization Dialog */}
            <Dialog
                open={refundDialogOpen}
                onClose={() => {
                    if (!refunding) {
                        setRefundDialogOpen(false);
                        setItemToRefund(null);
                        setRefundOtp('');
                        setOtpInfo(null);
                    }
                }}
                maxWidth="sm"
                fullWidth
                PaperProps={{
                    sx: { borderRadius: 3, p: 0.5 }
                }}
            >
                <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.5, pb: 1, pt: 2.5 }}>
                    <Box sx={{
                        width: 42,
                        height: 42,
                        borderRadius: '50%',
                        bgcolor: '#ecfdf5',
                        color: '#059669',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                    }}>
                        <SecurityIcon fontSize="medium" />
                    </Box>
                    <Box>
                        <Typography variant="h6" sx={{ fontWeight: 800, color: '#0f172a', fontSize: '1.15rem' }}>
                            Verify Caution Deposit Refund
                        </Typography>
                        <Typography variant="caption" sx={{ color: '#64748b' }}>
                            OTP authorization sent to the payer is required to initiate refund
                        </Typography>
                    </Box>
                </DialogTitle>

                <DialogContent sx={{ pt: 1.5 }}>
                    {/* Payer Summary Card */}
                    <Box sx={{
                        p: 2,
                        mb: 2.5,
                        borderRadius: 2,
                        bgcolor: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 1.2
                    }}>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                            <Box>
                                <Typography variant="caption" sx={{ color: '#64748b', textTransform: 'uppercase', fontWeight: 700, letterSpacing: 0.5 }}>
                                    Authorized Payer
                                </Typography>
                                <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#0f172a', lineHeight: 1.2, mt: 0.3 }}>
                                    {itemToRefund?.deposit?.paidBy?.name || 'Team Representative'}
                                </Typography>
                                <Typography variant="caption" sx={{ color: '#475569' }}>
                                    {itemToRefund?.deposit?.paidBy?.role || 'Player'} • {itemToRefund?.universityName}
                                </Typography>
                            </Box>
                            <Box sx={{ textAlign: 'right' }}>
                                <Typography variant="caption" sx={{ color: '#64748b', textTransform: 'uppercase', fontWeight: 700, letterSpacing: 0.5 }}>
                                    Refund Amount
                                </Typography>
                                <Typography variant="h6" sx={{ fontWeight: 800, color: '#059669', lineHeight: 1.2, mt: 0.3 }}>
                                    ₹{Number(itemToRefund?.deposit?.amount || 2000).toLocaleString('en-IN')}
                                </Typography>
                                <Chip label="Cash Refund" size="small" sx={{ height: 20, fontSize: '10.5px', bgcolor: '#ecfdf5', color: '#065f46', fontWeight: 700, mt: 0.3 }} />
                            </Box>
                        </Box>

                        <Divider sx={{ my: 0.5 }} />

                        {/* OTP Status banner */}
                        {sendingOtp ? (
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, py: 0.5, color: '#0b5299' }}>
                                <CircularProgress size={18} color="inherit" />
                                <Typography variant="body2" sx={{ fontWeight: 600, fontSize: '0.88rem' }}>
                                    Sending 6-digit verification OTP to payer's registered mobile...
                                </Typography>
                            </Box>
                        ) : otpInfo ? (
                            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                    <CheckCircleIcon sx={{ fontSize: 18, color: '#059669' }} />
                                    <Typography variant="body2" sx={{ fontWeight: 600, color: '#0f172a', fontSize: '0.88rem' }}>
                                        OTP sent to <strong>{otpInfo.recipientName}</strong> at <strong>{otpInfo.maskedPhone}</strong>
                                    </Typography>
                                </Box>
                                <Typography variant="caption" sx={{ color: '#64748b', pl: 3.2 }}>
                                    Please ask the payer for the 6-digit code received on their phone to complete the checkout refund.
                                </Typography>
                                {otpInfo.devOtp && (
                                    <Box sx={{ mt: 0.5, pl: 3.2 }}>
                                        <Chip
                                            label={`Dev Quick Fill OTP: ${otpInfo.devOtp}`}
                                            size="small"
                                            color="warning"
                                            variant="outlined"
                                            onClick={() => setRefundOtp(otpInfo.devOtp)}
                                            sx={{ cursor: 'pointer', fontWeight: 700 }}
                                        />
                                    </Box>
                                )}
                            </Box>
                        ) : (
                            <Alert severity="warning" sx={{ py: 0.5 }}>
                                Could not send OTP automatically. Click Resend OTP below.
                            </Alert>
                        )}
                    </Box>

                    {/* 6-Digit OTP Field */}
                    <Box sx={{ mb: 2 }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#0f172a', mb: 1 }}>
                            Enter 6-Digit Verification OTP
                        </Typography>
                        <TextField
                            fullWidth
                            autoFocus
                            placeholder="• • • • • •"
                            value={refundOtp}
                            onChange={(e) => {
                                const val = e.target.value.replace(/\D/g, '').slice(0, 6);
                                setRefundOtp(val);
                            }}
                            disabled={refunding || sendingOtp}
                            slotProps={{
                                htmlInput: {
                                    maxLength: 6,
                                    inputMode: 'numeric',
                                    style: {
                                        textAlign: 'center',
                                        fontSize: '1.6rem',
                                        fontWeight: 800,
                                        letterSpacing: '14px',
                                        fontFamily: 'monospace',
                                        color: '#0b5299'
                                    }
                                }
                            }}
                            sx={{
                                '& .MuiOutlinedInput-root': {
                                    borderRadius: 2.5,
                                    bgcolor: '#f8fafc',
                                    '&.Mui-focused fieldset': {
                                        borderColor: '#0b5299',
                                        borderWidth: 2
                                    }
                                }
                            }}
                        />
                    </Box>

                    {/* Resend & Timer */}
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 1 }}>
                        <Typography variant="caption" sx={{ color: '#64748b' }}>
                            Didn't receive the OTP on phone?
                        </Typography>
                        <Button
                            size="small"
                            variant="text"
                            startIcon={<RefreshIcon sx={{ fontSize: 16 }} />}
                            disabled={otpCooldown > 0 || sendingOtp || refunding}
                            onClick={handleResendOtp}
                            sx={{ textTransform: 'none', fontWeight: 600, fontSize: '0.82rem' }}
                        >
                            {otpCooldown > 0 ? `Resend OTP in ${otpCooldown}s` : 'Resend OTP'}
                        </Button>
                    </Box>
                </DialogContent>

                <DialogActions sx={{ p: 2, px: 3, bgcolor: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between' }}>
                    <Button
                        onClick={() => {
                            setRefundDialogOpen(false);
                            setItemToRefund(null);
                            setRefundOtp('');
                            setOtpInfo(null);
                        }}
                        disabled={refunding}
                        variant="outlined"
                        sx={{ textTransform: 'none', borderRadius: 2 }}
                    >
                        Cancel
                    </Button>
                    <Button
                        variant="contained"
                        onClick={handleProcessRefund}
                        disabled={refunding || sendingOtp || !refundOtp || refundOtp.length !== 6}
                        startIcon={refunding ? <CircularProgress size={16} color="inherit" /> : <CheckCircleIcon />}
                        sx={{
                            textTransform: 'none',
                            fontWeight: 700,
                            borderRadius: 2,
                            px: 2.5,
                            bgcolor: '#059669',
                            '&:hover': { bgcolor: '#047857' },
                            '&.Mui-disabled': { bgcolor: '#e2e8f0', color: '#94a3b8' }
                        }}
                    >
                        {refunding ? 'Verifying & Refunding...' : 'Verify OTP & Complete Refund'}
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
};

export default CautionDeposite;

