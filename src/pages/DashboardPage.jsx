import MetricsDashboard from '../components/MetricsDashboard'
import FacilityMapPage from './FacilityMapPage'
import { useAudience } from '../contexts/AudienceContext'

/**
 * Home / dashboard router. Admin audience sees a Facility-flavored Home
 * (teachers + aides + kids + enrolled tiles, scaled floor plan, incident
 * shortcuts) per Roman's 2026-12-09 redesign; Dev/Sales continue to see
 * the S.A.N.D. metrics dashboard unchanged.
 */
export default function DashboardPage() {
  const { audience } = useAudience()
  if (audience === 'admin') return <FacilityMapPage adminHomeMode />
  return <MetricsDashboard />
}
