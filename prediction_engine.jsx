import { useState, useEffect, useRef, useCallback } from "react";

// ─── Design tokens ───────────────────────────────────────────────
// Deep-space palette: near-black #0A0D14, midnight blue #111827
// Signal amber #F59E0B, neural teal #06B6D4, alert crimson #EF4444
// Mono body: JetBrains Mono (data feel); Display: system-ui bold
// Signature: animated "synaptic pulse" on active edges in the graph

const COLORS = {
  bg: "#0A0D14",
  surface: "#111827",
  surfaceHigh: "#1F2937",
  border: "#374151",
  amber: "#F59E0B",
  teal: "#06B6D4",
  crimson: "#EF4444",
  green: "#10B981",
  purple: "#8B5CF6",
  text: "#F9FAFB",
  textMuted: "#9CA3AF",
  textDim: "#4B5563",
};

const AGENT_COLORS = [
  "#F59E0B","#06B6D4","#10B981","#8B5CF6","#EF4444",
  "#F97316","#EC4899","#14B8A6","#A3E635","#60A5FA",
];

// ─── Utility ─────────────────────────────────────────────────────
function uid() { return Math.random().toString(36).slice(2, 9); }

function parseAgentsFromJSON(raw) {
  try {
    const clean = raw.replace(/```json|```/g, "").trim();
    return JSON.parse(clean);
  } catch {
    return null;
  }
}

// ─── API helpers ─────────────────────────────────────────────────
async function callClaude(apiKey, messages, system = "", maxTokens = 1000) {
  const body = { model: "claude-sonnet-4-6", max_tokens: maxTokens, messages };
  if (system) body.system = system;
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`API error ${res.status}`);
  const data = await res.json();
  return data.content.map(b => b.text || "").join("");
}

