import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import {
    Box, TextField, MenuItem, FormControl, FormLabel, FormHelperText, RadioGroup,
    FormControlLabel, Radio, Button, Typography, Dialog,
    DialogContent, DialogActions, IconButton, Autocomplete, CircularProgress,
    Chip, Checkbox, Table, TableBody, TableCell, TableContainer, TableHead,
    TableRow, Paper, Backdrop
} from '@mui/material';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import RestaurantIcon from '@mui/icons-material/Restaurant';
import CloseIcon from '@mui/icons-material/Close';
import PaymentsIcon from '@mui/icons-material/Payments';
import StorefrontIcon from '@mui/icons-material/Storefront';
import CreditCardIcon from '@mui/icons-material/CreditCard';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import Authentication from '../Admin/Authentication';
import { registrationAPI, universityMasterAPI } from '../../utils/api';
import { IS_PAYMENT_TESTING, getEffectivePayableAmount, processOnlineMealPayment } from '../../utils/paymentService';
import { formatDateDDMMYYYY } from '../../utils/dateUtils';
import { AnimatedCard, AnimatedText } from '../animations';

// Helper to get today's date string YYYY-MM-DD
const getTodayDateString = () => {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

// Helper to get max DOB date string (Minimum 15 years old)
const getMaxDobDateString = () => {
    const d = new Date();
    d.setFullYear(d.getFullYear() - 15);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const toInputDate = (val) => {
    if (!val) return '';
    const s = String(val).trim();
    const m = s.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
    return m ? `${m[3]}-${m[2]}-${m[1]}` : s;
};

const buildDateRange = (arrivalDate, departureDate) => {
    if (!arrivalDate || !departureDate) return [];
    const parseYmd = (str) => {
        const parts = String(str).split('-');
        if (parts.length !== 3) return null;
        const y = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10) - 1;
        const d = parseInt(parts[2], 10);
        if (isNaN(y) || isNaN(m) || isNaN(d)) return null;
        return new Date(y, m, d);
    };
    const start = parseYmd(arrivalDate);
    const end = parseYmd(departureDate);
    if (!start || !end || start > end) return [];

    const dates = [];
    const curr = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    let guard = 0;
    while (curr <= end && guard < 31) {
        const y = curr.getFullYear();
        const m = String(curr.getMonth() + 1).padStart(2, '0');
        const d = String(curr.getDate()).padStart(2, '0');
        dates.push(`${y}-${m}-${d}`);
        curr.setDate(curr.getDate() + 1);
        guard++;
    }
    return dates;
};

const getResolvedMealPlan = (player, arrivalDate, departureDate) => {
    const dates = buildDateRange(arrivalDate, departureDate);
    if (dates.length === 0) return [];
    const existingByDate = new Map(
        (Array.isArray(player?.mealPlan) ? player.mealPlan : []).map(item => [item.date, item])
    );
    return dates.map(date => {
        const prev = existingByDate.get(date);
        const breakfast = prev ? prev.breakfast !== false : true;
        const lunch = prev ? prev.lunch !== false : true;
        const dinner = prev ? prev.dinner !== false : true;
        const amount = prev && typeof prev.amount === 'number'
            ? prev.amount
            : (breakfast ? 50 : 0) + (lunch ? 100 : 0) + (dinner ? 100 : 0);
        return {
            date,
            breakfast,
            lunch,
            dinner,
            amount
        };
    });
};

const createInitialPlayer = () => ({
    playerName: '',
    fideId: '',
    aiuId: '',
    mobileNo: '',
    gender: 'Male',
    dob: '',
    foodWilling: '',
    mealPlan: [],
    mealTotalAmount: 0,
    isExisting: false
});

const buildMappedPlayer = (mp) => {
    const dobVal = toInputDate(mp.dob);
    const isMealPaid = String(mp.mealPaymentStatus || '').toLowerCase() === 'paid';
    return {
        ...createInitialPlayer(),
        playerName: mp.playerName || '',
        aiuId: mp.aiuId || '',
        mobileNo: mp.mobileNo || '',
        dob: dobVal,
        foodWilling: isMealPaid ? 'Yes' : '',
        mealPaymentMode: isMealPaid ? (mp.mealPaymentMode || 'Online') : '',
        mealPaymentStatus: isMealPaid ? 'Paid' : '',
        mealTotalAmount: isMealPaid ? (Number(mp.mealTotalAmount) || 0) : 0,
        isMapped: true,
        isExisting: false,
        lockedFields: {
            playerName: Boolean(mp.playerName && String(mp.playerName).trim()),
            fideId: false,
            aiuId: Boolean(mp.aiuId && String(mp.aiuId).trim()),
            mobileNo: Boolean(isMealPaid && mp.mobileNo && String(mp.mobileNo).trim()),
            dob: Boolean(dobVal),
            gender: false,
            foodWilling: isMealPaid
        }
    };
};

const isLockedField = (player, field) => {
    if (!player) return false;
    if (player.lockedFields && Object.prototype.hasOwnProperty.call(player.lockedFields, field)) {
        return Boolean(player.lockedFields[field]);
    }
    return Boolean(player.isExisting);
};

const hasPlayerManualInput = (p) => {
    if (!p) return false;
    if (p.isExisting) return true;
    if (p.mobileNo?.trim() || p.fideId?.trim()) return true;
    if (p.foodWilling === 'Yes' || p.foodWilling === 'No') return true;
    if (p.gender && p.gender !== 'Male') return true;
    if (!p.isMapped) {
        return Boolean(p.playerName?.trim() || p.aiuId?.trim() || p.dob?.trim());
    }
    return Boolean(
        (!p.lockedFields?.playerName && p.playerName?.trim()) ||
        (!p.lockedFields?.aiuId && p.aiuId?.trim()) ||
        (!p.lockedFields?.dob && p.dob?.trim())
    );
};

const createInitialCommonPlayerDetails = () => ({
    transportMode: '',
    transportNumber: '',
    arrivalDate: '',
    arrivalTime: '',
    departureDate: '',
    departureTime: '',
    accommodation: ''
});

const createInitialPlayersList = () => Array.from({ length: 4 }, () => createInitialPlayer());

const createInitialCoach = () => ({
    role: 'Coach',
    name: '',
    mobileNo: '',
    mailId: '',
    gender: 'Male',
    foodType: '',
    accommodation: '',
    isExisting: false
});

const Registration = () => {
    const navigate = useNavigate();
    const [submitting, setSubmitting] = useState(false);
    const [onlinePaying, setOnlinePaying] = useState(false);
    const [verifyingPayment, setVerifyingPayment] = useState(false);

    useEffect(() => {
        if (!verifyingPayment) return undefined;
        const handleBeforeUnload = (e) => {
            e.preventDefault();
            e.returnValue = '';
        };
        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [verifyingPayment]);
    const [copiedField, setCopiedField] = useState('');
    const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
    const [paymentModal, setPaymentModal] = useState({
        open: false,
        step: 'select',
        totalAmount: 0,
        optedPlayersCount: 0
    });

    // Date constraints for HTML5 pickers & validation
    const todayStr = useMemo(() => getTodayDateString(), []);
    const maxDobStr = useMemo(() => getMaxDobDateString(), []);

    // Existing university reuse state
    const [selectedUniversity, setSelectedUniversity] = useState(null);
    const isExistingUniversity = Boolean(selectedUniversity?.isExistingUniversity);
    const isUniversityDetailsFetched = Boolean(selectedUniversity);

    // Autocomplete search state
    const [searchResults, setSearchResults] = useState([]);
    const [isSearching, setIsSearching] = useState(false);
    const searchDebounceTimer = useRef(null);
    const searchAbortController = useRef(null);
    const mealCalcSeqRef = useRef({});

    const [successModal, setSuccessModal] = useState({
        open: false,
        universityName: '',
        totalPlayers: 0,
        totalCoaches: 0,
        newPlayersAdded: 0,
        newCoachesAdded: 0,
        accountsCreated: 0,
        isExistingUniversity: false,
        createdCredentials: [],
        sampleCredentials: {
            name: '',
            mobile: '',
            password: ''
        }
    });

    const [teamDetails, setTeamDetails] = useState({
        universityName: '',
        universityContact: '',
        universityEmail: '',
        address: ''
    });

    const [universityInputValue, setUniversityInputValue] = useState('');
    const isUniversitySelected = Boolean(selectedUniversity && teamDetails.universityName && teamDetails.universityName.trim());

    const [players, setPlayers] = useState(createInitialPlayersList());
    const [commonPlayerDetails, setCommonPlayerDetails] = useState(createInitialCommonPlayerDetails());
    const [coaches, setCoaches] = useState([createInitialCoach()]);

    const [errors, setErrors] = useState({
        team: {},
        common: {},
        players: [],
        coaches: []
    });

    /**
     * Debounced university name search and Case B reset handling
     */
    const handleUniversityNameInput = (value) => {
        let finalValue = value;
        let errorMsg = '';

        // Text field: do not allow numbers in university name
        if (/[0-9]/.test(finalValue)) {
            errorMsg = 'Numbers are not allowed in university name';
        }
        finalValue = finalValue.replace(/[0-9]/g, '');
        setUniversityInputValue(finalValue);

        // CASE B: If changing university name after selecting an existing university,
        // immediately clear loaded data and reset to fresh state
        if (selectedUniversity) {
            setSelectedUniversity(null);
            setTeamDetails({
                universityName: finalValue,
                universityContact: '',
                universityEmail: '',
                address: ''
            });
            setPlayers(createInitialPlayersList());
            setCommonPlayerDetails(createInitialCommonPlayerDetails());
            setCoaches([createInitialCoach()]);
            setErrors({
                team: errorMsg ? { universityName: errorMsg } : {},
                common: {},
                players: [],
                coaches: []
            });
        } else {
            setTeamDetails(prev => ({ ...prev, universityName: finalValue }));
            setErrors(prev => ({
                ...prev,
                team: { ...prev.team, universityName: errorMsg }
            }));
        }

        // Cancel previous pending search request / debounce timer
        if (searchDebounceTimer.current) {
            clearTimeout(searchDebounceTimer.current);
        }
        if (searchAbortController.current) {
            searchAbortController.current.abort();
        }

        const trimmed = finalValue.trim();
        if (trimmed.length < 2) {
            setSearchResults([]);
            setIsSearching(false);
            return;
        }

        setIsSearching(true);
        searchDebounceTimer.current = setTimeout(async () => {
            const controller = new AbortController();
            searchAbortController.current = controller;

            try {
                const res = await universityMasterAPI.searchActive(trimmed, controller.signal);
                if (res.ok) {
                    const data = await res.json();
                    setSearchResults(Array.isArray(data) ? data : []);
                }
            } catch (err) {
                if (err.name !== 'AbortError') {
                    console.error('Failed to search universities:', err);
                }
            } finally {
                setIsSearching(false);
            }
        }, 300);
    };

    /**
     * University Selected from Autocomplete
     */
    const handleSelectUniversity = (uni) => {
        if (!uni) {
            setSelectedUniversity(null);
            setUniversityInputValue('');
            setTeamDetails({
                universityName: '',
                universityContact: '',
                universityEmail: '',
                address: ''
            });
            setPlayers(createInitialPlayersList());
            setCommonPlayerDetails(createInitialCommonPlayerDetails());
            setCoaches([createInitialCoach()]);
            setErrors(prev => ({
                ...prev,
                common: {},
                team: { ...prev.team, universityName: '' }
            }));
            return;
        }

        if (typeof uni === 'string') {
            return;
        }

        setSelectedUniversity(uni);
        const resolvedName = uni.universityName || uni.name || '';
        setUniversityInputValue(resolvedName);
        setErrors(prev => ({
            ...prev,
            team: { ...prev.team, universityName: '' }
        }));

        let email = '';
        let contact = '';

        // 1. Resolve email: look for any candidate field that contains '@'
        const candidateEmails = [uni.mail, uni.universityEmail, uni.email, uni.address, uni.phone];
        for (const raw of candidateEmails) {
            const f = String(raw || '').trim();
            if (f && f.includes('@')) {
                email = f;
                break;
            }
        }

        // 2. Resolve contact phone number: look for 10-digit mobile number
        const candidateContacts = [uni.phone, uni.universityContact, uni.contact, uni.mobile, uni.address, uni.email];
        for (const raw of candidateContacts) {
            const f = String(raw || '').trim();
            if (f && !f.includes('@')) {
                const match = f.match(/[6-9]\d{9}/);
                if (match) {
                    contact = match[0];
                    break;
                } else {
                    const digits = f.replace(/\D/g, '');
                    if (digits.length >= 10) {
                        const clean = digits.length === 12 && digits.startsWith('91') ? digits.slice(2)
                            : digits.length === 11 && digits.startsWith('0') ? digits.slice(1)
                            : digits.slice(-10);
                        if (/^[6-9]\d{9}$/.test(clean)) {
                            contact = clean;
                            break;
                        }
                    }
                }
            }
        }

        // 3. Fallback: if contact is still empty, check if any field has 10 digits
        if (!contact) {
            for (const raw of candidateContacts) {
                const f = String(raw || '').trim();
                if (f) {
                    const match = f.match(/[6-9]\d{9}/);
                    if (match) {
                        contact = match[0];
                        break;
                    }
                }
            }
        }

        setTeamDetails({
            universityName: uni.universityName || uni.name || '',
            universityContact: contact,
            universityEmail: email,
            address: email
        });

        if (uni.isExistingUniversity) {
            const loadedPlayers = (uni.players && uni.players.length > 0)
                ? uni.players.map(p => ({
                    _id: p._id,
                    playerName: p.playerName || '',
                    fideId: p.fideId || '',
                    aiuId: p.aiuId || '',
                    mobileNo: p.mobileNo || '',
                    gender: p.gender || '',
                    dob: p.dob || '',
                    foodWilling: p.mobileNo ? (p.foodWilling || '') : '',
                    mealPlan: Array.isArray(p.mealPlan) ? p.mealPlan : [],
                    mealTotalAmount: Number(p.mealTotalAmount) || 0,
                    mealPaymentMode: p.mealPaymentMode || '',
                    mealPaymentStatus: p.mealPaymentStatus || '',
                    transportMode: p.transportMode || '',
                    transportNumber: p.transportNumber || '',
                    arrivalDate: p.arrivalDate || '',
                    arrivalTime: p.arrivalTime || '',
                    departureDate: p.departureDate || '',
                    departureTime: p.departureTime || '',
                    accommodation: p.accommodation || '',
                    isExisting: true,
                    lockedFields: {
                        playerName: Boolean(p.playerName && String(p.playerName).trim()),
                        fideId: Boolean(p.fideId && String(p.fideId).trim()),
                        aiuId: Boolean(p.aiuId && String(p.aiuId).trim()),
                        mobileNo: Boolean(p.mobileNo && String(p.mobileNo).trim()),
                        dob: Boolean(p.dob && String(p.dob).trim()),
                        gender: Boolean(p.mobileNo && p.gender),
                        foodWilling: Boolean(p.mobileNo && (p.foodWilling === 'Yes' || p.foodWilling === 'No'))
                    }
                }))
                : [];

            // Append any remaining un-registered players from Player Mapping (up to 6 total)
            const mappedList = Array.isArray(uni.mappedPlayers) ? uni.mappedPlayers : [];
            const availableSlots = Math.max(0, 6 - loadedPlayers.length);
            const prefilledMapped = mappedList.slice(0, availableSlots).map(buildMappedPlayer);

            let combinedPlayers = [...loadedPlayers, ...prefilledMapped];
            if (combinedPlayers.length === 0) {
                combinedPlayers = createInitialPlayersList();
            }

            const loadedCoaches = (uni.coaches && uni.coaches.length > 0)
                ? uni.coaches.map(c => ({
                    _id: c._id,
                    role: c.role || 'Coach',
                    name: c.name || '',
                    mobileNo: c.mobileNo || '',
                    mailId: c.mailId || '',
                    gender: c.gender || '',
                    foodType: c.foodType || '',
                    accommodation: c.accommodation || '',
                    isExisting: true
                }))
                : [createInitialCoach()];

            const refPlayer = (uni.players || []).find(p => p.transportMode || p.arrivalDate) || {};
            setCommonPlayerDetails({
                transportMode: refPlayer.transportMode || '',
                transportNumber: refPlayer.transportNumber || '',
                arrivalDate: refPlayer.arrivalDate || '',
                arrivalTime: refPlayer.arrivalTime || '',
                departureDate: refPlayer.departureDate || '',
                departureTime: refPlayer.departureTime || '',
                accommodation: refPlayer.accommodation || ''
            });
            setPlayers(combinedPlayers);
            setCoaches(loadedCoaches);
            setErrors({ team: {}, common: {}, players: [], coaches: [] });
            toast.info(
                prefilledMapped.length > 0
                    ? `Loaded existing details + ${prefilledMapped.length} mapped player(s) for ${uni.universityName}. Please fill remaining details.`
                    : `Loaded existing details for ${uni.universityName}. Saved members are locked.`
            );
        } else {
            // Master directory university selected for fresh team registration
            const mappedList = Array.isArray(uni.mappedPlayers) ? uni.mappedPlayers : [];
            if (mappedList.length > 0) {
                const prefilledPlayers = mappedList.slice(0, 6).map(buildMappedPlayer);
                while (prefilledPlayers.length < 4) {
                    prefilledPlayers.push(createInitialPlayer());
                }
                setPlayers(prefilledPlayers);
                toast.success(
                    `Loaded ${Math.min(mappedList.length, 6)} mapped player(s) for ${uni.universityName}. Fill in Mobile No and any missing fields.`
                );
            } else {
                setPlayers(createInitialPlayersList());
                toast.success(`Verified university selected: ${uni.universityName}`);
            }
            setCommonPlayerDetails(createInitialCommonPlayerDetails());
            setCoaches([createInitialCoach()]);
            setErrors({ team: {}, common: {}, players: [], coaches: [] });
        }
    };

    const handleTeamChange = (e) => {
        const { name, value } = e.target;
        if (isUniversityDetailsFetched && (name === 'universityContact' || name === 'universityEmail' || name === 'address')) {
            return; // Locked after university details are fetched
        }

        let finalValue = value;
        let errorMsg = '';

        if (name === 'universityContact') {
            let digits = value.replace(/\D/g, '');
            if (digits.length === 12 && digits.startsWith('91')) {
                digits = digits.slice(2);
            } else if (digits.length === 11 && digits.startsWith('0')) {
                digits = digits.slice(1);
            }

            if (digits.length > 0 && !/^[6-9]/.test(digits)) {
                errorMsg = 'Mobile number must start with 6, 7, 8, or 9';
                setErrors(prev => ({
                    ...prev,
                    team: { ...prev.team, [name]: errorMsg }
                }));
                return;
            }
            finalValue = digits.slice(0, 10);
            if (finalValue.length === 10) {
                errorMsg = '';
            }
        } else if (name === 'universityEmail') {
            finalValue = value.trim();
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (finalValue && !emailRegex.test(finalValue)) {
                errorMsg = 'Please enter a valid email address';
            }
        }

        setTeamDetails(prev => ({
            ...prev,
            [name]: finalValue,
            ...(name === 'universityEmail' ? { address: finalValue } : {})
        }));
        setErrors(prev => ({
            ...prev,
            team: { ...prev.team, [name]: errorMsg }
        }));
    };

    const handleCommonPlayerChange = (e) => {
        const { name, value } = e.target;
        let finalValue = value;
        let errorMsg = '';

        if (name === 'arrivalDate') {
            if (value) {
                const parts = value.split('-');
                if (parts[0] && parts[0].length > 4) {
                    parts[0] = parts[0].slice(0, 4);
                    finalValue = parts.join('-');
                }
                if (finalValue < todayStr) {
                    errorMsg = 'Arrival date cannot be in the past';
                }
            }
        } else if (name === 'departureDate') {
            if (value) {
                const parts = value.split('-');
                if (parts[0] && parts[0].length > 4) {
                    parts[0] = parts[0].slice(0, 4);
                    finalValue = parts.join('-');
                }
                const arrival = commonPlayerDetails.arrivalDate;
                if (finalValue < todayStr) {
                    errorMsg = 'Departure date cannot be in the past';
                } else if (arrival && finalValue < arrival) {
                    errorMsg = 'Departure date cannot be before arrival date';
                }
            }
        }

        setCommonPlayerDetails(prev => {
            const next = { ...prev, [name]: finalValue };
            if (name === 'transportMode' && finalValue !== 'Train' && finalValue !== 'Flight') {
                next.transportNumber = '';
            }
            return next;
        });

        setErrors(prev => {
            const nextCommon = { ...(prev.common || {}), [name]: errorMsg };
            if (name === 'transportMode' && finalValue !== 'Train' && finalValue !== 'Flight') {
                nextCommon.transportNumber = '';
            }
            if (name === 'arrivalDate') {
                const currentDeparture = commonPlayerDetails.departureDate;
                if (currentDeparture && finalValue && currentDeparture < finalValue) {
                    nextCommon.departureDate = 'Departure date cannot be before arrival date';
                } else if (
                    currentDeparture &&
                    finalValue &&
                    currentDeparture >= finalValue &&
                    nextCommon.departureDate === 'Departure date cannot be before arrival date'
                ) {
                    nextCommon.departureDate = '';
                }
            }
            return { ...prev, common: nextCommon };
        });
    };

    const syncPlayerMealFromBackend = useCallback(async (index, rawMealPlan, arrivalDate, departureDate) => {
        if (!arrivalDate || !departureDate || departureDate < arrivalDate) return;
        const nextSeq = (mealCalcSeqRef.current[index] || 0) + 1;
        mealCalcSeqRef.current[index] = nextSeq;
        try {
            const res = await registrationAPI.calculateMealAmount({
                mealPlan: rawMealPlan,
                foodWilling: 'Yes',
                arrivalDate,
                departureDate
            });
            if (!res.ok) return;
            const data = await res.json();
            if (mealCalcSeqRef.current[index] !== nextSeq) return;
            setPlayers(prev => {
                const target = prev[index];
                if (!target || target.foodWilling !== 'Yes') return prev;
                const next = [...prev];
                next[index] = {
                    ...target,
                    mealPlan: Array.isArray(data.mealPlan) ? data.mealPlan : target.mealPlan,
                    mealTotalAmount: Number(data.totalAmount) || 0
                };
                return next;
            });
        } catch (err) {
            console.error('Meal amount calculation error:', err);
        }
    }, []);

    useEffect(() => {
        const arr = commonPlayerDetails.arrivalDate;
        const dep = commonPlayerDetails.departureDate;
        if (!arr || !dep || dep < arr) return;
        players.forEach((p, idx) => {
            if (!isLockedField(p, 'foodWilling') && p.foodWilling === 'Yes') {
                void syncPlayerMealFromBackend(idx, p.mealPlan, arr, dep);
            }
        });
        // Re-calculate from backend only when travel dates change
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [commonPlayerDetails.arrivalDate, commonPlayerDetails.departureDate, syncPlayerMealFromBackend]);

    const handlePlayerMobileFocus = (index) => {
        if (isLockedField(players[index], 'mobileNo') || isLockedField(players[index], 'foodWilling')) return;
        setPlayers(prev => {
            const target = prev[index];
            if (!target) return prev;
            if (!target.mobileNo?.trim() || !target.foodWillingTouched) {
                if (!target.foodWilling) return prev;
                const next = [...prev];
                next[index] = { ...target, foodWilling: '', foodWillingTouched: false };
                return next;
            }
            return prev;
        });
    };

    const handlePlayerChange = (index, e) => {
        const { name, value } = e.target;
        // Freeze locked existing or backend-fetched fields
        if (isLockedField(players[index], name)) return;
        let finalValue = value;
        let errorMsg = '';

        if (name === 'playerName') {
            if (/[0-9]/.test(value)) {
                errorMsg = 'Numbers are not allowed in player name';
            }
            finalValue = value.replace(/[0-9]/g, '');
        } else if (name === 'fideId') {
            finalValue = value.replace(/[^0-9]/g, '').slice(0, 15);
        } else if (name === 'aiuId') {
            finalValue = value.replace(/[^a-zA-Z0-9\-_/]/g, '').slice(0, 30);
        } else if (name === 'mobileNo') {
            let digits = value.replace(/\D/g, '');
            if (digits.length === 12 && digits.startsWith('91')) {
                digits = digits.slice(2);
            } else if (digits.length === 11 && digits.startsWith('0')) {
                digits = digits.slice(1);
            }

            if (digits.length > 0 && !/^[6-9]/.test(digits)) {
                errorMsg = 'Mobile number must start with 6, 7, 8, or 9';
                setErrors(prev => {
                    const newPlayers = [...(prev.players || [])];
                    newPlayers[index] = { ...(newPlayers[index] || {}), [name]: errorMsg };
                    return { ...prev, players: newPlayers };
                });
                return;
            }
            finalValue = digits.slice(0, 10);
            if (finalValue.length === 10) {
                errorMsg = '';
            }
        } else if (name === 'dob') {
            if (value) {
                const parts = value.split('-');
                if (parts[0] && parts[0].length > 4) {
                    parts[0] = parts[0].slice(0, 4);
                    finalValue = parts.join('-');
                }
                if (finalValue > todayStr) {
                    errorMsg = 'Date of birth cannot be in the future';
                } else if (finalValue > maxDobStr) {
                    errorMsg = 'Player must be at least 15 years old';
                } else {
                    errorMsg = '';
                }
            } else {
                errorMsg = '';
            }
        }

        const updatedPlayers = [...players];
        updatedPlayers[index][name] = finalValue;
        let nextMealPlanForSync = null;
        if (name === 'foodWilling') {
            updatedPlayers[index].foodWillingTouched = true;
            if (finalValue === 'Yes') {
                nextMealPlanForSync = getResolvedMealPlan(
                    updatedPlayers[index],
                    commonPlayerDetails.arrivalDate,
                    commonPlayerDetails.departureDate
                );
                updatedPlayers[index].mealPlan = nextMealPlanForSync;
            } else {
                updatedPlayers[index].mealPlan = [];
                updatedPlayers[index].mealTotalAmount = 0;
            }
        }
        setPlayers(updatedPlayers);

        if (name === 'foodWilling' && finalValue === 'Yes') {
            void syncPlayerMealFromBackend(
                index,
                nextMealPlanForSync,
                commonPlayerDetails.arrivalDate,
                commonPlayerDetails.departureDate
            );
        }

        setErrors(prev => {
            const newPlayers = [...(prev.players || [])];
            newPlayers[index] = { ...(newPlayers[index] || {}), [name]: errorMsg };
            return { ...prev, players: newPlayers };
        });
    };

    const handlePlayerMealToggle = (index, dateStr, mealKey) => {
        if (isLockedField(players[index], 'foodWilling')) return;
        const arrDate = players[index]?.isExisting && players[index]?.arrivalDate
            ? players[index].arrivalDate
            : commonPlayerDetails.arrivalDate;
        const depDate = players[index]?.isExisting && players[index]?.departureDate
            ? players[index].departureDate
            : commonPlayerDetails.departureDate;

        const currentPlan = getResolvedMealPlan(players[index], arrDate, depDate);
        const updatedPlan = currentPlan.map(row => (
            row.date === dateStr ? { ...row, [mealKey]: !row[mealKey] } : row
        ));

        setPlayers(prev => {
            const next = [...prev];
            const currentPlayer = next[index];
            if (!currentPlayer) return prev;
            next[index] = { ...currentPlayer, mealPlan: updatedPlan };
            return next;
        });

        void syncPlayerMealFromBackend(index, updatedPlan, arrDate, depDate);
    };

    const handleCoachChange = (index, e) => {
        // Freeze existing coach modifications
        if (coaches[index]?.isExisting) return;

        const { name, value } = e.target;
        let finalValue = value;
        let errorMsg = '';

        if (name === 'name') {
            if (/[0-9]/.test(value)) {
                errorMsg = 'Numbers are not allowed in coach name';
            }
            finalValue = value.replace(/[0-9]/g, '');
        } else if (name === 'mobileNo') {
            let digits = value.replace(/\D/g, '');
            if (digits.length === 12 && digits.startsWith('91')) {
                digits = digits.slice(2);
            } else if (digits.length === 11 && digits.startsWith('0')) {
                digits = digits.slice(1);
            }

            if (digits.length > 0 && !/^[6-9]/.test(digits)) {
                errorMsg = 'Mobile number must start with 6, 7, 8, or 9';
                setErrors(prev => {
                    const newCoaches = [...(prev.coaches || [])];
                    newCoaches[index] = { ...(newCoaches[index] || {}), [name]: errorMsg };
                    return { ...prev, coaches: newCoaches };
                });
                return;
            }
            finalValue = digits.slice(0, 10);
            if (finalValue.length === 10) {
                errorMsg = '';
            }
        }

        const updatedCoaches = [...coaches];
        updatedCoaches[index][name] = finalValue;
        setCoaches(updatedCoaches);

        setErrors(prev => {
            const newCoaches = [...(prev.coaches || [])];
            newCoaches[index] = { ...(newCoaches[index] || {}), [name]: errorMsg };
            return { ...prev, coaches: newCoaches };
        });
    };

    const handleTeamBlur = (field) => {
        if (field === 'universityContact' && !isUniversityDetailsFetched) {
            const val = teamDetails.universityContact;
            if (val && val.length !== 10) {
                setErrors(prev => ({
                    ...prev,
                    team: { ...prev.team, universityContact: 'Must be exactly 10 digits' }
                }));
            }
        } else if (field === 'universityEmail' && !isUniversityDetailsFetched) {
            const val = (teamDetails.universityEmail || teamDetails.address || '').trim();
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (val && !emailRegex.test(val)) {
                setErrors(prev => ({
                    ...prev,
                    team: { ...prev.team, universityEmail: 'Please enter a valid email address' }
                }));
            }
        }
    };

    const handlePlayerBlur = (index, field) => {
        if (field === 'mobileNo' && !isLockedField(players[index], 'mobileNo')) {
            const val = players[index]?.mobileNo;
            if (val && val.length !== 10) {
                setErrors(prev => {
                    const newPlayers = [...(prev.players || [])];
                    newPlayers[index] = { ...(newPlayers[index] || {}), mobileNo: 'Must be exactly 10 digits' };
                    return { ...prev, players: newPlayers };
                });
            }
        }
    };

    const handleCoachBlur = (index, field) => {
        if (field === 'mobileNo' && !coaches[index]?.isExisting) {
            const val = coaches[index]?.mobileNo;
            if (val && val.length !== 10) {
                setErrors(prev => {
                    const newCoaches = [...(prev.coaches || [])];
                    newCoaches[index] = { ...(newCoaches[index] || {}), mobileNo: 'Must be exactly 10 digits' };
                    return { ...prev, coaches: newCoaches };
                });
            }
        }
    };

    const addPlayer = () => {
        if (players.length >= 6) {
            toast.warning('Maximum 6 players allowed (4 Main + 2 Reserves).');
            return;
        }
        setPlayers([...players, createInitialPlayer()]);
    };

    const removePlayer = (index) => {
        // Prevent removing existing saved or AIU-mapped records
        if (players[index]?.isExisting || players[index]?.isMapped) return;
        // For new university, enforce minimum 4 players
        if (!isExistingUniversity && players.length <= 4) {
            toast.error('Minimum 4 players are required (4 Main players fixed).');
            return;
        }
        const updatedPlayers = [...players];
        updatedPlayers.splice(index, 1);
        setPlayers(updatedPlayers);
    };

    const addCoach = () => {
        if (coaches.length >= 2) {
            toast.error('Maximum 2 Coach/Manager members are allowed.');
            return;
        }
        setCoaches([...coaches, createInitialCoach()]);
    };

    const removeCoach = (index) => {
        // Prevent removing existing saved records
        if (coaches[index]?.isExisting) return;
        // For new university, enforce minimum 1 coach/manager
        if (!isExistingUniversity && coaches.length <= 1) {
            toast.error('At least 1 Coach/Manager is required for new university registration.');
            return;
        }
        const updatedCoaches = [...coaches];
        updatedCoaches.splice(index, 1);
        setCoaches(updatedCoaches);
    };

    const validateForm = () => {
        let isValid = true;
        let newErrors = { team: {}, common: {}, players: [], coaches: [] };

        // Team validations
        if (!teamDetails.universityName.trim()) {
            newErrors.team.universityName = 'University name is required';
            isValid = false;
        } else if (/[0-9]/.test(teamDetails.universityName)) {
            newErrors.team.universityName = 'Numbers are not allowed in university name';
            isValid = false;
        } else if (!selectedUniversity) {
            newErrors.team.universityName = 'Please select a valid university from the approved database list';
            isValid = false;
            toast.error('Only universities present in the database can register. Please select your university from the list.');
        }

        // Optional team contact/email format checks (only if non-empty)
        if (teamDetails.universityContact?.trim()) {
            if (!/^[6-9]/.test(teamDetails.universityContact)) {
                newErrors.team.universityContact = 'Must start with 6, 7, 8, or 9';
                isValid = false;
            } else if (!/^\d{10}$/.test(teamDetails.universityContact)) {
                newErrors.team.universityContact = 'Must be exactly 10 digits';
                isValid = false;
            }
        }

        const emailVal = (teamDetails.universityEmail || teamDetails.address || '').trim();
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (emailVal && !emailRegex.test(emailVal)) {
            newErrors.team.universityEmail = 'Please enter a valid email address';
            isValid = false;
        }

        if (players.length > 6) {
            toast.error('Maximum 6 players are allowed per university team.');
            return false;
        }

        if (coaches.length > 2) {
            toast.error('Maximum 2 Coach/Manager members are allowed per university team.');
            return false;
        }

        // Require at least one participant with Mobile Number, Food, Travel, and Accommodation details
        const hasActivePlayerDetails = players.some(
            p =>
                (!isLockedField(p, 'mobileNo') && Boolean(p.mobileNo?.trim())) ||
                (!isLockedField(p, 'foodWilling') && (p.foodWilling === 'Yes' || p.foodWilling === 'No'))
        );
        const hasActiveCoachDetails = coaches.some(
            c => !c.isExisting && Boolean(c.mobileNo?.trim() || c.foodType || c.accommodation)
        );
        const requiresTravelAndAccommodation = hasActivePlayerDetails || hasActiveCoachDetails;

        let missingTravelOrAccommodation = false;
        if (requiresTravelAndAccommodation) {
            if (!commonPlayerDetails.transportMode) {
                newErrors.common.transportMode = 'Mode of transport is required';
                missingTravelOrAccommodation = true;
                isValid = false;
            }
            if ((commonPlayerDetails.transportMode === 'Train' || commonPlayerDetails.transportMode === 'Flight') && !commonPlayerDetails.transportNumber?.trim()) {
                newErrors.common.transportNumber = `${commonPlayerDetails.transportMode} number is required`;
                missingTravelOrAccommodation = true;
                isValid = false;
            }
            if (!['Yes', 'No'].includes(commonPlayerDetails.accommodation)) {
                newErrors.common.accommodation = 'Please select Yes or No for Accommodation';
                missingTravelOrAccommodation = true;
                isValid = false;
            }
            if (!commonPlayerDetails.arrivalDate) {
                newErrors.common.arrivalDate = 'Arrival date is required';
                missingTravelOrAccommodation = true;
                isValid = false;
            }
            if (!commonPlayerDetails.arrivalTime) {
                newErrors.common.arrivalTime = 'Arrival time is required';
                missingTravelOrAccommodation = true;
                isValid = false;
            }
            if (!commonPlayerDetails.departureDate) {
                newErrors.common.departureDate = 'Departure date is required';
                missingTravelOrAccommodation = true;
                isValid = false;
            }
        }

        // Optional common travel & accommodation format checks (only if non-empty)
        if (commonPlayerDetails.arrivalDate) {
            if (commonPlayerDetails.arrivalDate.split('-')[0]?.length > 4 || Number(commonPlayerDetails.arrivalDate.split('-')[0]) > 9999) {
                newErrors.common.arrivalDate = 'Year cannot exceed 4 digits';
                isValid = false;
            } else if (commonPlayerDetails.arrivalDate < todayStr) {
                newErrors.common.arrivalDate = 'Arrival date cannot be in the past';
                isValid = false;
            }
        }
        if (commonPlayerDetails.departureDate) {
            if (commonPlayerDetails.departureDate.split('-')[0]?.length > 4 || Number(commonPlayerDetails.departureDate.split('-')[0]) > 9999) {
                newErrors.common.departureDate = 'Year cannot exceed 4 digits';
                isValid = false;
            } else if (commonPlayerDetails.departureDate < todayStr) {
                newErrors.common.departureDate = 'Departure date cannot be in the past';
                isValid = false;
            } else if (commonPlayerDetails.arrivalDate && commonPlayerDetails.departureDate < commonPlayerDetails.arrivalDate) {
                newErrors.common.departureDate = 'Departure date cannot be before arrival date';
                isValid = false;
            }
        }

        // Player format checks (only validate non-empty fields; allow any empty field)
        players.forEach((player, index) => {
            let playerErrors = {};

            if (player.playerName?.trim() && /[0-9]/.test(player.playerName)) {
                playerErrors.playerName = 'Numbers are not allowed in player name';
                isValid = false;
            }

            if (player.mobileNo?.trim()) {
                if (!/^[6-9]/.test(player.mobileNo)) {
                    playerErrors.mobileNo = 'Must start with 6, 7, 8, or 9';
                    isValid = false;
                } else if (!/^\d{10}$/.test(player.mobileNo)) {
                    playerErrors.mobileNo = 'Must be exactly 10 digits';
                    isValid = false;
                }
            }

            if (player.dob) {
                if (player.dob.split('-')[0]?.length > 4 || Number(player.dob.split('-')[0]) > 9999) {
                    playerErrors.dob = 'Year cannot exceed 4 digits';
                    isValid = false;
                } else if (player.dob > todayStr) {
                    playerErrors.dob = 'Date of birth cannot be in the future';
                    isValid = false;
                } else if (player.dob > maxDobStr) {
                    playerErrors.dob = 'Player must be at least 15 years old';
                    isValid = false;
                }
            }

            // If Mobile Number is entered, selecting Opt for Meals (Yes or No) is mandatory
            if (player.mobileNo?.trim() && !isLockedField(player, 'foodWilling')) {
                if (!player.foodWilling || !['Yes', 'No'].includes(player.foodWilling)) {
                    playerErrors.foodWilling = 'Please select Yes or No for Opt for Meals';
                    isValid = false;
                }
            }
            // If Opt for Meals (Yes or No) is selected, Mobile Number is mandatory
            if ((player.foodWilling === 'Yes' || player.foodWilling === 'No') && !isLockedField(player, 'mobileNo')) {
                if (!player.mobileNo?.trim()) {
                    playerErrors.mobileNo = 'Mobile number is required';
                    isValid = false;
                }
            }
            newErrors.players[index] = playerErrors;
        });

        // Coach format checks (only validate non-empty fields; allow any empty field)
        coaches.forEach((coach, index) => {
            let coachErrors = {};
            if (coach.isExisting) {
                newErrors.coaches[index] = {};
                return;
            }

            if (coach.name?.trim() && /[0-9]/.test(coach.name)) {
                coachErrors.name = 'Numbers are not allowed in name';
                isValid = false;
            }

            if (coach.mobileNo?.trim()) {
                if (!/^[6-9]/.test(coach.mobileNo)) {
                    coachErrors.mobileNo = 'Must start with 6, 7, 8, or 9';
                    isValid = false;
                } else if (!/^\d{10}$/.test(coach.mobileNo)) {
                    coachErrors.mobileNo = 'Must be exactly 10 digits';
                    isValid = false;
                }
                if (!['Veg', 'Non-Veg'].includes(coach.foodType)) {
                    coachErrors.foodType = 'Please select Food Type';
                    isValid = false;
                }
                if (!['Yes', 'No'].includes(coach.accommodation)) {
                    coachErrors.accommodation = 'Please select Yes or No for Accommodation';
                    isValid = false;
                }
            } else if (coach.foodType || coach.accommodation) {
                coachErrors.mobileNo = 'Mobile number is required';
                isValid = false;
            }

            if (coach.mailId?.trim() && !/^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,4}$/i.test(coach.mailId)) {
                coachErrors.mailId = 'Invalid email address';
                isValid = false;
            }
            newErrors.coaches[index] = coachErrors;
        });

        // Duplicate checks across form members
        const seenMobileIndices = new Map();
        // Pre-fill locked existing records so new entries cannot duplicate existing ones
        players.forEach((p, idx) => {
            if (isLockedField(p, 'mobileNo') && p.mobileNo) seenMobileIndices.set(p.mobileNo.trim(), { type: 'existing', index: idx });
        });
        coaches.forEach((c, idx) => {
            if (c.isExisting && c.mobileNo) seenMobileIndices.set(c.mobileNo.trim(), { type: 'existing', index: idx });
        });

        players.forEach((player, index) => {
            if (isLockedField(player, 'mobileNo')) return;
            const mob = player.mobileNo?.trim();
            if (mob && /^\d{10}$/.test(mob)) {
                if (seenMobileIndices.has(mob)) {
                    newErrors.players[index].mobileNo = 'Duplicate mobile number in form';
                    const prev = seenMobileIndices.get(mob);
                    if (prev.type === 'player') {
                        newErrors.players[prev.index].mobileNo = 'Duplicate mobile number in form';
                    } else if (prev.type === 'coach') {
                        newErrors.coaches[prev.index].mobileNo = 'Duplicate mobile number in form';
                    }
                    isValid = false;
                } else {
                    seenMobileIndices.set(mob, { type: 'player', index });
                }
            }
        });

        const seenEmailIndices = new Map();
        coaches.forEach((c, idx) => {
            if (c.isExisting && c.mailId) seenEmailIndices.set(c.mailId.trim().toLowerCase(), { type: 'existing', index: idx });
        });

        coaches.forEach((coach, index) => {
            if (coach.isExisting) return;
            const mob = coach.mobileNo?.trim();
            if (mob && /^\d{10}$/.test(mob)) {
                if (seenMobileIndices.has(mob)) {
                    newErrors.coaches[index].mobileNo = 'Duplicate mobile number in form';
                    const prev = seenMobileIndices.get(mob);
                    if (prev.type === 'player') {
                        newErrors.players[prev.index].mobileNo = 'Duplicate mobile number in form';
                    } else if (prev.type === 'coach') {
                        newErrors.coaches[prev.index].mobileNo = 'Duplicate mobile number in form';
                    }
                    isValid = false;
                } else {
                    seenMobileIndices.set(mob, { type: 'coach', index });
                }
            }

            const email = coach.mailId?.trim().toLowerCase();
            if (email && /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,4}$/i.test(email)) {
                if (seenEmailIndices.has(email)) {
                    newErrors.coaches[index].mailId = 'Duplicate email address in form';
                    const prev = seenEmailIndices.get(email);
                    if (prev.type === 'coach') {
                        newErrors.coaches[prev.index].mailId = 'Duplicate email address in form';
                    }
                    isValid = false;
                } else {
                    seenEmailIndices.set(email, { type: 'coach', index });
                }
            }
        });

        if (!requiresTravelAndAccommodation && isValid) {
            toast.error('Please enter Mobile Number, Food (Yes/No), Travel, and Accommodation details for at least one participant before submitting.');
            return false;
        }

        setErrors(newErrors);

        if (!isValid) {
            const hasFoodSelectionError = (newErrors.players || []).some(pe => Boolean(pe?.foodWilling));
            if (hasFoodSelectionError) {
                toast.error('Please select Opt for Meals (Yes or No) for players with a Mobile Number.');
            } else if (missingTravelOrAccommodation) {
                toast.error('Please fill all Travel & Accommodation details above before submitting.');
            } else {
                toast.error('Please correct the errors in the form.');
            }
        }

        return isValid;
    };

    const handleCopy = (text, fieldName) => {
        if (!text) return;
        navigator.clipboard.writeText(text);
        setCopiedField(fieldName);
        toast.success(`Copied ${fieldName}!`);
        setTimeout(() => setCopiedField(''), 2000);
    };

    const getPendingMealSummary = () => {
        const optedPlayers = players.filter(
            p => !isLockedField(p, 'foodWilling') && p.foodWilling === 'Yes' && Boolean(p.mobileNo?.trim())
        );
        const totalAmount = optedPlayers.reduce((sum, p) => {
            const rows = (Array.isArray(p.mealPlan) && p.mealPlan.length > 0)
                ? p.mealPlan
                : getResolvedMealPlan(
                    p,
                    p.isExisting ? (p.arrivalDate || commonPlayerDetails.arrivalDate) : commonPlayerDetails.arrivalDate,
                    p.isExisting ? (p.departureDate || commonPlayerDetails.departureDate) : commonPlayerDetails.departureDate
                );
            const playerAmt = Number(p.mealTotalAmount) ||
                rows.reduce((acc, r) => acc + (typeof r.amount === 'number' ? r.amount : 0), 0);
            return sum + playerAmt;
        }, 0);
        return {
            optedPlayersCount: optedPlayers.length,
            totalAmount
        };
    };

    const hasPendingMealOptIn = useMemo(
        () => players.some(p => !isLockedField(p, 'foodWilling') && p.foodWilling === 'Yes' && Boolean(p.mobileNo?.trim())),
        [players]
    );

    const openPaymentModeModal = () => {
        if (!validateForm()) return;
        if (!selectedUniversity) {
            toast.error('Only universities present in the database can register. Please select your university from the list.');
            return;
        }
        const summary = getPendingMealSummary();
        setPaymentModal({
            open: true,
            step: 'select',
            totalAmount: summary.totalAmount,
            optedPlayersCount: summary.optedPlayersCount
        });
    };

    const executeSubmit = async (mealPaymentMode = '', onlinePayment = null) => {
        if (!validateForm()) return;

        if (!selectedUniversity) {
            toast.error('Only universities present in the database can register. Please select your university from the list.');
            return;
        }

        const playersToSubmit = players.filter(hasPlayerManualInput);
        const coachesToSubmit = coaches.filter(c => (
            c.isExisting ||
            Boolean(c.name?.trim() || c.mobileNo?.trim() || c.mailId?.trim())
        ));

        const payload = {
            universityId: (selectedUniversity?.isExistingUniversity ? (selectedUniversity.registrationId || selectedUniversity._id) : undefined),
            masterUniversityId: (selectedUniversity?.isMaster ? selectedUniversity._id : undefined),
            teamDetails: {
                universityName: teamDetails.universityName,
                universityContact: teamDetails.universityContact,
                universityEmail: (teamDetails.universityEmail || teamDetails.address || '').trim(),
                address: (teamDetails.universityEmail || teamDetails.address || '').trim()
            },
            commonPlayerDetails,
            ...(onlinePayment ? { onlinePayment } : {}),
            players: playersToSubmit.map(p => ({
                _id: p.isExisting ? p._id : undefined,
                playerName: p.playerName,
                fideId: p.fideId || '',
                aiuId: p.aiuId || '',
                mobileNo: p.mobileNo,
                gender: p.gender,
                dob: p.dob,
                foodWilling: p.foodWilling || '',
                mealPlan: p.foodWilling === 'Yes'
                    ? getResolvedMealPlan(
                        p,
                        p.isExisting ? (p.arrivalDate || commonPlayerDetails.arrivalDate) : commonPlayerDetails.arrivalDate,
                        p.isExisting ? (p.departureDate || commonPlayerDetails.departureDate) : commonPlayerDetails.departureDate
                    )
                    : [],
                mealPaymentMode: p.foodWilling === 'Yes'
                    ? (!isLockedField(p, 'foodWilling') ? mealPaymentMode : (p.mealPaymentMode || ''))
                    : '',
                transportMode: p.isExisting ? (p.transportMode || commonPlayerDetails.transportMode) : commonPlayerDetails.transportMode,
                transportNumber: p.isExisting ? (p.transportNumber || commonPlayerDetails.transportNumber) : commonPlayerDetails.transportNumber,
                arrivalDate: p.isExisting ? (p.arrivalDate || commonPlayerDetails.arrivalDate) : commonPlayerDetails.arrivalDate,
                arrivalTime: p.isExisting ? (p.arrivalTime || commonPlayerDetails.arrivalTime) : commonPlayerDetails.arrivalTime,
                departureDate: p.isExisting ? (p.departureDate || commonPlayerDetails.departureDate) : commonPlayerDetails.departureDate,
                departureTime: p.isExisting ? (p.departureTime || commonPlayerDetails.departureTime) : commonPlayerDetails.departureTime,
                accommodation: p.isExisting
                    ? (!isLockedField(p, 'foodWilling') ? (commonPlayerDetails.accommodation || p.accommodation) : (p.accommodation || commonPlayerDetails.accommodation))
                    : commonPlayerDetails.accommodation
            })),
            coaches: coachesToSubmit.map(c => ({
                _id: c.isExisting ? c._id : undefined,
                role: c.role,
                name: c.name,
                mobileNo: c.mobileNo,
                mailId: c.mailId,
                gender: c.gender,
                foodType: c.foodType,
                accommodation: c.accommodation
            }))
        };

        setSubmitting(true);
        try {
            const res = await registrationAPI.submit(payload);
            const data = await res.json();

            if (res.ok) {
                setPaymentModal({ open: false, step: 'select', totalAmount: 0, optedPlayersCount: 0 });
                toast.success(isExistingUniversity ? 'Registration updated successfully!' : 'Registration successful!');
                const createdCredsList = Array.isArray(data.summary?.createdCredentials)
                    ? data.summary.createdCredentials
                    : (data.summary?.sampleCredentials?.mobile ? [data.summary.sampleCredentials] : []);
                const sampleCreds = createdCredsList[0] || {
                    name: '',
                    mobile: '',
                    password: ''
                };

                setSuccessModal({
                    open: true,
                    universityName: teamDetails.universityName,
                    totalPlayers: data.summary?.totalPlayers ?? playersToSubmit.length,
                    totalCoaches: data.summary?.totalCoaches ?? coachesToSubmit.length,
                    newPlayersAdded: data.summary?.newPlayersAdded ?? playersToSubmit.filter(p => !p.isExisting).length,
                    newCoachesAdded: data.summary?.newCoachesAdded ?? coachesToSubmit.filter(c => !c.isExisting).length,
                    accountsCreated: data.summary?.accountsCreated ?? createdCredsList.length,
                    isExistingUniversity: Boolean(data.summary?.isExistingUniversity),
                    createdCredentials: createdCredsList,
                    sampleCredentials: sampleCreds
                });
            } else {
                setPaymentModal(prev => ({ ...prev, open: false }));
                toast.error(data.message || data.error || 'Failed to submit registration');
            }
        } catch (error) {
            console.error('Submit error:', error);
            setPaymentModal(prev => ({ ...prev, open: false }));
            toast.error('Server error, please try again.');
        } finally {
            setSubmitting(false);
        }
    };

    const handleOnlinePayAndSubmit = async () => {
        if (!validateForm()) return;
        if (!selectedUniversity) {
            toast.error('Only universities present in the database can register. Please select your university from the list.');
            return;
        }

        if (Number(paymentModal.totalAmount) <= 0) {
            await executeSubmit('Online', null);
            return;
        }

        const payableOptedPlayers = players
            .filter(p => !isLockedField(p, 'foodWilling') && p.foodWilling === 'Yes' && Boolean(p.mobileNo?.trim()))
            .map(p => ({
                playerName: p.playerName,
                aiuId: p.aiuId || '',
                mobileNo: p.mobileNo,
                foodWilling: p.foodWilling,
                arrivalDate: p.isExisting ? (p.arrivalDate || commonPlayerDetails.arrivalDate) : commonPlayerDetails.arrivalDate,
                departureDate: p.isExisting ? (p.departureDate || commonPlayerDetails.departureDate) : commonPlayerDetails.departureDate,
                mealPlan: getResolvedMealPlan(
                    p,
                    p.isExisting ? (p.arrivalDate || commonPlayerDetails.arrivalDate) : commonPlayerDetails.arrivalDate,
                    p.isExisting ? (p.departureDate || commonPlayerDetails.departureDate) : commonPlayerDetails.departureDate
                )
            }));

        if (payableOptedPlayers.length === 0) {
            toast.error('No meal-opted players found to process payment.');
            return;
        }

        const firstPayer = payableOptedPlayers[0];
        setOnlinePaying(true);
        try {
            const paymentResult = await processOnlineMealPayment({
                universityName: teamDetails.universityName,
                players: payableOptedPlayers,
                commonPlayerDetails,
                payerName: firstPayer.playerName || teamDetails.universityName,
                payerContact: firstPayer.mobileNo || teamDetails.universityContact || '',
                payerEmail: (teamDetails.universityEmail || teamDetails.address || '').trim(),
                onVerifying: () => setVerifyingPayment(true)
            });
            await executeSubmit('Online', {
                orderId: paymentResult.orderId,
                paymentId: paymentResult.paymentId
            });
        } catch (err) {
            if (err?.message === 'PAYMENT_CANCELLED') {
                toast.info('Payment was cancelled. You can retry or switch to Offline mode.');
            } else {
                toast.error(err?.message || 'Online payment failed. Please try again.');
            }
        } finally {
            setVerifyingPayment(false);
            setOnlinePaying(false);
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (hasPendingMealOptIn) {
            openPaymentModeModal();
            return;
        }
        await executeSubmit('');
    };

    return (
        <Box className="registration-container">
            <Box className="registration-form-wrapper">
                <AnimatedText direction="down" delay={0.03}>
                    <Box component="h1" className="registration-title">Registration</Box>
                </AnimatedText>

                <AnimatedCard delay={0.08} style={{ width: '100%' }}>
                <Box component="form" onSubmit={handleSubmit} noValidate>
                    {/* University Details Section */}
                    <Box component="fieldset" className="section-fieldset">
                        <Box component="legend" className="section-legend">University Details of the Player</Box>

                        <Box
                            className={isUniversitySelected ? "form-grid" : ""}
                            sx={!isUniversitySelected ? {
                                maxWidth: { xs: '100%', sm: '560px' },
                                mx: 'auto',
                                py: { xs: 1, sm: 2 },
                                transition: 'all 0.3s ease'
                            } : {
                                transition: 'all 0.3s ease'
                            }}
                        >
                            {/* University Name: Autocomplete, Database Verified */}
                            <Box sx={{ mt: 1 }}>
                                <Autocomplete
                                    options={searchResults}
                                    getOptionLabel={(option) => (typeof option === 'string' ? option : option.universityName || option.name || '')}
                                    filterOptions={(x) => x}
                                    loading={isSearching}
                                    value={selectedUniversity}
                                    inputValue={universityInputValue}
                                    onInputChange={(event, newInputValue, reason) => {
                                        if (reason === 'input' || reason === 'clear') {
                                            handleUniversityNameInput(newInputValue);
                                        }
                                    }}
                                    onChange={(event, newValue) => {
                                        handleSelectUniversity(newValue);
                                    }}
                                    isOptionEqualToValue={(option, value) => {
                                        if (!option || !value) return false;
                                        if (typeof value === 'string') return (option.universityName || option.name) === value;
                                        return option._id === value._id || option.universityName === value.universityName;
                                    }}
                                    noOptionsText={
                                        universityInputValue.trim().length < 2
                                            ? "Type at least 2 characters to search approved universities"
                                            : isSearching
                                            ? "Searching approved universities..."
                                            : "No approved university found in database"
                                    }
                                    renderInput={(params) => (
                                        <TextField
                                            {...params}
                                            fullWidth
                                            label="Name of University*"
                                            name="universityName"
                                            error={!!errors.team?.universityName}
                                            helperText={errors.team?.universityName || (
                                                isExistingUniversity 
                                                    ? "Saved university loaded — new members will be appended" 
                                                    : (selectedUniversity?.isMaster ? "✓ Verified university selected from database" : "Type to search and select your university from the list")
                                            )}
                                            slotProps={{
                                                ...params.slotProps,
                                                input: {
                                                    ...(params.slotProps?.input || {}),
                                                    endAdornment: (
                                                        <>
                                                            {isSearching ? <CircularProgress color="inherit" size={18} sx={{ mr: 1 }} /> : null}
                                                            {params.slotProps?.input?.endAdornment}
                                                        </>
                                                    )
                                                }
                                            }}
                                        />
                                    )}
                                    renderOption={(props, option) => (
                                        <li {...props} key={option._id || option.registrationId || option.universityName}>
                                            <Box sx={{ py: 0.8, width: '100%' }}>
                                                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
                                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                                                        <Typography variant="body2" fontWeight={700} color="#0f172a">
                                                            {option.universityName}
                                                        </Typography>
                                                        {option.shortCode && (
                                                            <Chip
                                                                label={option.shortCode}
                                                                size="small"
                                                                sx={{ height: 18, fontSize: '10px', bgcolor: '#f1f5f9', color: '#475569', fontWeight: 700 }}
                                                            />
                                                        )}
                                                    </Box>
                                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6 }}>
                                                        {option.isMaster && (
                                                            <Chip
                                                                label="Verified"
                                                                size="small"
                                                                sx={{ height: 20, fontSize: '10px', bgcolor: '#ecfdf5', color: '#059669', fontWeight: 700, border: '1px solid #a7f3d0' }}
                                                            />
                                                        )}
                                                        {option.isExistingUniversity && (
                                                            <Chip
                                                                label={`Registered (${(option.players?.length || 0) + (option.coaches?.length || 0)})`}
                                                                size="small"
                                                                sx={{ height: 20, fontSize: '10px', bgcolor: '#e0f2fe', color: '#0369a1', fontWeight: 700, border: '1px solid #bae6fd' }}
                                                            />
                                                        )}
                                                    </Box>
                                                </Box>
                                                <Typography variant="caption" color="#64748b" sx={{ display: 'block', mt: 0.3 }}>
                                                    {[option.city, option.state].filter(Boolean).join(', ') || option.address || 'University Directory'}
                                                    {Array.isArray(option.aliases) && option.aliases.length > 0 && ` • aka: ${option.aliases.join(', ')}`}
                                                </Typography>
                                            </Box>
                                        </li>
                                    )}
                                />
                            </Box>

                            {/* Remaining two fields appear only once an approved university is selected */}
                            {isUniversitySelected && (
                                <>
                                    {/* University Contact Number */}
                                    <Box sx={{ mt: 1 }}>
                                        <TextField
                                            fullWidth
                                            label="University Contact No*"
                                            name="universityContact"
                                            type="tel"
                                            value={teamDetails.universityContact}
                                            onChange={handleTeamChange}
                                            onBlur={() => handleTeamBlur('universityContact')}
                                            error={!!errors.team?.universityContact}
                                            helperText={errors.team?.universityContact || (isUniversityDetailsFetched && teamDetails.universityContact ? 'Saved record (read-only)' : '')}
                                            disabled={Boolean(selectedUniversity?.isExistingUniversity || (isUniversityDetailsFetched && teamDetails.universityContact))}
                                            placeholder="e.g. 9876543210"
                                            slotProps={{
                                                input: {
                                                    readOnly: Boolean(selectedUniversity?.isExistingUniversity || (isUniversityDetailsFetched && teamDetails.universityContact))
                                                },
                                                htmlInput: {
                                                    maxLength: 10,
                                                    inputMode: 'numeric'
                                                }
                                            }}
                                            sx={(selectedUniversity?.isExistingUniversity || (isUniversityDetailsFetched && teamDetails.universityContact)) ? { bgcolor: '#f8fafc', borderRadius: 1 } : {}}
                                        />
                                    </Box>

                                    {/* University Email */}
                                    <Box sx={{ mt: 1 }}>
                                        <TextField
                                            fullWidth
                                            label="University Email*"
                                            name="universityEmail"
                                            type="email"
                                            value={teamDetails.universityEmail || teamDetails.address}
                                            onChange={handleTeamChange}
                                            onBlur={() => handleTeamBlur('universityEmail')}
                                            error={!!(errors.team?.universityEmail || errors.team?.address)}
                                            helperText={errors.team?.universityEmail || errors.team?.address || (isUniversityDetailsFetched && (teamDetails.universityEmail || teamDetails.address) ? 'Saved record (read-only)' : '')}
                                            disabled={Boolean(selectedUniversity?.isExistingUniversity || (isUniversityDetailsFetched && (teamDetails.universityEmail || teamDetails.address)))}
                                            placeholder="e.g. sports@university.ac.in"
                                            slotProps={{
                                                input: {
                                                    readOnly: Boolean(selectedUniversity?.isExistingUniversity || (isUniversityDetailsFetched && (teamDetails.universityEmail || teamDetails.address)))
                                                }
                                            }}
                                            sx={(selectedUniversity?.isExistingUniversity || (isUniversityDetailsFetched && (teamDetails.universityEmail || teamDetails.address))) ? { bgcolor: '#f8fafc', borderRadius: 1 } : {}}
                                        />
                                    </Box>
                                </>
                            )}
                        </Box>
                    </Box>

                    {/* If university is not selected, prompt user */}
                    {!isUniversitySelected && (
                        <Box sx={{
                            textAlign: 'center',
                            p: { xs: 3, sm: 4 },
                            my: 3,
                            borderRadius: '16px',
                            bgcolor: '#ffffff',
                            border: '1.5px dashed #cbd5e1',
                            boxShadow: '0 2px 8px rgba(0,0,0,0.02)'
                        }}>
                            <Typography variant="h6" sx={{ fontWeight: 700, color: '#0f172a', fontSize: '15px', mb: 0.5 }}>
                                Search & Select University to Register
                            </Typography>
                            <Typography variant="body2" sx={{ color: '#64748b', fontSize: '13px', maxWidth: 460, mx: 'auto', lineHeight: 1.5 }}>
                                Only universities present in the official database are eligible to participate. Type in the box above to find and select your university.
                            </Typography>
                        </Box>
                    )}

                    {isUniversitySelected && (
                        <>
                    {/* Common Travel & Accommodation Section (Applies to all players) */}
                    {(() => {
                        const isCommonTravelReadOnly = isExistingUniversity && players.every(p => isLockedField(p, 'mobileNo') && isLockedField(p, 'foodWilling'));
                        const readOnlySx = isCommonTravelReadOnly ? { bgcolor: '#f8fafc', borderRadius: 1 } : {};
                        return (
                            <Box component="fieldset" className="section-fieldset">
                                <Box component="legend" className="section-legend">Travel &amp; Accommodation Details</Box>
                                <Typography variant="body2" sx={{ color: '#64748b', fontSize: '13px', mb: 2 }}>
                                    Common travel and accommodation details applicable to all players of this university.
                                </Typography>

                                <Box className="form-grid">
                                    <Box sx={{ mt: 1 }}>
                                        <TextField
                                            select
                                            fullWidth
                                            label="Mode of Transport*"
                                            name="transportMode"
                                            value={commonPlayerDetails.transportMode}
                                            onChange={handleCommonPlayerChange}
                                            error={!!errors.common?.transportMode}
                                            helperText={errors.common?.transportMode}
                                            disabled={isCommonTravelReadOnly}
                                            sx={readOnlySx}
                                        >
                                            <MenuItem value="Own">Own Vehicle</MenuItem>
                                            <MenuItem value="Bus">Bus</MenuItem>
                                            <MenuItem value="Train">Train</MenuItem>
                                            <MenuItem value="Flight">Flight</MenuItem>
                                        </TextField>
                                    </Box>
                                    {(commonPlayerDetails.transportMode === 'Train' || commonPlayerDetails.transportMode === 'Flight') && (
                                        <Box sx={{ mt: 1 }}>
                                            <TextField
                                                fullWidth
                                                label={`${commonPlayerDetails.transportMode} No.*`}
                                                name="transportNumber"
                                                value={commonPlayerDetails.transportNumber || ''}
                                                onChange={handleCommonPlayerChange}
                                                error={!!errors.common?.transportNumber}
                                                helperText={errors.common?.transportNumber}
                                                disabled={isCommonTravelReadOnly}
                                                slotProps={{ input: { readOnly: isCommonTravelReadOnly } }}
                                                sx={readOnlySx}
                                            />
                                        </Box>
                                    )}
                                    <Box sx={{ mt: 1 }}>
                                        <FormControl component="fieldset" error={!!errors.common?.accommodation}>
                                            <FormLabel component="legend" sx={{ fontSize: '12px', mb: 0.5, color: '#0D233B', fontWeight: 500 }}>Accommodation Required?*</FormLabel>
                                            <RadioGroup
                                                row
                                                name="common-accommodation"
                                                value={commonPlayerDetails.accommodation}
                                                onChange={(e) => handleCommonPlayerChange({ target: { name: 'accommodation', value: e.target.value } })}
                                            >
                                                <FormControlLabel value="Yes" control={<Radio size="small" disabled={isCommonTravelReadOnly} />} label="Yes" />
                                                <FormControlLabel value="No" control={<Radio size="small" disabled={isCommonTravelReadOnly} />} label="No" />
                                            </RadioGroup>
                                            {errors.common?.accommodation && (
                                                <FormHelperText>{errors.common.accommodation}</FormHelperText>
                                            )}
                                        </FormControl>
                                    </Box>
                                </Box>

                                <Box className="form-grid" sx={{ mb: 0 }}>
                                    <Box sx={{ mt: 1 }}>
                                        <TextField
                                            fullWidth
                                            label="Date of Arrival*"
                                            name="arrivalDate"
                                            type="date"
                                            inputProps={{
                                                min: todayStr,
                                                max: "9999-12-31"
                                            }}
                                            slotProps={{
                                                inputLabel: { shrink: true },
                                                htmlInput: { min: todayStr, max: "9999-12-31" },
                                                input: { readOnly: isCommonTravelReadOnly }
                                            }}
                                            placeholder=" "
                                            value={commonPlayerDetails.arrivalDate}
                                            onChange={handleCommonPlayerChange}
                                            error={!!errors.common?.arrivalDate}
                                            helperText={errors.common?.arrivalDate}
                                            disabled={isCommonTravelReadOnly}
                                            sx={readOnlySx}
                                        />
                                    </Box>
                                    <Box sx={{ mt: 1 }}>
                                        <TextField
                                            fullWidth
                                            label="Time of Arrival*"
                                            name="arrivalTime"
                                            type="time"
                                            slotProps={{
                                                inputLabel: { shrink: true },
                                                input: { readOnly: isCommonTravelReadOnly }
                                            }}
                                            placeholder=" "
                                            value={commonPlayerDetails.arrivalTime}
                                            onChange={handleCommonPlayerChange}
                                            error={!!errors.common?.arrivalTime}
                                            helperText={errors.common?.arrivalTime}
                                            disabled={isCommonTravelReadOnly}
                                            sx={readOnlySx}
                                        />
                                    </Box>
                                    <Box sx={{ mt: 1 }}>
                                        <TextField
                                            fullWidth
                                            label="Date of Departure*"
                                            name="departureDate"
                                            type="date"
                                            inputProps={{
                                                min: commonPlayerDetails.arrivalDate || todayStr,
                                                max: "9999-12-31"
                                            }}
                                            slotProps={{
                                                inputLabel: { shrink: true },
                                                htmlInput: { min: commonPlayerDetails.arrivalDate || todayStr, max: "9999-12-31" },
                                                input: { readOnly: isCommonTravelReadOnly }
                                            }}
                                            placeholder=" "
                                            value={commonPlayerDetails.departureDate}
                                            onChange={handleCommonPlayerChange}
                                            error={!!errors.common?.departureDate}
                                            helperText={errors.common?.departureDate}
                                            disabled={isCommonTravelReadOnly}
                                            sx={readOnlySx}
                                        />
                                    </Box>
                                    <Box sx={{ mt: 1 }}>
                                        <TextField
                                            fullWidth
                                            label="Time of Departure"
                                            name="departureTime"
                                            type="time"
                                            slotProps={{
                                                inputLabel: { shrink: true },
                                                input: { readOnly: isCommonTravelReadOnly }
                                            }}
                                            placeholder=" "
                                            value={commonPlayerDetails.departureTime}
                                            onChange={handleCommonPlayerChange}
                                            error={!!errors.common?.departureTime}
                                            helperText={errors.common?.departureTime}
                                            disabled={isCommonTravelReadOnly}
                                            sx={readOnlySx}
                                        />
                                    </Box>
                                </Box>
                            </Box>
                        );
                    })()}

                    {/* Players Section */}
                    <Box component="fieldset" className="section-fieldset">
                        <Box component="legend" className="section-legend">Player Details</Box>
                        {players.map((player, index) => (
                            <Box
                                key={player._id || index}
                                className="player-card"
                                sx={player.isExisting ? { borderLeft: '4px solid #be9337' } : {}}
                            >
                                <Box className="player-header">
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                                        <Box component="h4">Player {index + 1} {index >= 4 ? '(Reserve)' : ''}</Box>
                                        {String(player.mealPaymentStatus || '').toLowerCase() === 'paid' && (
                                            <Chip
                                                label="Meal Paid (Online)"
                                                size="small"
                                                sx={{
                                                    height: 22,
                                                    fontSize: '11px',
                                                    fontWeight: 700,
                                                    bgcolor: '#ecfdf5',
                                                    color: '#047857',
                                                    border: '1px solid #a7f3d0'
                                                }}
                                            />
                                        )}
                                    </Box>
                                    {!player.isExisting && !player.isMapped && (!isExistingUniversity ? players.length > 4 : true) && (
                                        <Box component="button" type="button" className="remove-player-btn" onClick={() => removePlayer(index)}>
                                            Remove
                                        </Box>
                                    )}
                                </Box>

                                <Box className="form-grid" sx={{ mb: 0 }}>
                                    <Box sx={{ mt: 1 }}>
                                        <TextField
                                            fullWidth
                                            label="Player Name (as per SSC)*"
                                            name="playerName"
                                            value={player.playerName}
                                            onChange={(e) => handlePlayerChange(index, e)}
                                            error={!!errors.players[index]?.playerName}
                                            helperText={errors.players[index]?.playerName}
                                            disabled={isLockedField(player, 'playerName')}
                                            slotProps={{ input: { readOnly: isLockedField(player, 'playerName') } }}
                                            sx={isLockedField(player, 'playerName') ? { bgcolor: '#f8fafc', borderRadius: 1 } : {}}
                                        />
                                    </Box>
                                    <Box sx={{ mt: 1 }}>
                                        <TextField
                                            fullWidth
                                            label="FIDE ID (Optional)"
                                            name="fideId"
                                            value={player.fideId || ''}
                                            onChange={(e) => handlePlayerChange(index, e)}
                                            disabled={isLockedField(player, 'fideId')}
                                            placeholder="e.g. 25000014"
                                            slotProps={{
                                                input: { readOnly: isLockedField(player, 'fideId') },
                                                htmlInput: { maxLength: 15, inputMode: 'numeric' }
                                            }}
                                            sx={isLockedField(player, 'fideId') ? { bgcolor: '#f8fafc', borderRadius: 1 } : {}}
                                        />
                                    </Box>
                                    <Box sx={{ mt: 1 }}>
                                        <TextField
                                            fullWidth
                                            label="AIU - ID"
                                            name="aiuId"
                                            value={player.aiuId || ''}
                                            onChange={(e) => handlePlayerChange(index, e)}
                                            disabled={isLockedField(player, 'aiuId')}
                                            placeholder="e.g. AIU-2026-001"
                                            slotProps={{
                                                input: { readOnly: isLockedField(player, 'aiuId') },
                                                htmlInput: { maxLength: 30 }
                                            }}
                                            sx={isLockedField(player, 'aiuId') ? { bgcolor: '#f8fafc', borderRadius: 1 } : {}}
                                        />
                                    </Box>
                                    <Box sx={{ mt: 1 }}>
                                        <TextField
                                            fullWidth
                                            label="Mobile No*"
                                            name="mobileNo"
                                            type="tel"
                                            value={player.mobileNo}
                                            onChange={(e) => handlePlayerChange(index, e)}
                                            onFocus={() => handlePlayerMobileFocus(index)}
                                            onBlur={() => handlePlayerBlur(index, 'mobileNo')}
                                            error={!!errors.players[index]?.mobileNo}
                                            helperText={errors.players[index]?.mobileNo}
                                            disabled={isLockedField(player, 'mobileNo')}
                                            slotProps={{
                                                input: { readOnly: isLockedField(player, 'mobileNo') },
                                                htmlInput: { maxLength: 10, inputMode: 'numeric' }
                                            }}
                                            sx={isLockedField(player, 'mobileNo') ? { bgcolor: '#f8fafc', borderRadius: 1 } : {}}
                                        />
                                    </Box>
                                    <Box sx={{ mt: 1 }}>
                                        <TextField
                                            select
                                            fullWidth
                                            label="Gender*"
                                            name="gender"
                                            value={player.gender}
                                            onChange={(e) => handlePlayerChange(index, e)}
                                            error={!!errors.players[index]?.gender}
                                            helperText={errors.players[index]?.gender}
                                            disabled={isLockedField(player, 'gender')}
                                            sx={isLockedField(player, 'gender') ? { bgcolor: '#f8fafc', borderRadius: 1 } : {}}
                                        >
                                            <MenuItem value="Male">Male</MenuItem>
                                            <MenuItem value="Female">Female</MenuItem>
                                            <MenuItem value="Other">Other</MenuItem>
                                        </TextField>
                                    </Box>
                                    <Box sx={{ mt: 1 }}>
                                        <TextField
                                            fullWidth
                                            label="DOB (as per SSC)*"
                                            name="dob"
                                            type="date"
                                            inputProps={{
                                                max: maxDobStr,
                                                min: "1900-01-01"
                                            }}
                                            slotProps={{
                                                inputLabel: { shrink: true },
                                                htmlInput: { max: maxDobStr, min: "1900-01-01" },
                                                input: { readOnly: isLockedField(player, 'dob') }
                                            }}
                                            placeholder=" "
                                            value={player.dob}
                                            onChange={(e) => handlePlayerChange(index, e)}
                                            error={!!errors.players[index]?.dob}
                                            helperText={errors.players[index]?.dob}
                                            disabled={isLockedField(player, 'dob')}
                                            sx={isLockedField(player, 'dob') ? { bgcolor: '#f8fafc', borderRadius: 1 } : {}}
                                        />
                                    </Box>
                                    <Box sx={{ mt: 1 }}>
                                        <FormControl component="fieldset" error={!!errors.players[index]?.foodWilling}>
                                            <FormLabel component="legend" sx={{ fontSize: '12px', mb: 0.5, color: '#0D233B', fontWeight: 500 }}>Opt for Meals?*</FormLabel>
                                            <RadioGroup
                                                row
                                                name={`foodWilling-${index}`}
                                                value={player.foodWilling || ''}
                                                onChange={(e) => handlePlayerChange(index, { target: { name: 'foodWilling', value: e.target.value } })}
                                            >
                                                <FormControlLabel value="Yes" control={<Radio size="small" disabled={isLockedField(player, 'foodWilling')} />} label="Yes" />
                                                <FormControlLabel value="No" control={<Radio size="small" disabled={isLockedField(player, 'foodWilling')} />} label="No" />
                                            </RadioGroup>
                                            {errors.players[index]?.foodWilling && (
                                                <FormHelperText>{errors.players[index].foodWilling}</FormHelperText>
                                            )}
                                        </FormControl>
                                    </Box>
                                </Box>

                                {/* Per-player Meal Schedule Table (Arrival Date to Departure Date) */}
                                {(() => {
                                    const isMealLocked = isLockedField(player, 'foodWilling');
                                    const effArrival = player.isExisting && player.arrivalDate ? player.arrivalDate : commonPlayerDetails.arrivalDate;
                                    const effDeparture = player.isExisting && player.departureDate ? player.departureDate : commonPlayerDetails.departureDate;
                                    const hasTravelReady = isMealLocked
                                        ? Boolean(effArrival && effDeparture && effDeparture >= effArrival)
                                        : Boolean(
                                            commonPlayerDetails.transportMode &&
                                            ((commonPlayerDetails.transportMode !== 'Train' && commonPlayerDetails.transportMode !== 'Flight') || commonPlayerDetails.transportNumber?.trim()) &&
                                            commonPlayerDetails.arrivalTime &&
                                            effArrival &&
                                            effDeparture &&
                                            effDeparture >= effArrival
                                        );

                                    if (player.foodWilling !== 'Yes' || !player.mobileNo?.trim()) return null;

                                    if (!hasTravelReady) {
                                        return (
                                            <Box sx={{ mt: 2, p: 1.5, borderRadius: 2, bgcolor: '#fffbeb', border: '1px solid #fde68a' }}>
                                                <Typography variant="caption" sx={{ color: '#92400e', fontWeight: 600 }}>
                                                    Fill Travel &amp; Accommodation details above (Transport, Arrival Date/Time, and Departure Date) to view and customize the meal schedule.
                                                </Typography>
                                            </Box>
                                        );
                                    }

                                    const mealRows = (Array.isArray(player.mealPlan) && player.mealPlan.length > 0)
                                        ? player.mealPlan
                                        : getResolvedMealPlan(player, effArrival, effDeparture);

                                    if (mealRows.length === 0) return null;

                                    const totalMealAmount = Number(player.mealTotalAmount) ||
                                        mealRows.reduce((acc, r) => acc + (typeof r.amount === 'number' ? r.amount : 0), 0);

                                    return (
                                        <Box sx={{ mt: 2 }}>
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mb: 1 }}>
                                                <RestaurantIcon sx={{ fontSize: 16, color: '#0b5299' }} />
                                                <Typography variant="caption" sx={{ fontWeight: 700, color: '#0b5299', fontSize: '12px' }}>
                                                    Meal Schedule ({formatDateDDMMYYYY(effArrival)} to {formatDateDDMMYYYY(effDeparture)})
                                                </Typography>
                                            </Box>
                                            <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2, borderColor: '#cbd5e1', overflowX: 'auto' }}>
                                                <Table size="small">
                                                    <TableHead sx={{ bgcolor: '#f8fafc' }}>
                                                        <TableRow>
                                                            <TableCell sx={{ fontWeight: 700, color: '#334155', fontSize: '12px' }}>Date</TableCell>
                                                            <TableCell align="center" sx={{ fontWeight: 700, color: '#334155', fontSize: '12px' }}>Breakfast (₹50)</TableCell>
                                                            <TableCell align="center" sx={{ fontWeight: 700, color: '#334155', fontSize: '12px' }}>Lunch (₹100)</TableCell>
                                                            <TableCell align="center" sx={{ fontWeight: 700, color: '#334155', fontSize: '12px' }}>Dinner (₹100)</TableCell>
                                                            <TableCell align="right" sx={{ fontWeight: 700, color: '#334155', fontSize: '12px' }}>Amount</TableCell>
                                                        </TableRow>
                                                    </TableHead>
                                                    <TableBody>
                                                        {mealRows.map((row) => (
                                                            <TableRow key={row.date} hover>
                                                                <TableCell sx={{ fontWeight: 600, color: '#0f172a', fontSize: '12.5px', whiteSpace: 'nowrap' }}>
                                                                    {formatDateDDMMYYYY(row.date)}
                                                                </TableCell>
                                                                <TableCell align="center" sx={{ py: 0.25 }}>
                                                                    <Checkbox
                                                                        size="small"
                                                                        checked={row.breakfast !== false}
                                                                        disabled={isMealLocked}
                                                                        onChange={() => handlePlayerMealToggle(index, row.date, 'breakfast')}
                                                                        sx={{ color: '#0b5299', '&.Mui-checked': { color: '#0b5299' } }}
                                                                    />
                                                                </TableCell>
                                                                <TableCell align="center" sx={{ py: 0.25 }}>
                                                                    <Checkbox
                                                                        size="small"
                                                                        checked={row.lunch !== false}
                                                                        disabled={isMealLocked}
                                                                        onChange={() => handlePlayerMealToggle(index, row.date, 'lunch')}
                                                                        sx={{ color: '#0b5299', '&.Mui-checked': { color: '#0b5299' } }}
                                                                    />
                                                                </TableCell>
                                                                <TableCell align="center" sx={{ py: 0.25 }}>
                                                                    <Checkbox
                                                                        size="small"
                                                                        checked={row.dinner !== false}
                                                                        disabled={isMealLocked}
                                                                        onChange={() => handlePlayerMealToggle(index, row.date, 'dinner')}
                                                                        sx={{ color: '#0b5299', '&.Mui-checked': { color: '#0b5299' } }}
                                                                    />
                                                                </TableCell>
                                                                <TableCell align="right" sx={{ fontWeight: 700, color: '#0f172a', fontSize: '12.5px', whiteSpace: 'nowrap' }}>
                                                                    ₹{typeof row.amount === 'number'
                                                                        ? row.amount
                                                                        : (row.breakfast !== false ? 50 : 0) + (row.lunch !== false ? 100 : 0) + (row.dinner !== false ? 100 : 0)}
                                                                </TableCell>
                                                            </TableRow>
                                                        ))}
                                                    </TableBody>
                                                </Table>
                                            </TableContainer>
                                            <Box sx={{
                                                mt: 1,
                                                px: 2,
                                                py: 1,
                                                borderRadius: 2,
                                                bgcolor: '#eff6ff',
                                                border: '1px solid #bfdbfe',
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'center'
                                            }}>
                                                <Typography sx={{ fontWeight: 700, color: '#1e3a8a', fontSize: '13px' }}>
                                                    Total Meal Amount ({mealRows.length} Day{mealRows.length === 1 ? '' : 's'})
                                                </Typography>
                                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                                    <Typography
                                                        component="span"
                                                        sx={{
                                                            color: '#b91c1c',
                                                            fontWeight: 700,
                                                            fontSize: '11px',
                                                            bgcolor: '#fee2e2',
                                                            border: '1px solid #fca5a5',
                                                            px: 1,
                                                            py: 0.25,
                                                            borderRadius: 1,
                                                            lineHeight: 1.2
                                                        }}
                                                    >
                                                        Non-Refundable
                                                    </Typography>
                                                    <Typography sx={{ fontWeight: 800, color: '#0b5299', fontSize: '15px' }}>
                                                        ₹{totalMealAmount.toLocaleString('en-IN')}
                                                    </Typography>
                                                </Box>
                                            </Box>
                                            {!isMealLocked && (
                                                <Box sx={{ display: 'flex', justifyContent: 'center', mt: 2 }}>
                                                    <Button
                                                        type="button"
                                                        variant="contained"
                                                        startIcon={<PaymentsIcon />}
                                                        onClick={openPaymentModeModal}
                                                        disabled={submitting}
                                                        sx={{
                                                            bgcolor: '#0b5299',
                                                            '&:hover': { bgcolor: '#083d73' },
                                                            px: 3.5,
                                                            py: 1,
                                                            borderRadius: 2.5,
                                                            textTransform: 'none',
                                                            fontWeight: 700,
                                                            fontSize: '14px',
                                                            boxShadow: '0 4px 14px rgba(11,82,153,0.28)'
                                                        }}
                                                    >
                                                        Pay &amp; Submit
                                                    </Button>
                                                </Box>
                                            )}
                                        </Box>
                                    );
                                })()}
                            </Box>
                        ))}

                        {/* Commented out: Add Another Player button
                        {players.length < 6 ? (
                            <Box sx={{ display: 'flex', justifyContent: { xs: 'center', sm: 'flex-start' } }}>
                                <Box component="button" type="button" className="btn-secondary" onClick={addPlayer}>
                                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <line x1="12" y1="5" x2="12" y2="19"></line>
                                        <line x1="5" y1="12" x2="19" y2="12"></line>
                                    </svg>
                                    Add Another Player (Max 6)
                                </Box>
                            </Box>
                        ) : (
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.5 }}>
                                <Chip
                                    label="Maximum 6 players reached (4 Main + 2 Reserves)"
                                    size="small"
                                    sx={{
                                        bgcolor: '#f1f5f9',
                                        color: '#475569',
                                        fontWeight: 600,
                                        fontSize: '12px',
                                        border: '1px solid #cbd5e1'
                                    }}
                                />
                            </Box>
                        )}
                        */}
                    </Box>

                    {/* Coach/Manager Section */}
                    <Box component="fieldset" className="section-fieldset">
                        <Box component="legend" className="section-legend">Coach / Manager Details</Box>
                        {coaches.map((coach, index) => (
                            <Box
                                key={coach._id || index}
                                className="player-card"
                                sx={coach.isExisting ? { borderLeft: '4px solid #be9337' } : {}}
                            >
                                <Box className="player-header">
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                                        <Box component="h4">Member {index + 1}</Box>
                                    </Box>
                                    {!coach.isExisting && (!isExistingUniversity ? coaches.length > 1 : true) && (
                                        <Box component="button" type="button" className="remove-player-btn" onClick={() => removeCoach(index)}>
                                            Remove
                                        </Box>
                                    )}
                                </Box>
                                <Box className="form-grid">
                                    <Box sx={{ mt: 1 }}>
                                        <TextField
                                            select
                                            fullWidth
                                            label="Role*"
                                            name="role"
                                            value={coach.role}
                                            onChange={(e) => handleCoachChange(index, e)}
                                            error={!!errors.coaches[index]?.role}
                                            helperText={errors.coaches[index]?.role}
                                            disabled={coach.isExisting}
                                            sx={coach.isExisting ? { bgcolor: '#f8fafc', borderRadius: 1 } : {}}
                                        >
                                            <MenuItem value="Coach">Coach</MenuItem>
                                            <MenuItem value="Manager">Manager</MenuItem>
                                        </TextField>
                                    </Box>
                                    <Box sx={{ mt: 1 }}>
                                        <TextField
                                            fullWidth
                                            label="Name*"
                                            name="name"
                                            value={coach.name}
                                            onChange={(e) => handleCoachChange(index, e)}
                                            error={!!errors.coaches[index]?.name}
                                            helperText={errors.coaches[index]?.name}
                                            disabled={coach.isExisting}
                                            slotProps={{ input: { readOnly: coach.isExisting } }}
                                            sx={coach.isExisting ? { bgcolor: '#f8fafc', borderRadius: 1 } : {}}
                                        />
                                    </Box>
                                    <Box sx={{ mt: 1 }}>
                                        <TextField
                                            fullWidth
                                            label="Mobile No*"
                                            name="mobileNo"
                                            type="tel"
                                            value={coach.mobileNo}
                                            onChange={(e) => handleCoachChange(index, e)}
                                            onBlur={() => handleCoachBlur(index, 'mobileNo')}
                                            error={!!errors.coaches[index]?.mobileNo}
                                            helperText={errors.coaches[index]?.mobileNo}
                                            disabled={coach.isExisting}
                                            slotProps={{
                                                input: { readOnly: coach.isExisting },
                                                htmlInput: { maxLength: 10, inputMode: 'numeric' }
                                            }}
                                            sx={coach.isExisting ? { bgcolor: '#f8fafc', borderRadius: 1 } : {}}
                                        />
                                    </Box>
                                    <Box sx={{ mt: 1 }}>
                                        <TextField
                                            fullWidth
                                            label="Email Address*"
                                            name="mailId"
                                            type="email"
                                            value={coach.mailId}
                                            onChange={(e) => handleCoachChange(index, e)}
                                            error={!!errors.coaches[index]?.mailId}
                                            helperText={errors.coaches[index]?.mailId}
                                            disabled={coach.isExisting}
                                            slotProps={{ input: { readOnly: coach.isExisting } }}
                                            sx={coach.isExisting ? { bgcolor: '#f8fafc', borderRadius: 1 } : {}}
                                        />
                                    </Box>
                                    <Box sx={{ mt: 1 }}>
                                        <TextField
                                            select
                                            fullWidth
                                            label="Gender*"
                                            name="gender"
                                            value={coach.gender}
                                            onChange={(e) => handleCoachChange(index, e)}
                                            error={!!errors.coaches[index]?.gender}
                                            helperText={errors.coaches[index]?.gender}
                                            disabled={coach.isExisting}
                                            sx={coach.isExisting ? { bgcolor: '#f8fafc', borderRadius: 1 } : {}}
                                        >
                                            <MenuItem value="Male">Male</MenuItem>
                                            <MenuItem value="Female">Female</MenuItem>
                                            <MenuItem value="Other">Other</MenuItem>
                                        </TextField>
                                    </Box>
                                    <Box sx={{ mt: 1 }}>
                                        <FormControl component="fieldset" error={!!errors.coaches[index]?.foodType}>
                                            <FormLabel component="legend" sx={{ fontSize: '12px', mb: 0.5, color: '#0D233B', fontWeight: 500 }}>Food Type*</FormLabel>
                                            <RadioGroup row name={`foodType-${index}`} value={coach.foodType} onChange={(e) => handleCoachChange(index, { target: { name: 'foodType', value: e.target.value } })}>
                                                <FormControlLabel value="Veg" control={<Radio size="small" disabled={coach.isExisting} />} label="Veg" />
                                                <FormControlLabel value="Non-Veg" control={<Radio size="small" disabled={coach.isExisting} />} label="Non-Veg" />
                                            </RadioGroup>
                                            {errors.coaches[index]?.foodType && (
                                                <FormHelperText>{errors.coaches[index].foodType}</FormHelperText>
                                            )}
                                        </FormControl>
                                    </Box>
                                    <Box sx={{ mt: 1 }}>
                                        <FormControl component="fieldset" error={!!errors.coaches[index]?.accommodation}>
                                            <FormLabel component="legend" sx={{ fontSize: '12px', mb: 0.5, color: '#0D233B', fontWeight: 500 }}>Accommodation Required?*</FormLabel>
                                            <RadioGroup row name={`accommodation-${index}`} value={coach.accommodation} onChange={(e) => handleCoachChange(index, { target: { name: 'accommodation', value: e.target.value } })}>
                                                <FormControlLabel value="Yes" control={<Radio size="small" disabled={coach.isExisting} />} label="Yes" />
                                                <FormControlLabel value="No" control={<Radio size="small" disabled={coach.isExisting} />} label="No" />
                                            </RadioGroup>
                                            {errors.coaches[index]?.accommodation && (
                                                <FormHelperText>{errors.coaches[index].accommodation}</FormHelperText>
                                            )}
                                        </FormControl>
                                    </Box>
                                </Box>
                            </Box>
                        ))}

                        {coaches.length < 2 ? (
                            <Box sx={{ display: 'flex', justifyContent: { xs: 'center', sm: 'flex-start' } }}>
                                <Box component="button" type="button" className="btn-secondary" onClick={addCoach}>
                                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <line x1="12" y1="5" x2="12" y2="19"></line>
                                        <line x1="5" y1="12" x2="19" y2="12"></line>
                                    </svg>
                                    Add Coach / Manager
                                </Box>
                            </Box>
                        ) : (
                            <Box sx={{ display: 'flex', justifyContent: { xs: 'center', sm: 'flex-start' }, mt: 1 }}>
                                <Chip
                                    label="Maximum 2 Coach / Manager members reached"
                                    size="small"
                                    sx={{
                                        bgcolor: '#f1f5f9',
                                        color: '#475569',
                                        fontWeight: 600,
                                        fontSize: '12px',
                                        border: '1px solid #cbd5e1'
                                    }}
                                />
                            </Box>
                        )}
                    </Box>

                    <Box
                        component="button"
                        type="submit"
                        className="btn-primary"
                        disabled={submitting}
                        sx={{ opacity: submitting ? 0.7 : 1, cursor: submitting ? 'not-allowed' : 'pointer' }}
                    >
                        {submitting
                            ? 'Submitting...'
                            : hasPendingMealOptIn
                                ? 'Pay & Submit'
                                : (isExistingUniversity ? 'Submit New Participants' : 'Submit Registration')}
                    </Box>
                    </>
                    )}
                </Box>
                </AnimatedCard>
            </Box>

            {/* Payment Mode Selection, Offline & Online Payment Modal */}
            <Dialog
                open={paymentModal.open}
                disableEnforceFocus
                onClose={() => {
                    if (!submitting && !onlinePaying) {
                        setPaymentModal(prev => ({ ...prev, open: false }));
                    }
                }}
                maxWidth="xs"
                slotProps={{
                    paper: {
                        sx: {
                            borderRadius: { xs: 3, sm: 4 },
                            m: { xs: 2, sm: 3 },
                            width: 'calc(100% - 32px) !important',
                            maxWidth: (paymentModal.step === 'online' ? '500px' : '420px') + ' !important',
                            p: { xs: 1, sm: 1.5 },
                            boxShadow: '0 20px 60px rgba(0,0,0,0.25)',
                            textAlign: 'center',
                            position: 'relative'
                        }
                    }
                }}
            >
                <IconButton
                    size="small"
                    aria-label="Close"
                    disabled={submitting || onlinePaying}
                    onClick={() => setPaymentModal(prev => ({ ...prev, open: false }))}
                    sx={{ position: 'absolute', right: 10, top: 10, color: '#64748b' }}
                >
                    <CloseIcon fontSize="small" />
                </IconButton>

                <DialogContent sx={{ p: { xs: 2, sm: 2.5 }, pt: { xs: 2.5, sm: 3 } }}>
                    <Box sx={{
                        width: 56,
                        height: 56,
                        borderRadius: '50%',
                        bgcolor: paymentModal.step === 'online' ? '#fef3c7' : '#eff6ff',
                        color: paymentModal.step === 'online' ? '#d97706' : '#0b5299',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        mx: 'auto',
                        mb: 1.5
                    }}>
                        {paymentModal.step === 'offline' ? (
                            <StorefrontIcon sx={{ fontSize: 30 }} />
                        ) : paymentModal.step === 'online' ? (
                            <WarningAmberIcon sx={{ fontSize: 32 }} />
                        ) : (
                            <PaymentsIcon sx={{ fontSize: 30 }} />
                        )}
                    </Box>

                    {paymentModal.step === 'select' && (
                        <>
                            <Typography variant="h6" fontWeight={700} sx={{ color: '#0f172a', mb: 0.5 }}>
                                Select Payment Mode
                            </Typography>
                            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1, mb: 2, flexWrap: 'wrap' }}>
                                <Typography variant="body2" sx={{ color: '#64748b' }}>
                                    Total Meal Amount{paymentModal.optedPlayersCount > 1 ? ` (${paymentModal.optedPlayersCount} Players)` : ''}:
                                </Typography>
                                <Typography
                                    component="span"
                                    sx={{
                                        color: '#b91c1c',
                                        fontWeight: 700,
                                        fontSize: '11px',
                                        bgcolor: '#fee2e2',
                                        border: '1px solid #fca5a5',
                                        px: 0.8,
                                        py: 0.2,
                                        borderRadius: 1,
                                        lineHeight: 1.2
                                    }}
                                >
                                    Non-Refundable
                                </Typography>
                                <Typography component="span" sx={{ fontWeight: 800, color: '#0b5299', fontSize: '15px' }}>
                                    ₹{paymentModal.totalAmount.toLocaleString('en-IN')}
                                </Typography>
                            </Box>

                            <Box sx={{ display: 'flex', gap: 1.5, justifyContent: 'center', mt: 1 }}>
                                <Button
                                    variant="contained"
                                    startIcon={<StorefrontIcon />}
                                    onClick={() => setPaymentModal(prev => ({ ...prev, step: 'offline' }))}
                                    sx={{
                                        flex: 1,
                                        py: 1.2,
                                        borderRadius: 2.5,
                                        textTransform: 'none',
                                        fontWeight: 700,
                                        bgcolor: '#0b5299',
                                        '&:hover': { bgcolor: '#083d73' }
                                    }}
                                >
                                    Offline
                                </Button>
                                <Button
                                    variant="outlined"
                                    startIcon={<CreditCardIcon />}
                                    onClick={() => setPaymentModal(prev => ({ ...prev, step: 'online' }))}
                                    sx={{
                                        flex: 1,
                                        py: 1.2,
                                        borderRadius: 2.5,
                                        textTransform: 'none',
                                        fontWeight: 700,
                                        color: '#0b5299',
                                        borderColor: '#0b5299',
                                        '&:hover': { borderColor: '#083d73', bgcolor: '#eff6ff' }
                                    }}
                                >
                                    Online
                                </Button>
                            </Box>
                        </>
                    )}

                    {paymentModal.step === 'offline' && (
                        <>
                            <Typography variant="h6" fontWeight={700} sx={{ color: '#0f172a', mb: 1.5 }}>
                                Offline Payment
                            </Typography>
                            <Box sx={{
                                bgcolor: '#eff6ff',
                                border: '1px solid #bfdbfe',
                                borderRadius: 2.5,
                                p: 2,
                                mb: 2.5,
                                textAlign: 'center'
                            }}>
                                <Typography variant="caption" sx={{ color: '#475569', fontWeight: 600, display: 'block', mb: 0.5 }}>
                                    Total Meal Amount{paymentModal.optedPlayersCount > 1 ? ` (${paymentModal.optedPlayersCount} Players)` : ''}
                                </Typography>
                                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1, mb: 1 }}>
                                    <Typography
                                        component="span"
                                        sx={{
                                            color: '#b91c1c',
                                            fontWeight: 700,
                                            fontSize: '11px',
                                            bgcolor: '#fee2e2',
                                            border: '1px solid #fca5a5',
                                            px: 1,
                                            py: 0.25,
                                            borderRadius: 1,
                                            lineHeight: 1.2
                                        }}
                                    >
                                        Non-Refundable
                                    </Typography>
                                    <Typography variant="h5" sx={{ fontWeight: 800, color: '#0b5299' }}>
                                        ₹{paymentModal.totalAmount.toLocaleString('en-IN')}
                                    </Typography>
                                </Box>
                                <Typography variant="body2" sx={{ color: '#1e3a8a', fontWeight: 600, lineHeight: 1.6 }}>
                                    After arriving at Aditya University, please pay ₹{paymentModal.totalAmount.toLocaleString('en-IN')} at the desk to the Meals Coordinator and collect your food token.
                                </Typography>
                            </Box>

                            <Box sx={{ display: 'flex', gap: 1.5, justifyContent: 'center' }}>
                                <Button
                                    variant="outlined"
                                    fullWidth
                                    disabled={submitting}
                                    onClick={() => setPaymentModal(prev => ({ ...prev, open: false }))}
                                    sx={{
                                        py: 1.2,
                                        borderRadius: 2.5,
                                        textTransform: 'none',
                                        fontWeight: 700,
                                        fontSize: '14px',
                                        color: '#64748b',
                                        borderColor: '#cbd5e1',
                                        '&:hover': { borderColor: '#94a3b8', bgcolor: '#f8fafc' }
                                    }}
                                >
                                    Cancel
                                </Button>
                                <Button
                                    variant="contained"
                                    fullWidth
                                    disabled={submitting}
                                    onClick={() => executeSubmit('Offline')}
                                    sx={{
                                        py: 1.2,
                                        borderRadius: 2.5,
                                        textTransform: 'none',
                                        fontWeight: 700,
                                        fontSize: '14px',
                                        bgcolor: '#0b5299',
                                        '&:hover': { bgcolor: '#083d73' },
                                        boxShadow: '0 4px 14px rgba(11,82,153,0.28)'
                                    }}
                                >
                                    {submitting ? 'Submitting...' : 'Submit'}
                                </Button>
                            </Box>
                        </>
                    )}

                    {paymentModal.step === 'online' && (() => {
                        const payableNow = getEffectivePayableAmount(paymentModal.totalAmount);
                        const isBusy = onlinePaying || submitting;
                        return (
                            <>
                                <Typography variant="h6" fontWeight={700} sx={{ color: '#0f172a', mb: 1.5 }}>
                                    Important Payment Instructions
                                </Typography>

                                {/* Payable Amount Box */}
                                <Box sx={{
                                    bgcolor: '#eff6ff',
                                    border: '1px solid #bfdbfe',
                                    borderRadius: 2.5,
                                    p: 1.5,
                                    mb: 2,
                                    textAlign: 'center'
                                }}>
                                    <Typography variant="caption" sx={{ color: '#475569', fontWeight: 600, display: 'block', mb: 0.5 }}>
                                        Payable Amount{paymentModal.optedPlayersCount > 1 ? ` (${paymentModal.optedPlayersCount} Players)` : ''}
                                    </Typography>
                                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1, mb: 0.5 }}>
                                        <Typography
                                            component="span"
                                            sx={{
                                                color: '#b91c1c',
                                                fontWeight: 700,
                                                fontSize: '11px',
                                                bgcolor: '#fee2e2',
                                                border: '1px solid #fca5a5',
                                                px: 1,
                                                py: 0.25,
                                                borderRadius: 1,
                                                lineHeight: 1.2
                                            }}
                                        >
                                            Non-Refundable
                                        </Typography>
                                        <Typography variant="h4" sx={{ fontWeight: 800, color: '#0b5299' }}>
                                            ₹{payableNow.toLocaleString('en-IN')}
                                        </Typography>
                                    </Box>
                                    {IS_PAYMENT_TESTING && paymentModal.totalAmount > 0 && (
                                        <Typography variant="caption" sx={{ color: '#b45309', fontWeight: 700, display: 'block', bgcolor: '#fef3c7', px: 1.25, py: 0.5, borderRadius: 1.5 }}>
                                            Testing Mode Active: Only ₹1 will be charged (Actual Total: ₹{paymentModal.totalAmount.toLocaleString('en-IN')})
                                        </Typography>
                                    )}
                                </Box>

                                {/* Instruction Points Box */}
                                <Box sx={{
                                    bgcolor: '#fffbeb',
                                    border: '1px solid #fde68a',
                                    borderRadius: 2.5,
                                    p: 2,
                                    mb: 2.5,
                                    textAlign: 'left'
                                }}>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mb: 1.25 }}>
                                        <WarningAmberIcon sx={{ color: '#d97706', fontSize: 20 }} />
                                        <Typography sx={{ fontWeight: 700, fontSize: '13px', color: '#92400e', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                            Please Read Carefully Before Paying
                                        </Typography>
                                    </Box>
                                    <Box component="ul" sx={{ m: 0, pl: 2.5, display: 'flex', flexDirection: 'column', gap: 1 }}>
                                        <Box component="li">
                                            <Typography sx={{ fontSize: '12.5px', color: '#78350f', lineHeight: 1.5 }}>
                                                <strong>Non-Refundable Amount:</strong> The amount paid is strictly non-refundable under any circumstances.
                                            </Typography>
                                        </Box>
                                        <Box component="li">
                                            <Typography sx={{ fontSize: '12.5px', color: '#78350f', lineHeight: 1.5 }}>
                                                <strong>Payment Debited but Not Successful:</strong> If money is deducted from your bank or UPI account due to any error and payment is not confirmed, please wait for <strong>10 minutes</strong>.
                                            </Typography>
                                        </Box>
                                        <Box component="li">
                                            <Typography sx={{ fontSize: '12.5px', color: '#78350f', lineHeight: 1.5 }}>
                                                <strong>Coordinator Verification:</strong> If the payment is still not confirmed after 10 minutes, contact the coordinator upon arriving at the university to check your payment. If not verified, you will need to register again.
                                            </Typography>
                                        </Box>
                                    </Box>
                                </Box>

                                {/* Action Buttons: Cancel and Pay */}
                                <Box sx={{ display: 'flex', gap: 1.5, justifyContent: 'center' }}>
                                    <Button
                                        variant="outlined"
                                        fullWidth
                                        disabled={isBusy}
                                        onClick={() => setPaymentModal(prev => ({ ...prev, open: false }))}
                                        sx={{
                                            py: 1.2,
                                            borderRadius: 2.5,
                                            textTransform: 'none',
                                            fontWeight: 700,
                                            fontSize: '15px',
                                            color: '#64748b',
                                            borderColor: '#cbd5e1',
                                            '&:hover': { borderColor: '#94a3b8', bgcolor: '#f8fafc' }
                                        }}
                                    >
                                        Cancel
                                    </Button>
                                    <Button
                                        variant="contained"
                                        fullWidth
                                        disabled={isBusy}
                                        onClick={handleOnlinePayAndSubmit}
                                        sx={{
                                            py: 1.2,
                                            borderRadius: 2.5,
                                            textTransform: 'none',
                                            fontWeight: 700,
                                            fontSize: '15px',
                                            bgcolor: '#0b5299',
                                            '&:hover': { bgcolor: '#083d73' },
                                            boxShadow: '0 4px 14px rgba(11,82,153,0.28)'
                                        }}
                                    >
                                        {onlinePaying ? 'Processing...' : submitting ? 'Submitting...' : 'Pay'}
                                    </Button>
                                </Box>
                            </>
                        );
                    })()}
                </DialogContent>
            </Dialog>

            {/* Payment Verification & Confirmation Loader Overlay */}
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
                        Confirming Your Payment...
                    </Typography>
                    <Typography variant="body2" sx={{ color: '#475569', mb: 2 }}>
                        Verifying your transaction and completing registration. Please wait a moment.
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
                            Do NOT refresh, press Back, or close this page until you receive the payment confirmation response.
                        </Typography>
                    </Box>
                </Paper>
            </Backdrop>

            {/* Registration Success Popup Modal */}
            <Dialog
                open={successModal.open}
                onClose={() => { }}
                maxWidth="xs"
                slotProps={{
                    paper: {
                        sx: {
                            borderRadius: { xs: 3, sm: 4 },
                            m: { xs: 2, sm: 3 },
                            width: 'calc(100% - 32px) !important',
                            maxWidth: '440px !important',
                            p: { xs: 1, sm: 1.5 },
                            boxShadow: '0 20px 60px rgba(0,0,0,0.25)',
                            textAlign: 'center',
                            position: 'relative'
                        }
                    }
                }}
            >
                <DialogContent sx={{ p: { xs: '8px !important', sm: 2 }, pt: { xs: 1.5, sm: 2.5 }, pb: { xs: 1, sm: 1.5 } }}>
                    {/* Success Icon */}
                    <Box sx={{
                        width: { xs: 60, sm: 72 },
                        height: { xs: 60, sm: 72 },
                        borderRadius: '50%',
                        bgcolor: '#dcfce7',
                        color: '#16a34a',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        mx: 'auto',
                        mb: 1,
                        boxShadow: '0 8px 24px rgba(22, 163, 74, 0.2)'
                    }}>
                        <CheckCircleIcon sx={{ fontSize: { xs: 38, sm: 44 } }} />
                    </Box>

                    <Typography variant="h5" fontWeight="bold" sx={{ color: '#0f172a', mb: 0.5, fontSize: { xs: '1.25rem', sm: '1.5rem' } }}>
                        {successModal.isExistingUniversity ? 'Registration Updated! 🎉' : 'Registration Successful! 🎉'}
                    </Typography>
                    <Typography variant="body2" sx={{ color: '#64748b', mb: { xs: 1, sm: 2 }, fontSize: { xs: '13px', sm: '14px' } }}>
                        {successModal.isExistingUniversity ? (
                            <>
                                New participants for <b>{successModal.universityName}</b> have been added successfully. Total: {successModal.totalPlayers} Players, {successModal.totalCoaches} Coaches/Managers.
                            </>
                        ) : (
                            <>
                                <b>{successModal.universityName}</b> team has been registered successfully.
                            </>
                        )}
                    </Typography>

                    {/* Registered Login Credentials (shown for every participant who entered a mobile number) */}
                    {Array.isArray(successModal.createdCredentials) && successModal.createdCredentials.length > 0 ? (
                        <Box sx={{ maxHeight: 280, overflowY: 'auto', mb: { xs: '8px !important', sm: 2 }, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                            {successModal.createdCredentials.map((cred, idx) => (
                                <Box
                                    key={`${cred.mobile}-${idx}`}
                                    sx={{
                                        bgcolor: '#f8fafc',
                                        border: '1.5px solid #e2e8f0',
                                        borderRadius: 2.5,
                                        p: { xs: '8px !important', sm: 2 },
                                        textAlign: 'left'
                                    }}
                                >
                                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: { xs: 0.75, sm: 1.2 }, gap: 1, flexWrap: 'wrap' }}>
                                        <Typography variant="subtitle2" fontWeight="700" sx={{ color: '#0b5299', textTransform: 'uppercase', letterSpacing: 0.8, fontSize: { xs: '11px', sm: '12px' } }}>
                                            Login Credentials {successModal.createdCredentials.length > 1 ? `#${idx + 1}` : ''}
                                        </Typography>
                                        <Typography variant="caption" sx={{ color: '#334155', fontWeight: 700, fontSize: { xs: '11px', sm: '12px' } }}>
                                            {cred.name || 'Participant'} ({cred.role === 'coach' ? 'Coach' : 'Player'})
                                        </Typography>
                                    </Box>

                                    {/* Username / Mobile */}
                                    <Box sx={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        bgcolor: '#fff',
                                        border: '1px solid #cbd5e1',
                                        borderRadius: 2,
                                        p: { xs: '8px !important', sm: '8px 16px' },
                                        mb: { xs: '8px !important', sm: 1 }
                                    }}>
                                        <Box>
                                            <Typography variant="caption" sx={{ color: '#64748b', display: 'block', fontSize: '10.5px', fontWeight: 500 }}>
                                                Username (Mobile No)
                                            </Typography>
                                            <Typography variant="body1" fontWeight="700" sx={{ color: '#0f172a', letterSpacing: 0.5, fontSize: { xs: '14px', sm: '16px' } }}>
                                                {cred.mobile || '—'}
                                            </Typography>
                                        </Box>
                                        <IconButton
                                            size="small"
                                            onClick={() => handleCopy(cred.mobile, `Username-${idx}`)}
                                            title="Copy Username"
                                            sx={{ color: copiedField === `Username-${idx}` ? '#16a34a' : '#64748b', p: 0.5 }}
                                        >
                                            <ContentCopyIcon sx={{ fontSize: { xs: 18, sm: 20 } }} />
                                        </IconButton>
                                    </Box>

                                    {/* Password */}
                                    <Box sx={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        bgcolor: '#fff',
                                        border: '1px solid #cbd5e1',
                                        borderRadius: 2,
                                        p: { xs: '8px !important', sm: '8px 16px' }
                                    }}>
                                        <Box>
                                            <Typography variant="caption" sx={{ color: '#64748b', display: 'block', fontSize: '10.5px', fontWeight: 500 }}>
                                                Default Password
                                            </Typography>
                                            <Typography variant="body1" fontWeight="700" sx={{ color: '#0b5299', letterSpacing: 0.5, fontSize: { xs: '14px', sm: '16px' } }}>
                                                {cred.password}
                                            </Typography>
                                        </Box>
                                        <IconButton
                                            size="small"
                                            onClick={() => handleCopy(cred.password, `Password-${idx}`)}
                                            title="Copy Password"
                                            sx={{ color: copiedField === `Password-${idx}` ? '#16a34a' : '#64748b', p: 0.5 }}
                                        >
                                            <ContentCopyIcon sx={{ fontSize: { xs: 18, sm: 20 } }} />
                                        </IconButton>
                                    </Box>
                                </Box>
                            ))}
                        </Box>
                    ) : (
                        <Box sx={{
                            bgcolor: '#f8fafc',
                            border: '1.5px solid #e2e8f0',
                            borderRadius: 2.5,
                            p: { xs: '8px !important', sm: 2 },
                            mb: { xs: '8px !important', sm: 2 },
                            textAlign: 'left'
                        }}>
                            <Typography variant="body2" sx={{ color: '#334155', fontWeight: 600, fontSize: { xs: '12px', sm: '14px' } }}>
                                Details saved. Login credentials are generated only for participants who fill Mobile Number, Food (Yes/No), Travel, and Accommodation details.
                            </Typography>
                        </Box>
                    )}

                    {/* Password change notice & link (shown only when login credentials were generated) */}
                    {Array.isArray(successModal.createdCredentials) && successModal.createdCredentials.length > 0 && (
                        <Box sx={{
                            bgcolor: '#eff6ff',
                            border: '1px solid #bfdbfe',
                            borderRadius: 2.5,
                            p: { xs: '10px !important', sm: 2 },
                            mb: { xs: '8px !important', sm: 1.5 },
                            textAlign: 'center'
                        }}>
                            <Typography variant="body2" sx={{ color: '#1e3a8a', fontWeight: 500, mb: 0.75, fontSize: { xs: '12px', sm: '13px' } }}>
                                You can change your default password anytime if you wish.
                            </Typography>
                            <Box
                                component="button"
                                type="button"
                                onClick={() => {
                                    setSuccessModal(prev => ({ ...prev, open: false }));
                                    navigate('/forgot-password');
                                }}
                                sx={{
                                    background: 'none',
                                    border: 'none',
                                    p: 0,
                                    color: '#0b5299',
                                    fontWeight: 700,
                                    fontSize: { xs: '12.5px', sm: '13.5px' },
                                    textDecoration: 'underline',
                                    cursor: 'pointer',
                                    '&:hover': { color: '#083d73' }
                                }}
                            >
                                Change Password
                            </Box>
                        </Box>
                    )}
                </DialogContent>

                <DialogActions sx={{ p: { xs: '8px !important', sm: 2 }, pt: { xs: '4px !important', sm: 1 }, px: { xs: '8px !important', sm: 3 }, display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                    <Button
                        variant="outlined"
                        onClick={() => {
                            setSuccessModal(prev => ({ ...prev, open: false }));
                            navigate('/');
                        }}
                        sx={{
                            borderRadius: 2.5,
                            textTransform: 'none',
                            fontWeight: 600,
                            color: '#64748b',
                            borderColor: '#cbd5e1',
                            flex: 1,
                            py: { xs: 0.8, sm: 1 },
                            fontSize: { xs: '13px', sm: '14px' }
                        }}
                    >
                        Done
                    </Button>
                    {Array.isArray(successModal.createdCredentials) && successModal.createdCredentials.length > 0 && (
                        <Button
                            variant="contained"
                            onClick={() => {
                                setSuccessModal(prev => ({ ...prev, open: false }));
                                setIsLoginModalOpen(true);
                            }}
                            sx={{
                                borderRadius: 2.5,
                                textTransform: 'none',
                                fontWeight: 700,
                                bgcolor: '#0b5299',
                                '&:hover': { bgcolor: '#083d73' },
                                flex: 1,
                                py: { xs: 0.8, sm: 1 },
                                fontSize: { xs: '13px', sm: '14px' },
                                boxShadow: '0 4px 14px rgba(11,82,153,0.3)'
                            }}
                        >
                            Login Now
                        </Button>
                    )}
                </DialogActions>
            </Dialog>

            {/* Login Modal opened directly from success modal */}
            <Authentication
                open={isLoginModalOpen}
                onClose={() => {
                    setIsLoginModalOpen(false);
                    navigate('/');
                }}
                initialUsername={successModal.sampleCredentials.mobile}
                initialPassword={successModal.sampleCredentials.password}
            />
        </Box>
    );
};

export default Registration;
