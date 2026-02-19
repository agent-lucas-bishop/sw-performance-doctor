"use client";

import { useState, useCallback, useRef } from "react";
import {
  Cpu, HardDrive, Monitor, MemoryStick, Settings, CheckCircle2, XCircle,
  AlertTriangle, Download, ChevronRight, ChevronDown, Gauge, Wrench,
  ArrowRight, Info, Zap, RotateCcw, Activity
} from "lucide-react";
import { cn } from "@/lib/utils";

/* ─── Types ─── */
interface SystemInfo {
  cpuCores: number;
  cpuSpeed: number; // GHz
  ram: number; // GB
  gpuType: "workstation" | "gaming" | "integrated" | "";
  gpuModel: string;
  storageType: "ssd" | "hdd" | "nvme" | "";
  osVersion: string;
  swVersion: string;
}

interface SettingItem {
  id: string;
  label: string;
  description: string;
  category: string;
  recommendation: string;
  impact: "high" | "medium" | "low";
  current: "optimal" | "suboptimal" | "critical" | "unchecked";
  weight: number;
}

interface Snapshot {
  timestamp: number;
  score: number;
  systemInfo: SystemInfo;
  settings: SettingItem[];
}

/* ─── Default data ─── */
const defaultSystem: SystemInfo = {
  cpuCores: 0, cpuSpeed: 0, ram: 0, gpuType: "", gpuModel: "",
  storageType: "", osVersion: "", swVersion: "",
};

const defaultSettings: SettingItem[] = [
  { id: "verify_rebuild", label: "Verification on Rebuild", description: "Checks model integrity after every rebuild — significant performance cost", category: "Rebuild", recommendation: "Turn OFF (Tools → Options → General) unless debugging geometry errors", impact: "high", current: "unchecked", weight: 12 },
  { id: "image_quality", label: "Image Quality Slider", description: "Higher values = more tessellation = slower rotation & rebuild", category: "Display", recommendation: "Keep at low-to-mid range. Only increase for final renders", impact: "high", current: "unchecked", weight: 10 },
  { id: "lod", label: "Level of Detail (LOD)", description: "Controls how much detail is shown for distant components", category: "Display", recommendation: "Enable dynamic LOD for assemblies. Use 'Draft quality' for HLR/HLV", impact: "medium", current: "unchecked", weight: 7 },
  { id: "lam_threshold", label: "Large Assembly Mode Threshold", description: "Automatically switches to LAM when component count exceeds threshold", category: "Assembly", recommendation: "Set to 500 components (or lower for older hardware). Enable automatic LAM", impact: "high", current: "unchecked", weight: 11 },
  { id: "lightweight", label: "Lightweight Components", description: "Loads only subset of model data until you interact with a component", category: "Assembly", recommendation: "Enable 'Automatically load lightweight' for assemblies > 200 parts", impact: "high", current: "unchecked", weight: 10 },
  { id: "speedpak", label: "SpeedPak Usage", description: "Creates simplified configs of sub-assemblies for faster graphics", category: "Assembly", recommendation: "Create SpeedPak configs for all sub-assemblies > 100 parts", impact: "medium", current: "unchecked", weight: 8 },
  { id: "background_proc", label: "Background Processes", description: "SolidWorks Task Scheduler, indexing, and other background services", category: "System", recommendation: "Disable SOLIDWORKS Task Scheduler on startup. Close unnecessary background apps", impact: "medium", current: "unchecked", weight: 6 },
  { id: "realview", label: "RealView Graphics", description: "Hardware-accelerated realistic display (reflections, shadows)", category: "Display", recommendation: "Turn OFF during modeling. Only enable for visual checks", impact: "medium", current: "unchecked", weight: 7 },
  { id: "antialiasing", label: "Anti-Aliasing", description: "Smooth edges at the cost of GPU performance", category: "Display", recommendation: "Set to 'None' or 'Low' in SW options. Disable in GPU driver for SW", impact: "low", current: "unchecked", weight: 5 },
  { id: "file_location", label: "File Locations", description: "Network drives add latency to every file operation", category: "System", recommendation: "Work on LOCAL SSD/NVMe. Use PDM for check-in/check-out, not live network editing", impact: "high", current: "unchecked", weight: 11 },
  { id: "rebuild_on_open", label: "Force Rebuild on Open", description: "Rebuilds all features every time a file is opened", category: "Rebuild", recommendation: "Set to 'Prompt' or 'Never' — only rebuild when needed", impact: "medium", current: "unchecked", weight: 6 },
  { id: "feature_freeze", label: "Freeze Bar / Feature Freeze", description: "Freezes features above the bar so they don't rebuild", category: "Rebuild", recommendation: "Use freeze bar on stable features in complex parts (100+ features)", impact: "medium", current: "unchecked", weight: 7 },
];

