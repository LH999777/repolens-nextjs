"use client";

import React, { useEffect, useRef, useState } from "react";
import mermaid from "mermaid";
import {
  Sparkles,
  GitBranch,
  Download,
  Volume2,
  Square,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  RefreshCw,
  FileCode,
  MessageSquare,
  Copy,
  Check,
} from "lucide-react";

interface TechItem {
  name: string;
  category: string;
  role: string;
}

interface KeyFileItem {
  path: string;
  purpose: string;
  complexity: "Low" | "Medium" | "High" | string;
}

interface RepoAnalysis {
  project_name: string;
  one_liner: string;
  architecture_summary: string;
  tech_stack: TechItem[];
  mermaid_diagram: string;
  key_files: KeyFileItem[];
  execution_flow: string[];
  setup_commands: string[];
  onboarding_tips: string[];
  meta: {
    full_name: string;
    stars: number;
    language: string;
    file_count: number;
    tree_preview: string[];
  };
}

interface ChatTurn {
  question: string;
  answer: string;
}

const PRESETS = [
  { label: "pallets/flask", url: "https://github.com/pallets/flask" },
  { label: "tiangolo/fastapi", url: "https://github.com/tiangolo/fastapi" },
  { label: "LH999777/Venturemind-Ai", url: "https://github.com/LH999777/Venturemind-Ai" },
];

