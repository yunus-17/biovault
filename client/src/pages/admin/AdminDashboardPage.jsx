import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import DashboardStatusBreakdown from '../../components/admin/dashboard/DashboardStatusBreakdown';
import DashboardTrendChart from '../../components/admin/dashboard/DashboardTrendChart';
import { fetchAdminDashboardOverview } from '../../services/adminDashboardApi';

const RANGE_OPTIONS = [
  { value: '7d', label: '7 Days' },
  { value: '30d', label: '30 Days' },
  { value: '90d', label: '90 Days' },
  { value: 'all', label: 'All Time' },
];

function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

function StatusBadge({ status }) {
  const normalized = String(status || '').toLowerCase();
  const styles = {
    pending: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    new: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    reviewed: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    read: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    in_progress: 'bg-[#5A3798]/30 text-[#d0b8ff] border-[#5A3798]/50',
    confirmed: 'bg-[#768340]/20 text-[#b4c468] border-[#768340]/40',
    resolved: 'bg-[#768340]/20 text-[#b4c468] border-[#768340]/40',
    cancelled: 'bg-red-500/15 text-red-300 border-red-500/30',
  };
  return (
    <span
      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider border ${
        styles[normalized] || 'bg-[#1f132b] text-[#AE9ABB] border-[#352440]'
      }`}
    >
      {normalized.replace('_', ' ')}
    </span>
  );
}

export default function AdminDashboardPage() {
  const [range, setRange] = useState('30d');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async (selectedRange) => {
    try {
      setLoading(true);
      setError('');
      const res = await fetchAdminDashboardOverview(selectedRange);
      setData(res);
    } catch (err) {
      setError(err?.response?.data?.error?.message || 'Failed to load business overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard(range);
  }, [range, loadDashboard]);

  const kpis = data?.kpis || {};
  const meta = data?.meta || {};
  const attention = data?.attentionRequired || {};
  const bookingsData = data?.bookings || {};
  const enquiriesData = data?.enquiries || {};
  const servicesData = data?.services || {};
  const customersData = data?.customers || {};
  const galleryData = data?.gallery || {};
  const recent = data?.recentActivity || {};

  const kpiCards = [
    { label: 'Total Bookings', value: kpis.totalBookings ?? 0, sub: 'In selected period', to: '/admin/bookings' },
    { label: 'Pending Bookings', value: kpis.pendingBookings ?? 0, sub: 'Awaiting review', to: '/admin/bookings?status=pending', accent: 'text-amber-300' },
    { label: 'Reviewed Bookings', value: kpis.reviewedBookings ?? 0, sub: 'In review stage', to: '/admin/bookings?status=reviewed', accent: 'text-sky-300' },
    { label: 'Confirmed Bookings', value: kpis.confirmedBookings ?? 0, sub: 'Approved requests', to: '/admin/bookings?status=confirmed', accent: 'text-[#b4c468]' },
    { label: 'Total Enquiries', value: kpis.totalEnquiries ?? 0, sub: 'In selected period', to: '/admin/enquiries' },
    { label: 'Unread Enquiries', value: kpis.unreadEnquiries ?? 0, sub: 'New in period', to: '/admin/enquiries?status=new', accent: 'text-amber-300' },
    { label: 'Unique Customers', value: kpis.uniqueCustomers ?? 0, sub: 'Normalized email IDs', to: '/admin/customers' },
    { label: 'Active Services', value: kpis.activeServices ?? 0, sub: `${servicesData.inactiveCount ?? 0} inactive in catalogue`, to: '/admin/services', accent: 'text-[#b4c468]' },
  ];

  const topServices = servicesData.topRequested || [];
  const maxServiceBookings = Math.max(1, ...topServices.map((s) => s.bookingCount || 0));

  return (
    <div className="max-w-7xl mx-auto space-y-6 pt-2">
      {/* Header & Date Filter */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-[#352440] pb-5">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl text-[#F5F2F8] tracking-wide">
            Business Overview
          </h1>
          <p className="text-sm text-[#AE9ABB] mt-1">
            Live bookings, enquiries, service demand, and customer activity ({meta.timezone || 'Asia/Kolkata'}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap rounded-lg border border-[#352440] bg-[#0B0710] p-1">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setRange(opt.value)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  range === opt.value
                    ? 'bg-[#5A3798] text-[#F5F2F8]'
                    : 'text-[#AE9ABB] hover:text-[#F5F2F8]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => loadDashboard(range)}
            disabled={loading}
            className="px-3 py-2 rounded-lg border border-[#352440] bg-[#120B18] hover:bg-[#1f132b] text-xs font-medium text-[#F5F2F8] disabled:opacity-50"
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl border border-red-500/40 bg-red-500/10 text-red-200 text-sm flex items-center justify-between gap-4">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => loadDashboard(range)}
            className="px-3 py-1 rounded bg-red-500/20 hover:bg-red-500/30 text-xs font-medium"
          >
            Retry
          </button>
        </div>
      )}

      {loading && !data ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-24 rounded-xl border border-[#352440] bg-[#120B18]/70 animate-pulse" />
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="h-60 rounded-xl border border-[#352440] bg-[#120B18]/70 animate-pulse" />
            <div className="h-60 rounded-xl border border-[#352440] bg-[#120B18]/70 animate-pulse" />
          </div>
        </div>
      ) : (
        <>
          {/* H. Attention Required (Always-Current Snapshot) */}
          <section className="rounded-xl border border-amber-500/30 bg-[#120B18]/90 p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="font-serif text-lg text-[#F5F2F8]">Attention Required</h2>
                <p className="text-xs text-[#AE9ABB]">
                  Current operational items needing follow-up (always live, independent of date filter).
                </p>
              </div>
              <span className="self-start sm:self-auto px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                {attention.totalAlerts ?? 0} Open Items
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <Link
                to="/admin/bookings?status=pending"
                className="p-3.5 rounded-lg border border-[#352440] bg-[#0B0710] hover:border-amber-500/50 transition-colors flex items-center justify-between"
              >
                <div>
                  <div className="text-xs text-[#AE9ABB]">Pending Bookings</div>
                  <div className="text-xl font-serif text-amber-300 mt-0.5">
                    {attention.pendingBookings ?? 0}
                  </div>
                </div>
                <span className="text-xs text-[#AE9ABB]">Review &rarr;</span>
              </Link>

              <Link
                to="/admin/enquiries?status=new"
                className="p-3.5 rounded-lg border border-[#352440] bg-[#0B0710] hover:border-amber-500/50 transition-colors flex items-center justify-between"
              >
                <div>
                  <div className="text-xs text-[#AE9ABB]">Unread Enquiries</div>
                  <div className="text-xl font-serif text-amber-300 mt-0.5">
                    {attention.unreadEnquiries ?? 0}
                  </div>
                </div>
                <span className="text-xs text-[#AE9ABB]">Inspect &rarr;</span>
              </Link>

              <Link
                to="/admin/bookings"
                className="p-3.5 rounded-lg border border-[#352440] bg-[#0B0710] hover:border-red-500/50 transition-colors flex items-center justify-between"
              >
                <div>
                  <div className="text-xs text-[#AE9ABB]">Failed Booking Alerts</div>
                  <div className="text-xl font-serif text-red-300 mt-0.5">
                    {attention.failedBookingNotifications ?? 0}
                  </div>
                </div>
                <span className="text-xs text-[#AE9ABB]">Bookings &rarr;</span>
              </Link>

              <Link
                to="/admin/enquiries"
                className="p-3.5 rounded-lg border border-[#352440] bg-[#0B0710] hover:border-red-500/50 transition-colors flex items-center justify-between"
              >
                <div>
                  <div className="text-xs text-[#AE9ABB]">Failed Enquiry Alerts</div>
                  <div className="text-xl font-serif text-red-300 mt-0.5">
                    {attention.failedEnquiryNotifications ?? 0}
                  </div>
                </div>
                <span className="text-xs text-[#AE9ABB]">Enquiries &rarr;</span>
              </Link>
            </div>
          </section>

          {/* A. KPI Cards */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {kpiCards.map((card) => (
              <Link
                key={card.label}
                to={card.to}
                className="rounded-xl border border-[#352440] bg-[#120B18]/85 hover:border-[#5A3798] p-4 sm:p-5 transition-colors space-y-1.5"
              >
                <div className="text-[11px] uppercase tracking-wider text-[#AE9ABB]/80">
                  {card.label}
                </div>
                <div className={`text-2xl sm:text-3xl font-serif ${card.accent || 'text-[#F5F2F8]'}`}>
                  {card.value}
                </div>
                <div className="text-xs text-[#AE9ABB]/70">{card.sub}</div>
              </Link>
            ))}
          </section>

          {/* B. Booking Analytics */}
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2">
              <DashboardTrendChart
                title="Bookings Over Time"
                subtitle={`Grouped ${meta.granularity || 'daily'} in ${meta.timezone || 'Asia/Kolkata'}`}
                data={bookingsData.overTime || []}
                granularity={meta.granularity || 'daily'}
                accentColor="#9b72cf"
                emptyMessage="No bookings recorded in this period."
              />
            </div>
            <DashboardStatusBreakdown
              title="Booking Statuses"
              subtitle="Distribution in selected period"
              total={bookingsData.total || 0}
              items={[
                { key: 'pending', label: 'Pending', count: bookingsData.byStatus?.pending || 0, barClass: 'bg-amber-400' },
                { key: 'reviewed', label: 'Reviewed', count: bookingsData.byStatus?.reviewed || 0, barClass: 'bg-sky-400' },
                { key: 'confirmed', label: 'Confirmed', count: bookingsData.byStatus?.confirmed || 0, barClass: 'bg-[#768340]' },
                { key: 'cancelled', label: 'Cancelled', count: bookingsData.byStatus?.cancelled || 0, barClass: 'bg-red-400' },
              ]}
            />
          </section>

          {/* C. Enquiry Analytics */}
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2">
              <DashboardTrendChart
                title="Enquiries Over Time"
                subtitle={`Grouped ${meta.granularity || 'daily'} in ${meta.timezone || 'Asia/Kolkata'}`}
                data={enquiriesData.overTime || []}
                granularity={meta.granularity || 'daily'}
                accentColor="#9bb056"
                emptyMessage="No enquiries recorded in this period."
              />
            </div>
            <DashboardStatusBreakdown
              title="Enquiry Statuses"
              subtitle="New vs resolved breakdown"
              total={enquiriesData.total || 0}
              items={[
                { key: 'new', label: 'New / Unread', count: enquiriesData.byStatus?.new || 0, barClass: 'bg-amber-400' },
                { key: 'read', label: 'Read', count: enquiriesData.byStatus?.read || 0, barClass: 'bg-sky-400' },
                { key: 'in_progress', label: 'In Progress', count: enquiriesData.byStatus?.in_progress || 0, barClass: 'bg-[#9b72cf]' },
                { key: 'resolved', label: 'Resolved', count: enquiriesData.byStatus?.resolved || 0, barClass: 'bg-[#768340]' },
              ]}
            />
          </section>

          {/* D. Service Analytics & E. Customer Analytics */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Service Demand */}
            <div className="rounded-xl border border-[#352440] bg-[#120B18]/85 p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-serif text-lg text-[#F5F2F8]">Most Requested Services</h3>
                  <p className="text-xs text-[#AE9ABB] mt-0.5">
                    Booking demand &amp; sample quantities (multi-service &amp; legacy bookings normalized)
                  </p>
                </div>
                <span className="shrink-0 text-xs px-2.5 py-1 rounded-full bg-[#768340]/20 text-[#b4c468] border border-[#768340]/40">
                  {servicesData.activeCount ?? 0} Active / {servicesData.inactiveCount ?? 0} Inactive
                </span>
              </div>

              {topServices.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#AE9ABB] rounded-lg border border-dashed border-[#352440]/70 bg-[#0B0710]/50">
                  No service requests recorded in this period.
                </div>
              ) : (
                <div className="space-y-3">
                  {topServices.map((svc) => {
                    const pct = Math.round((svc.bookingCount / maxServiceBookings) * 100);
                    return (
                      <div key={svc.slug} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-[#F5F2F8] font-medium truncate">{svc.name}</span>
                          <span className="text-[#AE9ABB] shrink-0 font-mono">
                            {svc.bookingCount} {svc.bookingCount === 1 ? 'booking' : 'bookings'} &middot; {svc.totalQuantity} samples
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-[#0B0710] border border-[#352440]/60 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#5A3798] to-[#9b72cf]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Customer Analytics */}
            <div className="space-y-4">
              <DashboardTrendChart
                title="New Customers Over Time"
                subtitle={customersData.definitionNote}
                data={customersData.newOverTime || []}
                granularity={meta.granularity || 'daily'}
                accentColor="#768340"
                emptyMessage="No new customer interactions in this period."
              />
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl border border-[#352440] bg-[#120B18]/85 p-3.5">
                  <div className="text-[11px] uppercase tracking-wider text-[#AE9ABB]/70">Unique</div>
                  <div className="text-xl font-serif text-[#F5F2F8] mt-0.5">
                    {customersData.uniqueCount ?? 0}
                  </div>
                </div>
                <div className="rounded-xl border border-[#352440] bg-[#120B18]/85 p-3.5">
                  <div className="text-[11px] uppercase tracking-wider text-[#AE9ABB]/70">
                    {range === 'all' ? 'Single Record' : 'New in Period'}
                  </div>
                  <div className="text-xl font-serif text-[#b4c468] mt-0.5">
                    {customersData.newCount ?? 0}
                  </div>
                </div>
                <div className="rounded-xl border border-[#352440] bg-[#120B18]/85 p-3.5">
                  <div className="text-[11px] uppercase tracking-wider text-[#AE9ABB]/70">
                    {range === 'all' ? 'Repeat Records' : 'Returning'}
                  </div>
                  <div className="text-xl font-serif text-[#d0b8ff] mt-0.5">
                    {customersData.returningCount ?? 0}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* F. Gallery Overview */}
          <section className="rounded-xl border border-[#352440] bg-[#120B18]/85 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h3 className="font-serif text-lg text-[#F5F2F8]">Gallery Overview</h3>
                <p className="text-xs text-[#AE9ABB]">
                  {galleryData.activeCount ?? 0} active items ({galleryData.inactiveCount ?? 0} inactive) in public showcase
                </p>
              </div>
              <Link
                to="/admin/gallery"
                className="text-xs text-[#AE9ABB] hover:text-[#F5F2F8] underline self-start sm:self-auto"
              >
                Manage Gallery &rarr;
              </Link>
            </div>

            {(galleryData.latestItems || []).length === 0 ? (
              <div className="py-6 text-center text-xs text-[#AE9ABB] rounded-lg border border-dashed border-[#352440]/70 bg-[#0B0710]/50">
                No active gallery items available.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {galleryData.latestItems.map((item) => (
                  <div
                    key={item._id}
                    className="rounded-lg border border-[#352440] bg-[#0B0710] overflow-hidden flex flex-col"
                  >
                    <div className="h-28 bg-[#1a0f26] overflow-hidden">
                      <img
                        src={item.imageUrl}
                        alt={item.imageAlt || item.title}
                        width="400"
                        height="224"
                        className="w-full h-full object-cover"
                        loading="lazy"
                        decoding="async"
                        onError={(e) => {
                          e.currentTarget.style.opacity = '0.25';
                        }}
                      />
                    </div>
                    <div className="p-3 space-y-1">
                      <div className="text-xs font-medium text-[#F5F2F8] truncate">{item.title}</div>
                      <div className="text-[11px] text-[#AE9ABB]">{item.category}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* G. Recent Business Activity */}
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Latest Bookings */}
            <div className="rounded-xl border border-[#352440] bg-[#120B18]/85 p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-[#352440]/70 pb-2.5">
                <h3 className="font-serif text-base text-[#F5F2F8]">Latest Bookings</h3>
                <Link to="/admin/bookings" className="text-xs text-[#AE9ABB] hover:text-[#F5F2F8]">
                  View All
                </Link>
              </div>
              {(recent.bookings || []).length === 0 ? (
                <p className="text-xs text-[#AE9ABB] py-4">No bookings yet.</p>
              ) : (
                <ul className="divide-y divide-[#352440]/50">
                  {recent.bookings.map((b) => (
                    <li key={b._id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#F5F2F8] truncate">
                          {b.customerName}
                        </div>
                        <div className="text-[11px] font-mono text-[#AE9ABB]">
                          {b.bookingId} &middot; {formatDateTime(b.createdAt)}
                        </div>
                      </div>
                      <StatusBadge status={b.status} />
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Latest Enquiries */}
            <div className="rounded-xl border border-[#352440] bg-[#120B18]/85 p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-[#352440]/70 pb-2.5">
                <h3 className="font-serif text-base text-[#F5F2F8]">Latest Enquiries</h3>
                <Link to="/admin/enquiries" className="text-xs text-[#AE9ABB] hover:text-[#F5F2F8]">
                  View All
                </Link>
              </div>
              {(recent.enquiries || []).length === 0 ? (
                <p className="text-xs text-[#AE9ABB] py-4">No enquiries yet.</p>
              ) : (
                <ul className="divide-y divide-[#352440]/50">
                  {recent.enquiries.map((e) => (
                    <li key={e._id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#F5F2F8] truncate">
                          {e.fullName} — {e.subject}
                        </div>
                        <div className="text-[11px] font-mono text-[#AE9ABB]">
                          {e.enquiryReference} &middot; {formatDateTime(e.createdAt)}
                        </div>
                      </div>
                      <StatusBadge status={e.status} />
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Recent Admin Activity */}
            <div className="rounded-xl border border-[#352440] bg-[#120B18]/85 p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-[#352440]/70 pb-2.5">
                <h3 className="font-serif text-base text-[#F5F2F8]">Recent Admin Activity</h3>
                <Link to="/admin/audit-logs" className="text-xs text-[#AE9ABB] hover:text-[#F5F2F8]">
                  Audit Logs
                </Link>
              </div>
              {(recent.adminActions || []).length === 0 ? (
                <p className="text-xs text-[#AE9ABB] py-4">No recent admin actions.</p>
              ) : (
                <ul className="divide-y divide-[#352440]/50">
                  {recent.adminActions.map((a) => (
                    <li key={a._id} className="py-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#51375b]/60 text-[#F5F2F8]">
                          {a.action}
                        </span>
                        <span className="text-[10px] text-[#AE9ABB]">
                          {formatDateTime(a.createdAt)}
                        </span>
                      </div>
                      <p className="text-xs text-[#AE9ABB] truncate">{a.summary}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