/* ─── Helpers ─── */
function calcSystemScore(sys: SystemInfo): number {
  let s = 0, max = 0;
  // CPU cores (max 15pts)
  max += 15;
  if (sys.cpuCores >= 8) s += 15;
  else if (sys.cpuCores >= 6) s += 12;
  else if (sys.cpuCores >= 4) s += 8;
  else if (sys.cpuCores >= 2) s += 4;
  // CPU speed (max 15pts)
  max += 15;
  if (sys.cpuSpeed >= 4.0) s += 15;
  else if (sys.cpuSpeed >= 3.5) s += 12;
  else if (sys.cpuSpeed >= 3.0) s += 8;
  else if (sys.cpuSpeed > 0) s += 4;
  // RAM (max 10pts)
  max += 10;
  if (sys.ram >= 64) s += 10;
  else if (sys.ram >= 32) s += 8;
  else if (sys.ram >= 16) s += 5;
  else if (sys.ram > 0) s += 2;
  // GPU (max 10pts)
  max += 10;
  if (sys.gpuType === "workstation") s += 10;
  else if (sys.gpuType === "gaming") s += 6;
  else if (sys.gpuType === "integrated") s += 2;
  // Storage (max 10pts)
  max += 10;
  if (sys.storageType === "nvme") s += 10;
  else if (sys.storageType === "ssd") s += 7;
  else if (sys.storageType === "hdd") s += 2;

  if (max === 0) return 0;
  return Math.round((s / max) * 100);
}

function calcSettingsScore(settings: SettingItem[]): number {
  const checked = settings.filter(s => s.current !== "unchecked");
  if (checked.length === 0) return 0;
  const totalWeight = checked.reduce((a, s) => a + s.weight, 0);
  const earned = checked.reduce((a, s) => {
    if (s.current === "optimal") return a + s.weight;
    if (s.current === "suboptimal") return a + s.weight * 0.4;
    return a;
  }, 0);
  return Math.round((earned / totalWeight) * 100);
}

function calcOverallScore(sys: SystemInfo, settings: SettingItem[]): number {
  const sysScore = calcSystemScore(sys);
  const setScore = calcSettingsScore(settings);
  const checkedCount = settings.filter(s => s.current !== "unchecked").length;
  if (sysScore === 0 && checkedCount === 0) return 0;
  if (checkedCount === 0) return sysScore;
  if (sysScore === 0) return setScore;
  return Math.round(sysScore * 0.35 + setScore * 0.65);
}

function scoreColor(score: number): string {
  if (score >= 80) return "text-emerald-400";
  if (score >= 60) return "text-yellow-400";
  if (score >= 40) return "text-orange-400";
  return "text-red-400";
}

function scoreBg(score: number): string {
  if (score >= 80) return "bg-emerald-500/20 border-emerald-500/30";
  if (score >= 60) return "bg-yellow-500/20 border-yellow-500/30";
  if (score >= 40) return "bg-orange-500/20 border-orange-500/30";
  return "bg-red-500/20 border-red-500/30";
}

function scoreLabel(score: number): string {
  if (score >= 80) return "Excellent";
  if (score >= 60) return "Good";
  if (score >= 40) return "Needs Work";
  return "Critical";
}

