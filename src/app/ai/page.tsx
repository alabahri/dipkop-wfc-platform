"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Bot,
  Clock,
  Coffee,
  FileText,
  KeyRound,
  Lock,
  LogOut,
  Menu,
  MessageSquarePlus,
  Moon,
  Paperclip,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { MarkdownMessage } from "@/components/ai/MarkdownMessage";
import { useRealtime } from "@/lib/realtime/useRealtime";

interface AiModelItem {
  id: string;
  provider: string;
  displayName: string;
  tier: "standard" | "premium";
  supportsVision: boolean;
  supportsDocs: boolean;
  maxRequestsPerSession: number | null;
  usedInSession: number;
}

interface SessionInfo {
  authenticated: boolean;
  providerMode: "openrouter" | "groq" | "simulator";
  zdrOnly: boolean;
  cafeName: string;
  cafeSubtitle: string;
  limits: {
    maxFileSizeMb: number;
    maxFilesPerSession: number;
    rateLimitPerMin: number;
    maxInputTokens: number;
    maxOutputTokens: number;
  };
  voucher: {
    id: string;
    code: string;
    label: string | null;
    durationMinutes: number;
    activatedAt: string;
    expiresAt: string;
    remainingSeconds: number;
    spentUsd: number;
    maxSpendUsd: number;
    requestCount: number;
  };
  models: AiModelItem[];
}

interface ConversationItem {
  id: string;
  title: string;
  model_id: string;
  updated_at: string;
}

interface AttachmentMeta {
  id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
}

interface ChatMessageItem {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  model_id: string;
  attachments?: AttachmentMeta[];
}

function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, "0")).join(":");
}

