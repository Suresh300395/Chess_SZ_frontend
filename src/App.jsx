import './App.css'
import { Routes, Route, Navigate } from 'react-router-dom'
import { ThemeProvider, createTheme } from '@mui/material/styles'
import { Toaster } from 'sonner'
import Home from './Components/Home'
import Registration from './Components/Registration/Registration'
import Authentication from './Components/Admin/Authentication'
import Main_layout from './Components/Admin/common/Main_layout'
import Dashboard from './Components/Admin/Dashboard'
import OrganizingCommitee from './Components/Admin/OrganizingCommitee'
import PlayersMapping from './Components/Admin/PlayersMapping'
import HostelProvision from './Components/Admin/HostelProvision'
import FoodTokens from './Components/Admin/FoodTokens'
import MealsPayment from './Components/Admin/MealsPayment'
import MealsReport from './Components/Admin/MealsReport'
import MealsCoupons from './Components/Admin/MealsCoupons'
import MealsConfig from './Components/Admin/MealsConfig'
import QRScanner from './Components/Admin/QRScanner'
import CautionDeposite from './Components/Admin/CautionDeposite'
import Payments from './Components/Admin/Payments'
import Reports from './Components/Admin/Reports'
import ManageAdmin from './Components/Admin/ManageAdmin'
import ManageBlocks from './Components/Admin/ManageBlocks'
import ManageLiveBoard from './Components/Admin/ManageLiveBoard'
import RouteMapUpload from './Components/Admin/RouteMapUpload'
import UniversityMaster from './Components/Admin/UniversityMaster'
import UserDashboard from './Components/User/UserDashboard'
import FrontendLayout from './Components/FrontendLayout'
import ProtectedRoute from './Components/Common/ProtectedRoute'
import InactivityTracker from './Components/Common/InactivityTracker'
import ForgotPasswordPage from './Components/Common/ForgotPasswordPage'
import { PWAProvider } from './hooks/usePWA'
import UpdateNotification from './Components/PWA/UpdateNotification'
import OfflineIndicator from './Components/PWA/OfflineIndicator'
import InstallModal from './Components/PWA/InstallModal'

const theme = createTheme({
  typography: {
    fontFamily: [
      'Montserrat',
      'system-ui',
      '-apple-system',
      'sans-serif'
    ].join(','),
    h1: { fontSize: '32px', fontWeight: 700, lineHeight: 1.2 },
    h2: { fontSize: '26px', fontWeight: 700, lineHeight: 1.2 },
    h3: { fontSize: '22px', fontWeight: 600, lineHeight: 1.3 },
    h4: { fontSize: '18px', fontWeight: 600, lineHeight: 1.4 },
    h5: { fontSize: '16px', fontWeight: 600, lineHeight: 1.4 },
    h6: { fontSize: '14px', fontWeight: 600, lineHeight: 1.4 },
    body1: { fontSize: '14px', fontWeight: 400, lineHeight: 1.5 },
    body2: { fontSize: '13px', fontWeight: 400, lineHeight: 1.5 },
    subtitle1: { fontSize: '14px', fontWeight: 500, lineHeight: 1.5 },
    subtitle2: { fontSize: '13px', fontWeight: 500, lineHeight: 1.5 },
    button: { fontSize: '13px', fontWeight: 500, textTransform: 'none' },
    caption: { fontSize: '12px', fontWeight: 400, lineHeight: 1.4 },
  },
  shape: {
    borderRadius: 8,
  },
  components: {
    MuiButton: {
      styleOverrides: {
        root: {
          height: '44px',
          padding: '10px 18px',
          borderRadius: '8px',
          boxShadow: 'none',
          '&:hover': {
            boxShadow: 'none',
          },
        },
        sizeSmall: {
          height: '36px',
          padding: '6px 14px',
        },
        sizeLarge: {
          height: '48px',
          padding: '12px 24px',
        },
      },
    },
    MuiTextField: {
      defaultProps: {
        size: 'small',
        variant: 'outlined',
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: '8px',
          fontSize: '14px',
          backgroundColor: '#fff',
          minHeight: '44px',
        },
        input: {
          padding: '10.5px 12px',
        },
      },
    },
    MuiInputLabel: {
      styleOverrides: {
        root: {
          fontSize: '13px',
          fontWeight: 500,
          transform: 'translate(14px, 12px) scale(1)',
          '&.MuiInputLabel-shrink': {
            transform: 'translate(14px, -9px) scale(0.85)',
          },
        },
      },
    },
    MuiFormLabel: {
      styleOverrides: {
        root: {
          fontSize: '14px',
          fontWeight: 500,
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: '12px',
          padding: '20px',
          boxShadow: '0 2px 12px rgba(0,0,0,0.04)',
          border: '1px solid #eaedf1',
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        rounded: {
          borderRadius: '12px',
        },
        elevation1: {
          boxShadow: '0 2px 12px rgba(0,0,0,0.04)',
          border: '1px solid #eaedf1',
        },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          fontSize: '14px',
          fontWeight: 500,
          textTransform: 'none',
        },
      },
    },
    MuiModal: {
      defaultProps: {
        closeAfterTransition: false,
        disableRestoreFocus: true,
      },
    },
    MuiPopover: {
      defaultProps: {
        disableRestoreFocus: true,
      },
    },
    MuiMenu: {
      defaultProps: {
        disableAutoFocusItem: true,
        autoFocus: false,
        disableRestoreFocus: true,
      },
    },
    MuiSelect: {
      defaultProps: {
        MenuProps: {
          disableRestoreFocus: true,
          disableAutoFocusItem: true,
          autoFocus: false,
        },
      },
    },
    MuiDialog: {
      defaultProps: {
        closeAfterTransition: false,
        disableRestoreFocus: true,
      },
    },
  },
});

