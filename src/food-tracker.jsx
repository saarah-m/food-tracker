import { useState, useEffect, useRef } from "react";

const COLORS = {
  bg: "#0f1117",
  surface: "#1a1d2e",
  surfaceAlt: "#222640",
  border: "#2e3158",
  accent: "#6ee7b7",
  accentDim: "#10b981",
  warn: "#f59e0b",
  red: "#f87171",
  blue: "#60a5fa",
  purple: "#a78bfa",
  text: "#e2e8f0",
  textMuted: "#64748b",
  textDim: "#94a3b8",
};

const SYMPTOM_OPTIONS = [
  "Bloating", "Cramping", "Nausea", "Heartburn", "Headache",
  "Fatigue", "Brain fog", "Skin rash", "Diarrhea", "Constipation",
  "Gas", "Vomiting", "Joint pain", "Runny nose", "Hives",
];

const SEVERITY = ["Mild", "Moderate", "Severe"];

const formatTime = (iso) => {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};
const formatDate = (iso) => {
  const d = new Date(iso);
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
};
const now = () => new Date().toISOString();

function useStorage(key, defaultVal) {
  const [val, setVal] = useState(() => {
    try {
      const stored = localStorage.getItem(key);
      return stored ? JSON.parse(stored) : defaultVal;
    } catch { return defaultVal; }
  });
  const set = (v) => {
    const next = typeof v === "function" ? v(val) : v;
    setVal(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch {}
  };
  return [val, set];
}

// ── Correlation engine ──────────────────────────────────────────────────────
function computeCorrelations(meals, symptoms) {
  if (meals.length < 2 || symptoms.length < 2) return [];
  const WINDOW_MS = 6 * 60 * 60 * 1000; // 6 hours
  const counts = {}; // food -> symptom -> {co, total}

  symptoms.forEach((s) => {
    const sTime = new Date(s.time).getTime();
    meals.forEach((m) => {
      const mTime = new Date(m.time).getTime();
      if (sTime >= mTime && sTime - mTime <= WINDOW_MS) {
        m.foods.forEach((food) => {
          if (!counts[food]) counts[food] = {};
          if (!counts[food][s.symptom]) counts[food][s.symptom] = { co: 0, total: 0 };
          counts[food][s.symptom].co += 1;
        });
      }
    });
  });

  // total occurrences per food
  meals.forEach((m) => {
    m.foods.forEach((food) => {
      if (!counts[food]) return;
      Object.values(counts[food]).forEach((v) => v.total++);
    });
  });

  const results = [];
  Object.entries(counts).forEach(([food, sMap]) => {
    Object.entries(sMap).forEach(([symptom, { co, total }]) => {
      if (co < 1) return;
      const foodTotal = meals.filter((m) => m.foods.includes(food)).length;
      const score = foodTotal > 0 ? (co / foodTotal) * 100 : 0;
      if (score >= 20) results.push({ food, symptom, score: Math.round(score), occurrences: co, total: foodTotal });
    });
  });

  return results.sort((a, b) => b.score - a.score).slice(0, 20);
}

// ── Components ──────────────────────────────────────────────────────────────

function Tag({ children, color = COLORS.accent, onRemove }) {
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 4,
      padding: "2px 10px", borderRadius: 99,
      background: color + "22", color, fontSize: 12, fontWeight: 600,
      border: `1px solid ${color}44`,
    }}>
      {children}
      {onRemove && (
        <button onClick={onRemove} style={{ background: "none", border: "none", cursor: "pointer", color, lineHeight: 1, padding: 0, marginLeft: 2 }}>×</button>
      )}
    </span>
  );
}

function Card({ children, style = {} }) {
  return (
    <div style={{
      background: COLORS.surface, border: `1px solid ${COLORS.border}`,
      borderRadius: 16, padding: "20px 24px", ...style,
    }}>
      {children}
    </div>
  );
}

function Input({ style = {}, ...props }) {
  return (
    <input style={{
      background: COLORS.surfaceAlt, border: `1px solid ${COLORS.border}`,
      borderRadius: 10, padding: "10px 14px", color: COLORS.text,
      fontSize: 14, outline: "none", width: "100%", boxSizing: "border-box", ...style,
    }} {...props} />
  );
}

