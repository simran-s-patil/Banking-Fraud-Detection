import { lazy, Suspense } from 'react'
import { Routes, Route } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import ProtectedRoute from './components/auth/ProtectedRoute'
import Layout from './components/layout/Layout'
import { PageSpinner } from './components/ui/Spinner'

const Dashboard               = lazy(() => import('./pages/Dashboard'))
const TransactionSearch       = lazy(() => import('./pages/TransactionSearch'))
const TransactionDetail       = lazy(() => import('./pages/TransactionDetail'))
const CustomerSearch          = lazy(() => import('./pages/CustomerSearch'))
const CustomerDetail          = lazy(() => import('./pages/CustomerDetail'))
const AlertManagement         = lazy(() => import('./pages/AlertManagement'))
const AlertDetail             = lazy(() => import('./pages/AlertDetail'))
const InvestigationManagement = lazy(() => import('./pages/InvestigationManagement'))
const InvestigationDetail     = lazy(() => import('./pages/InvestigationDetail'))
const NetworkIntelligence     = lazy(() => import('./pages/NetworkIntelligence'))
const Login                   = lazy(() => import('./pages/Login'))
const NotFound                = lazy(() => import('./pages/NotFound'))
const FraudResponse           = lazy(() => import('./pages/FraudResponse'))

export default function App() {
  return (
    <AuthProvider>
      <Suspense fallback={<PageSpinner />}>
        <Routes>
          <Route path="login" element={<Login />} />
          <Route element={<ProtectedRoute />}>
            <Route element={<Layout />}>
              <Route index                           element={<Dashboard />}               />
              <Route path="transactions"             element={<TransactionSearch />}       />
              <Route path="transactions/:id"         element={<TransactionDetail />}       />
              <Route path="customers"                element={<CustomerSearch />}          />
              <Route path="customers/:id"            element={<CustomerDetail />}          />
              <Route path="alerts"                   element={<AlertManagement />}         />
              <Route path="alerts/:id"               element={<AlertDetail />}             />
              <Route path="investigations"           element={<InvestigationManagement />} />
              <Route path="investigations/:id"       element={<InvestigationDetail />}     />
              <Route path="network"                  element={<NetworkIntelligence />}     />
              {import.meta.env.VITE_SENTINEL_RESPONSE === '1' &&
                <Route path="response" element={<FraudResponse />} />}
              <Route path="*"                        element={<NotFound />}                />
            </Route>
          </Route>
        </Routes>
      </Suspense>
    </AuthProvider>
  )
}
