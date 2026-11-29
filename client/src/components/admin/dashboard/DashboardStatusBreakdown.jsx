/**
 * Horizontal status distribution bars for Bookings and Enquiries.
 */
export default function DashboardStatusBreakdown({ title, subtitle, items = [], total = 0 }) {
  return (
    <div className="rounded-xl border border-[#352440] bg-[#120B18]/85 p-5 space-y-4">
      <div>
        <h3 className="font-serif text-lg text-[#F5F2F8]">{title}</h3>
        {subtitle && <p className="text-xs text-[#AE9ABB] mt-0.5">{subtitle}</p>}
      </div>

      {total === 0 ? (
        <div className="py-8 text-center text-xs text-[#AE9ABB] rounded-lg border border-dashed border-[#352440]/70 bg-[#0B0710]/50">
          No records in the selected period.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const pct = total > 0 ? Math.round((item.count / total) * 100) : 0;
            return (
              <div key={item.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#F5F2F8] font-medium">{item.label}</span>
                  <span className="text-[#AE9ABB] font-mono">
                    {item.count} <span className="text-[#AE9ABB]/60">({pct}%)</span>
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#0B0710] border border-[#352440]/60 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${item.barClass || 'bg-[#5A3798]'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
