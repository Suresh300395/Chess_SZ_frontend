import React, { useState, useEffect, useCallback } from 'react';
import { Box, Typography } from '@mui/material';
import GroupsIcon from '@mui/icons-material/Groups';
import EmojiEventsIcon from '@mui/icons-material/EmojiEvents';
import DashboardIcon from '@mui/icons-material/Dashboard';
import io from 'socket.io-client';
import { registrationAPI, paymentAPI, SOCKET_URL } from '../../utils/api';
import { computePaidFoodTotals } from '../../utils/paymentSummary';
import { AnimatedText } from '../animations';
import { AdminMetricCardGrid, FoodCollectionCardGrid } from './common/FoodMetricsCards';

const Dashboard = () => {
    const [totalPlayers, setTotalPlayers] = useState(0);
    const [totalTeams, setTotalTeams] = useState(0);
    const [foodMetrics, setFoodMetrics] = useState({
        onlinePaidTotal: 0,
        onlinePaidCount: 0,
        offlinePaidTotal: 0,
        offlinePaidCount: 0,
        combinedPaidTotal: 0,
        combinedPaidCount: 0
    });

    const fetchDashboardStats = useCallback(async () => {
        try {
            const [regRes, payRes] = await Promise.all([
                registrationAPI.getAll(),
                paymentAPI.getAll()
            ]);

            if (regRes.ok) {
                const data = await regRes.json();
                const regs = Array.isArray(data) ? data : [];
                setTotalTeams(regs.length);
                const playersCount = regs.reduce(
                    (sum, reg) => sum + (Array.isArray(reg.players) ? reg.players.length : 0),
                    0
                );
                setTotalPlayers(playersCount);
            }

            if (payRes.ok) {
                const payData = await payRes.json();
                setFoodMetrics(computePaidFoodTotals(payData));
            }
        } catch (error) {
            console.error('Error fetching dashboard stats:', error);
        }
    }, []);

    useEffect(() => {
        let active = true;
        (async () => {
            if (active) await fetchDashboardStats();
        })();

        const socket = io(SOCKET_URL);
        const handleRefresh = () => fetchDashboardStats();

        socket.on('dataUpdated', handleRefresh);
        socket.on('paymentUpdated', handleRefresh);
        socket.on('foodTokenUpdated', handleRefresh);
        socket.on('universityUpdated', handleRefresh);

        return () => {
            active = false;
            socket.disconnect();
        };
    }, [fetchDashboardStats]);

    const overviewCards = [
        {
            title: 'Total Players',
            count: totalPlayers,
            subtitle: 'Enrolled Chess Players',
            badge: 'Participants',
            icon: <GroupsIcon sx={{ fontSize: 26, color: '#ffffff' }} />,
            bgIcon: <GroupsIcon sx={{ fontSize: 90, color: '#0b5299' }} />,
            gradient: 'linear-gradient(135deg, #0b5299 0%, #1e40af 100%)',
            shadow: 'rgba(11, 82, 153, 0.22)',
            bgGradient: 'linear-gradient(145deg, #ffffff 0%, #f0f7ff 100%)',
            borderColor: '#e2e8f0',
            hoverBorder: '#93c5fd',
            badgeBg: '#eff6ff',
            badgeColor: '#1d4ed8'
        },
        {
            title: 'Total Universities',
            count: totalTeams,
            subtitle: 'Registered Universities',
            badge: 'Institutions',
            icon: <EmojiEventsIcon sx={{ fontSize: 26, color: '#ffffff' }} />,
            bgIcon: <EmojiEventsIcon sx={{ fontSize: 90, color: '#d06c38' }} />,
            gradient: 'linear-gradient(135deg, #d06c38 0%, #ea580c 100%)',
            shadow: 'rgba(208, 108, 56, 0.22)',
            bgGradient: 'linear-gradient(145deg, #ffffff 0%, #fffbf7 100%)',
            borderColor: '#e2e8f0',
            hoverBorder: '#fed7aa',
            badgeBg: '#fff7ed',
            badgeColor: '#c2410c'
        }
    ];

    return (
        <Box sx={{ width: '100%' }}>
            <AnimatedText direction="down" delay={0.02}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1 }}>
                    <DashboardIcon sx={{ color: '#0b5299', fontSize: { xs: 28, md: 34 } }} />
                    <Typography variant="h5" sx={{ color: '#0b5299', fontWeight: '700', fontSize: { xs: '1.25rem', md: '2rem' } }}>
                        Welcome to Admin Dashboard
                    </Typography>
                </Box>
            </AnimatedText>
            <AnimatedText delay={0.06}>
                <Typography sx={{ color: 'text.secondary', mb: 4 }}>
                    Select an option from the sidebar to view details, manage registrations and organize the tournament.
                </Typography>
            </AnimatedText>

            <AdminMetricCardGrid cards={overviewCards} lgCols={2} baseDelay={0} mb={3} />
            <FoodCollectionCardGrid metrics={foodMetrics} baseDelay={0.14} mb={4} />
        </Box>
    );
};

export default Dashboard;
