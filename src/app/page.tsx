"use client";

import { useEffect, useState, useCallback } from "react";

interface SessionStatus {
  mode: "stripe-projects" | "direct";
  github: { connected: boolean; user?: { login: string; avatar_url: string; name: string | null } };
  vercel: { connected: boolean };
  supabase: { connected: boolean };
  stripe: { connected: boolean };
  stripeCli: { installed: boolean; version?: string; authenticated: boolean };
}

interface Repo {
  id: number;
  name: string;
  full_name: string;
  private: boolean;
  default_branch: string;
}

interface AnalysisResult {
  stack: string;
  framework: string | null;
  services: { type: string; confidence: string; reason: string }[];
  envVars: { name: string; file: string; service: string | null }[];
  supported: boolean;
  unsupportedReason?: string;
}

interface PipelineEvent {
  step: string;
  message: string;
  progress: number;
  data?: Record<string, unknown>;
}

type AppStep = "setup" | "select-repo" | "analyze" | "deploy" | "complete";

export default function Home() {
  const [session, setSession] = useState<SessionStatus | null>(null);
  const [repos, setRepos] = useState<Repo[]>([]);
  const [selectedRepo, setSelectedRepo] = useState<Repo | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [step, setStep] = useState<AppStep>("setup");
  const [deployEvents, setDeployEvents] = useState<PipelineEvent[]>([]);
  const [deployUrl, setDeployUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [repoSearch, setRepoSearch] = useState("");

  useEffect(() => {
    fetch("/api/session")
      .then((r) => r.json())
      .then((data: SessionStatus) => {
        setSession(data);
        if (isReadyToDeploy(data)) {
          setStep("select-repo");
        }
      })
      .catch(() => setSession(null));
  }, []);

  useEffect(() => {
    if (step === "select-repo" && repos.length === 0) loadRepos();
  }, [step, repos.length]);

  const loadRepos = async () => {
    try {
      const res = await fetch("/api/repos");
      const data = await res.json();
      if (data.repos) setRepos(data.repos);
    } catch {
      setError("Failed to load repos");
    }
  };

  const connectService = async (service: string) => {
    try {
      const res = await fetch(`/api/connect?service=${service}`);
      const data = await res.json();
      if (data.url) window.location.href = data.url;
      else if (data.error) setError(data.error);
    } catch {
      setError(`Failed to connect ${service}`);
    }
  };

  const analyzeRepo = async (repo: Repo) => {
    setSelectedRepo(repo);
    setStep("analyze");
    setLoading(true);
    setError(null);
    try {
      const [owner, name] = repo.full_name.split("/");
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ owner, repo: name, branch: repo.default_branch }),
      });
      const data = await res.json();
      if (data.analysis) setAnalysis(data.analysis);
      else setError(data.error || "Analysis failed");
    } catch {
      setError("Failed to analyze repo");
    } finally {
      setLoading(false);
    }
  };

  const startDeploy = useCallback(async () => {
    if (!selectedRepo) return;
    setStep("deploy");
    setDeployEvents([]);
    setError(null);
    const [owner, name] = selectedRepo.full_name.split("/");

    try {
      const res = await fetch("/api/deploy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ owner, repo: name, branch: selectedRepo.default_branch }),
      });
      if (!res.ok || !res.body) { setError("Failed to start deployment"); return; }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const event: PipelineEvent = JSON.parse(line.slice(6));
              setDeployEvents((prev) => [...prev, event]);
              if (event.step === "complete" && event.data?.url) {
                setDeployUrl(event.data.url as string);
                setStep("complete");
              } else if (event.step === "error") {
                setError(event.message);
              }
            } catch { /* ignore */ }
          }
        }
      }
    } catch {
      setError("Deployment connection failed");
    }
  }, [selectedRepo]);

  const latestEvent = deployEvents[deployEvents.length - 1];
  const filteredRepos = repos.filter((r) =>
    r.name.toLowerCase().includes(repoSearch.toLowerCase())
  );
  const isStripeProjectsMode = session?.mode === "stripe-projects";

  return (
    <main className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="border-b border-border px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-accent rounded-lg flex items-center justify-center font-bold text-black text-sm">
            F
          </div>
          <span className="font-semibold text-lg">Forge</span>
          {session && (
            <span className={`text-xs px-2 py-0.5 rounded-full border ${
              isStripeProjectsMode
                ? "bg-violet-500/10 border-violet-500/30 text-violet-400"
                : "bg-surface border-border text-muted"
            }`}>
              {isStripeProjectsMode ? "Stripe Projects" : "Direct Mode"}
            </span>
          )}
        </div>
        {session?.github?.connected && (
          <div className="flex items-center gap-2 text-sm text-muted">
            <img src={session.github.user?.avatar_url} alt="" className="w-6 h-6 rounded-full" />
            {session.github.user?.login}
          </div>
        )}
      </header>

      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-xl">

          {/* === SETUP === */}
          {step === "setup" && (
            <div className="space-y-8">
              <div className="text-center space-y-3">
                <h1 className="text-4xl font-bold tracking-tight">Ship in 90 seconds</h1>
                <p className="text-muted text-lg">
                  Connect your accounts. Pick a repo. Get a live URL.
                  <br />No terminal. No .env files. No config.
                </p>
              </div>

              <div className="space-y-3">
                {/* GitHub — always required */}
                <ConnectButton
                  label="GitHub" icon="GH" color="bg-white text-black"
                  description="Access your repositories"
                  connected={session?.github?.connected}
                  onClick={() => connectService("github")}
                  required
                />

                {isStripeProjectsMode ? (
                  /* Stripe Projects mode — just show CLI status */
                  <div className={`w-full flex items-center justify-between px-5 py-4 rounded-lg border ${
                    session?.stripeCli?.authenticated
                      ? "border-success/30 bg-success/5"
                      : "border-border bg-surface"
                  }`}>
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-md flex items-center justify-center text-xs font-bold bg-violet-500 text-white">SP</div>
                      <div className="text-left">
                        <div className="font-medium">Stripe Projects</div>
                        <div className="text-sm text-muted">
                          Provisions all services automatically
                        </div>
                      </div>
                    </div>
                    <span className="text-success text-sm font-medium">Active</span>
                  </div>
                ) : (
                  /* Direct mode — individual provider OAuth */
                  <>
                    <ConnectButton
                      label="Vercel" icon="V" color="bg-white text-black"
                      description="Deploy your app"
                      connected={session?.vercel?.connected}
                      onClick={() => connectService("vercel")}
                      required
                    />
                    <ConnectButton
                      label="Supabase" icon="S" color="bg-emerald-500 text-white"
                      description="Database & auth"
                      connected={session?.supabase?.connected}
                      onClick={() => connectService("supabase")}
                    />
                    <ConnectButton
                      label="Stripe" icon="$" color="bg-violet-500 text-white"
                      description="Payments"
                      connected={session?.stripe?.connected}
                      onClick={() => connectService("stripe")}
                    />
                  </>
                )}
              </div>

              {/* Stripe Projects upgrade banner in direct mode */}
              {!isStripeProjectsMode && (
                <div className="bg-violet-500/5 border border-violet-500/20 rounded-lg p-4 text-sm">
                  <div className="font-medium text-violet-400 mb-1">Stripe Projects coming soon</div>
                  <p className="text-muted">
                    When available, Forge will auto-provision 10+ services (Supabase, Vercel, Stripe, Neon, Clerk...)
                    with zero OAuth setup. Currently on the waitlist.
                  </p>
                </div>
              )}

              {session && isReadyToDeploy(session) && (
                <button
                  onClick={() => setStep("select-repo")}
                  className="w-full py-4 bg-accent hover:bg-accent-hover text-black font-bold rounded-lg text-lg transition-colors"
                >
                  Choose a Repo
                </button>
              )}

              {session && !session.github?.connected && (
                <p className="text-center text-sm text-muted">
                  Start by connecting GitHub — we&apos;ll detect what else you need.
                </p>
              )}

              {error && (
                <div className="bg-error/10 border border-error/30 rounded-lg p-4 text-sm text-error">
                  {error}
                </div>
              )}
            </div>
          )}

          {/* === SELECT REPO === */}
          {step === "select-repo" && (
            <div className="space-y-6">
              <div>
                <button onClick={() => setStep("setup")} className="text-sm text-muted hover:text-foreground mb-2">
                  &larr; Back
                </button>
                <h2 className="text-2xl font-bold">Select a repo</h2>
                <p className="text-muted mt-1">Pick the repo you want to deploy. We&apos;ll detect everything it needs.</p>
              </div>

              {/* Connection status pills */}
              <div className="flex gap-2 flex-wrap">
                <StatusPill label="GitHub" connected={session?.github?.connected} />
                {isStripeProjectsMode ? (
                  <StatusPill label="Stripe Projects" connected={true} />
                ) : (
                  <>
                    <StatusPill label="Vercel" connected={session?.vercel?.connected} />
                    <StatusPill label="Supabase" connected={session?.supabase?.connected} />
                    <StatusPill label="Stripe" connected={session?.stripe?.connected} />
                  </>
                )}
              </div>

              <input
                type="text" placeholder="Search repos..." value={repoSearch}
                onChange={(e) => setRepoSearch(e.target.value)}
                className="w-full px-4 py-3 bg-surface border border-border rounded-lg text-foreground placeholder:text-muted focus:outline-none focus:border-accent"
              />

              <div className="space-y-1 max-h-96 overflow-y-auto">
                {filteredRepos.map((repo) => (
                  <button
                    key={repo.id} onClick={() => analyzeRepo(repo)}
                    className="w-full text-left px-4 py-3 rounded-lg hover:bg-surface-hover border border-transparent hover:border-border transition-colors"
                  >
                    <div className="font-medium">{repo.name}</div>
                    <div className="text-sm text-muted">
                      {repo.full_name}{repo.private && "  (private)"} — {repo.default_branch}
                    </div>
                  </button>
                ))}
                {filteredRepos.length === 0 && repos.length > 0 && (
                  <p className="text-muted text-sm px-4 py-3">No repos match your search.</p>
                )}
                {repos.length === 0 && (
                  <div className="text-center py-8">
                    <div className="w-6 h-6 border-2 border-accent border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                    <p className="text-muted text-sm">Loading repos...</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* === ANALYSIS === */}
          {step === "analyze" && (
            <div className="space-y-6">
              <div>
                <button onClick={() => setStep("select-repo")} className="text-sm text-muted hover:text-foreground mb-2">
                  &larr; Back
                </button>
                <h2 className="text-2xl font-bold">{selectedRepo?.name}</h2>
                <p className="text-muted">{selectedRepo?.full_name}</p>
              </div>

              {loading ? (
                <div className="space-y-4">
                  <div className="h-2 bg-surface rounded-full overflow-hidden">
                    <div className="h-full bg-accent rounded-full progress-pulse w-2/3" />
                  </div>
                  <p className="text-sm text-muted">Scanning your codebase...</p>
                </div>
              ) : analysis ? (
                <div className="space-y-4 animate-slide-in">
                  <div className="bg-surface border border-border rounded-lg p-4 space-y-3">
                    <Row label="Stack" value={analysis.stack} />
                    {analysis.framework && <Row label="Framework" value={`Next.js ${analysis.framework}`} />}
                    <Row label="Env vars detected" value={String(analysis.envVars.length)} />
                    <Row label="Deploy mode" value={isStripeProjectsMode ? "Stripe Projects" : "Direct"} />
                  </div>

                  {analysis.services.length > 0 && (
                    <div className="bg-surface border border-border rounded-lg p-4">
                      <h3 className="text-sm font-medium mb-3">
                        {isStripeProjectsMode ? "Services to provision via Stripe Projects" : "Services detected"}
                      </h3>
                      <div className="space-y-2">
                        {analysis.services.map((svc, i) => (
                          <div key={i} className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <ServiceIcon type={svc.type} />
                              <span className="capitalize">{svc.type}</span>
                            </div>
                            <span className={`text-xs px-2 py-0.5 rounded-full ${
                              !isStripeProjectsMode && isServiceConnected(svc.type, session)
                                ? "bg-success/20 text-success"
                                : "bg-accent/20 text-accent"
                            }`}>
                              {isStripeProjectsMode
                                ? "Auto-provision"
                                : isServiceConnected(svc.type, session)
                                  ? "Connected"
                                  : "Will configure"}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {analysis.envVars.length > 0 && (
                    <div className="bg-surface border border-border rounded-lg p-4">
                      <h3 className="text-sm font-medium mb-3">Environment variables Forge will handle</h3>
                      <div className="space-y-1">
                        {analysis.envVars.slice(0, 10).map((v, i) => (
                          <div key={i} className="flex items-center justify-between text-sm">
                            <code className="font-mono text-xs">{v.name}</code>
                            <span className="text-muted text-xs">{v.service || "custom"}</span>
                          </div>
                        ))}
                        {analysis.envVars.length > 10 && (
                          <p className="text-xs text-muted mt-1">+{analysis.envVars.length - 10} more</p>
                        )}
                      </div>
                    </div>
                  )}

                  {!analysis.supported && (
                    <div className="bg-error/10 border border-error/30 rounded-lg p-4 text-sm text-error">
                      {analysis.unsupportedReason}
                    </div>
                  )}

                  {analysis.supported && (
                    <button onClick={startDeploy}
                      className="w-full py-4 bg-accent hover:bg-accent-hover text-black font-bold rounded-lg text-lg transition-colors">
                      Deploy {selectedRepo?.name}
                    </button>
                  )}
                </div>
              ) : error ? (
                <div className="bg-error/10 border border-error/30 rounded-lg p-4 text-sm text-error">{error}</div>
              ) : null}
            </div>
          )}

          {/* === DEPLOY PROGRESS === */}
          {step === "deploy" && (
            <div className="space-y-6">
              <div className="text-center">
                <h2 className="text-2xl font-bold">Deploying {selectedRepo?.name}</h2>
                <p className="text-muted mt-1">
                  {isStripeProjectsMode
                    ? "Stripe Projects is provisioning your stack..."
                    : "Provisioning services and deploying..."}
                </p>
              </div>

              <div className="space-y-2">
                <div className="h-3 bg-surface rounded-full overflow-hidden">
                  <div
                    className="h-full bg-accent rounded-full transition-all duration-700 ease-out"
                    style={{ width: `${latestEvent?.progress || 0}%` }}
                  />
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted">{latestEvent?.message || "Starting..."}</span>
                  <span className="font-mono text-muted">{latestEvent?.progress || 0}%</span>
                </div>
              </div>

              <div className="bg-surface border border-border rounded-lg p-4 max-h-64 overflow-y-auto">
                {deployEvents.map((event, i) => (
                  <div key={i} className={`py-1.5 text-sm font-mono animate-slide-in ${
                    event.step === "error" ? "text-error" : "text-muted"
                  }`}>
                    <span className="text-foreground/40 mr-2">{String(i + 1).padStart(2, "0")}</span>
                    {event.message}
                  </div>
                ))}
              </div>

              {error && (
                <div className="bg-error/10 border border-error/30 rounded-lg p-4 text-sm text-error">
                  {error}
                  <button onClick={startDeploy} className="block mt-2 text-accent hover:text-accent-hover text-sm">
                    Retry
                  </button>
                </div>
              )}
            </div>
          )}

          {/* === COMPLETE === */}
          {step === "complete" && deployUrl && (
            <div className="space-y-8 text-center">
              <div className="space-y-3">
                <div className="text-6xl">&#x2713;</div>
                <h2 className="text-3xl font-bold">You shipped it!</h2>
                <p className="text-muted">{selectedRepo?.name} is live on the internet.</p>
              </div>

              <div className="bg-surface border border-border rounded-xl p-6 space-y-4">
                <div className="text-left">
                  <div className="text-sm text-muted mb-1">Live URL</div>
                  <a href={deployUrl} target="_blank" rel="noopener noreferrer"
                    className="text-accent hover:text-accent-hover font-mono text-sm break-all">
                    {deployUrl}
                  </a>
                </div>

                {analysis && (
                  <div className="flex gap-2 justify-start flex-wrap">
                    {analysis.services.map((svc, i) => (
                      <span key={i} className="text-xs px-2 py-1 bg-success/20 text-success rounded-full capitalize">
                        {svc.type}
                      </span>
                    ))}
                    <span className="text-xs px-2 py-1 bg-accent/20 text-accent rounded-full">
                      {analysis.envVars.length} env vars
                    </span>
                  </div>
                )}

                <div className="flex items-center gap-3 pt-2">
                  <a href={deployUrl} target="_blank" rel="noopener noreferrer"
                    className="flex-1 py-3 bg-accent hover:bg-accent-hover text-black font-bold rounded-lg text-center transition-colors">
                    Visit Site
                  </a>
                  <ShareButton
                    repoName={selectedRepo?.name || ""} deployUrl={deployUrl}
                    services={analysis?.services.map((s) => s.type) || []}
                  />
                </div>
              </div>

              <button onClick={() => {
                setStep("select-repo"); setSelectedRepo(null); setAnalysis(null);
                setDeployEvents([]); setDeployUrl(null);
              }} className="text-sm text-muted hover:text-foreground">
                Deploy another project
              </button>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

// --- Helpers ---

function isReadyToDeploy(session: SessionStatus): boolean {
  if (!session.github?.connected) return false;
  if (session.mode === "stripe-projects") {
    return session.stripeCli?.installed && session.stripeCli?.authenticated;
  }
  // Direct mode: need at least GitHub + Vercel
  return session.vercel?.connected || false;
}

function isServiceConnected(type: string, session: SessionStatus | null): boolean {
  if (!session) return false;
  switch (type) {
    case "supabase": return session.supabase?.connected || false;
    case "stripe": return session.stripe?.connected || false;
    default: return false;
  }
}

// --- Subcomponents ---

function ConnectButton({ label, icon, color, description, connected, onClick, required }: {
  label: string; icon: string; color: string; description: string;
  connected?: boolean; onClick: () => void; required?: boolean;
}) {
  return (
    <button onClick={onClick} disabled={connected}
      className={`w-full flex items-center justify-between px-5 py-4 rounded-lg border transition-colors ${
        connected ? "border-success/30 bg-success/5" : "border-border bg-surface hover:bg-surface-hover hover:border-accent/50"
      }`}>
      <div className="flex items-center gap-3">
        <div className={`w-8 h-8 rounded-md flex items-center justify-center text-xs font-bold ${color}`}>{icon}</div>
        <div className="text-left">
          <div className="font-medium">
            {label}
            {required && !connected && <span className="text-xs text-accent ml-2">Required</span>}
          </div>
          <div className="text-sm text-muted">{description}</div>
        </div>
      </div>
      {connected
        ? <span className="text-success text-sm font-medium">Connected</span>
        : <span className="text-accent text-sm">Connect &rarr;</span>}
    </button>
  );
}

function StatusPill({ label, connected }: { label: string; connected?: boolean }) {
  return (
    <span className={`text-xs px-2.5 py-1 rounded-full ${
      connected ? "bg-success/20 text-success" : "bg-surface text-muted border border-border"
    }`}>{label}</span>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between items-center">
      <span className="text-sm text-muted">{label}</span>
      <span className="font-mono text-sm">{value}</span>
    </div>
  );
}

function ServiceIcon({ type }: { type: string }) {
  const cfg: Record<string, [string, string]> = {
    supabase: ["S", "bg-emerald-500 text-white"],
    stripe: ["$", "bg-violet-500 text-white"],
    resend: ["R", "bg-blue-500 text-white"],
    vercel: ["V", "bg-white text-black"],
    neon: ["N", "bg-green-400 text-black"],
    clerk: ["C", "bg-purple-500 text-white"],
    posthog: ["PH", "bg-yellow-500 text-black"],
  };
  const [letter, color] = cfg[type] || ["?", "bg-muted text-white"];
  return (
    <div className={`w-7 h-7 rounded-md flex items-center justify-center text-xs font-bold ${color}`}>
      {letter}
    </div>
  );
}

function ShareButton({ repoName, deployUrl, services }: {
  repoName: string; deployUrl: string; services: string[];
}) {
  const [copied, setCopied] = useState(false);

  const shareText = `I just shipped ${repoName} with Forge!\n\n${deployUrl}\n\n${
    services.length ? services.join(", ") : "All services"
  } — configured automatically. No .env files.\n\n#BuiltWithForge #ShipIt`;

  const handleShare = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: `I shipped ${repoName}!`, text: shareText, url: deployUrl }); return; }
      catch { /* fallthrough */ }
    }
    await navigator.clipboard.writeText(shareText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <button onClick={handleShare}
      className="flex-1 py-3 border border-border hover:border-accent/50 rounded-lg font-medium transition-colors">
      {copied ? "Copied!" : "Share"}
    </button>
  );
}