function Button({ children, variant = "primary", style = {}, ...props }) {
  const bg = variant === "primary" ? COLORS.accentDim : variant === "danger" ? "#7f1d1d" : COLORS.surfaceAlt;
  const col = variant === "primary" ? "#fff" : variant === "danger" ? COLORS.red : COLORS.textDim;
  return (
    <button style={{
      background: bg, color: col, border: "none", borderRadius: 10,
      padding: "10px 20px", fontWeight: 700, fontSize: 14, cursor: "pointer",
      fontFamily: "inherit", transition: "opacity .15s", ...style,
    }}
      onMouseEnter={e => e.currentTarget.style.opacity = ".8"}
      onMouseLeave={e => e.currentTarget.style.opacity = "1"}
      {...props}
    >
      {children}
    </button>
  );
}

function ScoreBar({ score }) {
  const color = score >= 70 ? COLORS.red : score >= 40 ? COLORS.warn : COLORS.blue;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <div style={{ flex: 1, height: 6, background: COLORS.surfaceAlt, borderRadius: 99, overflow: "hidden" }}>
        <div style={{ width: `${score}%`, height: "100%", background: color, borderRadius: 99, transition: "width .5s" }} />
      </div>
      <span style={{ fontSize: 13, fontWeight: 700, color, minWidth: 38, textAlign: "right" }}>{score}%</span>
    </div>
  );
}

// ── Log Meal Modal ──────────────────────────────────────────────────────────
function LogMealModal({ onSave, onClose }) {
  const [foodInput, setFoodInput] = useState("");
  const [foods, setFoods] = useState([]);
  const [notes, setNotes] = useState("");
  const [time, setTime] = useState(new Date().toISOString().slice(0, 16));

  const addFood = () => {
    const trimmed = foodInput.trim();
    if (trimmed && !foods.includes(trimmed)) setFoods([...foods, trimmed]);
    setFoodInput("");
  };

  return (
    <Overlay onClose={onClose}>
      <h2 style={{ margin: "0 0 20px", fontSize: 20, color: COLORS.text }}>🍽 Log Meal</h2>
      <label style={labelStyle}>Date & Time</label>
      <Input type="datetime-local" value={time} onChange={e => setTime(e.target.value)} style={{ marginBottom: 16 }} />

      <label style={labelStyle}>Foods eaten</label>
      <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
        <Input value={foodInput} onChange={e => setFoodInput(e.target.value)}
          onKeyDown={e => e.key === "Enter" && addFood()}
          placeholder="e.g. Oat milk latte" />
        <Button onClick={addFood} style={{ whiteSpace: "nowrap" }}>Add</Button>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 16, minHeight: 28 }}>
        {foods.map(f => <Tag key={f} onRemove={() => setFoods(foods.filter(x => x !== f))}>{f}</Tag>)}
      </div>

      <label style={labelStyle}>Notes (optional)</label>
      <textarea value={notes} onChange={e => setNotes(e.target.value)}
        placeholder="Brand, portion size, how it was cooked..."
        style={{
          ...inputBase, width: "100%", boxSizing: "border-box", resize: "vertical", minHeight: 72,
          fontFamily: "inherit", marginBottom: 20,
        }} />

      {!foods.length && <p style={{ color: COLORS.red, fontSize: 13, marginBottom: 12 }}>Please add at least one food.</p>}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button onClick={() => {
          if (!foods.length) return;
          const isoTime = time ? new Date(time).toISOString() : new Date().toISOString();
          onSave({ id: Date.now(), time: isoTime, foods, notes });
          onClose();
        }}>
          Save Meal
        </Button>
      </div>
    </Overlay>
  );
}