export default function HomePage() {
  const [repoUrl, setRepoUrl] = useState("https://github.com/pallets/flask");
  const [loading, setLoading] = useState(false);
  const [elapsedSec, setElapsedSec] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<RepoAnalysis | null>(null);
  const [cacheMap, setCacheMap] = useState<Record<string, RepoAnalysis>>({});

  // Diagram & table controls
  const [zoom, setZoom] = useState(1);
  const [horizontal, setHorizontal] = useState(false);
  const [svgMarkup, setSvgMarkup] = useState<string>("");
  const [complexityFilter, setComplexityFilter] = useState<string>("ALL");
  const [fileQuery, setFileQuery] = useState<string>("");
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  // Q&A state
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [chatTurns, setChatTurns] = useState<ChatTurn[]>([]);
  const qaRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    mermaid.initialize({ startOnLoad: false, theme: "dark" });
  }, []);

  useEffect(() => {
    if (!data?.mermaid_diagram) return;
    let active = true;
    (async () => {
      try {
        let code = data.mermaid_diagram.replace(/```mermaid|```/g, "").trim();
        code = horizontal
          ? code.replace(/^(graph|flowchart)\s+TD/i, "$1 LR")
          : code.replace(/^(graph|flowchart)\s+LR/i, "$1 TD");
        const { svg } = await mermaid.render(`diagram_${Date.now()}`, code);
        if (active) setSvgMarkup(svg);
      } catch {
        if (active) setSvgMarkup("");
      }
    })();
    return () => {
      active = false;
    };
  }, [data, horizontal]);

  async function handleExplain(targetUrl?: string, forceRefresh = false) {
    const cleanUrl = (targetUrl ?? repoUrl).trim();
    if (!cleanUrl) return;
    setRepoUrl(cleanUrl);
    setError(null);

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
    }

    if (!forceRefresh && cacheMap[cleanUrl]) {
      setData(cacheMap[cleanUrl]);
      setChatTurns([]);
      setZoom(1);
      setElapsedSec("0.04s (cached)");
      return;
    }

    setLoading(true);
    setChatTurns([]);
    setZoom(1);
    const start = performance.now();

    try {
      const res = await fetch("/api/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repoUrl: cleanUrl }),
      });
      const text = await res.text();
      let json: { data?: RepoAnalysis; error?: string };
      try {
        json = JSON.parse(text);
      } catch {
        throw new Error(`Non-JSON response from server: ${text.slice(0, 80)}`);
      }
      if (!res.ok || !json.data) {
        throw new Error(json.error || "Failed to analyze repository.");
      }

      const sec = ((performance.now() - start) / 1000).toFixed(2) + "s";
      setElapsedSec(sec);
      setData(json.data);
      setCacheMap((prev) => ({ ...prev, [cleanUrl]: json.data! }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  async function handleAsk(customQuestion?: string) {
    const q = (customQuestion ?? question).trim();
    if (!q || !data || asking) return;
    if (!customQuestion) setQuestion("");
    setAsking(true);

    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          repoContext: JSON.stringify(data),
          question: q,
        }),
      });
      const text = await res.text();
      const json = JSON.parse(text);
      const ans = res.ok
        ? json.answer || "No answer returned."
        : `Error: ${json.error || "Request failed."}`;
      setChatTurns((prev) => [{ question: q, answer: ans }, ...prev]);
    } catch (err) {
      setChatTurns((prev) => [
        {
          question: q,
          answer: err instanceof Error ? err.message : "Failed to reach /api/ask.",
        },
        ...prev,
      ]);
    } finally {
      setAsking(false);
    }
  }

  function inspectFile(filePath: string) {
    qaRef.current?.scrollIntoView({ behavior: "smooth" });
    handleAsk(`Explain the role of ${filePath} and how it connects with the rest of the project.`);
  }

  function toggleVoice() {
    if (!data || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const utter = new SpeechSynthesisUtterance(
      `${data.project_name}. ${data.one_liner}. ${data.architecture_summary}`
    );
    utter.onend = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  }

  function copySetup() {
    if (!data) return;
    navigator.clipboard.writeText((data.setup_commands || []).join("\n"));
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 1500);
  }

  function exportMarkdown() {
    if (!data) return;
    const md = [
      `# ${data.project_name}`,
      "",
      `> ${data.one_liner}`,
      "",
      "## Architecture Summary",
      data.architecture_summary,
      "",
      "## Architecture Diagram",
      "```mermaid",
      data.mermaid_diagram,
      "```",
      "",
      "## Key Files",
      ...(data.key_files || []).map(
        (f) => `- \`${f.path}\` (${f.complexity}): ${f.purpose}`
      ),
      "",
      "## Setup Commands",
      "```bash",
      ...(data.setup_commands || []),
      "```",
    ].join("\n");

    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ARCHITECTURE.md";
    a.click();
    URL.revokeObjectURL(url);
  }

  const filteredFiles = (data?.key_files || []).filter((f) => {
    const matchesText =
      f.path.toLowerCase().includes(fileQuery.toLowerCase()) ||
      f.purpose.toLowerCase().includes(fileQuery.toLowerCase());
    const matchesComp =
      complexityFilter === "ALL" ||
      (f.complexity || "").toUpperCase() === complexityFilter.toUpperCase();
    return matchesText && matchesComp;
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center text-slate-950 font-black text-xl">
            R
          </div>
          <div>
            <h1 className="text-xl font-bold text-white flex items-center gap-2">
              RepoLens <span className="text-amber-400">AI</span>
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/30">
                Next.js + Gemini
              </span>
            </h1>
            <p className="text-xs text-slate-400">
              Instant repository architecture diagrams, file walkthroughs & codebase Q&A
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {elapsedSec && (
            <span className="text-xs font-mono px-3 py-1.5 rounded-full bg-sky-950 text-sky-300 border border-sky-800">
              ⚡ {elapsedSec}
            </span>
          )}
          <span className="text-xs px-3 py-1.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-800 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" /> Structured JSON
          </span>
        </div>
      </header>

      {/* Search & Presets */}
      <section className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={repoUrl}
            onChange={(e) => setRepoUrl(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleExplain()}
            placeholder="https://github.com/pallets/flask"
            className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
          />
          <button
            onClick={() => handleExplain()}
            disabled={loading}
            className="bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-bold px-6 py-3 rounded-xl text-sm transition cursor-pointer"
          >
            {loading ? "Analyzing..." : "Explain Repository →"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-400 flex items-center gap-1">
            <GitBranch className="w-3.5 h-3.5 text-amber-400" /> Presets:
          </span>
          {PRESETS.map((p) => (
            <button
              key={p.url}
              onClick={() => handleExplain(p.url)}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer"
            >
              {p.label}
            </button>
          ))}
        </div>
      </section>

      {error && (
        <div className="bg-rose-950/80 border border-rose-700 text-rose-200 p-4 rounded-xl text-sm">
          {error}
        </div>
      )}

      {loading && (
        <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-12 text-center space-y-3">
          <div className="w-8 h-8 border-4 border-amber-400 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-amber-300 font-medium">
            Fetching repository structure & generating architecture via Gemini...
          </p>
        </div>
      )}

      {data && !loading && (
        <main className="space-y-6">
          {/* Overview Card */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 flex flex-wrap justify-between items-start gap-4">
            <div className="space-y-2 max-w-3xl">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-2xl font-bold text-white">
                  {data.project_name || data.meta.full_name}
                </h2>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                  ★ {data.meta.stars}
                </span>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-200">
                  {data.meta.language}
                </span>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30">
                  {data.meta.file_count} files
                </span>
              </div>
              <p className="text-sm text-slate-200 font-medium">{data.one_liner}</p>
              <p className="text-xs text-slate-400 leading-relaxed">{data.architecture_summary}</p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => handleExplain(repoUrl, true)}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Refresh
              </button>
              <button
                onClick={toggleVoice}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
              >
                {speaking ? <Square className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                {speaking ? "Stop" : "Voice Pitch"}
              </button>
              <button
                onClick={exportMarkdown}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Export ARCHITECTURE.md
              </button>
            </div>
          </div>

          {/* Tech Stack & Setup */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                Tech Stack
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(data.tech_stack || []).map((t, idx) => (
                  <div
                    key={`${t.name}-${idx}`}
                    className="bg-slate-950 border border-slate-800 rounded-xl p-3"
                  >
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-xs font-semibold text-white">{t.name}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-amber-300">
                        {t.category}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">{t.role}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <div className="flex justify-between items-center">
                <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                  Quickstart Commands
                </h3>
                <button
                  onClick={copySetup}
                  className="text-xs px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1 cursor-pointer"
                >
                  {copiedCmd ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedCmd ? "Copied" : "Copy"}
                </button>
              </div>
              <pre className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 text-xs text-emerald-300 overflow-x-auto leading-relaxed">
                {(data.setup_commands || []).join("\n")}
              </pre>
            </div>
          </div>

          {/* Diagram & File Tree */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                  Architecture Diagram
                </h3>
                <div className="flex items-center gap-1.5 text-xs">
                  <button
                    onClick={() => setHorizontal((h) => !h)}
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                  >
                    {horizontal ? "TD View" : "LR View"}
                  </button>
                  <button
                    onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
                    className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 cursor-pointer"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setZoom(1)}
                    className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setZoom((z) => Math.min(1.8, +(z + 0.15).toFixed(2)))}
                    className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 cursor-pointer"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 min-h-[240px] overflow-auto flex justify-center items-start">
                {svgMarkup ? (
                  <div
                    style={{ transform: `scale(${zoom})`, transformOrigin: "top center" }}
                    className="transition-transform duration-150"
                    dangerouslySetInnerHTML={{ __html: svgMarkup }}
                  />
                ) : (
                  <pre className="text-xs text-slate-400 whitespace-pre-wrap">
                    {data.mermaid_diagram}
                  </pre>
                )}
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-sky-400">
                File Tree (Click to Ask)
              </h3>
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-2 max-h-[260px] overflow-y-auto space-y-1">
                {(data.meta.tree_preview || []).map((filePath) => (
                  <button
                    key={filePath}
                    onClick={() => inspectFile(filePath)}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-xs font-mono text-slate-300 hover:text-amber-300 flex items-center gap-2 truncate cursor-pointer"
                  >
                    <FileCode className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span className="truncate">{filePath}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Execution Flow & Onboarding */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-sky-400">
                Execution Flow
              </h3>
              <ol className="list-decimal list-inside space-y-2 text-xs text-slate-300 leading-relaxed">
                {(data.execution_flow || []).map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-purple-400">
                Onboarding Tips
              </h3>
              <ul className="list-disc list-inside space-y-2 text-xs text-slate-300 leading-relaxed">
                {(data.onboarding_tips || []).map((tip, i) => (
                  <li key={i}>{tip}</li>
                ))}
              </ul>
            </div>
          </div>

          {/* Key Files Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap justify-between items-center gap-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                Key Files Breakdown
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={fileQuery}
                  onChange={(e) => setFileQuery(e.target.value)}
                  placeholder="Filter files..."
                  className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1 text-xs text-slate-200 focus:outline-none focus:border-amber-400"
                />
                {["ALL", "High", "Medium", "Low"].map((lvl) => (
                  <button
                    key={lvl}
                    onClick={() => setComplexityFilter(lvl)}
                    className={`px-2.5 py-1 rounded-md text-xs cursor-pointer ${
                      complexityFilter === lvl
                        ? "bg-amber-400 text-slate-950 font-semibold"
                        : "bg-slate-800 text-slate-300"
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3">File</th>
                    <th className="py-2.5 px-3">Purpose</th>
                    <th className="py-2.5 px-3">Complexity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filteredFiles.map((f, idx) => (
                    <tr
                      key={`${f.path}-${idx}`}
                      onClick={() => inspectFile(f.path)}
                      className="hover:bg-slate-800/40 cursor-pointer"
                    >
                      <td className="py-2.5 px-3 font-mono text-amber-300">{f.path}</td>
                      <td className="py-2.5 px-3 text-slate-300">{f.purpose}</td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 text-[11px]">
                          {f.complexity}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Ask the Codebase */}
          <div
            ref={qaRef}
            className="bg-slate-900 border border-amber-500/30 rounded-2xl p-6 space-y-4"
          >
            <div className="flex flex-wrap justify-between items-center gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5" /> Ask the Codebase
              </h3>
              <div className="flex flex-wrap gap-1.5 text-xs">
                <button
                  onClick={() => handleAsk("What is the main entry point and request flow?")}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                >
                  Entry point?
                </button>
                <button
                  onClick={() => handleAsk("Where should a new contributor add features safely?")}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                >
                  How to extend?
                </button>
              </div>
            </div>

            <div className="flex gap-3">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleAsk()}
                placeholder="Ask anything about this repository..."
                className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-amber-400"
              />
              <button
                onClick={() => handleAsk()}
                disabled={asking}
                className="bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-bold px-5 py-2.5 rounded-xl text-sm cursor-pointer"
              >
                {asking ? "..." : "Ask"}
              </button>
            </div>

            {chatTurns.length > 0 && (
              <div className="space-y-3">
                {chatTurns.map((turn, idx) => (
                  <div
                    key={idx}
                    className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-1.5"
                  >
                    <p className="text-xs font-semibold text-amber-300">Q: {turn.question}</p>
                    <p className="text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">
                      {turn.answer}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </main>
      )}
    </div>
  );
}
