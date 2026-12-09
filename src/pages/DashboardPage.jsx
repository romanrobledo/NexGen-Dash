import { Loader2 } from 'lucide-react'
import MetricsDashboard from '../components/MetricsDashboard'
import FacilityMapPage from './FacilityMapPage'
import { useAudience } from '../contexts/AudienceContext'
import { useAuth } from '../contexts/AuthContext'

/**
 * Home / dashboard router. Admin audience sees a Facility-flavored Home
 * (teachers + aides + kids + enrolled tiles, scaled floor plan, incident
 * shortcuts) per Roman's 2026-12-09 redesign; Dev/Sales continue to see
 * the S.A.N.D. metrics dashboard unchanged.
 *
 * MUST wait on `auth.loading` before branching. Without that gate the
 * first render sees staff=null → roleToAudience(undefined)='user' → the
 * admin branch below is skipped and the non-admin fallback (S.A.N.D.)
 * paints first. In the local dev session it flipped to Admin Home once
 * staff loaded, but on Vercel-hosted mobile the first paint stuck for
 * long enough that Robyn saw Weekly Metrics after her PIN login
 * (2026-12-09 report from Roman).
 */
export default function DashboardPage() {
  const { loading } = useAuth()
  const { audience } = useAudience()
  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center text-gray-400">
        <Loader2 className="w-5 h-5 animate-spin" />
      </div>
    )
  }
  if (audience === 'admin') return <FacilityMapPage adminHomeMode />
  return <MetricsDashboard />
}