// ─── Node Graph Canvas ───────────────────────────────────────────
function NodeGraph({ agents, interactions, selectedAgent, onSelectAgent }) {
  const canvasRef = useRef(null);
  const posRef = useRef({});
  const animRef = useRef(null);
  const pulseRef = useRef([]); // [{from, to, t}]

  // Assign positions in a circle
  useEffect(() => {
    const n = agents.length;
    agents.forEach((a, i) => {
      if (!posRef.current[a.id]) {
        const angle = (2 * Math.PI * i) / n - Math.PI / 2;
        posRef.current[a.id] = {
          x: 0.5 + 0.35 * Math.cos(angle),
          y: 0.5 + 0.35 * Math.sin(angle),
        };
      }
    });
  }, [agents]);

  // Track new interactions for pulse animation
  useEffect(() => {
    if (interactions.length === 0) return;
    const last = interactions[interactions.length - 1];
    pulseRef.current.push({ from: last.from, to: last.to, t: 0 });
    if (pulseRef.current.length > 12) pulseRef.current.shift();
  }, [interactions]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");

    function draw(timestamp) {
      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);

      // Background
      ctx.fillStyle = COLORS.bg;
      ctx.fillRect(0, 0, W, H);

      // Compute edge weights from interaction history
      const edgeMap = {};
      interactions.forEach(({ from, to }) => {
        const key = [from, to].sort().join("--");
        edgeMap[key] = (edgeMap[key] || 0) + 1;
      });

      // Draw static edges
      Object.entries(edgeMap).forEach(([key, weight]) => {
        const [a, b] = key.split("--");
        const pa = posRef.current[a];
        const pb = posRef.current[b];
        if (!pa || !pb) return;
        ctx.beginPath();
        ctx.moveTo(pa.x * W, pa.y * H);
        ctx.lineTo(pb.x * W, pb.y * H);
        ctx.strokeStyle = `rgba(55,65,81,${Math.min(0.8, 0.2 + weight * 0.1)})`;
        ctx.lineWidth = Math.min(weight, 4);
        ctx.stroke();
      });

      // Animate pulses
      pulseRef.current = pulseRef.current.map(p => ({ ...p, t: p.t + 0.025 })).filter(p => p.t < 1);
      pulseRef.current.forEach(({ from, to, t }) => {
        const pa = posRef.current[from];
        const pb = posRef.current[to];
        if (!pa || !pb) return;
        const x = pa.x * W + (pb.x * W - pa.x * W) * t;
        const y = pa.y * H + (pb.y * H - pa.y * H) * t;
        const grd = ctx.createRadialGradient(x, y, 0, x, y, 12);
        grd.addColorStop(0, `rgba(245,158,11,${0.9 * (1 - t)})`);
        grd.addColorStop(1, "rgba(245,158,11,0)");
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.arc(x, y, 12, 0, Math.PI * 2);
        ctx.fill();
      });

      // Draw nodes
      agents.forEach(agent => {
        const pos = posRef.current[agent.id];
        if (!pos) return;
        const x = pos.x * W;
        const y = pos.y * H;
        const r = 22;
        const isSelected = agent.id === selectedAgent?.id;
        const color = agent.color;

        // Glow for selected
        if (isSelected) {
          const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 2.5);
          glow.addColorStop(0, `${color}55`);
          glow.addColorStop(1, "transparent");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(x, y, r * 2.5, 0, Math.PI * 2);
          ctx.fill();
        }

        // Node circle
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = COLORS.surface;
        ctx.fill();
        ctx.strokeStyle = isSelected ? color : `${color}88`;
        ctx.lineWidth = isSelected ? 3 : 1.5;
        ctx.stroke();

        // Initials
        ctx.fillStyle = color;
        ctx.font = `bold 12px monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(agent.name.slice(0, 2).toUpperCase(), x, y);

        // Name label
        ctx.fillStyle = isSelected ? COLORS.text : COLORS.textMuted;
        ctx.font = `10px monospace`;
        ctx.fillText(agent.name, x, y + r + 14);
      });

      animRef.current = requestAnimationFrame(draw);
    }

    animRef.current = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(animRef.current);
  }, [agents, interactions, selectedAgent]);

  // Click detection
  const handleClick = useCallback((e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const mx = (e.clientX - rect.left) / rect.width;
    const my = (e.clientY - rect.top) / rect.height;
    for (const agent of agents) {
      const pos = posRef.current[agent.id];
      if (!pos) continue;
      const dx = mx - pos.x;
      const dy = my - pos.y * (canvas.width / canvas.height) / (canvas.height / canvas.width);
      const dist = Math.sqrt(dx * dx + dy * dy) * canvas.width;
      if (dist < 30) { onSelectAgent(agent); return; }
    }
    onSelectAgent(null);
  }, [agents, onSelectAgent]);

  return (
    <canvas
      ref={canvasRef}
      width={600}
      height={420}
      onClick={handleClick}
      style={{ width: "100%", height: "100%", cursor: "crosshair", display: "block" }}
    />
  );
}

// ─── Main App ────────────────────────────────────────────────────
export default function PredictionEngine() {
  const [apiKey, setApiKey] = useState("");
  const [apiKeySet, setApiKeySet] = useState(false);
  const [sourceText, setSourceText] = useState("");
  const [scenario, setScenario] = useState("");
  const [numAgents, setNumAgents] = useState(6);
  const [numRounds, setNumRounds] = useState(5);

  const [phase, setPhase] = useState("setup"); // setup | spawning | running | report
  const [agents, setAgents] = useState([]);
  const [interactions, setInteractions] = useState([]);
  const [eventLog, setEventLog] = useState([]);
  const [selectedAgent, setSelectedAgent] = useState(null);
  const [report, setReport] = useState("");
  const [statusMsg, setStatusMsg] = useState("");

  // Agent chat
  const [chatInput, setChatInput] = useState("");
  const [chatHistory, setChatHistory] = useState([]); // [{role, content, agentName}]
  const [chatLoading, setChatLoading] = useState(false);

  // File upload
  const fileRef = useRef(null);

  const log = (msg) => setEventLog(prev => [...prev, { id: uid(), ts: new Date().toLocaleTimeString(), msg }]);

  // ── File upload handler
  const handleFile = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => setSourceText(prev => prev + "\n\n[FROM FILE: " + file.name + "]\n" + ev.target.result.slice(0, 8000));
    reader.readAsText(file);
  };

  // ── Spawn agents from source material
  const spawnAgents = async () => {
    if (!apiKey || !sourceText || !scenario) return;
    setPhase("spawning");
    setAgents([]);
    setInteractions([]);
    setEventLog([]);
    setReport("");
    setStatusMsg("Spawning agents from source material…");

    const system = `You are an AI simulation engine. Create ${numAgents} distinct agents from the provided source material.
Return ONLY a JSON array with no markdown, no preamble. Each agent:
{
  "id": "unique_id",
  "name": "Short Name",
  "role": "their role or archetype",
  "personality": "2-3 sentence personality description",
  "belief": "their core belief or motivation relevant to the scenario",
  "memory": "a single key fact or event they remember from the source material"
}`;

    try {
      const raw = await callClaude(apiKey, [
        { role: "user", content: `SOURCE MATERIAL:\n${sourceText.slice(0, 4000)}\n\nSCENARIO: ${scenario}\n\nCreate ${numAgents} agents from this world.` }
      ], system, 2000);

      const parsed = parseAgentsFromJSON(raw);
      if (!parsed || !Array.isArray(parsed)) throw new Error("Bad agent JSON");

      const colored = parsed.map((a, i) => ({ ...a, color: AGENT_COLORS[i % AGENT_COLORS.length], messages: [] }));
      setAgents(colored);
      log(`✦ ${colored.length} agents spawned`);
      colored.forEach(a => log(`  ↳ ${a.name} — ${a.role}`));
      await runSimulation(colored);
    } catch (err) {
      setStatusMsg("Error: " + err.message);
      setPhase("setup");
    }
  };

  // ── Run simulation rounds
  const runSimulation = async (agentList) => {
    setPhase("running");
    const allInteractions = [];

    for (let round = 1; round <= numRounds; round++) {
      setStatusMsg(`Running round ${round} of ${numRounds}…`);
      log(`━━ Round ${round} ━━`);

      // Pick 2–3 random agent pairs to interact
      const pairs = [];
      const shuffled = [...agentList].sort(() => Math.random() - 0.5);
      for (let i = 0; i < Math.min(3, Math.floor(agentList.length / 2)); i++) {
        pairs.push([shuffled[i * 2], shuffled[i * 2 + 1]]);
      }

      for (const [a, b] of pairs) {
        if (!a || !b) continue;
        const context = `SCENARIO: ${scenario}\nSOURCE CONTEXT: ${sourceText.slice(0, 1500)}\n\nINTERACTING AGENTS:\n${a.name} (${a.role}): ${a.personality} Belief: ${a.belief}\n${b.name} (${b.role}): ${b.personality} Belief: ${b.belief}\n\nPrevious events this simulation:\n${allInteractions.slice(-6).map(x => x.summary).join("\n") || "None yet"}`;

        const interactionRaw = await callClaude(apiKey, [
          { role: "user", content: `${context}\n\nWrite a SHORT (2–3 sentence) interaction between ${a.name} and ${b.name}. Then add a newline and write "OUTCOME: [one sentence describing the consequence or shift in their beliefs]". Be specific to the scenario.` }
        ], "You are a simulation engine narrating agent interactions. Be concise, vivid, and grounded in the source material.", 400);

        const lines = interactionRaw.split("\n").filter(Boolean);
        const dialogue = lines.filter(l => !l.startsWith("OUTCOME:")).join(" ");
        const outcome = lines.find(l => l.startsWith("OUTCOME:"))?.replace("OUTCOME:", "").trim() || "";

        const interaction = { id: uid(), from: a.id, to: b.id, round, dialogue, outcome, summary: `${a.name}↔${b.name}: ${outcome}` };
        allInteractions.push(interaction);
        setInteractions(prev => [...prev, interaction]);
        log(`${a.name} ↔ ${b.name}: ${dialogue.slice(0, 80)}…`);
        if (outcome) log(`  ⟶ ${outcome}`);

        // Small delay for visual drama
        await new Promise(r => setTimeout(r, 400));
      }
    }

    setStatusMsg("Generating prediction report…");
    log("━━ Generating Report ━━");
    await generateReport(agentList, allInteractions);
  };

  // ── Generate final report
  const generateReport = async (agentList, allInteractions) => {
    const summary = allInteractions.map(i => i.summary).join("\n");
    const reportRaw = await callClaude(apiKey, [
      { role: "user", content: `SCENARIO: ${scenario}\n\nSOURCE MATERIAL EXCERPT:\n${sourceText.slice(0, 2000)}\n\nAGENTS:\n${agentList.map(a => `${a.name} (${a.role}): ${a.belief}`).join("\n")}\n\nSIMULATION EVENTS:\n${summary}\n\nWrite a structured prediction report with sections: ## Executive Summary, ## Key Dynamics Observed, ## Agent Belief Shifts, ## Predicted Outcomes (3–5 bullet points), ## Wildcard Risks. Be analytical and specific.` }
    ], "You are a strategic foresight analyst. Write a professional simulation report grounded in the events that occurred.", 1500);

    setReport(reportRaw);
    setPhase("report");
    setStatusMsg("Simulation complete.");
    log("✦ Report ready");
  };

  // ── Agent chat
  const sendChat = async () => {
    if (!chatInput.trim() || !selectedAgent || chatLoading) return;
    const userMsg = chatInput.trim();
    setChatInput("");
    setChatLoading(true);
    setChatHistory(prev => [...prev, { role: "user", content: userMsg }]);

    const agentInteractions = interactions.filter(i => i.from === selectedAgent.id || i.to === selectedAgent.id);
    const context = `You are ${selectedAgent.name}, a ${selectedAgent.role} in a simulation of the following scenario: ${scenario}.\n\nYour personality: ${selectedAgent.personality}\nYour core belief: ${selectedAgent.belief}\nYour key memory: ${selectedAgent.memory}\n\nYour recent interactions:\n${agentInteractions.map(i => i.dialogue + " " + i.outcome).join("\n").slice(0, 1000)}\n\nRespond in character as ${selectedAgent.name}. Be concise (2–4 sentences). Speak from your perspective and beliefs.`;

    const history = chatHistory.map(m => ({ role: m.role, content: m.content }));
    const reply = await callClaude(apiKey, [...history, { role: "user", content: userMsg }], context, 300);
    setChatHistory(prev => [...prev, { role: "assistant", content: reply, agentName: selectedAgent.name }]);
    setChatLoading(false);
  };

  const resetAll = () => {
    setPhase("setup");
    setAgents([]);
    setInteractions([]);
    setEventLog([]);
    setReport("");
    setSelectedAgent(null);
    setChatHistory([]);
    setStatusMsg("");
  };

  // ─── Render ──────────────────────────────────────────────────
  const styles = {
    app: { background: COLORS.bg, minHeight: "100vh", color: COLORS.text, fontFamily: "'JetBrains Mono', 'Courier New', monospace", display: "flex", flexDirection: "column" },
    header: { borderBottom: `1px solid ${COLORS.border}`, padding: "16px 24px", display: "flex", alignItems: "center", justifyContent: "space-between", background: COLORS.surface },
    logo: { fontSize: 14, fontWeight: 700, letterSpacing: "0.15em", color: COLORS.amber, textTransform: "uppercase" },
    subtitle: { fontSize: 11, color: COLORS.textDim, marginTop: 2 },
    main: { flex: 1, display: "flex", gap: 0, overflow: "hidden", height: "calc(100vh - 57px)" },
    sidebar: { width: 320, borderRight: `1px solid ${COLORS.border}`, display: "flex", flexDirection: "column", overflow: "hidden", background: COLORS.surface },
    sideSection: { padding: "14px 16px", borderBottom: `1px solid ${COLORS.border}` },
    label: { fontSize: 10, color: COLORS.textDim, letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 6 },
    textarea: { width: "100%", background: COLORS.bg, border: `1px solid ${COLORS.border}`, color: COLORS.text, fontFamily: "monospace", fontSize: 11, padding: "8px 10px", borderRadius: 4, resize: "none", outline: "none", boxSizing: "border-box" },
    input: { width: "100%", background: COLORS.bg, border: `1px solid ${COLORS.border}`, color: COLORS.text, fontFamily: "monospace", fontSize: 11, padding: "8px 10px", borderRadius: 4, outline: "none", boxSizing: "border-box" },
    btn: { background: COLORS.amber, color: "#000", border: "none", padding: "9px 18px", fontFamily: "monospace", fontSize: 12, fontWeight: 700, borderRadius: 4, cursor: "pointer", letterSpacing: "0.05em", width: "100%" },
    btnGhost: { background: "transparent", color: COLORS.textMuted, border: `1px solid ${COLORS.border}`, padding: "7px 14px", fontFamily: "monospace", fontSize: 11, borderRadius: 4, cursor: "pointer" },
    center: { flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" },
    graphArea: { flex: 1, position: "relative", overflow: "hidden" },
    logBar: { height: 120, borderTop: `1px solid ${COLORS.border}`, overflow: "auto", padding: "8px 12px", background: COLORS.bg },
    logLine: { fontSize: 10, color: COLORS.textMuted, padding: "1px 0", fontFamily: "monospace" },
    right: { width: 340, borderLeft: `1px solid ${COLORS.border}`, display: "flex", flexDirection: "column", background: COLORS.surface },
    rightHeader: { padding: "12px 16px", borderBottom: `1px solid ${COLORS.border}`, fontSize: 11, color: COLORS.textDim, letterSpacing: "0.08em", textTransform: "uppercase" },
    agentCard: (color) => ({ padding: "12px 16px", borderBottom: `1px solid ${COLORS.border}`, borderLeft: `3px solid ${color}` }),
    agentName: (color) => ({ fontSize: 12, fontWeight: 700, color }),
    agentRole: { fontSize: 10, color: COLORS.textDim, marginTop: 2 },
    agentBelief: { fontSize: 10, color: COLORS.textMuted, marginTop: 6, lineHeight: 1.5 },
    chatArea: { flex: 1, overflow: "auto", padding: "10px 16px", display: "flex", flexDirection: "column", gap: 8 },
    chatBubble: (isUser) => ({ alignSelf: isUser ? "flex-end" : "flex-start", background: isUser ? COLORS.amber : COLORS.surfaceHigh, color: isUser ? "#000" : COLORS.text, borderRadius: 8, padding: "8px 12px", maxWidth: "85%", fontSize: 11, lineHeight: 1.5 }),
    chatInputRow: { padding: "10px 16px", borderTop: `1px solid ${COLORS.border}`, display: "flex", gap: 8 },
    reportArea: { flex: 1, overflow: "auto", padding: "20px 24px" },
    status: { fontSize: 10, color: COLORS.teal, padding: "6px 16px", background: COLORS.bg, borderTop: `1px solid ${COLORS.border}` },
    row: { display: "flex", gap: 8, alignItems: "center" },
    numInput: { width: 60, background: COLORS.bg, border: `1px solid ${COLORS.border}`, color: COLORS.text, fontFamily: "monospace", fontSize: 12, padding: "6px 8px", borderRadius: 4, outline: "none", textAlign: "center" },
    apiRow: { padding: "12px 16px", borderBottom: `1px solid ${COLORS.border}`, background: COLORS.bg },
    tag: (color) => ({ display: "inline-block", background: `${color}22`, color, border: `1px solid ${color}44`, borderRadius: 3, fontSize: 9, padding: "1px 6px", letterSpacing: "0.05em", textTransform: "uppercase" }),
  };

  const reportMd = report.split("\n").map((line, i) => {
    if (line.startsWith("## ")) return <div key={i} style={{ color: COLORS.amber, fontWeight: 700, fontSize: 13, marginTop: 18, marginBottom: 6, letterSpacing: "0.05em" }}>{line.slice(3)}</div>;
    if (line.startsWith("- ") || line.startsWith("• ")) return <div key={i} style={{ color: COLORS.textMuted, fontSize: 11, paddingLeft: 12, marginBottom: 4, lineHeight: 1.6 }}>↳ {line.slice(2)}</div>;
    if (line.trim() === "") return <div key={i} style={{ height: 6 }} />;
    return <div key={i} style={{ color: COLORS.text, fontSize: 11, lineHeight: 1.7, marginBottom: 3 }}>{line}</div>;
  });

  return (
    <div style={styles.app}>
      {/* Header */}
      <div style={styles.header}>
        <div>
          <div style={styles.logo}>⬡ Prediction Engine</div>
          <div style={styles.subtitle}>AI Multi-Agent Simulation Sandbox</div>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          {phase !== "setup" && <span style={styles.tag(COLORS.teal)}>{phase}</span>}
          {phase !== "setup" && <button style={styles.btnGhost} onClick={resetAll}>↺ Reset</button>}
        </div>
      </div>

      <div style={styles.main}>
        {/* ── Left sidebar: Setup or Agent list ── */}
        <div style={styles.sidebar}>
          {/* API Key */}
          <div style={styles.apiRow}>
            <div style={styles.label}>Anthropic API Key</div>
            {!apiKeySet ? (
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  type="password"
                  placeholder="sk-ant-..."
                  value={apiKey}
                  onChange={e => setApiKey(e.target.value)}
                  style={{ ...styles.input, flex: 1 }}
                />
                <button style={{ ...styles.btn, width: "auto", padding: "8px 14px" }} onClick={() => setApiKeySet(true)}>Set</button>
              </div>
            ) : (
              <div style={{ fontSize: 10, color: COLORS.green }}>✓ API key set &nbsp;
                <span style={{ color: COLORS.textDim, cursor: "pointer", textDecoration: "underline" }} onClick={() => setApiKeySet(false)}>change</span>
              </div>
            )}
          </div>

          {phase === "setup" ? (
            <>
              <div style={{ ...styles.sideSection, flex: 1, overflow: "auto" }}>
                <div style={styles.label}>Source Material</div>
                <textarea
                  style={{ ...styles.textarea, height: 120 }}
                  placeholder="Paste a news report, policy document, novel excerpt, or any text that establishes the world context…"
                  value={sourceText}
                  onChange={e => setSourceText(e.target.value)}
                />
                <div style={{ marginTop: 6 }}>
                  <input type="file" ref={fileRef} accept=".txt,.md,.csv" style={{ display: "none" }} onChange={handleFile} />
                  <button style={{ ...styles.btnGhost, fontSize: 10 }} onClick={() => fileRef.current.click()}>↑ Upload .txt file</button>
                </div>

                <div style={{ ...styles.label, marginTop: 14 }}>Scenario to Explore</div>
                <textarea
                  style={{ ...styles.textarea, height: 80 }}
                  placeholder="Describe the future scenario you want to simulate, e.g. 'What happens if the city council votes to defund the transit system?'"
                  value={scenario}
                  onChange={e => setScenario(e.target.value)}
                />

                <div style={{ ...styles.label, marginTop: 14 }}>Simulation Parameters</div>
                <div style={{ ...styles.row, marginBottom: 8 }}>
                  <span style={{ fontSize: 11, color: COLORS.textMuted, width: 100 }}>Agents</span>
                  <input type="number" min={3} max={10} value={numAgents} onChange={e => setNumAgents(+e.target.value)} style={styles.numInput} />
                </div>
                <div style={styles.row}>
                  <span style={{ fontSize: 11, color: COLORS.textMuted, width: 100 }}>Rounds</span>
                  <input type="number" min={2} max={10} value={numRounds} onChange={e => setNumRounds(+e.target.value)} style={styles.numInput} />
                </div>
              </div>
              <div style={{ padding: 16 }}>
                <button
                  style={{ ...styles.btn, opacity: (!apiKey || !sourceText || !scenario) ? 0.4 : 1 }}
                  disabled={!apiKey || !sourceText || !scenario}
                  onClick={spawnAgents}
                >
                  ▶ RUN SIMULATION
                </button>
                {(!apiKey || !sourceText || !scenario) && (
                  <div style={{ fontSize: 9, color: COLORS.textDim, marginTop: 8, textAlign: "center" }}>
                    {!apiKey ? "Set your API key above" : !sourceText ? "Add source material" : "Describe a scenario"}
                  </div>
                )}
              </div>
            </>
          ) : (
            /* Agent list */
            <div style={{ flex: 1, overflow: "auto" }}>
              <div style={styles.rightHeader}>
                {agents.length} Agents &nbsp;·&nbsp; {interactions.length} Interactions
              </div>
              {agents.map(agent => (
                <div
                  key={agent.id}
                  style={{ ...styles.agentCard(agent.color), cursor: "pointer", opacity: selectedAgent?.id === agent.id ? 1 : 0.75, background: selectedAgent?.id === agent.id ? COLORS.surfaceHigh : "transparent" }}
                  onClick={() => { setSelectedAgent(agent); setChatHistory([]); }}
                >
                  <div style={styles.agentName(agent.color)}>{agent.name}</div>
                  <div style={styles.agentRole}>{agent.role}</div>
                  <div style={styles.agentBelief}>{agent.belief}</div>
                  <div style={{ marginTop: 6 }}>
                    <span style={styles.tag(agent.color)}>
                      {interactions.filter(i => i.from === agent.id || i.to === agent.id).length} interactions
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ── Center: Node graph + event log ── */}
        <div style={styles.center}>
          <div style={styles.graphArea}>
            {agents.length > 0 ? (
              <NodeGraph
                agents={agents}
                interactions={interactions}
                selectedAgent={selectedAgent}
                onSelectAgent={(a) => { setSelectedAgent(a); setChatHistory([]); }}
              />
            ) : (
              <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 12 }}>
                <div style={{ fontSize: 48, opacity: 0.15 }}>⬡</div>
                <div style={{ fontSize: 12, color: COLORS.textDim }}>Configure your simulation on the left, then run it.</div>
              </div>
            )}
            {statusMsg && (
              <div style={{ position: "absolute", top: 12, left: "50%", transform: "translateX(-50%)", background: COLORS.surface, border: `1px solid ${COLORS.border}`, borderRadius: 20, padding: "5px 14px", fontSize: 11, color: COLORS.teal }}>
                {statusMsg}
              </div>
            )}
          </div>
          {/* Event log */}
          <div style={styles.logBar}>
            <div style={{ ...styles.label, marginBottom: 4 }}>Simulation Log</div>
            {eventLog.length === 0 && <div style={{ fontSize: 10, color: COLORS.textDim }}>Events will appear here…</div>}
            {eventLog.map(e => (
              <div key={e.id} style={styles.logLine}>
                <span style={{ color: COLORS.textDim }}>{e.ts}</span>
                <span style={{ marginLeft: 8 }}>{e.msg}</span>
              </div>
            ))}
          </div>
        </div>

        {/* ── Right: Agent chat or Report ── */}
        <div style={styles.right}>
          {phase === "report" && !selectedAgent ? (
            <>
              <div style={styles.rightHeader}>Prediction Report</div>
              <div style={styles.reportArea}>{reportMd}</div>
            </>
          ) : selectedAgent ? (
            <>
              <div style={{ ...styles.rightHeader, borderLeft: `3px solid ${selectedAgent.color}` }}>
                Chat with <span style={{ color: selectedAgent.color }}>{selectedAgent.name}</span>
                <span style={{ float: "right", cursor: "pointer", color: COLORS.textDim }} onClick={() => setSelectedAgent(null)}>✕</span>
              </div>
              <div style={{ padding: "10px 16px", borderBottom: `1px solid ${COLORS.border}`, fontSize: 10, color: COLORS.textDim }}>
                {selectedAgent.role} · {selectedAgent.personality.slice(0, 80)}…
              </div>
              <div style={styles.chatArea}>
                {chatHistory.length === 0 && (
                  <div style={{ fontSize: 10, color: COLORS.textDim, fontStyle: "italic" }}>Ask {selectedAgent.name} about their decisions, beliefs, or what they observed…</div>
                )}
                {chatHistory.map((m, i) => (
                  <div key={i} style={styles.chatBubble(m.role === "user")}>
                    {m.role === "assistant" && <div style={{ fontSize: 9, color: selectedAgent.color, marginBottom: 4 }}>{m.agentName}</div>}
                    {m.content}
                  </div>
                ))}
                {chatLoading && <div style={{ ...styles.chatBubble(false), opacity: 0.5 }}>thinking…</div>}
              </div>
              <div style={styles.chatInputRow}>
                <input
                  style={{ ...styles.input, flex: 1 }}
                  placeholder="Ask a question…"
                  value={chatInput}
                  onChange={e => setChatInput(e.target.value)}
                  onKeyDown={e => e.key === "Enter" && sendChat()}
                />
                <button style={{ ...styles.btn, width: "auto", padding: "8px 14px" }} onClick={sendChat}>→</button>
              </div>
            </>
          ) : (
            <>
              <div style={styles.rightHeader}>Agent Detail / Report</div>
              <div style={{ padding: 20, fontSize: 11, color: COLORS.textDim, lineHeight: 1.8 }}>
                {phase === "setup" && "Run a simulation to see the prediction report and interact with agents."}
                {(phase === "spawning" || phase === "running") && "The report will appear here once the simulation completes."}
                {phase === "report" && "← Click an agent node or list item to chat with them."}
              </div>
              {phase === "report" && (
                <div style={{ padding: "0 16px 16px" }}>
                  <button style={styles.btn} onClick={() => setSelectedAgent(null)}>View Report</button>
                </div>
              )}
            </>
          )}
          {statusMsg && (
            <div style={styles.status}>● {statusMsg}</div>
          )}
        </div>
      </div>
    </div>
  );
}
