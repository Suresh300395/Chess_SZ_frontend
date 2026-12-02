import React from 'react';
import { Box, Typography, Card, CardContent, Chip } from '@mui/material';
import RestaurantMenuIcon from '@mui/icons-material/RestaurantMenu';
import StorefrontIcon from '@mui/icons-material/Storefront';
import CreditCardIcon from '@mui/icons-material/CreditCard';
import { AnimatedCard } from '../../animations';

export const AdminMetricCardGrid = ({ cards = [], lgCols = 3, baseDelay = 0, mb = 3 }) => {
    const isDense = lgCols >= 5;
    return (
        <Box
            sx={{
                display: 'grid',
                gridTemplateColumns: {
                    xs: 'minmax(0, 1fr)',
                    sm: 'repeat(2, minmax(0, 1fr))',
                    md: isDense ? 'repeat(3, minmax(0, 1fr))' : 'repeat(2, minmax(0, 1fr))',
                    lg: `repeat(${lgCols}, minmax(0, 1fr))`
                },
                gap: isDense ? { xs: 1.5, sm: 2, lg: 1.5, xl: 2 } : { xs: 1.5, sm: 2, lg: 2.5 },
                width: '100%',
                maxWidth: '100%',
                minWidth: 0,
                boxSizing: 'border-box',
                mb
            }}
        >
            {cards.map((stat, index) => (
                <AnimatedCard key={stat.title} delay={baseDelay + index * 0.06} style={{ height: '100%', width: '100%', minWidth: 0 }}>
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
                        <Box
                            sx={{
                                position: 'absolute',
                                right: -8,
                                bottom: -8,
                                opacity: 0.04,
                                pointerEvents: 'none',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center'
                            }}
                        >
                            {stat.bgIcon}
                        </Box>

                        <CardContent
                            sx={{
                                p: isDense ? { xs: 2, lg: 1.5, xl: 2 } : { xs: 2, sm: 2.25 },
                                '&:last-child': { pb: isDense ? { xs: 2, lg: 1.5, xl: 2 } : { xs: 2, sm: 2.25 } },
                                height: '100%',
                                display: 'flex',
                                flexDirection: 'column',
                                justifyContent: 'space-between',
                                boxSizing: 'border-box',
                                position: 'relative',
                                zIndex: 1
                            }}
                        >
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 0.75, mb: 1.15 }}>
                                <Typography
                                    variant="caption"
                                    sx={{
                                        color: '#64748b',
                                        fontWeight: 700,
                                        fontSize: isDense ? { xs: '0.72rem', lg: '0.65rem', xl: '0.72rem' } : '0.74rem',
                                        letterSpacing: '0.35px',
                                        textTransform: 'uppercase',
                                        lineHeight: 1.25,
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
                                        fontSize: isDense ? { xs: '0.7rem', lg: '0.62rem', xl: '0.68rem' } : '0.72rem',
                                        height: isDense ? { xs: 22, lg: 20, xl: 22 } : 22,
                                        borderRadius: '6px',
                                        flexShrink: 0,
                                        '& .MuiChip-label': { px: isDense ? 0.75 : 1 }
                                    }}
                                />
                            </Box>

                            <Box sx={{ display: 'flex', alignItems: 'center', gap: isDense ? { xs: 1.5, lg: 1.1, xl: 1.5 } : { xs: 1.5, sm: 2 }, mb: 1.15, minWidth: 0 }}>
                                <Box
                                    sx={{
                                        width: isDense ? { xs: 44, lg: 38, xl: 46 } : { xs: 46, sm: 52 },
                                        height: isDense ? { xs: 44, lg: 38, xl: 46 } : { xs: 46, sm: 52 },
                                        borderRadius: '12px',
                                        background: stat.gradient,
                                        boxShadow: `0 4px 12px ${stat.shadow}`,
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        flexShrink: 0,
                                        transition: 'transform 0.2s',
                                        '&:hover': { transform: 'scale(1.05)' }
                                    }}
                                >
                                    {stat.icon}
                                </Box>

                                <Box sx={{ minWidth: 0, flex: 1 }}>
                                    <Typography
                                        sx={{
                                            fontWeight: 800,
                                            color: '#0f172a',
                                            fontSize: isDense
                                                ? { xs: '1.55rem', sm: '1.75rem', lg: '1.28rem', xl: '1.58rem' }
                                                : { xs: '1.65rem', sm: '1.95rem', md: '2.05rem' },
                                            lineHeight: 1.1,
                                            whiteSpace: 'nowrap'
                                        }}
                                    >
                                        {stat.count}
                                    </Typography>
                                </Box>
                            </Box>

                            <Typography
                                variant="caption"
                                sx={{
                                    color: '#94a3b8',
                                    fontSize: isDense ? { xs: '0.78rem', lg: '0.68rem', xl: '0.75rem' } : '0.8rem',
                                    fontWeight: 500,
                                    display: 'block',
                                    lineHeight: 1.3
                                }}
                            >
                                {stat.subtitle}
                            </Typography>
                        </CardContent>
                    </Card>
                </AnimatedCard>
            ))}
        </Box>
    );
};