// ── Log Symptom Modal ───────────────────────────────────────────────────────
function LogSymptomModal({ onSave, onClose }) {
  const [symptom, setSymptom] = useState("");
  const [custom, setCustom] = useState("");
  const [severity, setSeverity] = useState("Moderate");
  const [notes, setNotes] = useState("");
  const [time, setTime] = useState(new Date().toISOString().slice(0, 16));

  const finalSymptom = symptom === "__custom__" ? custom : symptom;

  return (
    <Overlay onClose={onClose}>
      <h2 style={{ margin: "0 0 20px", fontSize: 20, color: COLORS.text }}>⚡ Log Symptom</h2>
      <label style={labelStyle}>Date & Time</label>
      <Input type="datetime-local" value={time} onChange={e => setTime(e.target.value)} style={{ marginBottom: 16 }} />

      <label style={labelStyle}>Symptom</label>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: symptom === "__custom__" ? 10 : 16 }}>
        {[...SYMPTOM_OPTIONS, "__custom__"].map(s => (
          <button key={s} onClick={() => setSymptom(s)}
            style={{
              padding: "6px 14px", borderRadius: 99, fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit",
              background: symptom === s ? COLORS.purple + "33" : COLORS.surfaceAlt,
              color: symptom === s ? COLORS.purple : COLORS.textDim,
              border: `1px solid ${symptom === s ? COLORS.purple : COLORS.border}`,
            }}>
            {s === "__custom__" ? "+ Custom" : s}
          </button>
        ))}
      </div>
      {symptom === "__custom__" && (
        <Input value={custom} onChange={e => setCustom(e.target.value)} placeholder="Describe your symptom" style={{ marginBottom: 16 }} />
      )}

      <label style={labelStyle}>Severity</label>
      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        {SEVERITY.map(s => (
          <button key={s} onClick={() => setSeverity(s)}
            style={{
              flex: 1, padding: "8px", borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
              background: severity === s ? (s === "Severe" ? COLORS.red + "33" : s === "Moderate" ? COLORS.warn + "33" : COLORS.blue + "33") : COLORS.surfaceAlt,
              color: severity === s ? (s === "Severe" ? COLORS.red : s === "Moderate" ? COLORS.warn : COLORS.blue) : COLORS.textDim,
              border: `1px solid ${severity === s ? (s === "Severe" ? COLORS.red : s === "Moderate" ? COLORS.warn : COLORS.blue) : COLORS.border}`,
            }}>{s}</button>
        ))}
      </div>

      <label style={labelStyle}>Notes (optional)</label>
      <textarea value={notes} onChange={e => setNotes(e.target.value)}
        placeholder="Additional context..."
        style={{ ...inputBase, width: "100%", boxSizing: "border-box", resize: "vertical", minHeight: 60, fontFamily: "inherit", marginBottom: 20 }} />

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button onClick={() => { if (finalSymptom) { const isoTime = time ? new Date(time).toISOString() : new Date().toISOString(); onSave({ id: Date.now(), time: isoTime, symptom: finalSymptom, severity, notes }); onClose(); } }}>
          Save Symptom
        </Button>
      </div>
    </Overlay>
  );
}

function Overlay({ children, onClose }) {
  return (
    <div onClick={onClose} style={{
      position: "fixed", inset: 0, background: "#000a", zIndex: 100,
      display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
    }}>
      <div onClick={e => e.stopPropagation()} style={{
        background: COLORS.surface, border: `1px solid ${COLORS.border}`,
        borderRadius: 20, padding: 28, width: "100%", maxWidth: 520,
        maxHeight: "90vh", overflowY: "auto",
      }}>
        {children}
      </div>
    </div>
  );
}

const inputBase = {
  background: COLORS.surfaceAlt, border: `1px solid ${COLORS.border}`,
  borderRadius: 10, padding: "10px 14px", color: COLORS.text, fontSize: 14, outline: "none",
};
const labelStyle = { display: "block", fontSize: 12, fontWeight: 700, color: COLORS.textMuted, textTransform: "uppercase", letterSpacing: 1, marginBottom: 8 };

// ── AI Correlation Panel ────────────────────────────────────────────────────
function CorrelationPanel({ meals, symptoms }) {
  const [loading, setLoading] = useState(false);
  const [aiInsight, setAiInsight] = useState("");
  const correlations = computeCorrelations(meals, symptoms);

  const runAI = async () => {
    if (!correlations.length) return;
    setLoading(true);
    setAiInsight("");
    try {
      const summary = correlations.slice(0, 8).map(c =>
        `${c.food} → ${c.symptom} (${c.score}% correlation, ${c.occurrences}/${c.total} meals)`
      ).join("\n");

      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 1000,
          system: "You are a food intolerance specialist assistant. Analyze the user's food-symptom correlations and give brief, practical, empathetic insights. Highlight the most significant patterns, possible intolerances to investigate (e.g. lactose, gluten, FODMAP), and suggest next steps. Keep response under 200 words, use plain text with no markdown.",
          messages: [{ role: "user", content: `Here are my food-symptom correlations:\n${summary}\n\nPlease analyze these patterns and give me practical insights.` }],
        }),
      });
      const data = await res.json();
      setAiInsight(data.content?.[0]?.text || "Unable to generate insights.");
    } catch {
      setAiInsight("Could not reach AI. Your correlation data above is still valid.");
    }
    setLoading(false);
  };

  if (meals.length < 3 || symptoms.length < 2) {
    return (
      <Card>
        <h3 style={{ margin: "0 0 12px", color: COLORS.text, fontSize: 16 }}>🔬 Correlation Analysis</h3>
        <p style={{ color: COLORS.textMuted, fontSize: 14, margin: 0 }}>
          Log at least 3 meals and 2 symptoms to unlock correlation analysis. The more you log, the smarter it gets.
        </p>
      </Card>
    );
  }

  return (
    <Card>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <h3 style={{ margin: 0, color: COLORS.text, fontSize: 16 }}>🔬 Correlation Analysis</h3>
        <Button onClick={runAI} style={{ fontSize: 13, padding: "7px 14px" }}>{loading ? "Analyzing…" : "✨ AI Insights"}</Button>
      </div>

      {correlations.length === 0 ? (
        <p style={{ color: COLORS.textMuted, fontSize: 14 }}>No significant correlations found yet. Keep logging!</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {correlations.map((c, i) => (
            <div key={i}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                <span style={{ fontSize: 14, color: COLORS.text }}>
                  <strong style={{ color: COLORS.accent }}>{c.food}</strong>
                  <span style={{ color: COLORS.textMuted }}> → </span>
                  <strong style={{ color: c.score >= 70 ? COLORS.red : c.score >= 40 ? COLORS.warn : COLORS.blue }}>{c.symptom}</strong>
                </span>
                <span style={{ fontSize: 12, color: COLORS.textMuted }}>{c.occurrences}/{c.total} meals</span>
              </div>
              <ScoreBar score={c.score} />
            </div>
          ))}
        </div>
      )}

      {aiInsight && (
        <div style={{
          marginTop: 20, padding: 16, background: COLORS.accent + "11",
          border: `1px solid ${COLORS.accent}33`, borderRadius: 12,
          fontSize: 14, color: COLORS.textDim, lineHeight: 1.7,
        }}>
          <div style={{ fontWeight: 700, color: COLORS.accent, marginBottom: 8, fontSize: 12, textTransform: "uppercase", letterSpacing: 1 }}>✨ AI Analysis</div>
          {aiInsight}
        </div>
      )}
    </Card>
  );
}

