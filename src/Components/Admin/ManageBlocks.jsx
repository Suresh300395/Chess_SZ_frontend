import React, { useState, useEffect, useRef } from 'react';
import { Box, Typography, Button, TextField, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Paper, Dialog, DialogTitle, DialogContent, DialogActions, IconButton, CircularProgress, MenuItem, Grid, Card, CardContent, Chip, Tooltip, Alert } from '@mui/material';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import AddIcon from '@mui/icons-material/Add';
import DownloadIcon from '@mui/icons-material/Download';
import HotelIcon from '@mui/icons-material/Hotel';
import CategoryIcon from '@mui/icons-material/Category';
import CloseIcon from '@mui/icons-material/Close';
import GridViewRoundedIcon from '@mui/icons-material/GridViewRounded';
import TableRowsRoundedIcon from '@mui/icons-material/TableRowsRounded';
import CloudUploadOutlinedIcon from '@mui/icons-material/CloudUploadOutlined';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import SyncIcon from '@mui/icons-material/Sync';
import * as XLSX from 'xlsx';
import { toast } from 'sonner';

// Import centralized API base URL and endpoints
import { API_BASE, blocksAPI } from '../../utils/api';
import { AnimatedText, AnimatedCard } from '../animations';

const ManageBlocks = () => {
    const [blocks, setBlocks] = useState([]);
    const [loading, setLoading] = useState(true);
    const [viewMode, setViewMode] = useState('table');
    const [open, setOpen] = useState(false);
    const [editId, setEditId] = useState(null);
    const [categories, setCategories] = useState([]);
    const [categoryModalOpen, setCategoryModalOpen] = useState(false);
    const [newCategoryName, setNewCategoryName] = useState('');
    const [savingCategory, setSavingCategory] = useState(false);
    const [importModalOpen, setImportModalOpen] = useState(false);
    const [importFile, setImportFile] = useState(null);
    const [importMode, setImportMode] = useState('allotment'); // 'allotment' | 'legacy'
    const [parsedAllotmentRows, setParsedAllotmentRows] = useState([]);
    const [legacyBlocksToUpload, setLegacyBlocksToUpload] = useState([]);
    const [importing, setImporting] = useState(false);
    const [importSummary, setImportSummary] = useState(null);
    const [importPersonType, setImportPersonType] = useState('Player'); // 'Player' | 'Coach'
    const [syncingRooms, setSyncingRooms] = useState(false);
    const fileInputRef = useRef(null);
    const [formData, setFormData] = useState({
        name: '', block: 'Boys Hostel', warden: '', wardenContact: '', officeHours: '', address: '', capacityPerRoom: 4, floorCount: 1, floors: [{ floorName: 'Ground Floor', roomCount: '', roomsString: '' }]
    });

    const fetchBlocks = async () => {
        try {
            const response = await fetch(`${API_BASE}/blocks`);
            if (!response.ok) throw new Error('Failed to fetch blocks');
            const data = await response.json();
            setBlocks(data);
        } catch (error) {
            toast.error(error.message);
        } finally {
            setLoading(false);
        }
    };

    const fetchCategories = async () => {
        try {
            const response = await blocksAPI.getCategories();
            if (response.ok) {
                const data = await response.json();
                setCategories(data);
                // If form has no block or default block not set, pick the first
                setFormData(prev => {
                    if (!prev.block && data.length > 0) {
                        return { ...prev, block: data[0].name };
                    }
                    return prev;
                });
            }
        } catch (error) {
            console.error('Failed to load categories:', error);
        }
    };

    useEffect(() => {
        fetchBlocks();
        fetchCategories();
    }, []);

    const handleAddCategory = async (e) => {
        if (e) e.preventDefault();
        const trimmed = newCategoryName.trim();
        if (!trimmed) {
            toast.error('Please enter a category name');
            return;
        }
        setSavingCategory(true);
        try {
            const response = await blocksAPI.createCategory({ name: trimmed });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || 'Failed to add category');
            toast.success(`Category "${trimmed}" added successfully`);
            setNewCategoryName('');
            await fetchCategories();
            setFormData(prev => ({ ...prev, block: trimmed }));
        } catch (error) {
            toast.error(error.message);
        } finally {
            setSavingCategory(false);
        }
    };

    const handleDeleteCategory = async (cat) => {
        if (!window.confirm(`Are you sure you want to delete category "${cat.name}"?`)) return;
        try {
            const response = await blocksAPI.deleteCategory(cat._id);
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || 'Failed to delete category');
            toast.success('Category deleted successfully');
            await fetchCategories();
            if (formData.block === cat.name) {
                setFormData(prev => ({ ...prev, block: categories.find(c => c._id !== cat._id)?.name || '' }));
            }
        } catch (error) {
            toast.error(error.message);
        }
    };

    const handleChange = (e) => {
        const { name, value } = e.target;
        if (name === 'floorCount') {
            const count = parseInt(value, 10) || 0;
            const newFloors = Array.from({ length: count }, (_, i) => formData.floors[i] || { floorName: `Floor ${i + 1}`, roomCount: '', roomsString: '' });
            setFormData({ ...formData, floorCount: count, floors: newFloors });
        } else {
            setFormData({ ...formData, [name]: value });
        }
    };

    const handleFloorChange = (index, field, value) => {
        const updatedFloors = [...formData.floors];
        updatedFloors[index][field] = value;

        // Auto-generate room strings if count and start number are provided
        if (field === 'roomCount' && updatedFloors[index].roomsString === '') {
            // Wait for user to type rooms manually or implement auto-gen if needed.
            // But they asked for comma separated input, so we just update the field.
        }

        setFormData({ ...formData, floors: updatedFloors });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        try {
            // Process floors to split room strings into arrays
            const processedFloors = formData.floors.map(f => ({
                floorName: f.floorName,
                roomCount: parseInt(f.roomCount, 10) || 0,
                rooms: f.roomsString.split(',').map(r => r.trim()).filter(r => r)
            }));

            const payload = { ...formData, floors: processedFloors };

            const response = editId
                ? await blocksAPI.update(editId, payload)
                : await blocksAPI.create(payload);
            const data = await response.json();

            if (!response.ok) throw new Error(data.message || 'Failed to save block');

            toast.success(`Block ${editId ? 'updated' : 'added'} successfully`);
            handleClose();
            fetchBlocks();
        } catch (error) {
            toast.error(error.message);
        }
    };

    const handleOpenAdd = () => {
        setEditId(null);
        setFormData({
            name: '',
            block: categories.length > 0 ? categories[0].name : 'Boys Hostel',
            warden: '',
            wardenContact: '',
            officeHours: '',
            address: '',
            capacityPerRoom: 4,
            floorCount: 1,
            floors: [{ floorName: 'Ground Floor', roomCount: '', roomsString: '' }]
        });
        setOpen(true);
    };

    const handleEdit = (b) => {
        setEditId(b._id);
        const floorsForState = (b.floors || []).map(f => ({
            floorName: f.floorName,
            roomCount: f.roomCount,
            roomsString: f.rooms ? f.rooms.join(', ') : ''
        }));

        setFormData({
            name: b.name,
            block: b.block || (categories.length > 0 ? categories[0].name : 'Boys Hostel'),
            warden: b.warden || '',
            wardenContact: b.wardenContact || '',
            officeHours: b.officeHours || '',
            address: b.address || '',
            capacityPerRoom: b.capacityPerRoom || 4,
            floorCount: floorsForState.length > 0 ? floorsForState.length : 1,
            floors: floorsForState.length > 0 ? floorsForState : [{ floorName: 'Ground Floor', roomCount: '', roomsString: '' }]
        });
        setOpen(true);
    };

    const handleClose = () => {
        setOpen(false);
        setEditId(null);
        setFormData({
            name: '',
            block: categories.length > 0 ? categories[0].name : 'Boys Hostel',
            warden: '',
            wardenContact: '',
            officeHours: '',
            address: '',
            capacityPerRoom: 4,
            floorCount: 1,
            floors: [{ floorName: 'Ground Floor', roomCount: '', roomsString: '' }]
        });
    };

    const handleDelete = async (id) => {
        if (!window.confirm('Are you sure you want to delete this block?')) return;
        try {
            const response = await blocksAPI.delete(id);
            if (!response.ok) throw new Error('Failed to delete block');
            toast.success('Block deleted successfully');
            fetchBlocks();
        } catch (error) {
            toast.error(error.message);
        }
    };

    const cleanCell = (val) => {
        if (val === undefined || val === null) return '';
        return String(val).replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
    };

    const handleDownloadTemplate = () => {
        const sampleRows = [
            {
                'Person Type': 'Player',
                'Category': 'Boys Hostel',
                'Block Name': 'Block-F',
                'Floor': 'First floor',
                'Room No': '101',
                'Allot Count': 4,
                'University': 'Aditya University',
                'Individul room count': 5
            },
            {
                'Person Type': 'Player',
                'Category': 'Boys Hostel',
                'Block Name': 'Block-F',
                'Floor': 'First floor',
                'Room No': '102',
                'Allot Count': 3,
                'University': 'Andhra University',
                'Individul room count': 3
            }
        ];
        const worksheet = XLSX.utils.json_to_sheet(sampleRows);
        worksheet['!cols'] = [
            { wch: 14 },
            { wch: 16 },
            { wch: 16 },
            { wch: 16 },
            { wch: 12 },
            { wch: 14 },
            { wch: 44 },
            { wch: 22 }
        ];
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, 'Room Allotment');
        XLSX.writeFile(workbook, 'hostel_room_allotment_template.xlsx');
    };

    const handleOpenImportModal = () => {
        setImportFile(null);
        setImportMode('allotment');
        setImportPersonType('Player');
        setParsedAllotmentRows([]);
        setLegacyBlocksToUpload([]);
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
                const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true });

                if (!Array.isArray(matrix) || matrix.length < 2) {
                    toast.warning('The selected file is empty or missing data rows.');
                    setParsedAllotmentRows([]);
                    setLegacyBlocksToUpload([]);
                    return;
                }

                const rawHeaders = matrix[0].map(cleanCell);
                const normHeaders = rawHeaders.map(h => h.toLowerCase().replace(/[^a-z0-9]/g, ''));

                // Detect legacy CSV block-only format (has "Room Numbers" header)
                const isLegacyFormat = rawHeaders.some(h => h.toLowerCase().includes('room numbers'));
                if (isLegacyFormat) {
                    setImportMode('legacy');
                    const blocksMap = {};
                    const dataRows = matrix.slice(1).filter(r => Array.isArray(r) && r.some(c => cleanCell(c) !== ''));
                    for (const r of dataRows) {
                        const getVal = (colName) => {
                            const idx = rawHeaders.indexOf(colName);
                            return idx !== -1 && r[idx] !== undefined ? cleanCell(r[idx]) : '';
                        };
                        const blockName = getVal('Block Name');
                        if (!blockName) continue;
                        if (!blocksMap[blockName]) {
                            blocksMap[blockName] = {
                                name: blockName,
                                block: getVal('Category') || 'Boys Hostel',
                                warden: getVal('Incharge Name') || getVal('Warden Name'),
                                wardenContact: getVal('Incharge Contact') || getVal('Warden Contact'),
                                capacityPerRoom: parseInt(getVal('Capacity Per Room'), 10) || 4,
                                floors: []
                            };
                        }
                        const roomColHeader = rawHeaders.find(h => h.includes('Room Numbers'));
                        const roomsString = getVal(roomColHeader || 'Room Numbers (Comma Separated)');
                        const floorName = getVal('Floor Name');
                        if (floorName) {
                            blocksMap[blockName].floors.push({
                                floorName,
                                roomCount: parseInt(getVal('Rooms Count'), 10) || 0,
                                rooms: roomsString.split(',').map(rm => rm.trim()).filter(Boolean)
                            });
                        }
                    }
                    const list = Object.values(blocksMap);
                    setLegacyBlocksToUpload(list);
                    setParsedAllotmentRows([]);
                    if (list.length === 0) toast.warning('No valid block data found in file.');
                    return;
                }

                // New Room Allotment Excel format:
                // Person Type | Category | Block Name | Floor | Room No | (blank/Allot Count) | University | Individul room count
                setImportMode('allotment');
                const findCol = (candidates) => normHeaders.findIndex(h => candidates.includes(h));
                const personTypeIdx = findCol(['persontype', 'membertype', 'role', 'type', 'allotmentfor']);
                const categoryIdx = findCol(['category', 'hostelcategory', 'hostel']);
                const blockIdx = findCol(['blockname', 'block', 'building', 'buildingname']);
                const floorIdx = findCol(['floor', 'floorname']);
                const roomIdx = findCol(['roomno', 'roomnumber', 'room']);
                const uniIdx = findCol(['university', 'universityname']);
                const capIdx = findCol(['individulroomcount', 'individualroomcount', 'roomcount', 'capacity', 'capacityperroom', 'roomcapacity']);
                let countIdx = findCol(['count', 'allotcount', 'allottedcount', 'playerscount', 'playercount', 'slots', 'beds', 'requiredcount']);

                // Handle unnamed column 5 between Room No and University
                if (countIdx === -1 && roomIdx !== -1 && uniIdx === roomIdx + 2 && !normHeaders[roomIdx + 1]) {
                    countIdx = roomIdx + 1;
                }

                const parsed = [];
                for (let i = 1; i < matrix.length; i++) {
                    const arr = matrix[i];
                    if (!Array.isArray(arr) || !arr.some(c => cleanCell(c) !== '')) continue;
                    parsed.push({
                        row: i + 1,
                        personType: personTypeIdx !== -1 ? cleanCell(arr[personTypeIdx]) : '',
                        category: categoryIdx !== -1 ? cleanCell(arr[categoryIdx]) : '',
                        blockName: blockIdx !== -1 ? cleanCell(arr[blockIdx]) : '',
                        floor: floorIdx !== -1 ? cleanCell(arr[floorIdx]) : '',
                        roomNo: roomIdx !== -1 ? cleanCell(arr[roomIdx]) : '',
                        allotCount: countIdx !== -1 ? cleanCell(arr[countIdx]) : '',
                        university: uniIdx !== -1 ? cleanCell(arr[uniIdx]) : '',
                        individualRoomCount: capIdx !== -1 ? cleanCell(arr[capIdx]) : ''
                    });
                }

                setParsedAllotmentRows(parsed);
                setLegacyBlocksToUpload([]);
                if (parsed.length === 0) {
                    toast.warning('The selected file has no data rows.');
                }
            } catch (err) {
                console.error('Parse error:', err);
                toast.error('Could not parse file. Please upload a valid .xlsx, .xls, or .csv file.');
                setImportFile(null);
                setParsedAllotmentRows([]);
                setLegacyBlocksToUpload([]);
            }
        };
        reader.readAsArrayBuffer(file);
        e.target.value = '';
    };

    const handleExecuteImport = async () => {
        if (importMode === 'legacy') {
            if (legacyBlocksToUpload.length === 0) {
                toast.error('No valid block rows found to upload.');
                return;
            }
            setImporting(true);
            let successCount = 0;
            let errorCount = 0;
            for (const block of legacyBlocksToUpload) {
                try {
                    const response = await blocksAPI.create(block);
                    if (response.ok) successCount++;
                    else errorCount++;
                } catch {
                    errorCount++;
                }
            }
            setImporting(false);
            if (errorCount > 0) {
                toast.warning(`Upload finished: ${successCount} added, ${errorCount} failed (duplicates?)`);
            } else {
                toast.success(`Upload successful: ${successCount} blocks added`);
            }
            fetchBlocks();
            setImportModalOpen(false);
            return;
        }

        if (parsedAllotmentRows.length === 0) {
            toast.error('Please select a valid Excel or CSV file with room allotment rows.');
            return;
        }

        setImporting(true);
        try {
            const res = await blocksAPI.importAllotments({
                rows: parsedAllotmentRows,
                personType: importPersonType
            });
            const data = await res.json();
            if (res.ok && data.success) {
                setImportSummary(data.summary);
                toast.success(data.message || 'Blocks & room allotments imported successfully!');
                fetchBlocks();
            } else {
                toast.error(data.message || 'Failed to import block allotments');
            }
        } catch (err) {
            console.error('Import error:', err);
            toast.error('Server error while importing block allotments');
        } finally {
            setImporting(false);
        }
    };

    const handleDownloadUnmatchedExcel = () => {
        const unmatchedList = importSummary?.unmatched || [];
        if (unmatchedList.length === 0) {
            toast.info('No unmatched details to export.');
            return;
        }

        const dataToExport = unmatchedList.map((u, idx) => ({
            'S.No': idx + 1,
            'Row': u.row || idx + 2,
            'Category': u.category || '',
            'Block Name': u.blockName || '',
            'Floor': u.floor || '',
            'Room No': u.roomNo || '',
            'Allot Count': u.allotCount ?? '',
            'University': u.university || '',
            'Individul room count': u.individualRoomCount ?? '',
            'Reason': u.reason || 'University not found in Player Mapping'
        }));

        const worksheet = XLSX.utils.json_to_sheet(dataToExport);
        worksheet['!cols'] = [
            { wch: 6 },
            { wch: 8 },
            { wch: 16 },
            { wch: 16 },
            { wch: 16 },
            { wch: 12 },
            { wch: 14 },
            { wch: 44 },
            { wch: 22 },
            { wch: 38 }
        ];

        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, 'Unmatched Rooms');

        const fileBase = importFile?.name ? importFile.name.replace(/\.[^/.]+$/, '') : 'manage_blocks';
        const dateStr = new Date().toISOString().slice(0, 10);
        XLSX.writeFile(workbook, `${fileBase}_unmatched_${dateStr}.xlsx`);
        toast.success(`Exported ${dataToExport.length} unmatched row(s) to Excel!`);
    };

    const handleSyncRooms = async () => {
        setSyncingRooms(true);
        try {
            const res = await blocksAPI.syncRooms();
            if (res.ok) {
                const data = await res.json();
                toast.success(data.message || 'Rooms successfully synced!');
                fetchBlocks();
            } else {
                const err = await res.json().catch(() => ({}));
                toast.error(err.message || 'Failed to sync rooms');
            }
        } catch (error) {
            console.error('Error syncing rooms:', error);
            toast.error(error.message || 'Error connecting to server');
        } finally {
            setSyncingRooms(false);
        }
    };

    return (
        <Box sx={{ width: '100%' }}>
            <Box sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, justifyContent: 'space-between', alignItems: { xs: 'stretch', md: 'center' }, gap: 2, mb: 3 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: { xs: '100%', md: 'auto' }, gap: 1.5 }}>
                    <AnimatedText direction="down" duration={0.45}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1, sm: 1.5 } }}>
                            <HotelIcon sx={{ color: '#0b5299', fontSize: { xs: 26, sm: 30, md: 34 } }} />
                            <Typography variant="h5" sx={{ color: '#0b5299', fontWeight: '700', fontSize: { xs: '1.15rem', sm: '1.4rem', md: '1.75rem' } }}>
                                Manage Hostel Blocks
                            </Typography>
                        </Box>
                    </AnimatedText>

                    {/* On mobile: View Toggle stays in the SAME ROW as heading */}
                    <Box sx={{ display: { xs: 'flex', md: 'none' }, alignItems: 'center', gap: 0.5, bgcolor: '#ffffff', p: 0.4, borderRadius: 2, border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.04)', flexShrink: 0 }}>
                        <Tooltip title="Cards View">
                            <IconButton
                                size="small"
                                onClick={() => setViewMode('cards')}
                                sx={{
                                    p: 0.6,
                                    borderRadius: 1.5,
                                    bgcolor: viewMode === 'cards' ? '#0b5299' : 'transparent',
                                    color: viewMode === 'cards' ? '#ffffff' : '#64748b',
                                    boxShadow: viewMode === 'cards' ? '0 1px 3px rgba(11,82,153,0.3)' : 'none',
                                    '&:hover': {
                                        bgcolor: viewMode === 'cards' ? '#0b5299' : 'rgba(0,0,0,0.06)',
                                        color: viewMode === 'cards' ? '#ffffff' : '#0b5299'
                                    }
                                }}
                            >
                                <GridViewRoundedIcon sx={{ fontSize: 18 }} />
                            </IconButton>
                        </Tooltip>
                        <Tooltip title="Table View">
                            <IconButton
                                size="small"
                                onClick={() => setViewMode('table')}
                                sx={{
                                    p: 0.6,
                                    borderRadius: 1.5,
                                    bgcolor: viewMode === 'table' ? '#0b5299' : 'transparent',
                                    color: viewMode === 'table' ? '#ffffff' : '#64748b',
                                    boxShadow: viewMode === 'table' ? '0 1px 3px rgba(11,82,153,0.3)' : 'none',
                                    '&:hover': {
                                        bgcolor: viewMode === 'table' ? '#0b5299' : 'rgba(0,0,0,0.06)',
                                        color: viewMode === 'table' ? '#ffffff' : '#0b5299'
                                    }
                                }}
                            >
                                <TableRowsRoundedIcon sx={{ fontSize: 18 }} />
                            </IconButton>
                        </Tooltip>
                    </Box>
                </Box>

                <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center', width: { xs: '100%', md: 'auto' } }}>
                    {/* On desktop: View Toggle inline with actions */}
                    <Box sx={{ display: { xs: 'none', md: 'flex' }, alignItems: 'center', gap: 0.5, bgcolor: '#ffffff', p: 0.4, borderRadius: 2, border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                        <Tooltip title="Cards View">
                            <IconButton
                                size="small"
                                onClick={() => setViewMode('cards')}
                                sx={{
                                    p: 0.6,
                                    borderRadius: 1.5,
                                    bgcolor: viewMode === 'cards' ? '#0b5299' : 'transparent',
                                    color: viewMode === 'cards' ? '#ffffff' : '#64748b',
                                    boxShadow: viewMode === 'cards' ? '0 1px 3px rgba(11,82,153,0.3)' : 'none',
                                    '&:hover': {
                                        bgcolor: viewMode === 'cards' ? '#0b5299' : 'rgba(0,0,0,0.06)',
                                        color: viewMode === 'cards' ? '#ffffff' : '#0b5299'
                                    }
                                }}
                            >
                                <GridViewRoundedIcon sx={{ fontSize: 18 }} />
                            </IconButton>
                        </Tooltip>
                        <Tooltip title="Table View">
                            <IconButton
                                size="small"
                                onClick={() => setViewMode('table')}
                                sx={{
                                    p: 0.6,
                                    borderRadius: 1.5,
                                    bgcolor: viewMode === 'table' ? '#0b5299' : 'transparent',
                                    color: viewMode === 'table' ? '#ffffff' : '#64748b',
                                    boxShadow: viewMode === 'table' ? '0 1px 3px rgba(11,82,153,0.3)' : 'none',
                                    '&:hover': {
                                        bgcolor: viewMode === 'table' ? '#0b5299' : 'rgba(0,0,0,0.06)',
                                        color: viewMode === 'table' ? '#ffffff' : '#0b5299'
                                    }
                                }}
                            >
                                <TableRowsRoundedIcon sx={{ fontSize: 18 }} />
                            </IconButton>
                        </Tooltip>
                    </Box>

                    <Button
                        variant="outlined"
                        startIcon={syncingRooms ? <CircularProgress size={16} color="inherit" /> : <SyncIcon />}
                        disabled={syncingRooms}
                        onClick={handleSyncRooms}
                        sx={{
                            color: '#0b5299',
                            borderColor: '#0b5299',
                            fontWeight: 700,
                            textTransform: 'none',
                            '&:hover': { borderColor: '#083d73', bgcolor: '#eff6ff' },
                            flex: { xs: '1 1 auto', md: 'none' }
                        }}
                    >
                        {syncingRooms ? 'Syncing...' : 'Sync Rooms'}
                    </Button>
                    <Button variant="outlined" startIcon={<DownloadIcon />} onClick={handleDownloadTemplate} sx={{ color: '#0b5299', borderColor: '#0b5299', flex: { xs: '1 1 auto', md: 'none' } }}>
                        Template
                    </Button>
                    <Button variant="outlined" startIcon={<CloudUploadOutlinedIcon />} onClick={handleOpenImportModal} sx={{ color: '#d06c38', borderColor: '#d06c38', '&:hover': { borderColor: '#b95929', bgcolor: '#fff7ed' }, flex: { xs: '1 1 auto', md: 'none' } }}>
                        Upload Excel / CSV
                    </Button>
                    <Button variant="outlined" startIcon={<CategoryIcon />} onClick={() => setCategoryModalOpen(true)} sx={{ color: '#0b5299', borderColor: '#0b5299', flex: { xs: '1 1 auto', md: 'none' } }}>
                        Categories
                    </Button>
                    <Button variant="contained" startIcon={<AddIcon />} onClick={handleOpenAdd} sx={{ bgcolor: '#0b5299', '&:hover': { bgcolor: '#083d73' }, flex: { xs: '1 1 auto', md: 'none' } }}>
                        Add Block
                    </Button>
                </Box>
            </Box>

            {loading ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', mt: 5 }}>
                    <CircularProgress />
                </Box>
            ) : viewMode === 'cards' ? (
                <Box>
                    {blocks.length === 0 ? (
                        <Paper sx={{ py: 6, textAlign: 'center', color: '#64748b', borderRadius: 2.5, border: '1px solid #e2e8f0', boxShadow: 'none' }}>
                            <HotelIcon sx={{ fontSize: 48, color: '#cbd5e1', mb: 1 }} />
                            <Typography sx={{ fontWeight: 600, color: '#475569' }}>
                                No blocks found. Add one to get started.
                            </Typography>
                        </Paper>
                    ) : (
                        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(3, minmax(0, 1fr))' }, gap: 2.5, width: '100%', minWidth: 0 }}>
                            {blocks.map((b, index) => {
                                const totalRooms = b.floors ? b.floors.reduce((acc, f) => acc + f.roomCount, 0) : b.totalRooms || 0;
                                const floorCount = b.floors ? b.floors.length : 0;
                                return (
                                    <AnimatedCard key={b._id} delay={Math.min(index * 0.05, 0.25)} style={{ height: '100%', width: '100%', minWidth: 0 }}>
                                            <Card
                                                variant="outlined"
                                                sx={{
                                                    height: '100%',
                                                    width: '100%',
                                                    minWidth: 0,
                                                    p: '0 !important',
                                                    boxSizing: 'border-box',
                                                    borderRadius: 2.5,
                                                    border: '1px solid #e2e8f0',
                                                    boxShadow: '0 2px 8px rgba(0,0,0,0.03)',
                                                    transition: 'all 0.2s ease',
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                    '&:hover': {
                                                        boxShadow: '0 8px 20px rgba(11,82,153,0.1)',
                                                        borderColor: '#93c5fd'
                                                    }
                                                }}
                                            >
                                                <CardContent sx={{ p: 2.5, flex: 1, display: 'flex', flexDirection: 'column', gap: 1.5, '&:last-child': { pb: 2.5 } }}>
                                                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 1 }}>
                                                        <Box>
                                                            <Typography sx={{ fontWeight: 700, color: '#0f172a', fontSize: '1.05rem', lineHeight: 1.3 }}>
                                                                {b.name}
                                                            </Typography>
                                                            <Chip
                                                                label={b.block}
                                                                size="small"
                                                                sx={{
                                                                    mt: 0.8,
                                                                    fontWeight: 600,
                                                                    fontSize: '0.75rem',
                                                                    bgcolor: b.block === 'Boys Hostel' ? '#eff6ff' : b.block === 'Girls Hostel' ? '#fdf2f8' : '#f8fafc',
                                                                    color: b.block === 'Boys Hostel' ? '#1d4ed8' : b.block === 'Girls Hostel' ? '#be185d' : '#334155',
                                                                    border: '1px solid',
                                                                    borderColor: b.block === 'Boys Hostel' ? '#bfdbfe' : b.block === 'Girls Hostel' ? '#fbcfe8' : '#cbd5e1'
                                                                }}
                                                            />
                                                        </Box>
                                                        <Box sx={{ display: 'flex', gap: 0.5 }}>
                                                            <IconButton size="small" color="primary" onClick={() => handleEdit(b)} sx={{ bgcolor: '#eff6ff', '&:hover': { bgcolor: '#dbeafe' } }}>
                                                                <EditIcon sx={{ fontSize: 18 }} />
                                                            </IconButton>
                                                            <IconButton size="small" color="error" onClick={() => handleDelete(b._id)} sx={{ bgcolor: '#fef2f2', '&:hover': { bgcolor: '#fee2e2' } }}>
                                                                <DeleteIcon sx={{ fontSize: 18 }} />
                                                            </IconButton>
                                                        </Box>
                                                    </Box>

                                                    <Box sx={{ bgcolor: '#f8fafc', p: 1.5, borderRadius: 2, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
                                                        <Box>
                                                            <Typography variant="caption" sx={{ color: '#64748b', display: 'block', fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                                                                Floors
                                                            </Typography>
                                                            <Typography sx={{ fontWeight: 700, color: '#1e293b', fontSize: '1rem' }}>
                                                                {floorCount}
                                                            </Typography>
                                                        </Box>
                                                        <Box>
                                                            <Typography variant="caption" sx={{ color: '#64748b', display: 'block', fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                                                                Total Rooms
                                                            </Typography>
                                                            <Typography sx={{ fontWeight: 700, color: '#0b5299', fontSize: '1rem' }}>
                                                                {totalRooms}
                                                            </Typography>
                                                        </Box>
                                                    </Box>

                                                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.6, fontSize: '0.85rem', pt: 0.5, borderTop: '1px solid #f1f5f9' }}>
                                                        <Typography variant="body2" sx={{ color: '#475569', display: 'flex', alignItems: 'center', gap: 1 }}>
                                                            <strong style={{ color: '#1e293b' }}>Incharge:</strong> {b.incharge || b.warden || 'N/A'}
                                                        </Typography>
                                                        <Typography variant="body2" sx={{ color: '#475569', display: 'flex', alignItems: 'center', gap: 1 }}>
                                                            <strong style={{ color: '#1e293b' }}>Contact:</strong> {b.inchargeContact || b.wardenContact || 'N/A'}
                                                        </Typography>
                                                    </Box>
                                                </CardContent>
                                            </Card>
                                        </AnimatedCard>
                                    );
                                })}
                            </Box>
                    )}
                </Box>
            ) : (
                <TableContainer component={Paper} sx={{ borderRadius: 2, boxShadow: '0 4px 12px rgba(0,0,0,0.05)', overflowX: 'auto', width: '100%' }}>
                    <Table sx={{ minWidth: 650 }}>
                        <TableHead sx={{ bgcolor: '#f8fafc' }}>
                            <TableRow>
                                <TableCell><b>Category</b></TableCell>
                                <TableCell><b>Block Name</b></TableCell>
                                <TableCell><b>Incharge</b></TableCell>
                                <TableCell><b>Contact</b></TableCell>
                                <TableCell><b>Floors</b></TableCell>
                                <TableCell><b>Rooms</b></TableCell>
                                <TableCell><b>Actions</b></TableCell>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {blocks.map((b) => (
                                <TableRow key={b._id}>
                                    <TableCell>{b.block}</TableCell>
                                    <TableCell>{b.name}</TableCell>
                                    <TableCell>{b.incharge || b.warden || 'N/A'}</TableCell>
                                    <TableCell>{b.inchargeContact || b.wardenContact || 'N/A'}</TableCell>
                                    <TableCell>{b.floors ? b.floors.length : 0}</TableCell>
                                    <TableCell>
                                        {b.floors ? b.floors.reduce((acc, f) => acc + f.roomCount, 0) : b.totalRooms || 0}
                                    </TableCell>
                                    <TableCell>
                                        <IconButton color="primary" onClick={() => handleEdit(b)} sx={{ mr: 1 }}>
                                            <EditIcon />
                                        </IconButton>
                                        <IconButton color="error" onClick={() => handleDelete(b._id)}>
                                            <DeleteIcon />
                                        </IconButton>
                                    </TableCell>
                                </TableRow>
                            ))}
                            {blocks.length === 0 && (
                                <TableRow>
                                    <TableCell colSpan={7} align="center" sx={{ py: 3, color: 'text.secondary' }}>
                                        No blocks found. Add one to get started.
                                    </TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                </TableContainer>
            )}

            <Dialog open={open} onClose={handleClose} maxWidth="sm" fullWidth>
                <DialogTitle>{editId ? 'Edit Block' : 'Add New Block'}</DialogTitle>
                <form onSubmit={handleSubmit}>
                    <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center' }}>
                            <TextField
                                select
                                label="Category / Building"
                                name="block"
                                value={formData.block || ''}
                                onChange={handleChange}
                                required
                                fullWidth
                                sx={{
                                    flex: 1,
                                    '& .MuiOutlinedInput-root': {
                                        height: '56px'
                                    }
                                }}
                            >
                                {categories.map((cat) => (
                                    <MenuItem key={cat._id || cat.name} value={cat.name}>
                                        {cat.name}
                                    </MenuItem>
                                ))}
                                {categories.length === 0 && (
                                    <MenuItem disabled value="">
                                        No categories found. Click 'Add Category' to create one.
                                    </MenuItem>
                                )}
                            </TextField>
                            <Tooltip title="Manage / Add Categories">
                                <Button
                                    variant="outlined"
                                    onClick={() => setCategoryModalOpen(true)}
                                    sx={{
                                        minWidth: { xs: '44px', sm: '135px' },
                                        height: '56px',
                                        borderRadius: 1,
                                        borderColor: '#cbd5e1',
                                        color: '#0b5299',
                                        textTransform: 'none',
                                        fontWeight: 600,
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        gap: 0.5,
                                        flexShrink: 0,
                                        whiteSpace: 'nowrap',
                                        boxSizing: 'border-box',
                                        '&:hover': {
                                            borderColor: '#0b5299',
                                            bgcolor: 'rgba(11, 82, 153, 0.04)'
                                        }
                                    }}
                                >
                                    <AddIcon fontSize="small" />
                                    <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>Add Category</Box>
                                </Button>
                            </Tooltip>
                        </Box>
                        <TextField label="Block Name (e.g. Boys Hostel Block A)" name="name" value={formData.name} onChange={handleChange} required fullWidth />

                        <TextField label="Number of Floors" name="floorCount" type="number" value={formData.floorCount} onChange={handleChange} fullWidth slotProps={{ htmlInput: { min: 1, max: 20 } }} />

                        {formData.floors.map((floor, index) => (
                            <Box key={index} component="fieldset" sx={{ mt: 1, p: 2, borderRadius: 2, border: '1px solid #cbd5e1', bgcolor: '#f8fafc', width: '100%', boxSizing: 'border-box', mx: 0, minWidth: 0 }}>
                                <legend style={{ padding: '0 8px', color: '#0f172a', fontWeight: 'bold', fontSize: '0.9rem' }}>
                                    Floor {index + 1}
                                </legend>
                                <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2, width: '100%' }}>
                                    <TextField size="small" label="Floor Name (e.g. Ground Floor)" value={floor.floorName} onChange={(e) => handleFloorChange(index, 'floorName', e.target.value)} fullWidth />
                                    <TextField size="small" label="Rooms Count" type="number" value={floor.roomCount} onChange={(e) => handleFloorChange(index, 'roomCount', e.target.value)} fullWidth />
                                    <Box sx={{ gridColumn: 'span 2' }}>
                                        <TextField size="small" label="Room Numbers (Comma Separated)" placeholder="e.g. 101, 102, 103" value={floor.roomsString} onChange={(e) => handleFloorChange(index, 'roomsString', e.target.value)} fullWidth multiline rows={2} />
                                    </Box>
                                </Box>
                            </Box>
                        ))}

                        <Box sx={{ borderTop: '1px solid #e2e8f0', my: 1, pt: 2, display: 'flex', flexDirection: 'column', gap: 2 }}>
                            <Typography variant="subtitle2" sx={{ color: '#0f172a', fontWeight: 'bold' }}>Additional Details</Typography>
                            <TextField label="Incharge Name" name="warden" value={formData.warden} onChange={handleChange} fullWidth />
                            <TextField label="Incharge Contact" name="wardenContact" value={formData.wardenContact} onChange={handleChange} fullWidth />
                            <TextField label="Capacity Per Room" name="capacityPerRoom" type="number" value={formData.capacityPerRoom} onChange={handleChange} fullWidth />
                        </Box>
                    </DialogContent>
                    <DialogActions sx={{ p: 2, pt: 0 }}>
                        <Button onClick={handleClose}>Cancel</Button>
                        <Button type="submit" variant="contained" sx={{ bgcolor: '#0b5299' }}>{editId ? 'Update Block' : 'Add Block'}</Button>
                    </DialogActions>
                </form>
            </Dialog>

            {/* Category Management Dialog */}
            <Dialog
                open={categoryModalOpen}
                onClose={() => setCategoryModalOpen(false)}
                maxWidth="xs"
                fullWidth
                slotProps={{ paper: { sx: { borderRadius: 3, p: 1 } } }}
            >
                <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', pb: 1 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <CategoryIcon sx={{ color: '#0b5299', fontSize: 24 }} />
                        <Typography variant="h6" sx={{ fontWeight: 700, color: '#0f172a', fontSize: '1.1rem' }}>
                            Manage Categories
                        </Typography>
                    </Box>
                    <IconButton size="small" onClick={() => setCategoryModalOpen(false)}>
                        <CloseIcon fontSize="small" />
                    </IconButton>
                </DialogTitle>
                <DialogContent sx={{ pt: 1 }}>
                    <Typography variant="body2" sx={{ color: '#64748b', mb: 2 }}>
                        Add or manage building / hostel categories. Saved directly to the database and dynamically loaded everywhere.
                    </Typography>

                    {/* Add New Category Input */}
                    <Box component="form" onSubmit={handleAddCategory} sx={{ display: 'flex', gap: 1, mb: 2.5 }}>
                        <TextField
                            size="small"
                            fullWidth
                            placeholder="e.g. Deluxe Hostel, Block C..."
                            value={newCategoryName}
                            onChange={(e) => setNewCategoryName(e.target.value)}
                            disabled={savingCategory}
                            autoFocus
                        />
                        <Button
                            type="submit"
                            variant="contained"
                            disabled={savingCategory || !newCategoryName.trim()}
                            sx={{ bgcolor: '#0b5299', '&:hover': { bgcolor: '#083d73' }, textTransform: 'none', px: 2, flexShrink: 0 }}
                        >
                            {savingCategory ? <CircularProgress size={18} color="inherit" /> : 'Add'}
                        </Button>
                    </Box>

                    <Typography variant="caption" sx={{ color: '#475569', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, display: 'block', mb: 1 }}>
                        Existing Categories ({categories.length})
                    </Typography>

                    {/* Category List */}
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, maxHeight: '260px', overflowY: 'auto', pr: 0.5 }}>
                        {categories.map((cat) => (
                            <Box
                                key={cat._id || cat.name}
                                sx={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    p: 1.2,
                                    px: 1.5,
                                    bgcolor: '#f8fafc',
                                    borderRadius: 2,
                                    border: '1px solid #e2e8f0'
                                }}
                            >
                                <Typography sx={{ fontWeight: 600, color: '#1e293b', fontSize: '0.9rem' }}>
                                    {cat.name}
                                </Typography>
                                <IconButton
                                    size="small"
                                    color="error"
                                    onClick={() => handleDeleteCategory(cat)}
                                    title="Delete Category"
                                    sx={{ '&:hover': { bgcolor: '#fee2e2' } }}
                                >
                                    <DeleteIcon sx={{ fontSize: 18 }} />
                                </IconButton>
                            </Box>
                        ))}
                        {categories.length === 0 && (
                            <Typography variant="body2" sx={{ color: '#94a3b8', textAlign: 'center', py: 2 }}>
                                No categories found. Add one above.
                            </Typography>
                        )}
                    </Box>
                </DialogContent>
                <DialogActions sx={{ p: 2, pt: 1 }}>
                    <Button onClick={() => setCategoryModalOpen(false)} variant="contained" sx={{ bgcolor: '#0b5299', textTransform: 'none' }}>
                        Done
                    </Button>
                </DialogActions>
            </Dialog>

            {/* Upload Excel / CSV Modal (Blocks + Player Mapping Room Allotment) */}
            <Dialog open={importModalOpen} onClose={() => !importing && setImportModalOpen(false)} maxWidth="md" fullWidth>
                <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 700 }}>
                    Upload Hostel Blocks &amp; Room Allotment (Excel / CSV)
                    <IconButton size="small" onClick={() => !importing && setImportModalOpen(false)}>
                        <CloseIcon />
                    </IconButton>
                </DialogTitle>
                <DialogContent dividers>
                    <Alert severity="info" sx={{ mb: 2 }}>
                        Supported columns: <b>Person Type</b> (optional), <b>Category</b>, <b>Block Name</b>, <b>Floor</b>, <b>Room No</b>, <b>Allot Count</b> (optional), <b>University</b>, <b>Individul room count</b>.
                        Universities are matched against <b>Player Mapping</b> and allotted into <b>Accommodation</b> automatically.
                    </Alert>

                    {/* Person Type Selection */}
                    <Box sx={{ mb: 2 }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#334155', mb: 1 }}>
                            Select Room Allotment For *
                        </Typography>
                        <Box sx={{ display: 'flex', gap: 1.5 }}>
                            <Button
                                type="button"
                                fullWidth
                                disabled={importing}
                                variant={importPersonType === 'Player' ? 'contained' : 'outlined'}
                                onClick={() => setImportPersonType('Player')}
                                sx={{
                                    py: 1.1,
                                    borderRadius: 2,
                                    textTransform: 'none',
                                    fontWeight: 700,
                                    bgcolor: importPersonType === 'Player' ? '#0b5299' : 'transparent',
                                    color: importPersonType === 'Player' ? '#ffffff' : '#0b5299',
                                    borderColor: '#0b5299',
                                    '&:hover': {
                                        bgcolor: importPersonType === 'Player' ? '#083d73' : '#eff6ff',
                                        borderColor: '#083d73'
                                    }
                                }}
                            >
                                Players
                            </Button>
                            <Button
                                type="button"
                                fullWidth
                                disabled={importing}
                                variant={importPersonType === 'Coach' ? 'contained' : 'outlined'}
                                onClick={() => setImportPersonType('Coach')}
                                sx={{
                                    py: 1.1,
                                    borderRadius: 2,
                                    textTransform: 'none',
                                    fontWeight: 700,
                                    bgcolor: importPersonType === 'Coach' ? '#0b5299' : 'transparent',
                                    color: importPersonType === 'Coach' ? '#ffffff' : '#0b5299',
                                    borderColor: '#0b5299',
                                    '&:hover': {
                                        bgcolor: importPersonType === 'Coach' ? '#083d73' : '#eff6ff',
                                        borderColor: '#083d73'
                                    }
                                }}
                            >
                                Coaches / Managers
                            </Button>
                        </Box>
                    </Box>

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
                            {importFile ? importFile.name : `Click to choose Excel (.xlsx, .xls) or CSV (.csv) for ${importPersonType === 'Coach' ? 'Coaches / Managers' : 'Players'}`}
                        </Typography>
                        <Typography variant="caption" sx={{ color: '#64748b', display: 'block', mt: 0.5 }}>
                            {importFile
                                ? importMode === 'legacy'
                                    ? `${(importFile.size / 1024).toFixed(1)} KB • ${legacyBlocksToUpload.length} block(s) detected (Legacy CSV)`
                                    : `${(importFile.size / 1024).toFixed(1)} KB • ${parsedAllotmentRows.length} row(s) detected`
                                : 'Expected columns: Person Type | Category | Block Name | Floor | Room No | Allot Count | University | Individul room count'}
                        </Typography>
                    </Box>

                    {/* Preview Table */}
                    {importMode === 'allotment' && parsedAllotmentRows.length > 0 && !importSummary && (
                        <Box sx={{ mt: 2.5 }}>
                            <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1, color: '#334155' }}>
                                Preview (showing {Math.min(10, parsedAllotmentRows.length)} of {parsedAllotmentRows.length} rows):
                            </Typography>
                            <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 280 }}>
                                <Table size="small" stickyHeader>
                                    <TableHead>
                                        <TableRow>
                                            <TableCell sx={{ fontWeight: 700 }}>Person Type</TableCell>
                                            <TableCell sx={{ fontWeight: 700 }}>Category</TableCell>
                                            <TableCell sx={{ fontWeight: 700 }}>Block Name</TableCell>
                                            <TableCell sx={{ fontWeight: 700 }}>Floor</TableCell>
                                            <TableCell sx={{ fontWeight: 700 }}>Room No</TableCell>
                                            <TableCell sx={{ fontWeight: 700 }}>Count</TableCell>
                                            <TableCell sx={{ fontWeight: 700 }}>University</TableCell>
                                            <TableCell sx={{ fontWeight: 700 }}>Room Capacity</TableCell>
                                        </TableRow>
                                    </TableHead>
                                    <TableBody>
                                        {parsedAllotmentRows.slice(0, 10).map((row, idx) => (
                                            <TableRow key={idx}>
                                                <TableCell>
                                                    <Chip
                                                        label={row.personType || importPersonType}
                                                        size="small"
                                                        sx={{
                                                            height: 20,
                                                            fontSize: '11px',
                                                            fontWeight: 700,
                                                            bgcolor: (row.personType || importPersonType).toLowerCase().includes('coach') ? '#fef3c7' : '#eff6ff',
                                                            color: (row.personType || importPersonType).toLowerCase().includes('coach') ? '#b45309' : '#0b5299'
                                                        }}
                                                    />
                                                </TableCell>
                                                <TableCell>{row.category || '—'}</TableCell>
                                                <TableCell>{row.blockName || '—'}</TableCell>
                                                <TableCell>{row.floor || '—'}</TableCell>
                                                <TableCell sx={{ fontWeight: 600 }}>{row.roomNo || '—'}</TableCell>
                                                <TableCell>{row.allotCount || '—'}</TableCell>
                                                <TableCell>{row.university || '—'}</TableCell>
                                                <TableCell>{row.individualRoomCount || '—'}</TableCell>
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
                                Room Allotment &amp; Block Summary
                            </Typography>
                            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 1.5, mb: 2 }}>
                                <Paper variant="outlined" sx={{ p: 1.5, textAlign: 'center', bgcolor: '#f0fdf4' }}>
                                    <Typography variant="h6" sx={{ fontWeight: 700, color: '#15803d' }}>
                                        {(importSummary.blocksCreatedCount || 0) + (importSummary.blocksUpdatedCount || 0)}
                                    </Typography>
                                    <Typography variant="caption" sx={{ color: '#166534' }}>Blocks Synced</Typography>
                                </Paper>
                                <Paper variant="outlined" sx={{ p: 1.5, textAlign: 'center', bgcolor: '#eff6ff' }}>
                                    <Typography variant="h6" sx={{ fontWeight: 700, color: '#0b5299' }}>
                                        {importSummary.matchedUniversitiesCount || 0}
                                    </Typography>
                                    <Typography variant="caption" sx={{ color: '#1e40af' }}>Matched Universities</Typography>
                                </Paper>
                                <Paper variant="outlined" sx={{ p: 1.5, textAlign: 'center', bgcolor: '#ecfdf5' }}>
                                    <Typography variant="h6" sx={{ fontWeight: 700, color: '#047857' }}>
                                        {importSummary.playersAllottedCount || 0}
                                    </Typography>
                                    <Typography variant="caption" sx={{ color: '#065f46' }}>Players Allotted</Typography>
                                </Paper>
                                <Paper variant="outlined" sx={{ p: 1.5, textAlign: 'center', bgcolor: '#fef3c7' }}>
                                    <Typography variant="h6" sx={{ fontWeight: 700, color: '#b45309' }}>
                                        {importSummary.coachesAllottedCount || 0}
                                    </Typography>
                                    <Typography variant="caption" sx={{ color: '#92400e' }}>Coaches Allotted</Typography>
                                </Paper>
                                <Paper variant="outlined" sx={{ p: 1.5, textAlign: 'center', bgcolor: '#f8fafc' }}>
                                    <Typography variant="h6" sx={{ fontWeight: 700, color: '#334155' }}>
                                        {importSummary.plansSavedCount || 0}
                                    </Typography>
                                    <Typography variant="caption" sx={{ color: '#475569' }}>Room Plans Saved</Typography>
                                </Paper>
                                <Paper variant="outlined" sx={{ p: 1.5, textAlign: 'center', bgcolor: '#fffbeb' }}>
                                    <Typography variant="h6" sx={{ fontWeight: 700, color: '#b45309' }}>
                                        {importSummary.unmatchedCount || 0}
                                    </Typography>
                                    <Typography variant="caption" sx={{ color: '#92400e' }}>Unmatched Rows</Typography>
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
                                            Unmatched Universities ({importSummary.unmatched.length} row{importSummary.unmatched.length === 1 ? '' : 's'} not found in Player Mapping):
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
                                    <Box sx={{ maxHeight: 160, overflowY: 'auto', pr: 0.5 }}>
                                        {importSummary.unmatched.slice(0, 10).map((u, i) => (
                                            <Typography key={i} variant="caption" sx={{ display: 'block', color: '#78350f', lineHeight: 1.6 }}>
                                                Row {u.row}: <strong>{u.university || '(Blank University)'}</strong> — {u.blockName} / {u.floor} / Room {u.roomNo} ({u.reason})
                                            </Typography>
                                        ))}
                                        {importSummary.unmatched.length > 10 && (
                                            <Typography variant="caption" sx={{ color: '#b45309', fontStyle: 'italic', display: 'block', mt: 0.5 }}>
                                                + {importSummary.unmatched.length - 10} more unmatched row(s) (click "Download Excel" to get all rows)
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
                                disabled={importing || (importMode === 'legacy' ? legacyBlocksToUpload.length === 0 : parsedAllotmentRows.length === 0)}
                                sx={{ bgcolor: '#0b5299', textTransform: 'none', fontWeight: 600 }}
                            >
                                {importing
                                    ? <CircularProgress size={20} color="inherit" />
                                    : importMode === 'legacy'
                                        ? `Upload ${legacyBlocksToUpload.length} Block(s)`
                                        : `Import & Allot ${parsedAllotmentRows.length} Row(s)`}
                            </Button>
                        )}
                    </Box>
                </DialogActions>
            </Dialog>
        </Box>
    );
};

export default ManageBlocks;