function AiPortalInner() {
  const searchParams = useSearchParams();
  const initialCode = searchParams.get("code") ?? "";

  const [session, setSession] = useState<SessionInfo | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [expiredReason, setExpiredReason] = useState<string | null>(null);

  // Activation state
  const [codeInput, setCodeInput] = useState(initialCode);
  const [activating, setActivating] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Workspace state
  const [darkMode, setDarkMode] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [selectedModelId, setSelectedModelId] = useState<string>("openai/gpt-5-mini");
  const [prompt, setPrompt] = useState("");
  const [pendingAttachments, setPendingAttachments] = useState<AttachmentMeta[]>([]);
  const [uploading, setUploading] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadConversations = useCallback(async () => {
    const res = await fetch("/api/ai/conversations", { cache: "no-store" });
    if (!res.ok) return;
    const json = await res.json();
    setConversations(json.conversations ?? []);
  }, []);

  const loadMessages = useCallback(async (convId: string) => {
    const res = await fetch(`/api/ai/conversations/${convId}`, {
      cache: "no-store",
    });
    if (!res.ok) return;
    const json = await res.json();
    setMessages(json.messages ?? []);
    if (json.conversation?.model_id) {
      setSelectedModelId(json.conversation.model_id);
    }
  }, []);

  const checkSession = useCallback(async () => {
    try {
      const res = await fetch("/api/ai/auth/session", { cache: "no-store" });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        setSession(null);
        if (errJson?.reason === "SESSION_EXPIRED" || errJson?.reason === "SESSION_REVOKED") {
          setExpiredReason(
            errJson.reason === "SESSION_REVOKED"
              ? "Your session was revoked by DIPKOP staff. All conversation history and uploaded files have been purged."
              : "Your complimentary access period has expired. All chats and files have been automatically deleted."
          );
        }
        return;
      }
      const data: SessionInfo = await res.json();
      setSession(data);
      setExpiredReason(null);
      setRemainingSeconds(data.voucher.remainingSeconds);
      if (data.models.length > 0) {
        setSelectedModelId((prev) =>
          data.models.some((m) => m.id === prev) ? prev : data.models[0].id
        );
      }
      await loadConversations();
    } finally {
      setCheckingSession(false);
    }
  }, [loadConversations]);

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  // Real-time voucher extend / revoke updates from staff console
  useRealtime(["vouchers.updated", "ai.updated"], () => {
    if (session) {
      checkSession();
    }
  });

  // Live countdown timer synced to server expiresAt
  useEffect(() => {
    if (!session) return;
    const timer = setInterval(() => {
      const rem = Math.max(
        0,
        Math.floor(
          (new Date(session.voucher.expiresAt).getTime() - Date.now()) / 1000
        )
      );
      setRemainingSeconds(rem);
      if (rem <= 0) {
        checkSession();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [session, checkSession]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setActivating(true);
    try {
      const res = await fetch("/api/ai/auth/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: codeInput }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAuthError(json.error || "Invalid access code.");
        return;
      }
      setCodeInput("");
      setExpiredReason(null);
      await checkSession();
    } finally {
      setActivating(false);
    }
  };

  const handleNewChat = async () => {
    setActiveConvId(null);
    setMessages([]);
    setChatError(null);
  };

  const handleSelectConv = async (convId: string) => {
    setActiveConvId(convId);
    setChatError(null);
    await loadMessages(convId);
  };

  const handleDeleteConv = async (e: React.MouseEvent, convId: string) => {
    e.stopPropagation();
    await fetch(`/api/ai/conversations/${convId}`, { method: "DELETE" });
    if (activeConvId === convId) {
      setActiveConvId(null);
      setMessages([]);
    }
    await loadConversations();
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setChatError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/ai/uploads", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        setChatError(json.error || "Upload failed");
        return;
      }
      setPendingAttachments((prev) => [...prev, json.attachment]);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!prompt.trim() || streaming) return;
    setChatError(null);

    const userText = prompt.trim();
    const attachIds = pendingAttachments.map((a) => a.id);
    const localAtts = [...pendingAttachments];
    setPrompt("");
    setPendingAttachments([]);

    const tempUserId = `tmp-u-${Date.now()}`;
    const tempAsstId = `tmp-a-${Date.now()}`;

    setMessages((prev) => [
      ...prev,
      {
        id: tempUserId,
        role: "user",
        content: userText,
        model_id: selectedModelId,
        attachments: localAtts,
      },
      {
        id: tempAsstId,
        role: "assistant",
        content: "",
        model_id: selectedModelId,
      },
    ]);

    setStreaming(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: activeConvId ?? undefined,
          modelId: selectedModelId,
          message: userText,
          attachmentIds: attachIds,
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const errJson = await res.json().catch(() => ({}));
        setChatError(errJson.error || "Message failed.");
        setMessages((prev) =>
          prev.filter((m) => m.id !== tempUserId && m.id !== tempAsstId)
        );
        if (res.status === 401) {
          await checkSession();
        }
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let resolvedConvId = activeConvId;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";

        for (const chunk of events) {
          const lines = chunk.split("\n");
          const eventLine = lines.find((l) => l.startsWith("event:"));
          const dataLine = lines.find((l) => l.startsWith("data:"));
          if (!eventLine || !dataLine) continue;
          const evtName = eventLine.slice(6).trim();
          const data = JSON.parse(dataLine.slice(5).trim());

          if (evtName === "init" && data.conversationId) {
            resolvedConvId = data.conversationId;
            setActiveConvId(data.conversationId);
          } else if (evtName === "token") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAsstId
                  ? { ...m, content: m.content + (data.delta ?? "") }
                  : m
              )
            );
          } else if (evtName === "error") {
            setChatError(data.error || "Streaming error");
          } else if (evtName === "done") {
            await loadConversations();
            await checkSession();
            if (resolvedConvId) {
              await loadMessages(resolvedConvId);
            }
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setChatError("Connection interrupted.");
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const handleLogout = async () => {
    await fetch("/api/ai/auth/logout", { method: "POST" });
    setSession(null);
    setConversations([]);
    setMessages([]);
    setActiveConvId(null);
  };

  const selectedModel = useMemo(
    () => session?.models.find((m) => m.id === selectedModelId) ?? null,
    [session, selectedModelId]
  );

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-[#FAF9F5] flex items-center justify-center">
        <div className="text-sm font-semibold text-[#1B3A2D] animate-pulse">
          Loading DIPKOP AI Portal...
        </div>
      </div>
    );
  }

  /* ============================================================================
     UNAUTHENTICATED VOUCHER GATE SCREEN
  ============================================================================ */
  if (!session) {
    return (
      <div className="min-h-screen bg-[#FAF9F5] flex flex-col overflow-x-hidden">
        <header className="border-b border-[#E6E4DC] bg-white/80 backdrop-blur px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#1B3A2D] text-white flex items-center justify-center shrink-0">
              <Coffee className="w-5 h-5" />
            </div>
            <div>
              <div className="text-lg font-extrabold text-[#17231C] leading-none">
                DIPKOP. AI Portal
              </div>
              <div className="text-xs text-[#54625A]">
                Work From Café Multi-Model Workspace
              </div>
            </div>
          </div>
          <Link
            href="/"
            className="inline-flex items-center min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-bold text-[#1B3A2D] hover:bg-[#F3F1E8] transition"
          >
            ← Live Table Availability
          </Link>
        </header>

        <main className="flex-1 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-white border border-[#E6E4DC] shadow-xl p-7">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#EBF3EE] text-[#1B3A2D] text-xs font-bold mb-4">
              <Sparkles className="w-3.5 h-3.5" />
              Complimentary Meal WFC Access
            </div>

            <h1 className="text-2xl font-extrabold text-[#17231C]">
              Enter Your Access Code
            </h1>
            <p className="text-sm text-[#54625A] mt-1.5 leading-relaxed">
              No email, password, or signup needed. Enter the voucher code from
              our barista to unlock GPT-5, Claude 4.6, Gemini 2.5, and DeepSeek R1.
            </p>

            {expiredReason && (
              <div className="mt-4 rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <span>{expiredReason}</span>
              </div>
            )}

            {authError && (
              <div className="mt-4 rounded-xl bg-red-50 border border-red-200 p-3 text-xs font-medium text-red-700">
                {authError}
              </div>
            )}

            <form onSubmit={handleActivate} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#54625A] mb-1.5">
                  Voucher Code
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                    placeholder="DIP-DEMO-2026"
                    className="w-full pl-10 pr-4 py-3 rounded-xl border border-[#D8D5CB] bg-[#FAF9F5] font-mono text-base font-bold tracking-wider uppercase focus:outline-none focus:ring-2 focus:ring-[#1B3A2D]"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={activating}
                className="w-full py-3 rounded-xl bg-[#1B3A2D] hover:bg-[#142B21] text-white font-bold text-sm transition shadow-sm disabled:opacity-60"
              >
                {activating ? "Activating Session..." : "Start AI Session"}
              </button>
            </form>

            <div className="mt-5 pt-4 border-t border-[#F0EEE6] space-y-2 text-xs text-[#54625A]">
              <div className="flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 text-[#1B3A2D] shrink-0" />
                <span>
                  Single-use & isolated: chats and files auto-delete on expiry.
                </span>
              </div>
              <div className="rounded-lg bg-[#FAF9F5] border border-[#E6E4DC] px-3 py-2 text-[11px]">
                Demo code ready to test:{" "}
                <button
                  type="button"
                  onClick={() => setCodeInput("DIP-DEMO-2026")}
                  className="font-mono font-bold text-[#1B3A2D] underline"
                >
                  DIP-DEMO-2026
                </button>{" "}
                (or generate fresh codes in{" "}
                <Link href="/admin/vouchers" className="underline font-semibold">
                  Staff Console
                </Link>
                )
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  /* ============================================================================
     AUTHENTICATED MULTI-MODEL CHATGPT/OPEN WEBUI-STYLE WORKSPACE
  ============================================================================ */
  const timerColor =
    remainingSeconds <= 300
      ? "bg-red-100 text-red-800 border-red-300"
      : remainingSeconds <= 900
      ? "bg-amber-100 text-amber-800 border-amber-300"
      : "bg-[#EBF3EE] text-[#1B3A2D] border-[#CFE2D5]";

  const spendPct = Math.min(
    100,
    (session.voucher.spentUsd / Math.max(0.01, session.voucher.maxSpendUsd)) * 100
  );

  return (
    <div
      className={`h-screen flex overflow-hidden ${
        darkMode
          ? "dark bg-[#141715] text-[#ECFDF5]"
          : "bg-[#FAF9F5] text-[#17231C]"
      }`}
    >
      {/* Left Sidebar: Conversations & Privacy Controls */}
      <aside className="w-64 shrink-0 border-r border-[#E6E4DC] dark:border-[#262E29] bg-white dark:bg-[#1A1E1C] hidden md:flex flex-col">
        <div className="p-4 border-b border-[#E6E4DC] dark:border-[#262E29]">
          <div className="flex items-center gap-2.5 mb-3">
            <div className="w-8 h-8 rounded-lg bg-[#1B3A2D] text-white flex items-center justify-center font-extrabold text-sm">
              D.
            </div>
            <div>
              <div className="font-extrabold text-sm leading-none">
                {session.cafeName} AI
              </div>
              <div className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                Code: <span className="font-mono">{session.voucher.code}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleNewChat}
            className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-[#1B3A2D] hover:bg-[#142B21] text-white text-xs font-bold transition"
          >
            <MessageSquarePlus className="w-4 h-4" />
            New Chat
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {conversations.length === 0 ? (
            <div className="text-xs text-[#6B7280] p-3 text-center">
              Your chats appear here for this session only.
            </div>
          ) : (
            conversations.map((c) => (
              <div
                key={c.id}
                onClick={() => handleSelectConv(c.id)}
                className={`group flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs cursor-pointer transition ${
                  activeConvId === c.id
                    ? "bg-[#EBF3EE] dark:bg-[#23332A] font-bold text-[#1B3A2D] dark:text-white"
                    : "hover:bg-[#F3F1E8] dark:hover:bg-[#222825]"
                }`}
              >
                <span className="truncate">{c.title}</span>
                <button
                  type="button"
                  onClick={(e) => handleDeleteConv(e, c.id)}
                  className="opacity-0 group-hover:opacity-100 text-[#6B7280] hover:text-red-600"
                  title="Delete chat"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        {/* Allowance & Privacy footer */}
        <div className="p-3 border-t border-[#E6E4DC] dark:border-[#262E29] space-y-2.5 text-xs">
          <div>
            <div className="flex justify-between text-[11px] text-[#54625A] dark:text-[#9AB3A4] mb-1">
              <span>Session Allowance</span>
              <span>{Math.round(spendPct)}% used</span>
            </div>
            <div className="h-1.5 rounded-full bg-[#E6E4DC] dark:bg-[#2A332D] overflow-hidden">
              <div
                className="h-full bg-[#46A05A] transition-all"
                style={{ width: `${spendPct}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setPrivacyOpen(true)}
            className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg bg-[#FAF9F5] dark:bg-[#222825] border border-[#E6E4DC] dark:border-[#2F3833] text-[11px] font-semibold hover:border-[#1B3A2D]"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#46A05A]" />
            Privacy & Data Retention
          </button>

          <div className="flex items-center justify-between pt-1">
            <Link
              href="/"
              className="text-[11px] font-semibold text-[#54625A] dark:text-[#9AB3A4] hover:underline"
            >
              Table Map
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 hover:underline"
            >
              <LogOut className="w-3 h-3" />
              Leave View
            </button>
          </div>
        </div>
      </aside>

      {/* Main Chat Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar with Model Switcher & Live Countdown Timer */}
        <header className="h-14 shrink-0 border-b border-[#E6E4DC] dark:border-[#262E29] bg-white/90 dark:bg-[#1A1E1C]/90 backdrop-blur px-3 sm:px-4 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open session menu"
              className="md:hidden w-9 h-9 shrink-0 rounded-xl border border-[#D8D5CB] dark:border-[#323B35] flex items-center justify-center hover:bg-[#F3F1E8] dark:hover:bg-[#222825]"
            >
              <Menu className="w-4 h-4" />
            </button>
            <Bot className="w-4 h-4 text-[#1B3A2D] dark:text-[#6EE7B7] shrink-0 hidden sm:block" />
            <select
              value={selectedModelId}
              onChange={(e) => setSelectedModelId(e.target.value)}
              aria-label="Select AI Model"
              className="max-w-[165px] sm:max-w-none min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-xl border border-[#D8D5CB] dark:border-[#323B35] bg-[#FAF9F5] dark:bg-[#222825] text-xs font-bold focus:outline-none focus:ring-2 focus:ring-[#1B3A2D] truncate"
            >
              {session.models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.provider} · {m.displayName}
                  {m.maxRequestsPerSession
                    ? ` (${m.usedInSession}/${m.maxRequestsPerSession})`
                    : ""}
                </option>
              ))}
            </select>

            {selectedModel && (
              <div className="hidden lg:flex items-center gap-1.5 text-[11px] text-[#54625A] dark:text-[#9AB3A4]">
                {selectedModel.supportsVision && (
                  <span className="px-2 py-0.5 rounded-full bg-[#F3F1E8] dark:bg-[#26322B]">
                    Vision
                  </span>
                )}
                {selectedModel.supportsDocs && (
                  <span className="px-2 py-0.5 rounded-full bg-[#F3F1E8] dark:bg-[#26322B]">
                    Docs
                  </span>
                )}
                <span className="px-2 py-0.5 rounded-full bg-[#F3F1E8] dark:bg-[#26322B]">
                  {session.providerMode === "openrouter"
                    ? "OpenRouter Live"
                    : session.providerMode === "groq"
                      ? "Groq Live (Test)"
                      : "Local Simulator"}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div
              data-testid="countdown-timer"
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs font-mono font-extrabold ${timerColor}`}
              title="Time remaining before automatic logout and data purge"
            >
              <Clock className="w-3.5 h-3.5" />
              {formatCountdown(remainingSeconds)}
            </div>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="w-9 h-9 shrink-0 rounded-xl border border-[#D8D5CB] dark:border-[#323B35] flex items-center justify-center hover:bg-[#F3F1E8] dark:hover:bg-[#222825]"
              title="Toggle theme"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto px-4 py-6">
          <div className="max-w-3xl mx-auto space-y-5">
            {messages.length === 0 ? (
              <div className="text-center py-14 space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-[#1B3A2D] text-white flex items-center justify-center mx-auto shadow">
                  <Sparkles className="w-6 h-6" />
                </div>
                <h2 className="text-xl font-extrabold">
                  Welcome to {session.cafeName} Multi-Model AI
                </h2>
                <p className="text-sm text-[#54625A] dark:text-[#9AB3A4] max-w-md mx-auto">
                  Switch anytime between GPT-5, Claude Opus/Sonnet 4.6, Gemini 2.5,
                  and DeepSeek R1. Your session is isolated and auto-deleted when
                  the countdown ends.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 max-w-2xl mx-auto pt-2">
                  {[
                    "Write clean TypeScript code to parse cafe table bookings",
                    "Solve a quadratic math equation with LaTeX steps",
                    "Summarize key product launch ideas in a markdown table",
                  ].map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => setPrompt(sample)}
                      className="text-left p-3 rounded-xl border border-[#E6E4DC] dark:border-[#2C3530] bg-white dark:bg-[#1E2421] text-xs hover:border-[#1B3A2D] transition"
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${
                    m.role === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm ${
                      m.role === "user"
                        ? "bg-[#1B3A2D] text-white"
                        : "bg-white dark:bg-[#1E2421] border border-[#E6E4DC] dark:border-[#2C3530] shadow-xs"
                    }`}
                  >
                    {m.role === "assistant" && (
                      <div className="text-[11px] font-bold text-[#46A05A] mb-1">
                        {m.model_id}
                      </div>
                    )}

                    {m.attachments && m.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2 mb-2">
                        {m.attachments.map((att) =>
                          att.mime_type.startsWith("image/") ? (
                            <img
                              key={att.id}
                              src={`/api/ai/uploads/${att.id}`}
                              alt={att.filename}
                              className="w-28 h-28 object-cover rounded-lg border border-white/20"
                            />
                          ) : (
                            <span
                              key={att.id}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/15 text-xs"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              {att.filename}
                            </span>
                          )
                        )}
                      </div>
                    )}

                    {m.role === "user" ? (
                      <div className="whitespace-pre-wrap">{m.content}</div>
                    ) : m.content ? (
                      <MarkdownMessage content={m.content} darkMode={darkMode} />
                    ) : (
                      <span className="text-xs opacity-60 animate-pulse">
                        Thinking...
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>
        </div>

        {/* Composer */}
        <div className="shrink-0 border-t border-[#E6E4DC] dark:border-[#262E29] bg-white dark:bg-[#1A1E1C] p-3 sm:p-4">
          <div className="max-w-3xl mx-auto">
            {chatError && (
              <div className="mb-2.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 px-3 py-2 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
                <span>{chatError}</span>
                <button type="button" onClick={() => setChatError(null)}>
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {pendingAttachments.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-2.5">
                {pendingAttachments.map((att) => (
                  <span
                    key={att.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#EBF3EE] dark:bg-[#23332A] text-xs font-medium text-[#1B3A2D] dark:text-[#A7F3D0]"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    {att.filename}
                    <button
                      type="button"
                      onClick={() =>
                        setPendingAttachments((p) =>
                          p.filter((x) => x.id !== att.id)
                        )
                      }
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <form
              onSubmit={handleSend}
              className="flex items-end gap-2 rounded-2xl border border-[#D8D5CB] dark:border-[#323B35] bg-[#FAF9F5] dark:bg-[#222825] p-2"
            >
              <input
                ref={fileInputRef}
                type="file"
                onChange={handleUploadFile}
                accept=".png,.jpg,.jpeg,.webp,.gif,.txt,.md,.csv,.json,.pdf"
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading || streaming}
                className="p-2.5 rounded-xl hover:bg-[#EFECE2] dark:hover:bg-[#2E3631] text-[#54625A] dark:text-[#9AB3A4] transition disabled:opacity-50"
                title={`Attach image or document (max ${session.limits.maxFileSizeMb}MB)`}
              >
                <Paperclip className="w-4 h-4" />
              </button>

              <textarea
                rows={1}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder={`Message ${selectedModel?.displayName ?? "AI"}...`}
                className="flex-1 bg-transparent resize-none py-2 px-1 text-sm focus:outline-none max-h-36"
              />

              {streaming ? (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="p-2.5 rounded-xl bg-red-600 text-white hover:bg-red-700"
                  title="Stop generation"
                >
                  <Square className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!prompt.trim()}
                  className="p-2.5 rounded-xl bg-[#1B3A2D] hover:bg-[#142B21] text-white disabled:opacity-40 transition"
                  title="Send"
                >
                  <Send className="w-4 h-4" />
                </button>
              )}
            </form>
          </div>
        </div>
      </div>

      {/* Mobile Slide-Over Session Drawer */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden bg-black/50 flex"
          onClick={() => setMobileSidebarOpen(false)}
        >
          <div
            className="w-72 max-w-[85vw] h-full bg-white dark:bg-[#1A1E1C] flex flex-col border-r border-[#E6E4DC] dark:border-[#262E29] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-[#E6E4DC] dark:border-[#262E29] flex items-center justify-between">
              <div>
                <div className="font-extrabold text-sm">{session.cafeName} AI</div>
                <div className="text-[11px] font-mono text-[#6B7280] dark:text-[#9CA3AF]">
                  {session.voucher.code}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(false)}
                aria-label="Close session menu"
                className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-[#F3F1E8] dark:hover:bg-[#222825]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 border-b border-[#E6E4DC] dark:border-[#262E29]">
              <button
                type="button"
                onClick={() => {
                  handleNewChat();
                  setMobileSidebarOpen(false);
                }}
                className="w-full min-h-[38px] inline-flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-[#1B3A2D] text-white text-xs font-bold"
              >
                <MessageSquarePlus className="w-4 h-4" />
                New Chat
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {conversations.map((c) => (
                <div
                  key={c.id}
                  onClick={() => {
                    handleSelectConv(c.id);
                    setMobileSidebarOpen(false);
                  }}
                  className={`flex items-center justify-between gap-2 px-3 min-h-[38px] rounded-xl text-xs cursor-pointer ${
                    activeConvId === c.id
                      ? "bg-[#EBF3EE] dark:bg-[#23332A] font-bold text-[#1B3A2D] dark:text-white"
                      : "hover:bg-[#F3F1E8] dark:hover:bg-[#222825]"
                  }`}
                >
                  <span className="truncate">{c.title}</span>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteConv(e, c.id)}
                    className="w-8 h-8 flex items-center justify-center text-[#6B7280] hover:text-red-600"
                    aria-label="Delete chat"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <div className="p-3 border-t border-[#E6E4DC] dark:border-[#262E29] space-y-2.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setMobileSidebarOpen(false);
                  setPrivacyOpen(true);
                }}
                className="w-full min-h-[38px] flex items-center gap-2 px-3 rounded-lg bg-[#FAF9F5] dark:bg-[#222825] border border-[#E6E4DC] dark:border-[#2F3833] text-xs font-semibold"
              >
                <ShieldCheck className="w-4 h-4 text-[#46A05A]" />
                Privacy & Data Retention
              </button>
              <div className="flex items-center justify-between gap-2">
                <Link
                  href="/"
                  className="inline-flex items-center min-h-[36px] px-2 font-semibold text-[#54625A] dark:text-[#9AB3A4] hover:underline"
                >
                  Table Map
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1 min-h-[36px] px-2 font-semibold text-red-600 hover:underline"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Leave View
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Privacy & API Data Retention Disclosure Modal */}
      {privacyOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setPrivacyOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#1E2421] border border-[#E6E4DC] dark:border-[#2C3530] p-6 shadow-xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#46A05A]" />
                Privacy & API Data Retention Disclosure
              </h3>
              <button type="button" onClick={() => setPrivacyOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <ul className="text-xs space-y-2 leading-relaxed text-[#54625A] dark:text-[#B6C7BD]">
              <li>
                <strong>Session Isolation:</strong> Your voucher cookie accesses
                only conversations and files created under this single voucher.
              </li>
              <li>
                <strong>Automatic Deletion:</strong> When your timer expires or
                staff revokes this voucher, all messages, chats, and uploaded
                files are permanently deleted from DIPKOP&apos;s database and
                file storage.
              </li>
              <li>
                <strong>Upstream API Policy:</strong> Requests use commercial
                API endpoints (OpenAI, Anthropic, Google Gemini, DeepSeek via
                OpenRouter) with{" "}
                <strong>
                  Zero Data Retention routing (
                  {session.zdrOnly ? "Enabled" : "Configurable"})
                </strong>{" "}
                so prompts are not used for model training.
              </li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

export default function CustomerAiPortalPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FAF9F5] flex items-center justify-center text-sm font-semibold text-[#1B3A2D]">
          Loading AI Portal...
        </div>
      }
    >
      <AiPortalInner />
    </Suspense>
  );
}
