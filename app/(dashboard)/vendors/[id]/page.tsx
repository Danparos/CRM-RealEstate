"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft, Save, Check, Phone, Mail, Globe, Home,
  Building2, ChevronDown, ChevronUp, Loader2, CalendarDays, BadgePercent, Plus, X
} from "lucide-react";
import { getVendor, upsertVendor } from "@/lib/db/vendors";
import { getAllAgents } from "@/lib/db/agents";
import { getAllProperties, setPropertyVendor } from "@/lib/db/properties";
import { getActivitiesForVendor, createActivity } from "@/lib/db/activities";
import { createClient } from "@/lib/supabase/client";
import { ActivityTimeline } from "@/components/clients/activity-timeline";
import type { Vendor, VendorStage, Agent, Activity, ActivityType, OwnerType } from "@/types";
import type { Property } from "@/types";
import { cn } from "@/lib/utils";

const STAGE_CONFIG: Record<VendorStage, { label: string; dot: string; badge: string }> = {
  owner_inquiry:     { label: "Owner Inquiry",     dot: "bg-sky-400",     badge: "bg-sky-50 text-sky-700 border-sky-200"         },
  valuation:         { label: "Valuation",         dot: "bg-violet-400",  badge: "bg-violet-50 text-violet-700 border-violet-200" },
  listing_agreement: { label: "Listing Agreement", dot: "bg-amber-400",   badge: "bg-amber-50 text-amber-700 border-amber-200"    },
  listed:            { label: "Listed",            dot: "bg-emerald-400", badge: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  under_offer:       { label: "Under Offer",       dot: "bg-orange-400",  badge: "bg-orange-50 text-orange-700 border-orange-200"  },
  legal_process:     { label: "Legal Process",     dot: "bg-red-400",     badge: "bg-red-50 text-red-700 border-red-200"           },
  sold:              { label: "Sold",              dot: "bg-stone-400",   badge: "bg-stone-100 text-stone-600 border-stone-200"    },
  withdrawn:         { label: "Withdrawn",         dot: "bg-stone-300",   badge: "bg-stone-50 text-stone-400 border-stone-200"     },
};

const STAGE_OPTIONS: VendorStage[] = [
  "owner_inquiry", "valuation", "listing_agreement", "listed",
  "under_offer", "legal_process", "sold", "withdrawn",
];

const ACTIVITY_TYPES: { value: ActivityType; label: string }[] = [
  { value: "phone_call", label: "Phone Call" },
  { value: "whatsapp",   label: "WhatsApp"   },
  { value: "email",      label: "Email"      },
  { value: "meeting",    label: "Meeting"    },
  { value: "note",       label: "Note"       },
  { value: "document",   label: "Document"   },
];

const inp = "h-10 w-full rounded-xl border border-stone-200 bg-white px-3 text-sm text-stone-800 outline-none focus:border-[#B8960C] focus:ring-2 focus:ring-[#B8960C]/20 transition-all";

function fmt(n?: number) {
  if (!n) return "—";
  return "€" + n.toLocaleString("de-DE");
}

function Section({ title, icon: Icon, open, onToggle, children }: {
  title: string; icon?: React.ElementType; open: boolean; onToggle: () => void; children: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-hidden">
      <button type="button" onClick={onToggle}
        className="w-full flex items-center justify-between px-6 py-4 hover:bg-stone-50 transition-colors">
        <div className="flex items-center gap-2.5">
          {Icon && <Icon size={15} className="text-stone-400" />}
          <span className="font-semibold text-stone-800 text-[15px]">{title}</span>
        </div>
        {open ? <ChevronUp size={15} className="text-stone-400" /> : <ChevronDown size={15} className="text-stone-400" />}
      </button>
      {open && <div className="px-6 pb-6 pt-2 border-t border-stone-100">{children}</div>}
    </div>
  );
}

export default function VendorDetailPage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const [vendor,          setVendor]          = useState<Vendor | null>(null);
  const [agents,          setAgents]          = useState<Agent[]>([]);
  const [properties,      setProperties]      = useState<Property[]>([]);
  const [linkedProps,     setLinkedProps]     = useState<Property[]>([]);
  const [activities,      setActivities]      = useState<Activity[]>([]);
  const [addingProperty,  setAddingProperty]  = useState(false);
  const [propToAdd,       setPropToAdd]       = useState("");
  const [currentAgentName, setCurrentAgentName] = useState("Agent");
  const [loading,  setLoading]  = useState(true);
  const [saving,   setSaving]   = useState(false);
  const [saved,    setSaved]    = useState(false);
  const [sections, setSections] = useState({ contact: true, property: true, activity: true });
  const [actType,  setActType]  = useState<ActivityType>("phone_call");
  const [actNote,  setActNote]  = useState("");
  const [logging,  setLogging]  = useState(false);

  useEffect(() => {
    Promise.all([
      getVendor(params.id),
      getAllAgents(),
      getAllProperties(),
      getActivitiesForVendor(params.id),
      createClient().auth.getUser(),
    ]).then(([v, a, p, acts, { data: { user } }]) => {
      setVendor(v);
      committedVendor.current = v;
      setAgents(a.filter(ag => ag.active !== false));
      const allProps = p.filter(pr => pr.status !== "archived");
      setLinkedProps(allProps.filter(pr => (pr as any).vendorId === params.id));
      setProperties(allProps.filter(pr => !(pr as any).vendorId));
      setActivities(acts);
      if (user?.email) {
        const me = a.find(ag => ag.email === user.email);
        if (me) setCurrentAgentName(me.name);
      }
      setLoading(false);
    });
  }, [params.id]);

  const committedVendor = useRef<Vendor | null>(null);

  const update = useCallback((patch: Partial<Vendor>) => {
    setVendor(prev => prev ? { ...prev, ...patch } : prev);
  }, []);

  const logFieldChange = useCallback(async (field: string, oldVal: string, newVal: string, vendorId: string) => {
    if (oldVal === newVal) return;
    const act = await createActivity({
      vendorId,
      type:      "note",
      note:      `${field}: ${oldVal} → ${newVal}`,
      agentName: currentAgentName,
    });
    if (act) setActivities(prev => [act, ...prev]);
  }, [currentAgentName]);

  const handleBlurSave = useCallback(async (patch: Partial<Vendor>, logEntry?: { field: string; old: string; new: string }) => {
    setVendor(prev => {
      if (!prev) return prev;
      const updated = { ...prev, ...patch, updatedAt: new Date().toISOString() };
      upsertVendor(updated);
      committedVendor.current = updated;
      return updated;
    });
    if (logEntry) {
      await logFieldChange(logEntry.field, logEntry.old, logEntry.new, (committedVendor.current ?? vendor)!.id);
    }
  }, [vendor, logFieldChange]);

  const handleLinkProperty = async () => {
    if (!propToAdd || !vendor) return;
    const prop = properties.find(p => p.id === propToAdd);
    if (!prop) return;
    const ok = await setPropertyVendor(propToAdd, vendor.id);
    if (!ok) return;
    setLinkedProps(prev => [...prev, { ...prop, vendorId: vendor.id }]);
    setProperties(prev => prev.filter(p => p.id !== propToAdd));
    setPropToAdd("");
    setAddingProperty(false);
    const act = await createActivity({ vendorId: vendor.id, type: "note", note: `Property linked: ${prop.reference}`, agentName: currentAgentName });
    if (act) setActivities(prev => [act, ...prev]);
  };

  const handleUnlinkProperty = async (propId: string) => {
    if (!vendor) return;
    const prop = linkedProps.find(p => p.id === propId);
    if (!prop) return;
    const ok = await setPropertyVendor(propId, null);
    if (!ok) return;
    setLinkedProps(prev => prev.filter(p => p.id !== propId));
    setProperties(prev => [...prev, { ...prop, vendorId: undefined }]);
    const act = await createActivity({ vendorId: vendor.id, type: "note", note: `Property unlinked: ${prop.reference}`, agentName: currentAgentName });
    if (act) setActivities(prev => [act, ...prev]);
  };

  const handleSave = async () => {
    if (!vendor) return;
    setSaving(true);
    const now = new Date().toISOString();
    const updated = { ...vendor, updatedAt: now };
    await upsertVendor(updated);
    committedVendor.current = updated;
    setVendor(updated);
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleStageChange = async (newStage: VendorStage) => {
    if (!vendor || newStage === vendor.stage) return;
    const oldLabel = STAGE_CONFIG[vendor.stage].label;
    const newLabel = STAGE_CONFIG[newStage].label;
    const now = new Date().toISOString();
    update({ stage: newStage, stageEnteredAt: now });
    const act = await createActivity({
      vendorId:  vendor.id,
      type:      "stage_change",
      note:      `Stage changed: ${oldLabel} → ${newLabel}`,
      agentName: currentAgentName,
    });
    if (act) setActivities(prev => [act, ...prev]);
  };

  const logActivity = async () => {
    if (!vendor || !actNote.trim()) return;
    setLogging(true);
    const now = new Date().toISOString();
    const act = await createActivity({
      vendorId:  vendor.id,
      type:      actType,
      note:      actNote.trim(),
      agentName: currentAgentName,
    });
    if (act) {
      setActivities(prev => [act, ...prev]);
      update({ lastActivityAt: now, lastActivityNote: actNote.trim() });
      await upsertVendor({ ...vendor, lastActivityAt: now, lastActivityNote: actNote.trim() });
    }
    setActNote("");
    setLogging(false);
  };

  if (loading) return (
    <div className="flex items-center justify-center py-24">
      <div className="h-7 w-7 rounded-full border-2 border-[#B8960C] border-t-transparent animate-spin" />
    </div>
  );

  if (!vendor) return (
    <div className="text-center py-24 text-stone-400">
      <p>Vendor not found.</p>
      <Link href="/vendors" className="text-[#B8960C] text-sm font-semibold hover:underline mt-2 block">Back to property owners</Link>
    </div>
  );

  const cfg = STAGE_CONFIG[vendor.stage];

  return (
    <div className="max-w-3xl space-y-5">

      {/* Header */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <Link href="/vendors" className="h-8 w-8 flex items-center justify-center rounded-full border border-stone-200 bg-white text-stone-400 hover:text-stone-700 hover:border-stone-300 transition-colors">
            <ArrowLeft size={14} strokeWidth={2} />
          </Link>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="font-serif text-2xl font-semibold text-stone-900">
                {vendor.firstName} {vendor.lastName}
              </h1>
              <span className={cn("inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border", cfg.badge)}>
                <span className={cn("h-1.5 w-1.5 rounded-full", cfg.dot)} />
                {cfg.label}
              </span>
            </div>
            {vendor.createdAt && (
              <p className="text-[11px] text-stone-400 mt-0.5">
                Added {new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(vendor.createdAt))}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {/* Stage selector */}
          <select
            value={vendor.stage}
            onChange={e => handleStageChange(e.target.value as VendorStage)}
            className={cn("px-3 py-1.5 rounded-lg text-xs font-semibold border focus:outline-none appearance-none cursor-pointer", cfg.badge)}
          >
            {STAGE_OPTIONS.map(s => (
              <option key={s} value={s}>{STAGE_CONFIG[s].label}</option>
            ))}
          </select>
          <button onClick={handleSave} disabled={saving}
            className={cn("inline-flex items-center gap-2 h-9 px-4 rounded-lg text-sm font-semibold transition-all",
              saved ? "bg-emerald-500 text-white" : "bg-[#B8960C] text-white hover:bg-[#9e7f0a]")}>
            {saved ? <><Check size={14} /> Saved</> : saving ? "Saving…" : <><Save size={14} /> Save</>}
          </button>
        </div>
      </div>

      {/* Contact section */}
      <Section title="Contact Details" icon={Phone} open={sections.contact} onToggle={() => setSections(s => ({ ...s, contact: !s.contact }))}>
        <div className="grid grid-cols-2 gap-4 pt-4">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5">First Name</label>
            <input value={vendor.firstName} onChange={e => update({ firstName: e.target.value })}
              onBlur={e => handleBlurSave({ firstName: e.target.value }, { field: "First name", old: committedVendor.current?.firstName ?? "—", new: e.target.value || "—" })}
              className={inp} />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5">Last Name</label>
            <input value={vendor.lastName} onChange={e => update({ lastName: e.target.value })}
              onBlur={e => handleBlurSave({ lastName: e.target.value }, { field: "Last name", old: committedVendor.current?.lastName ?? "—", new: e.target.value || "—" })}
              className={inp} />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5">Email</label>
            <input type="email" value={vendor.email ?? ""} onChange={e => update({ email: e.target.value || undefined })}
              onBlur={e => handleBlurSave({ email: e.target.value || undefined }, { field: "Email", old: committedVendor.current?.email ?? "—", new: e.target.value || "—" })}
              className={inp} placeholder="owner@email.com" />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5">Phone / WhatsApp</label>
            <input type="tel" value={vendor.phone ?? ""} onChange={e => update({ phone: e.target.value || undefined })}
              onBlur={e => handleBlurSave({ phone: e.target.value || undefined }, { field: "Phone", old: committedVendor.current?.phone ?? "—", new: e.target.value || "—" })}
              className={inp} placeholder="+30 694 …" />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5">Nationality</label>
            <input value={vendor.nationality ?? ""} onChange={e => update({ nationality: e.target.value || undefined })}
              onBlur={e => handleBlurSave({ nationality: e.target.value || undefined }, { field: "Nationality", old: committedVendor.current?.nationality ?? "—", new: e.target.value || "—" })}
              className={inp} placeholder="e.g. GR, DE" />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5">Owner Type</label>
            <div className="flex gap-3 mt-1">
              {(["private_owner", "developer"] as OwnerType[]).map(ot => (
                <label key={ot} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="ownerType"
                    value={ot}
                    checked={vendor.ownerType === ot}
                    onChange={() => {
                      const old = committedVendor.current?.ownerType ?? "—";
                      const label = ot === "private_owner" ? "Private Owner" : "Developer";
                      update({ ownerType: ot });
                      handleBlurSave({ ownerType: ot }, { field: "Owner type", old, new: label });
                    }}
                    className="accent-[#B8960C]"
                  />
                  <span className="text-sm text-stone-700">{ot === "private_owner" ? "Private Owner" : "Developer"}</span>
                </label>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5">Assigned Agent</label>
            <select
              value={vendor.primaryAgentId ?? ""}
              onChange={e => {
                const a = agents.find(ag => ag.id === e.target.value);
                const newName = a?.name;
                const oldName = committedVendor.current?.primaryAgent;
                update({ primaryAgentId: e.target.value || undefined, primaryAgent: newName });
                handleBlurSave({ primaryAgentId: e.target.value || undefined, primaryAgent: newName }, { field: "Agent", old: oldName ?? "—", new: newName ?? "—" });
              }}
              className={inp + " appearance-none cursor-pointer"}
            >
              <option value="">— Select agent —</option>
              {agents.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
        </div>
      </Section>

      {/* Linked properties */}
      <Section title="Linked Property" icon={Home} open={sections.property} onToggle={() => setSections(s => ({ ...s, property: !s.property }))}>
        <div className="pt-4">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5">Linked Properties</label>
            <div className="space-y-2 mb-2">
              {linkedProps.length === 0 && !addingProperty && (
                <p className="text-sm text-stone-400 py-1">No properties linked yet</p>
              )}
              {linkedProps.map(p => (
                <div key={p.id} className="flex items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2">
                  <Building2 size={13} className="text-stone-400 shrink-0" />
                  <Link href={`/properties/${p.id}`}
                    className="flex-1 text-sm text-stone-800 font-medium hover:text-[#B8960C] transition-colors">
                    {p.reference} · {Object.values(p.title)[0] ?? ""}
                  </Link>
                  <button onClick={() => handleUnlinkProperty(p.id)}
                    className="text-stone-300 hover:text-red-500 transition-colors p-1 rounded"
                    title="Unlink property">
                    <X size={12} strokeWidth={2.5} />
                  </button>
                </div>
              ))}
            </div>
            {addingProperty ? (
              <div className="flex gap-2">
                <select value={propToAdd} onChange={e => setPropToAdd(e.target.value)}
                  className={inp + " appearance-none cursor-pointer"}>
                  <option value="">— Select property —</option>
                  {properties.map(p => (
                    <option key={p.id} value={p.id}>{p.reference} · {Object.values(p.title)[0] ?? ""}</option>
                  ))}
                </select>
                <button onClick={handleLinkProperty} disabled={!propToAdd}
                  className="h-10 px-4 rounded-xl bg-[#B8960C] text-white text-xs font-semibold hover:bg-[#9e7f0a] transition-colors disabled:opacity-40 shrink-0">
                  Link
                </button>
                <button onClick={() => { setAddingProperty(false); setPropToAdd(""); }}
                  className="h-10 px-3 rounded-xl border border-stone-200 text-stone-500 text-xs font-medium hover:border-stone-300 transition-colors shrink-0">
                  Cancel
                </button>
              </div>
            ) : (
              <button onClick={() => setAddingProperty(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B8960C] hover:underline">
                <Plus size={12} strokeWidth={2.5} /> Add property
              </button>
            )}
          </div>
        </div>
      </Section>

      {/* Activity section */}
      <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-hidden">
        <button type="button" onClick={() => setSections(s => ({ ...s, activity: !s.activity }))}
          className="w-full flex items-center justify-between px-6 py-4 hover:bg-stone-50 transition-colors">
          <div className="flex items-center gap-2.5">
            <CalendarDays size={15} className="text-stone-400" />
            <span className="font-semibold text-stone-800 text-[15px]">Activity History</span>
            {activities.length > 0 && (
              <span className="h-5 px-1.5 rounded-full bg-stone-100 text-[11px] font-semibold text-stone-500 flex items-center">{activities.length}</span>
            )}
          </div>
          {sections.activity ? <ChevronUp size={15} className="text-stone-400" /> : <ChevronDown size={15} className="text-stone-400" />}
        </button>
        {sections.activity && (
          <div className="px-6 pb-6 pt-2 border-t border-stone-100">
            {/* Log activity */}
            <div className="flex gap-2 mb-6 mt-2">
              <select value={actType} onChange={e => setActType(e.target.value as ActivityType)}
                className="h-9 rounded-lg border border-stone-200 bg-white px-2.5 text-xs text-stone-700 focus:outline-none focus:border-[#B8960C] shrink-0">
                {ACTIVITY_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
              <input
                value={actNote}
                onChange={e => setActNote(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); logActivity(); }}}
                placeholder="Add a note…"
                className="flex-1 h-9 rounded-lg border border-stone-200 bg-white px-3 text-sm text-stone-800 outline-none focus:border-[#B8960C] focus:ring-2 focus:ring-[#B8960C]/20 transition-all"
              />
              <button onClick={logActivity} disabled={logging || !actNote.trim()}
                className="h-9 px-4 rounded-lg bg-[#B8960C] text-white text-xs font-semibold hover:bg-[#9e7f0a] transition-colors disabled:opacity-40 shrink-0 flex items-center gap-1.5">
                {logging ? <Loader2 size={12} className="animate-spin" /> : null}
                Log
              </button>
            </div>
            <ActivityTimeline activities={activities} />
          </div>
        )}
      </div>
    </div>
  );
}