function impactBadge(impact: "high" | "medium" | "low") {
  const colors = {
    high: "bg-red-500/20 text-red-400 border-red-500/30",
    medium: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30",
    low: "bg-blue-500/20 text-blue-400 border-blue-500/30",
  };
  return (
    <span className={cn("text-xs px-2 py-0.5 rounded-full border font-medium", colors[impact])}>
      {impact}
    </span>
  );
}

function statusIcon(status: SettingItem["current"]) {
  if (status === "optimal") return <CheckCircle2 className="w-5 h-5 text-emerald-400" />;
  if (status === "suboptimal") return <AlertTriangle className="w-5 h-5 text-yellow-400" />;
  if (status === "critical") return <XCircle className="w-5 h-5 text-red-400" />;
  return <div className="w-5 h-5 rounded-full border-2 border-muted-foreground/30" />;
}

function generateReport(sys: SystemInfo, settings: SettingItem[], score: number): string {
  const lines: string[] = [];
  lines.push("═══════════════════════════════════════════");
  lines.push("   SOLIDWORKS PERFORMANCE DOCTOR REPORT");
  lines.push("═══════════════════════════════════════════");
  lines.push(`   Generated: ${new Date().toLocaleString()}`);
  lines.push(`   Overall Score: ${score}/100 (${scoreLabel(score)})`);
  lines.push("");
  lines.push("── SYSTEM INFORMATION ──────────────────────");
  lines.push(`   CPU: ${sys.cpuCores} cores @ ${sys.cpuSpeed} GHz`);
  lines.push(`   RAM: ${sys.ram} GB`);
  lines.push(`   GPU: ${sys.gpuModel || "Not specified"} (${sys.gpuType || "N/A"})`);
  lines.push(`   Storage: ${sys.storageType.toUpperCase() || "N/A"}`);
  lines.push(`   OS: ${sys.osVersion || "N/A"}`);
  lines.push(`   SolidWorks: ${sys.swVersion || "N/A"}`);
  lines.push(`   System Score: ${calcSystemScore(sys)}/100`);
  lines.push("");
  lines.push("── SETTINGS AUDIT ─────────────────────────");
  const checked = settings.filter(s => s.current !== "unchecked");
  const unchecked = settings.filter(s => s.current === "unchecked");
  for (const s of checked) {
    const icon = s.current === "optimal" ? "✅" : s.current === "suboptimal" ? "⚠️" : "❌";
    lines.push(`   ${icon} ${s.label} [${s.impact.toUpperCase()}]`);
    lines.push(`      Status: ${s.current.toUpperCase()}`);
    lines.push(`      Fix: ${s.recommendation}`);
    lines.push("");
  }
  if (unchecked.length > 0) {
    lines.push(`   ⬜ ${unchecked.length} settings not yet audited`);
    lines.push("");
  }
  lines.push(`   Settings Score: ${calcSettingsScore(settings)}/100`);
  lines.push("");
  lines.push("── TOP RECOMMENDATIONS ────────────────────");
  const recs = checked
    .filter(s => s.current !== "optimal")
    .sort((a, b) => {
      const p = { high: 3, medium: 2, low: 1 };
      return p[b.impact] - p[a.impact] || b.weight - a.weight;
    });
  if (recs.length === 0) {
    lines.push("   🎉 All audited settings are optimal!");
  } else {
    recs.forEach((s, i) => {
      lines.push(`   ${i + 1}. [${s.impact.toUpperCase()}] ${s.label}`);
      lines.push(`      → ${s.recommendation}`);
    });
  }
  lines.push("");
  lines.push("═══════════════════════════════════════════");
  return lines.join("\n");
}

