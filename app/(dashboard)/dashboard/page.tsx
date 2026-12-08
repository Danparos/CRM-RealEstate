import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { Avatar } from "@/components/ui/avatar";
import { formatCurrency } from "@/lib/utils";
import { FollowUpReminders } from "@/components/dashboard/follow-up-reminders";
import { PIPELINE_STAGES } from "@/lib/mock-data";

function relativeTime(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks}w ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

const ACTIVITY_ICONS: Record<string, string> = {
  phone_call: "📞", whatsapp: "💬", email: "✉️", meeting: "🤝",
  viewing: "🏠", offer: "📝", document: "📄", note: "📌",
  stage_change: "🔄", class_change: "⭐",
};

export default async function DashboardPage() {
  const supabase = createClient();
  const today = new Date().toISOString().split("T")[0];
  const sevenDaysOut = new Date(Date.now() + 7 * 86_400_000).toISOString().split("T")[0];

  const [
    { data: clientRows },
    { data: propertyRows },
    { data: contractRows },
    { data: activityRows },
    { data: agentRows },
    { data: appointmentRows },
    { data: taskRows },
  ] = await Promise.all([
    supabase
      .from("clients")
      .select("id,first_name,last_name,client_class,stage,budget_max,primary_agent,primary_agent_id,last_activity_at,last_activity_note")
      .eq("archived", false),
    supabase
      .from("properties")
      .select("id,reference,status,asking_price,area,cover_image,created_at")
      .neq("disabled", true),
    supabase
      .from("contracts")
      .select("id,agreed_price,buyer_commission,seller_commission,stage,commission_status,created_at"),
    supabase
      .from("activities")
      .select("id,client_id,type,date,note,agent_name")
      .order("date", { ascending: false })
      .limit(10),
    supabase
      .from("agents")
      .select("id,name,role,active")
      .eq("active", true),
    supabase
      .from("appointments")
      .select("id,date,time,type,client_name,agent_name,location,note")
      .gte("date", today)
      .lte("date", sevenDaysOut)
      .order("date")
      .order("time"),
    supabase
      .from("tasks")
      .select("id,priority,status")
      .neq("status", "done"),
  ]);

  // ── KPIs ─────────────────────────────────────────────────────────────────────
  const clients       = clientRows ?? [];
  const hotClients    = clients.filter(c => c.client_class === "A");
  const warmClients   = clients.filter(c => c.client_class === "B");
  const pipelineValue = clients.reduce((s, c) => s + (c.budget_max ?? 0), 0);

  const properties  = propertyRows ?? [];
  const listed      = properties.filter(p => ["available", "under_offer"].includes(p.status));
  const listingVal  = listed.reduce((s, p) => s + (p.asking_price ?? 0), 0);

  const contracts         = contractRows ?? [];
  const closedContracts   = contracts.filter(c => c.stage === "signed_closed");
  const now               = new Date();
  const closedThisMonth   = closedContracts.filter(c => {
    const d = new Date(c.created_at);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  });
  const commissionDue     = contracts
    .filter(c => c.commission_status === "pending" || c.commission_status === "invoiced")
    .reduce((s, c) => {
      const fee = ((c.buyer_commission ?? 0) + (c.seller_commission ?? 0)) / 100 * (c.agreed_price ?? 0);
      return s + fee;
    }, 0);

  const appointments      = appointmentRows ?? [];
  const todayAppts        = appointments.filter(a => a.date === today);
  const viewings7d        = appointments.filter(a => a.type === "viewing");
  const openTasks         = taskRows ?? [];
  const highPriorityTasks = openTasks.filter(t => t.priority === "high");

  const clientsByStage = PIPELINE_STAGES.map(s => ({
    ...s,
    count: clients.filter(c => c.stage === s.id).length,
  }));

  const agentStats = (agentRows ?? [])
    .map(agent => {
      const ac = clients.filter(c => c.primary_agent_id === agent.id || c.primary_agent === agent.name);
      return { ...agent, total: ac.length, classA: ac.filter(c => c.client_class === "A").length, classB: ac.filter(c => c.client_class === "B").length, classC: ac.filter(c => c.client_class === "C").length };
    })
    .filter(a => a.total > 0)
    .sort((a, b) => b.total - a.total);

  const activities = activityRows ?? [];

  return (
    <div className="min-h-screen bg-[#faf8f5] space-y-8">

      {/* ── KPI row 1 ── */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">

        <div className="rounded-2xl bg-white shadow-sm border border-gray-100 px-5 py-5 flex items-start gap-4">
          <div className="flex-1 min-w-0">
            <p className="text-xs text-gray-500 font-medium tracking-wide uppercase">Active Clients</p>
            <p className="mt-1 text-3xl font-bold text-gray-900 leading-none">{clients.length}</p>
            <p className="mt-1 text-xs text-gray-400">
              <span className="text-red-500 font-semibold">{hotClients.length} hot</span>
              {" · "}
              <span className="text-amber-500 font-semibold">{warmClients.length} warm</span>
            </p>
          </div>
          <div className="shrink-0 h-10 w-10 rounded-xl bg-gray-50 flex items-center justify-center text-gray-400">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0" />
            </svg>
          </div>
        </div>

        <div className="rounded-2xl bg-white shadow-sm border border-[#e8d98a]/40 px-5 py-5 flex items-start gap-4">
          <div className="flex-1 min-w-0">
            <p className="text-xs text-[#7a6008] font-medium tracking-wide uppercase">Pipeline Value</p>
            <p className="mt-1 text-2xl font-bold text-[#B8960C] leading-none truncate">{formatCurrency(pipelineValue)}</p>
            <p className="mt-1 text-xs text-[#B8960C]/60">Combined max budgets</p>
          </div>
          <div className="shrink-0 h-10 w-10 rounded-xl bg-[#fdf3c8] flex items-center justify-center text-[#B8960C]">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
        </div>

        <div className="rounded-2xl bg-white shadow-sm border border-emerald-100 px-5 py-5 flex items-start gap-4">
          <div className="flex-1 min-w-0">
            <p className="text-xs text-emerald-700 font-medium tracking-wide uppercase">Properties Listed</p>
            <p className="mt-1 text-3xl font-bold text-gray-900 leading-none">{listed.length}</p>
            <p className="mt-1 text-xs text-gray-400 truncate">{formatCurrency(listingVal)} total</p>
          </div>
          <div className="shrink-0 h-10 w-10 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-500">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
            </svg>
          </div>
        </div>

        <div className="rounded-2xl bg-white shadow-sm border border-red-100 px-5 py-5 flex items-start gap-4">
          <div className="flex-1 min-w-0">
            <p className="text-xs text-red-500 font-medium tracking-wide uppercase">Hot Leads</p>
            <p className="mt-1 text-3xl font-bold text-red-600 leading-none">{hotClients.length}</p>
            <p className="mt-1 text-xs text-red-400">Class A · active ≤ 90 days</p>
          </div>
          <div className="shrink-0 h-10 w-10 rounded-xl bg-red-50 flex items-center justify-center text-red-400">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M17.657 18.657A8 8 0 016.343 7.343S7 9 9 10c0-2 .5-5 2.986-7C14 5 16.09 5.777 17.656 7.343A7.975 7.975 0 0120 13a7.975 7.975 0 01-2.343 5.657z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9.879 16.121A3 3 0 1012.015 11L11 14H9c0 .768.293 1.536.879 2.121z" />
            </svg>
          </div>
        </div>
      </div>

      {/* ── KPI row 2 ── */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">

        <div className="rounded-2xl bg-white shadow-sm border border-gray-100 px-5 py-5 flex items-start gap-4">
          <div className="flex-1 min-w-0">
            <p className="text-xs text-gray-500 font-medium tracking-wide uppercase">Deals Closed</p>
            <p className="mt-1 text-3xl font-bold text-gray-900 leading-none">{closedContracts.length}</p>
            <p className="mt-1 text-xs text-gray-400">{closedThisMonth.length} this month</p>
          </div>
          <div className="shrink-0 h-10 w-10 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-500">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
        </div>

        <div className="rounded-2xl bg-white shadow-sm border border-[#e8d98a]/40 px-5 py-5 flex items-start gap-4">
          <div className="flex-1 min-w-0">
            <p className="text-xs text-[#7a6008] font-medium tracking-wide uppercase">Commissions Due</p>
            <p className="mt-1 text-2xl font-bold text-[#B8960C] leading-none truncate">{formatCurrency(commissionDue)}</p>
            <p className="mt-1 text-xs text-[#B8960C]/60">Pending + invoiced</p>
          </div>
          <div className="shrink-0 h-10 w-10 rounded-xl bg-[#fdf3c8] flex items-center justify-center text-[#B8960C]">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z" />
            </svg>
          </div>
        </div>

        <div className="rounded-2xl bg-white shadow-sm border border-indigo-100 px-5 py-5 flex items-start gap-4">
          <div className="flex-1 min-w-0">
            <p className="text-xs text-indigo-600 font-medium tracking-wide uppercase">Viewings (7 days)</p>
            <p className="mt-1 text-3xl font-bold text-gray-900 leading-none">{viewings7d.length}</p>
            <p className="mt-1 text-xs text-gray-400">{todayAppts.length} today</p>
          </div>
          <div className="shrink-0 h-10 w-10 rounded-xl bg-indigo-50 flex items-center justify-center text-indigo-400">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </div>
        </div>

        <div className="rounded-2xl bg-white shadow-sm border border-orange-100 px-5 py-5 flex items-start gap-4">
          <div className="flex-1 min-w-0">
            <p className="text-xs text-orange-500 font-medium tracking-wide uppercase">Open Tasks</p>
            <p className="mt-1 text-3xl font-bold text-gray-900 leading-none">{openTasks.length}</p>
            <p className="mt-1 text-xs text-gray-400">{highPriorityTasks.length} high priority</p>
          </div>
          <div className="shrink-0 h-10 w-10 rounded-xl bg-orange-50 flex items-center justify-center text-orange-400">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
            </svg>
          </div>
        </div>
      </div>

      {/* ── Pipeline overview ── */}
      <div>
        <h2 className="text-sm font-semibold text-gray-700 mb-3 tracking-wide uppercase">Pipeline Overview</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {clientsByStage.map((stage) => (
            <Link key={stage.id} href={`/pipeline?stage=${stage.id}`}
              className="group rounded-xl bg-white border border-gray-100 shadow-sm px-4 py-4 hover:shadow-md hover:border-gray-200 transition-all duration-150 flex flex-col items-start gap-2">
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: stage.color }} />
                <span className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide leading-none group-hover:text-gray-700 transition-colors line-clamp-1">
                  {stage.label}
                </span>
              </div>
              <span className="text-3xl font-bold text-gray-900 leading-none">{stage.count}</span>
              <span className="text-[10px] text-gray-400">{stage.count === 1 ? "client" : "clients"}</span>
            </Link>
          ))}
        </div>
      </div>

      {/* ── Follow-up reminders ── */}
      <FollowUpReminders />

      {/* ── Bottom: Schedule + Agents | Activity feed ── */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">

        {/* Left col: Today's schedule + Agent breakdown */}
        <div className="lg:col-span-2 space-y-6">

          {/* Today's Schedule */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-gray-700 tracking-wide uppercase">Today&apos;s Schedule</h2>
                {todayAppts.length > 0 && (
                  <span className="inline-flex items-center justify-center h-4 min-w-4 px-1 rounded-full text-[9px] font-bold bg-indigo-500 text-white">
                    {todayAppts.length}
                  </span>
                )}
              </div>
              <Link href="/calendar" className="text-xs text-[#B8960C] hover:text-[#8B6914] font-medium transition-colors">
                Calendar →
              </Link>
            </div>
            <div className="rounded-2xl bg-white border border-gray-100 shadow-sm overflow-hidden">
              {todayAppts.length === 0 ? (
                <div className="px-5 py-8 text-center text-sm text-gray-400">No appointments today</div>
              ) : (
                <div className="divide-y divide-gray-50">
                  {todayAppts.map(appt => (
                    <div key={appt.id} className="flex items-start gap-3 px-5 py-4">
                      <div className="shrink-0 w-12 text-center">
                        <p className="text-sm font-bold text-gray-800">{appt.time?.slice(0, 5)}</p>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-800 truncate">{appt.client_name}</p>
                        <p className="text-xs text-gray-400 truncate">{appt.agent_name}{appt.location ? ` · ${appt.location}` : ""}</p>
                      </div>
                      <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-600 capitalize whitespace-nowrap">
                        {appt.type?.replace(/_/g, " ")}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Agent Breakdown */}
          <div>
            <h2 className="text-sm font-semibold text-gray-700 mb-3 tracking-wide uppercase">Agents</h2>
            {agentStats.length === 0 ? (
              <div className="rounded-2xl bg-white border border-gray-100 shadow-sm px-5 py-8 text-center text-sm text-gray-400">
                No agents with active clients
              </div>
            ) : (
              <div className="space-y-2">
                {agentStats.map(agent => (
                  <div key={agent.id} className="rounded-2xl bg-white border border-gray-100 shadow-sm px-5 py-4 flex items-center gap-4">
                    <Avatar name={agent.name} size="default" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-gray-800 truncate">{agent.name}</p>
                      <p className="text-xs text-gray-400 mt-0.5">{agent.total} {agent.total === 1 ? "client" : "clients"}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {agent.classA > 0 && (
                        <span className="inline-flex items-center justify-center h-5 px-1.5 rounded text-[10px] font-bold bg-red-600 text-white">{agent.classA} Hot</span>
                      )}
                      {agent.classB > 0 && (
                        <span className="inline-flex items-center justify-center h-5 px-1.5 rounded text-[10px] font-bold bg-amber-500 text-white">{agent.classB} Warm</span>
                      )}
                      {agent.classC > 0 && (
                        <span className="inline-flex items-center justify-center h-5 px-1.5 rounded text-[10px] font-bold bg-slate-400 text-white">{agent.classC} Cold</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right col: Recent Activity feed */}
        <div className="lg:col-span-3">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-gray-700 tracking-wide uppercase">Recent Activity</h2>
            <Link href="/clients" className="text-xs text-[#B8960C] hover:text-[#8B6914] font-medium transition-colors">View all →</Link>
          </div>
          <div className="rounded-2xl bg-white border border-gray-100 shadow-sm divide-y divide-gray-50 overflow-hidden">
            {activities.length === 0 ? (
              <div className="px-5 py-8 text-center text-sm text-gray-400">No recent activity</div>
            ) : (
              activities.map(activity => {
                const client = clients.find(c => c.id === activity.client_id);
                return (
                  <div key={activity.id} className="flex items-start gap-3 px-5 py-4">
                    <div className="shrink-0 h-8 w-8 rounded-full bg-gray-50 flex items-center justify-center text-sm leading-none">
                      {ACTIVITY_ICONS[activity.type] ?? "📌"}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        {client ? (
                          <Link href={`/clients/${client.id}`}
                            className="text-sm font-semibold text-gray-800 hover:text-[#B8960C] transition-colors truncate">
                            {client.first_name} {client.last_name}
                          </Link>
                        ) : (
                          <span className="text-sm font-semibold text-gray-500 truncate">General</span>
                        )}
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-gray-100 text-gray-500 capitalize whitespace-nowrap">
                          {activity.type.replace(/_/g, " ")}
                        </span>
                      </div>
                      {activity.note && (
                        <p className="mt-0.5 text-xs text-gray-400 line-clamp-1">{activity.note}</p>
                      )}
                      <p className="mt-0.5 text-[11px] text-gray-300">{activity.agent_name}</p>
                    </div>
                    <span className="shrink-0 text-[11px] text-gray-300 mt-0.5 whitespace-nowrap">
                      {relativeTime(activity.date)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