// ── Timeline ────────────────────────────────────────────────────────────────
function Timeline({ meals, symptoms, onDeleteMeal, onDeleteSymptom }) {
  const events = [
    ...meals.map(m => ({ ...m, type: "meal" })),
    ...symptoms.map(s => ({ ...s, type: "symptom" })),
  ].sort((a, b) => new Date(b.time) - new Date(a.time));

  if (!events.length) return (
    <Card>
      <p style={{ color: COLORS.textMuted, textAlign: "center", margin: 0, padding: "20px 0" }}>
        Nothing logged yet. Start by adding a meal or symptom above.
      </p>
    </Card>
  );

  let lastDate = null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
      {events.map((e) => {
        const dateLabel = formatDate(e.time);
        const showDate = dateLabel !== lastDate;
        lastDate = dateLabel;
        return (
          <div key={e.id}>
            {showDate && (
              <div style={{ padding: "16px 0 8px", fontSize: 12, fontWeight: 700, color: COLORS.textMuted, textTransform: "uppercase", letterSpacing: 1 }}>
                {dateLabel}
              </div>
            )}
            <div style={{
              display: "flex", gap: 14, alignItems: "flex-start",
              padding: "14px 18px", background: COLORS.surface,
              border: `1px solid ${COLORS.border}`, borderRadius: 14, marginBottom: 8,
            }}>
              <div style={{
                width: 38, height: 38, borderRadius: 10, flexShrink: 0,
                background: e.type === "meal" ? COLORS.accent + "22" : COLORS.purple + "22",
                display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18,
              }}>
                {e.type === "meal" ? "🍽" : "⚡"}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div>
                    {e.type === "meal" ? (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                        {e.foods.map(f => <Tag key={f}>{f}</Tag>)}
                      </div>
                    ) : (
                      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        <Tag color={e.severity === "Severe" ? COLORS.red : e.severity === "Moderate" ? COLORS.warn : COLORS.blue}>{e.symptom}</Tag>
                        <span style={{ fontSize: 12, color: COLORS.textMuted }}>{e.severity}</span>
                      </div>
                    )}
                    {e.notes && <p style={{ margin: "6px 0 0", fontSize: 13, color: COLORS.textMuted }}>{e.notes}</p>}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0, marginLeft: 10 }}>
                    <span style={{ fontSize: 12, color: COLORS.textMuted }}>{formatTime(e.time)}</span>
                    <button onClick={() => e.type === "meal" ? onDeleteMeal(e.id) : onDeleteSymptom(e.id)}
                      style={{ background: "none", border: "none", cursor: "pointer", color: COLORS.textMuted, fontSize: 16, padding: 0, lineHeight: 1 }}>
                      ×
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Stats Bar ───────────────────────────────────────────────────────────────
function StatsBar({ meals, symptoms }) {
  const today = new Date().toDateString();
  const todayMeals = meals.filter(m => new Date(m.time).toDateString() === today).length;
  const todaySymptoms = symptoms.filter(s => new Date(s.time).toDateString() === today).length;
  const correlations = computeCorrelations(meals, symptoms).length;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginBottom: 24 }}>
      {[
        { label: "Meals Today", val: todayMeals, icon: "🍽", color: COLORS.accent },
        { label: "Symptoms Today", val: todaySymptoms, icon: "⚡", color: COLORS.purple },
        { label: "Total Meals", val: meals.length, icon: "📋", color: COLORS.blue },
        { label: "Correlations Found", val: correlations, icon: "🔬", color: COLORS.warn },
      ].map(({ label, val, icon, color }) => (
        <Card key={label} style={{ padding: "16px 18px", textAlign: "center" }}>
          <div style={{ fontSize: 22 }}>{icon}</div>
          <div style={{ fontSize: 26, fontWeight: 800, color, marginTop: 4 }}>{val}</div>
          <div style={{ fontSize: 11, color: COLORS.textMuted, marginTop: 2, fontWeight: 600 }}>{label}</div>
        </Card>
      ))}
    </div>
  );
}

