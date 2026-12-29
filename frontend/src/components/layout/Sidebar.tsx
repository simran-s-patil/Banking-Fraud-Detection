import { useAuth } from '../../context/AuthContext'
import { responseVisible } from '../../response/access'
import { NavLink, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  ArrowLeftRight,
  Users,
  ShieldAlert,
  Search,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Network,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { useMetrics } from '../../hooks/useMetrics'

const navItems = (role?: string) => [
  { to: '/',               label: 'Overview',       icon: LayoutDashboard },
  { to: '/transactions',   label: 'Transactions',   icon: ArrowLeftRight  },
  { to: '/customers',      label: 'Customers',      icon: Users           },
  { to: '/alerts',         label: 'Fraud Alerts',   icon: ShieldAlert     },
  { to: '/investigations', label: 'Investigations', icon: Search          },
  { to: '/network',        label: 'Network Intel',  icon: Network         },
  ...(responseVisible(import.meta.env.VITE_SENTINEL_RESPONSE, role)
    ? [{ to: '/response', label: 'Fraud Response', icon: ShieldCheck }] : []),
]

interface SidebarProps {
  mobileOpen?: boolean
  onCloseMobile?: () => void
}

export default function Sidebar({ mobileOpen = false, onCloseMobile }: SidebarProps) {
  const { user } = useAuth()
  const [collapsed, setCollapsed] = useState(false)
  const location = useLocation()
  const { data: metrics } = useMetrics()
  const openAlerts = metrics?.open_alerts ?? 0

  const sidebarContent = (isMobile: boolean) => (
    <aside
      aria-label="Primary Navigation"
      className={`
        relative flex flex-col justify-between flex-shrink-0 h-full bg-[#102A43] text-white
        border-r border-[#1B3A57] transition-all duration-200 ease-in-out select-none
        ${isMobile ? 'w-[250px]' : collapsed ? 'w-16' : 'w-[250px]'}
      `}
    >
      <div className="flex flex-col min-h-0 flex-1">
        {/* Sentinel Brand Header + DEFENSE ACTIVE indicator */}
        <div className="p-4 border-b border-[#1B3A57]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex-shrink-0 w-8 h-8 rounded bg-sentinel-primary flex items-center justify-center shadow-sm">
                <ShieldCheck className="w-4 h-4 text-white" />
              </div>
              {(isMobile || !collapsed) && (
                <div className="overflow-hidden animate-fade-in">
                  <p className="text-[15px] font-bold tracking-wider text-white uppercase leading-none">
                    SENTINEL
                  </p>
                  <p className="text-[10px] font-semibold text-[#829AB1] uppercase tracking-widest mt-1 truncate">
                    FRAUD INTELLIGENCE
                  </p>
                </div>
              )}
            </div>
            {isMobile && onCloseMobile && (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="p-1.5 rounded text-sentinel-navMuted hover:text-white hover:bg-[#1B3A57]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {(isMobile || !collapsed) && (
            <div className="mt-3 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#1B3A57] border border-[#244b70]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#2E7D32] animate-pulse" />
              <span className="text-[10px] font-semibold text-[#96ccff] tracking-wider uppercase">
                DEFENSE ACTIVE
              </span>
            </div>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
          {(isMobile || !collapsed) && (
            <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-[#829AB1]">
              MAIN NAVIGATION
            </p>
          )}
          {navItems(user?.role).map(({ to, label, icon: Icon }) => {
            const isActive =
              to === '/'
                ? location.pathname === '/'
                : location.pathname.startsWith(to)
            return (
              <NavLink
                key={to}
                to={to}
                onClick={isMobile ? onCloseMobile : undefined}
                title={!isMobile && collapsed ? label : undefined}
                className={`
                  sidebar-link
                  ${isActive ? 'active' : ''}
                  ${!isMobile && collapsed ? 'justify-center px-0' : ''}
                `}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Icon className="w-[18px] h-[18px] flex-shrink-0" strokeWidth={1.75} />
                  {(isMobile || !collapsed) && (
                    <span className="animate-fade-in truncate">{label}</span>
                  )}
                </div>
                {(isMobile || !collapsed) && to === '/alerts' && openAlerts > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-risk-critical text-white font-mono text-[10px] font-semibold leading-none">
                    {openAlerts}
                  </span>
                )}
                {(isMobile || !collapsed) && to === '/network' && (
                  <span className="px-1.5 py-0.5 rounded bg-[#1B3A57] text-[#96ccff] font-mono text-[10px] tracking-wider font-semibold leading-none border border-[#244b70]">
                    GRAPH
                  </span>
                )}
              </NavLink>
            )
          })}
        </nav>
      </div>

      {/* Footer */}
      {(isMobile || !collapsed) && (
        <div className="px-4 py-3 border-t border-[#1B3A57] flex items-center justify-between animate-fade-in">
          <div>
            <p className="text-[11px] font-mono text-[#829AB1]">
              Sentinel Portal v1.0
            </p>
            <p className="text-[10px] text-[#829AB1]/75 mt-0.5">
              DBMS CD252IA · RV College
            </p>
          </div>
          <span className="w-2 h-2 rounded-full bg-[#38BDF8]/70" title="System Active" />
        </div>
      )}

      {/* Desktop Collapse Toggle */}
      {!isMobile && (
        <button
          type="button"
          onClick={() => setCollapsed(c => !c)}
          className="
            hidden lg:flex absolute -right-3 top-[68px]
            w-6 h-6 rounded-full bg-[#102A43] border border-white/20
            items-center justify-center shadow-sm
            text-[#829AB1] hover:text-white hover:bg-[#1B3A57]
            transition-all duration-150 z-10
          "
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed
            ? <ChevronRight className="w-3 h-3" />
            : <ChevronLeft  className="w-3 h-3" />
          }
        </button>
      )}
    </aside>
  )

  return (
    <>
      {/* Desktop persistent sidebar */}
      <div className="hidden lg:block h-screen flex-shrink-0">
        {sidebarContent(false)}
      </div>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-sentinel-navRoot/65 backdrop-blur-[2px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">
            {sidebarContent(true)}
          </div>
        </div>
      )}
    </>
  )
}