/* ─── Component ─── */
export default function Home() {
  const [step, setStep] = useState(0); // 0=system, 1=settings, 2=results
  const [systemInfo, setSystemInfo] = useState<SystemInfo>({ ...defaultSystem });
  const [settings, setSettings] = useState<SettingItem[]>(defaultSettings.map(s => ({ ...s })));
  const [expandedSetting, setExpandedSetting] = useState<string | null>(null);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const reportRef = useRef<HTMLTextAreaElement>(null);

  const score = calcOverallScore(systemInfo, settings);
  const sysScore = calcSystemScore(systemInfo);
  const setScore = calcSettingsScore(settings);

  const updateSetting = useCallback((id: string, current: SettingItem["current"]) => {
    setSettings(prev => prev.map(s => s.id === id ? { ...s, current } : s));
  }, []);

  const updateSystem = useCallback((key: keyof SystemInfo, value: string | number) => {
    setSystemInfo(prev => ({ ...prev, [key]: value }));
  }, []);

  const takeSnapshot = useCallback(() => {
    setSnapshots(prev => [...prev, {
      timestamp: Date.now(),
      score,
      systemInfo: { ...systemInfo },
      settings: settings.map(s => ({ ...s })),
    }]);
  }, [score, systemInfo, settings]);

  const exportReport = useCallback(() => {
    const text = generateReport(systemInfo, settings, score);
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sw-performance-report-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }, [systemInfo, settings, score]);

  const recommendations = settings
    .filter(s => s.current !== "unchecked" && s.current !== "optimal")
    .sort((a, b) => {
      const p = { high: 3, medium: 2, low: 1 };
      return p[b.impact] - p[a.impact] || b.weight - a.weight;
    });

  const checkedCount = settings.filter(s => s.current !== "unchecked").length;

  return (
    <main className="min-h-screen bg-background">
      {/* Header */}
      <div className="border-b border-border">
        <div className="max-w-5xl mx-auto px-8 py-8">
          <div className="flex items-center gap-4 mb-2">
            <div className="p-3 rounded-xl bg-primary/10">
              <Activity className="w-8 h-8 text-primary" />
            </div>
            <div>
              <h1 className="text-3xl font-bold tracking-tight">SolidWorks Performance Doctor</h1>
              <p className="text-muted-foreground text-lg mt-1">Diagnose and fix performance issues in minutes</p>
            </div>
          </div>
        </div>
      </div>

      {/* Progress Steps */}
      <div className="border-b border-border">
        <div className="max-w-5xl mx-auto px-8 py-5">
          <div className="flex items-center gap-3">
            {["System Info", "Settings Audit", "Results"].map((label, i) => (
              <button key={i} onClick={() => setStep(i)}
                className={cn(
                  "flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium transition-all",
                  step === i ? "bg-primary text-primary-foreground" : "bg-secondary/50 text-muted-foreground hover:text-foreground hover:bg-secondary"
                )}>
                <span className={cn("w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold",
                  step === i ? "bg-primary-foreground text-primary" : "bg-muted-foreground/20"
                )}>{i + 1}</span>
                {label}
              </button>
            ))}
            {score > 0 && (
              <div className={cn("ml-auto px-4 py-2 rounded-lg border font-bold text-lg", scoreBg(score))}>
                <span className={scoreColor(score)}>{score}</span>
                <span className="text-muted-foreground text-sm font-normal">/100</span>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-8 py-8">
        {/* Step 0: System Info */}
        {step === 0 && (
          <div className="space-y-8">
            <div className="flex items-center gap-3 mb-2">
              <Cpu className="w-6 h-6 text-blue-400" />
              <h2 className="text-2xl font-semibold">System Information</h2>
            </div>
            <p className="text-muted-foreground -mt-4">Enter your system specs to get hardware-specific recommendations.</p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* CPU */}
              <div className="rounded-xl border border-border bg-card p-6 space-y-4">
                <div className="flex items-center gap-2 text-foreground font-medium">
                  <Cpu className="w-5 h-5 text-blue-400" /> CPU
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-sm text-muted-foreground mb-1 block">Cores</label>
                    <input type="number" min={1} max={128} value={systemInfo.cpuCores || ""}
                      onChange={e => updateSystem("cpuCores", parseInt(e.target.value) || 0)}
                      className="w-full rounded-lg bg-secondary/50 border border-border px-4 py-3 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50" placeholder="e.g. 8" />
                  </div>
                  <div>
                    <label className="text-sm text-muted-foreground mb-1 block">Speed (GHz)</label>
                    <input type="number" step={0.1} min={0} value={systemInfo.cpuSpeed || ""}
                      onChange={e => updateSystem("cpuSpeed", parseFloat(e.target.value) || 0)}
                      className="w-full rounded-lg bg-secondary/50 border border-border px-4 py-3 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50" placeholder="e.g. 3.8" />
                  </div>
                </div>
              </div>

              {/* RAM */}
              <div className="rounded-xl border border-border bg-card p-6 space-y-4">
                <div className="flex items-center gap-2 text-foreground font-medium">
                  <MemoryStick className="w-5 h-5 text-purple-400" /> RAM
                </div>
                <div>
                  <label className="text-sm text-muted-foreground mb-1 block">Total (GB)</label>
                  <input type="number" min={1} value={systemInfo.ram || ""}
                    onChange={e => updateSystem("ram", parseInt(e.target.value) || 0)}
                    className="w-full rounded-lg bg-secondary/50 border border-border px-4 py-3 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50" placeholder="e.g. 32" />
                </div>
              </div>

              {/* GPU */}
              <div className="rounded-xl border border-border bg-card p-6 space-y-4">
                <div className="flex items-center gap-2 text-foreground font-medium">
                  <Monitor className="w-5 h-5 text-green-400" /> GPU
                </div>
                <div>
                  <label className="text-sm text-muted-foreground mb-1 block">Model Name</label>
                  <input type="text" value={systemInfo.gpuModel}
                    onChange={e => updateSystem("gpuModel", e.target.value)}
                    className="w-full rounded-lg bg-secondary/50 border border-border px-4 py-3 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50" placeholder="e.g. NVIDIA RTX A4000" />
                </div>
                <div>
                  <label className="text-sm text-muted-foreground mb-1 block">Type</label>
                  <div className="flex gap-2">
                    {(["workstation", "gaming", "integrated"] as const).map(t => (
                      <button key={t} onClick={() => updateSystem("gpuType", t)}
                        className={cn("flex-1 px-4 py-3 rounded-lg border text-sm font-medium transition-all capitalize",
                          systemInfo.gpuType === t
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-secondary/50 border-border text-muted-foreground hover:text-foreground"
                        )}>{t}</button>
                    ))}
                  </div>
                </div>
                {systemInfo.gpuType === "gaming" && (
                  <div className="flex items-start gap-2 p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/20">
                    <AlertTriangle className="w-4 h-4 text-yellow-400 mt-0.5 shrink-0" />
                    <p className="text-xs text-yellow-300">Gaming GPUs (GeForce) lack certified drivers for SolidWorks. Consider a Quadro/RTX Pro card for stability.</p>
                  </div>
                )}
              </div>

              {/* Storage */}
              <div className="rounded-xl border border-border bg-card p-6 space-y-4">
                <div className="flex items-center gap-2 text-foreground font-medium">
                  <HardDrive className="w-5 h-5 text-orange-400" /> Storage
                </div>
                <div>
                  <label className="text-sm text-muted-foreground mb-1 block">Primary Drive Type</label>
                  <div className="flex gap-2">
                    {(["nvme", "ssd", "hdd"] as const).map(t => (
                      <button key={t} onClick={() => updateSystem("storageType", t)}
                        className={cn("flex-1 px-4 py-3 rounded-lg border text-sm font-medium transition-all uppercase",
                          systemInfo.storageType === t
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-secondary/50 border-border text-muted-foreground hover:text-foreground"
                        )}>{t}</button>
                    ))}
                  </div>
                </div>
                {systemInfo.storageType === "hdd" && (
                  <div className="flex items-start gap-2 p-3 rounded-lg bg-red-500/10 border border-red-500/20">
                    <XCircle className="w-4 h-4 text-red-400 mt-0.5 shrink-0" />
                    <p className="text-xs text-red-300">HDD is a major bottleneck. Upgrading to NVMe SSD is the single biggest performance improvement you can make.</p>
                  </div>
                )}
              </div>

              {/* SW & OS */}
              <div className="rounded-xl border border-border bg-card p-6 space-y-4">
                <div className="flex items-center gap-2 text-foreground font-medium">
                  <Settings className="w-5 h-5 text-cyan-400" /> Software
                </div>
                <div>
                  <label className="text-sm text-muted-foreground mb-1 block">SolidWorks Version</label>
                  <input type="text" value={systemInfo.swVersion}
                    onChange={e => updateSystem("swVersion", e.target.value)}
                    className="w-full rounded-lg bg-secondary/50 border border-border px-4 py-3 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50" placeholder="e.g. 2024 SP3" />
                </div>
                <div>
                  <label className="text-sm text-muted-foreground mb-1 block">OS Version</label>
                  <input type="text" value={systemInfo.osVersion}
                    onChange={e => updateSystem("osVersion", e.target.value)}
                    className="w-full rounded-lg bg-secondary/50 border border-border px-4 py-3 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50" placeholder="e.g. Windows 11 Pro 23H2" />
                </div>
              </div>

              {/* System Score Preview */}
              <div className="rounded-xl border border-border bg-card p-6 flex flex-col items-center justify-center">
                <p className="text-sm text-muted-foreground mb-3">Hardware Score</p>
                <div className={cn("text-5xl font-bold", scoreColor(sysScore))}>{sysScore}</div>
                <div className="text-muted-foreground text-sm mt-1">/ 100</div>
                <div className={cn("mt-3 text-sm font-medium", scoreColor(sysScore))}>{sysScore > 0 ? scoreLabel(sysScore) : "Enter specs above"}</div>
              </div>
            </div>

            <div className="flex justify-end pt-4">
              <button onClick={() => setStep(1)}
                className="flex items-center gap-2 px-8 py-3 bg-primary text-primary-foreground rounded-lg font-medium hover:opacity-90 transition-opacity">
                Next: Settings Audit <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Step 1: Settings Audit */}
        {step === 1 && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Wrench className="w-6 h-6 text-amber-400" />
                <h2 className="text-2xl font-semibold">Settings Audit</h2>
              </div>
              <div className="text-sm text-muted-foreground">
                {checkedCount}/{settings.length} audited
              </div>
            </div>
            <p className="text-muted-foreground -mt-2">Review each setting in your SolidWorks installation and mark its current state.</p>

            <div className="space-y-3">
              {settings.map(setting => {
                const expanded = expandedSetting === setting.id;
                return (
                  <div key={setting.id} className="rounded-xl border border-border bg-card overflow-hidden">
                    <button
                      onClick={() => setExpandedSetting(expanded ? null : setting.id)}
                      className="w-full flex items-center gap-4 px-6 py-5 text-left hover:bg-secondary/30 transition-colors"
                    >
                      {statusIcon(setting.current)}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-3">
                          <span className="font-medium">{setting.label}</span>
                          {impactBadge(setting.impact)}
                          <span className="text-xs text-muted-foreground bg-secondary/50 px-2 py-0.5 rounded">{setting.category}</span>
                        </div>
                        <p className="text-sm text-muted-foreground mt-1 truncate">{setting.description}</p>
                      </div>
                      {expanded ? <ChevronDown className="w-5 h-5 text-muted-foreground" /> : <ChevronRight className="w-5 h-5 text-muted-foreground" />}
                    </button>
                    {expanded && (
                      <div className="px-6 pb-6 pt-2 border-t border-border space-y-4">
                        <div className="flex items-start gap-2 p-4 rounded-lg bg-blue-500/10 border border-blue-500/20">
                          <Info className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
                          <p className="text-sm text-blue-300">{setting.recommendation}</p>
                        </div>
                        <div>
                          <label className="text-sm text-muted-foreground mb-3 block">How is this setting configured in your installation?</label>
                          <div className="flex gap-2">
                            {([
                              { value: "optimal" as const, label: "✅ Optimal", desc: "Following recommendation" },
                              { value: "suboptimal" as const, label: "⚠️ Suboptimal", desc: "Partially configured" },
                              { value: "critical" as const, label: "❌ Wrong", desc: "Not following recommendation" },
                            ]).map(opt => (
                              <button key={opt.value}
                                onClick={() => updateSetting(setting.id, opt.value)}
                                className={cn("flex-1 px-4 py-3 rounded-lg border text-sm font-medium transition-all text-center",
                                  setting.current === opt.value
                                    ? opt.value === "optimal" ? "bg-emerald-500/20 border-emerald-500/30 text-emerald-400"
                                      : opt.value === "suboptimal" ? "bg-yellow-500/20 border-yellow-500/30 text-yellow-400"
                                      : "bg-red-500/20 border-red-500/30 text-red-400"
                                    : "bg-secondary/50 border-border text-muted-foreground hover:text-foreground"
                                )}>
                                <div>{opt.label}</div>
                                <div className="text-xs mt-1 opacity-70">{opt.desc}</div>
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex justify-between pt-4">
              <button onClick={() => setStep(0)}
                className="flex items-center gap-2 px-6 py-3 bg-secondary text-foreground rounded-lg font-medium hover:opacity-90 transition-opacity">
                Back
              </button>
              <button onClick={() => setStep(2)}
                className="flex items-center gap-2 px-8 py-3 bg-primary text-primary-foreground rounded-lg font-medium hover:opacity-90 transition-opacity">
                View Results <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Results */}
        {step === 2 && (
          <div className="space-y-8">
            {/* Score Overview */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className={cn("rounded-xl border p-8 text-center", scoreBg(score))}>
                <p className="text-sm text-muted-foreground mb-2">Overall Score</p>
                <div className={cn("text-6xl font-bold", scoreColor(score))}>{score}</div>
                <div className={cn("text-lg font-medium mt-2", scoreColor(score))}>{score > 0 ? scoreLabel(score) : "No data"}</div>
              </div>
              <div className="rounded-xl border border-border bg-card p-8 text-center">
                <p className="text-sm text-muted-foreground mb-2">Hardware</p>
                <div className={cn("text-4xl font-bold", scoreColor(sysScore))}>{sysScore}</div>
                <p className="text-xs text-muted-foreground mt-2">35% of total</p>
              </div>
              <div className="rounded-xl border border-border bg-card p-8 text-center">
                <p className="text-sm text-muted-foreground mb-2">Settings</p>
                <div className={cn("text-4xl font-bold", scoreColor(setScore))}>{setScore}</div>
                <p className="text-xs text-muted-foreground mt-2">65% of total • {checkedCount}/{settings.length} audited</p>
              </div>
            </div>

            {/* Recommendations */}
            <div>
              <div className="flex items-center gap-3 mb-4">
                <Zap className="w-6 h-6 text-amber-400" />
                <h2 className="text-2xl font-semibold">Fix These First</h2>
              </div>
              {recommendations.length === 0 ? (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-8 text-center">
                  <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto mb-3" />
                  <p className="text-emerald-300 font-medium text-lg">
                    {checkedCount === 0 ? "Audit your settings first to get recommendations" : "All audited settings look great!"}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {recommendations.map((rec, i) => (
                    <div key={rec.id} className="rounded-xl border border-border bg-card px-6 py-5 flex items-start gap-4">
                      <div className="text-2xl font-bold text-muted-foreground/30 w-8 text-right shrink-0">
                        {i + 1}
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-3 mb-1">
                          <span className="font-medium">{rec.label}</span>
                          {impactBadge(rec.impact)}
                          {statusIcon(rec.current)}
                        </div>
                        <p className="text-sm text-muted-foreground">{rec.recommendation}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Before/After Snapshots */}
            <div>
              <div className="flex items-center gap-3 mb-4">
                <RotateCcw className="w-6 h-6 text-cyan-400" />
                <h2 className="text-2xl font-semibold">Before / After Tracking</h2>
              </div>
              <div className="rounded-xl border border-border bg-card p-6 space-y-4">
                <p className="text-sm text-muted-foreground">
                  Take a snapshot of your current score, make changes, then take another to see improvement.
                </p>
                <button onClick={takeSnapshot}
                  className="px-6 py-3 bg-cyan-600 text-white rounded-lg font-medium hover:bg-cyan-700 transition-colors">
                  📸 Take Snapshot (Score: {score})
                </button>
                {snapshots.length > 0 && (
                  <div className="space-y-2 pt-2">
                    {snapshots.map((snap, i) => {
                      const prev = i > 0 ? snapshots[i - 1] : null;
                      const diff = prev ? snap.score - prev.score : 0;
                      return (
                        <div key={snap.timestamp} className="flex items-center gap-4 p-4 rounded-lg bg-secondary/30">
                          <span className="text-sm text-muted-foreground">#{i + 1}</span>
                          <span className="text-sm text-muted-foreground">{new Date(snap.timestamp).toLocaleTimeString()}</span>
                          <span className={cn("text-xl font-bold", scoreColor(snap.score))}>{snap.score}</span>
                          {diff !== 0 && (
                            <span className={cn("text-sm font-medium", diff > 0 ? "text-emerald-400" : "text-red-400")}>
                              {diff > 0 ? "+" : ""}{diff} pts
                            </span>
                          )}
                        </div>
                      );
                    })}
                    {snapshots.length >= 2 && (
                      <div className="pt-2">
                        <div className={cn("p-4 rounded-lg border text-center",
                          snapshots[snapshots.length - 1].score > snapshots[0].score
                            ? "bg-emerald-500/10 border-emerald-500/30"
                            : "bg-red-500/10 border-red-500/30"
                        )}>
                          <span className="text-sm text-muted-foreground">Total change: </span>
                          <span className={cn("text-lg font-bold",
                            snapshots[snapshots.length - 1].score > snapshots[0].score ? "text-emerald-400" : "text-red-400"
                          )}>
                            {snapshots[snapshots.length - 1].score - snapshots[0].score > 0 ? "+" : ""}
                            {snapshots[snapshots.length - 1].score - snapshots[0].score} points
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Export */}
            <div>
              <div className="flex items-center gap-3 mb-4">
                <Download className="w-6 h-6 text-violet-400" />
                <h2 className="text-2xl font-semibold">Export Report</h2>
              </div>
              <div className="rounded-xl border border-border bg-card p-6 space-y-4">
                <button onClick={exportReport}
                  className="flex items-center gap-2 px-6 py-3 bg-violet-600 text-white rounded-lg font-medium hover:bg-violet-700 transition-colors">
                  <Download className="w-4 h-4" /> Download Report (.txt)
                </button>
                <details className="group">
                  <summary className="text-sm text-muted-foreground cursor-pointer hover:text-foreground">Preview report</summary>
                  <pre className="mt-3 p-4 rounded-lg bg-secondary/30 text-xs text-muted-foreground overflow-x-auto whitespace-pre font-mono max-h-96 overflow-y-auto">
                    {generateReport(systemInfo, settings, score)}
                  </pre>
                </details>
              </div>
            </div>

            <div className="flex justify-start pt-4">
              <button onClick={() => setStep(1)}
                className="flex items-center gap-2 px-6 py-3 bg-secondary text-foreground rounded-lg font-medium hover:opacity-90 transition-opacity">
                Back to Audit
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="border-t border-border mt-16">
        <div className="max-w-5xl mx-auto px-8 py-6 text-center text-sm text-muted-foreground">
          100% client-side • No data leaves your browser • Not affiliated with Dassault Systèmes
        </div>
      </div>
    </main>
  );
}