// ── Main App ────────────────────────────────────────────────────────────────
export default function App() {
  const [meals, setMeals] = useStorage("ft_meals", []);
  const [symptoms, setSymptoms] = useStorage("ft_symptoms", []);
  const [showMeal, setShowMeal] = useState(false);
  const [showSymptom, setShowSymptom] = useState(false);
  const [tab, setTab] = useState("log"); // log | analysis

  return (
    <div style={{
      minHeight: "100vh", background: COLORS.bg,
      fontFamily: "'DM Sans', 'Segoe UI', sans-serif", color: COLORS.text,
    }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;600;700;800&family=DM+Mono:wght@500&display=swap');
        * { box-sizing: border-box; }
        ::-webkit-scrollbar { width: 6px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: ${COLORS.border}; border-radius: 99px; }
        input[type="datetime-local"]::-webkit-calendar-picker-indicator { filter: invert(0.5); cursor: pointer; }
        textarea { background: ${COLORS.surfaceAlt}; border: 1px solid ${COLORS.border}; border-radius: 10px; padding: 10px 14px; color: ${COLORS.text}; font-size: 14px; outline: none; display: block; }
      `}</style>

      {/* Header */}
      <div style={{ borderBottom: `1px solid ${COLORS.border}`, padding: "0 24px" }}>
        <div style={{ maxWidth: 800, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between", height: 64 }}>
          <div>
            <span style={{ fontSize: 20, fontWeight: 800, letterSpacing: -.5 }}>gut</span>
            <span style={{ fontSize: 20, fontWeight: 800, color: COLORS.accent, letterSpacing: -.5 }}>track</span>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <Button onClick={() => setShowMeal(true)} style={{ padding: "8px 16px", fontSize: 13 }}>+ Meal</Button>
            <Button onClick={() => setShowSymptom(true)} variant="ghost" style={{ padding: "8px 16px", fontSize: 13, color: COLORS.purple, background: COLORS.purple + "22", border: `1px solid ${COLORS.purple}44` }}>+ Symptom</Button>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ borderBottom: `1px solid ${COLORS.border}`, padding: "0 24px" }}>
        <div style={{ maxWidth: 800, margin: "0 auto", display: "flex" }}>
          {[["log", "📋 Log"], ["analysis", "🔬 Analysis"]].map(([key, label]) => (
            <button key={key} onClick={() => setTab(key)}
              style={{
                background: "none", border: "none", cursor: "pointer", fontFamily: "inherit",
                padding: "14px 20px", fontSize: 14, fontWeight: 700,
                color: tab === key ? COLORS.accent : COLORS.textMuted,
                borderBottom: `2px solid ${tab === key ? COLORS.accent : "transparent"}`,
                marginBottom: -1,
              }}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Body */}
      <div style={{ maxWidth: 800, margin: "0 auto", padding: "24px 24px 60px" }}>
        <StatsBar meals={meals} symptoms={symptoms} />

        {tab === "log" && (
          <Timeline
            meals={meals}
            symptoms={symptoms}
            onDeleteMeal={id => setMeals(m => m.filter(x => x.id !== id))}
            onDeleteSymptom={id => setSymptoms(s => s.filter(x => x.id !== id))}
          />
        )}

        {tab === "analysis" && (
          <CorrelationPanel meals={meals} symptoms={symptoms} />
        )}
      </div>

      {showMeal && <LogMealModal onSave={m => setMeals(prev => [m, ...prev])} onClose={() => setShowMeal(false)} />}
      {showSymptom && <LogSymptomModal onSave={s => setSymptoms(prev => [s, ...prev])} onClose={() => setShowSymptom(false)} />}
    </div>
  );
}