function App() {
  return (
    <ThemeProvider theme={theme}>
      <PWAProvider>
        <Toaster position="top-right" richColors closeButton />
        <InactivityTracker />
        <OfflineIndicator />
        <UpdateNotification />
        <InstallModal />
        <Routes>
        {/* Frontend Layout for Public and User Pages */}
        <Route element={<FrontendLayout />}>
            <Route path="/" element={<Home />} />
            <Route path="/registration" element={<Registration />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ForgotPasswordPage />} />
            <Route path="/user/dashboard" element={
                <ProtectedRoute allowedRoles={['player', 'coach', 'user']}>
                    <UserDashboard />
                </ProtectedRoute>
            } />
        </Route>

        {/* Admin Dashboard & Other Protected Pages with Common Layout */}
        <Route element={
            <ProtectedRoute allowedRoles={['admin', 'superadmin']}>
                <Main_layout />
            </ProtectedRoute>
        }>
          <Route path="/admin/dashboard" element={<Dashboard />} />
          <Route path="/admin/organizing-committee" element={<OrganizingCommitee />} />
          <Route path="/admin/players-mapping" element={<PlayersMapping />} />
          <Route path="/admin/hostel-provision" element={<HostelProvision />} />
          <Route path="/admin/food-tokens" element={<FoodTokens />} />
          <Route path="/admin/meals-payment" element={<MealsPayment />} />
          <Route path="/admin/meals-report" element={<MealsReport />} />
          <Route path="/admin/meals-coupons" element={<MealsCoupons />} />
          <Route path="/admin/meals-config" element={<MealsConfig />} />
          <Route path="/admin/qr-scanner" element={<QRScanner />} />
          <Route path="/admin/caution-deposite" element={<CautionDeposite />} />
          <Route path="/admin/payments" element={<Payments />} />
          <Route path="/admin/reports" element={<Reports />} />
          <Route path="/admin/manage-admin" element={<ManageAdmin />} />
          <Route path="/admin/manage-blocks" element={<ManageBlocks />} />
          <Route path="/admin/manage-live-board" element={<ManageLiveBoard />} />
          <Route path="/admin/route-map-upload" element={<RouteMapUpload />} />
          <Route path="/admin/university-master" element={<UniversityMaster />} />
        </Route>
      </Routes>
      </PWAProvider>
    </ThemeProvider>
  )
}

export default App