export const FoodCollectionCardGrid = ({ leadingCards = [], metrics = {}, lgCols = 3, baseDelay = 0.14, mb = 3 }) => {
    const foodCards = [
        {
            title: 'Food Token Total Collected (Offline + Online)',
            count: `₹${(Number(metrics.combinedPaidTotal) || 0).toLocaleString('en-IN')}`,
            subtitle: `${metrics.combinedPaidCount || 0} Paid Collections (Online & Offline Desk)`,
            badge: 'Paid Total',
            icon: <RestaurantMenuIcon sx={{ fontSize: 26, color: '#ffffff' }} />,
            bgIcon: <RestaurantMenuIcon sx={{ fontSize: 90, color: '#0b5299' }} />,
            gradient: 'linear-gradient(135deg, #0b5299 0%, #1e40af 100%)',
            shadow: 'rgba(11, 82, 153, 0.22)',
            bgGradient: 'linear-gradient(145deg, #ffffff 0%, #f0f7ff 100%)',
            borderColor: '#e2e8f0',
            hoverBorder: '#93c5fd',
            badgeBg: '#eff6ff',
            badgeColor: '#1d4ed8'
        },
        {
            title: 'Food Token Collected (Offline Paid)',
            count: `₹${(Number(metrics.offlinePaidTotal) || 0).toLocaleString('en-IN')}`,
            subtitle: `${metrics.offlinePaidCount || 0} Paid Cash / Desk Collections`,
            badge: 'Offline Paid',
            icon: <StorefrontIcon sx={{ fontSize: 26, color: '#ffffff' }} />,
            bgIcon: <StorefrontIcon sx={{ fontSize: 90, color: '#d97706' }} />,
            gradient: 'linear-gradient(135deg, #d97706 0%, #f59e0b 100%)',
            shadow: 'rgba(217, 119, 6, 0.22)',
            bgGradient: 'linear-gradient(145deg, #ffffff 0%, #fffbeb 100%)',
            borderColor: '#e2e8f0',
            hoverBorder: '#fed7aa',
            badgeBg: '#fff7ed',
            badgeColor: '#c2410c'
        },
        {
            title: 'Food Token Collected (Online Paid)',
            count: `₹${(Number(metrics.onlinePaidTotal) || 0).toLocaleString('en-IN')}`,
            subtitle: `${metrics.onlinePaidCount || 0} Paid Razorpay Orders`,
            badge: 'Online Paid',
            icon: <CreditCardIcon sx={{ fontSize: 26, color: '#ffffff' }} />,
            bgIcon: <CreditCardIcon sx={{ fontSize: 90, color: '#059669' }} />,
            gradient: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
            shadow: 'rgba(5, 150, 105, 0.22)',
            bgGradient: 'linear-gradient(145deg, #ffffff 0%, #f6fdf9 100%)',
            borderColor: '#e2e8f0',
            hoverBorder: '#a7f3d0',
            badgeBg: '#ecfdf5',
            badgeColor: '#047857'
        }
    ];

    return <AdminMetricCardGrid cards={[...leadingCards, ...foodCards]} lgCols={lgCols} baseDelay={baseDelay} mb={mb} />;
};
