"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut, updateProfile } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { repairStoredText } from "@/lib/textEncoding";
import { streamArchieResponse } from "@/lib/archieClient";

const STATUSES = ["To Do", "In Progress", "Done"];
const isCodingTask = (task) => task?.answerType === "coding" || task?.answerType === "code";
const SUBJECTS = ["CC104", "Math101", "IPT 101", "ADV 101", "MS102", "Math 101", "English", "Research", "Science", "Other"];
const EMPTY_TASK = { title: "", subject: "", dueDate: "", dueTime: "", startDate: "", description: "", status: "To Do", priority: "Medium", answerType: "text" };
const DEFAULT_SETTINGS = { desktop: false, sound: true, timezone: "Asia/Manila" };
const TZ = "Asia/Manila";

const ICONS = {
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M8 15l2.5 2.5L16 12"/></>,
  user: <><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></>,
  search: <><circle cx="10.8" cy="10.8" r="6.3"/><path d="m16 16 4.5 4.5"/></>,
  plus: <path d="M12 5v14M5 12h14"/>, bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>,
  check: <path d="m5 12 4 4L19 6"/>, clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  warning: <><path d="m10.3 3.9-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3.1l-8-14a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4m0 4h.01"/></>,
  edit: <><path d="m4 16.5-.8 4.3 4.3-.8L19 8.5 15.5 5z"/><path d="m13.8 6.7 3.5 3.5"/></>,
  trash: <><path d="M4 7h16M10 11v6m4-6v6M5 7l1 14h12l1-14M9 7V4h6v3"/></>,
  left: <path d="m15 18-6-6 6-6"/>, right: <path d="m9 18 6-6-6-6"/>, robot: <><rect x="4" y="7" width="16" height="13" rx="4"/><path d="M12 3v4M8 12h.01M16 12h.01M9 16h6"/><path d="M2 12h2m16 0h2"/></>,
  close: <path d="m18 6-12 12M6 6l12 12"/>, send: <><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></>,
  flame: <path d="M12 22c4 0 7-3 7-7 0-3-2-5-4-7 0 3-2 4-2 4 0-5-4-9-5-10 1 5-4 8-4 13 0 4 3 7 8 7Z"/>,
  book: <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/></>,
};
function Icon({ name, size = 20, ...props }) { return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{ICONS[name]}</svg>; }
function Brand() { return <div className="brand dash-brand"><Icon name="calendar" size={44}/><span>Task Manager</span></div>; }
function dateKeyInZone(date, timeZone = TZ) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const part = (type) => parts.find((item) => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
function dateFromKey(key) { return new Date(`${key}T00:00:00Z`); }
function dateLabel(key, options = { month: "short", day: "numeric", year: "numeric" }) {
  if (!key) return "No deadline";
  return new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(dateFromKey(key));
}
function remainingDays(key, today) { return Math.round((dateFromKey(key).getTime() - dateFromKey(today).getTime()) / 86400000); }
function recommendTask(list, today) {
  return list.slice().sort((a, b) => {
    const rank = (task) => !task.dueDate ? (task.priority === "High" ? 3 : 4) : task.dueDate < today ? 0 : task.dueDate === today ? 1 : 2;
    const rankDiff = rank(a) - rank(b);
    if (rankDiff) return rankDiff;
    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return rank(a) === 0 ? b.dueDate.localeCompare(a.dueDate) : a.dueDate.localeCompare(b.dueDate);
    const priority = { High: 0, Medium: 1, Low: 2 };
    return (priority[a.priority] ?? 1) - (priority[b.priority] ?? 1);
  })[0] || null;
}
function countdown(task, today) {
  if (task.status === "Done") return { label: "Completed", tone: "complete" };
  if (!task.dueDate) return { label: "No deadline", tone: "neutral" };
  const days = remainingDays(task.dueDate, today);
  if (days < 0) return { label: `${Math.abs(days)} ${Math.abs(days) === 1 ? "day" : "days"} overdue`, tone: "overdue" };
  if (days === 0) return { label: "Due today", tone: "today" };
  if (days === 1) return { label: "Due tomorrow", tone: "tomorrow" };
  return { label: `${days} days left`, tone: days > 7 ? "green" : days >= 4 ? "yellow" : days >= 2 ? "orange" : "red" };
}
function readStorage(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    if (!value) return fallback;
    const parsed = JSON.parse(value);
    const repaired = repairStoredText(parsed);
    if (JSON.stringify(repaired) !== JSON.stringify(parsed)) localStorage.setItem(key, JSON.stringify(repaired));
    return repaired;
  } catch { return fallback; }
}
function normalizeTasks(value) {
  if (!Array.isArray(value)) return [];
  return value.map((task) => ({ ...EMPTY_TASK, ...task, id: task.id || (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`) }));
}

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [tasksReady, setTasksReady] = useState(false);
  const [tasks, setTasks] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [noticesReady, setNoticesReady] = useState(false);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [now, setNow] = useState(new Date());
  const today = dateKeyInZone(now);
  const [month, setMonth] = useState(() => { const [year, m] = dateKeyInZone(new Date()).split("-").map(Number); return { year, month: m - 1 }; });
  const [selectedDate, setSelectedDate] = useState(null);
  const [search, setSearch] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("All Subjects");
  const [sortByDeadline, setSortByDeadline] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(EMPTY_TASK);
  const [formError, setFormError] = useState("");
  const [toast, setToast] = useState("");
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [archieSending, setArchieSending] = useState(false);
  const [archieTestState, setArchieTestState] = useState({ checking: true, online: false, message: "Checking the Gemini connection..." });
  const [chatMessages, setChatMessages] = useState([{ role: "assistant", text: "Hi! I am Archie, your EDUCODE tutor. Ask me about assignments or code." }]);
  const [profileName, setProfileName] = useState("");
  const [answerDraft, setAnswerDraft] = useState("");
  const [answerSaving, setAnswerSaving] = useState(false);
  const [answerLastSaved, setAnswerLastSaved] = useState(null);
  const answerEditorRef = useRef(null);
  const notificationKeys = useRef(new Set());
  const busyStatusTasks = useRef(new Set());
  const tasksRef = useRef([]);
  const [savingTaskId, setSavingTaskId] = useState(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (current) => {
      if (!current) router.replace("/");
      else {
        setUser(current); setProfileName(current.displayName || "");
        const loadedNotifications = readStorage(`tm_notifications_${current.uid}`, []);
        const loadedTasks = normalizeTasks(readStorage(`tm_tasks_${current.uid}`, []));
        tasksRef.current = loadedTasks;
        setTasks(loadedTasks);
        setNotifications(loadedNotifications);
        notificationKeys.current = new Set(loadedNotifications.map((item) => item.key));
        setSettings({ ...DEFAULT_SETTINGS, ...readStorage(`tm_settings_${current.uid}`, {}) });
        setAuthReady(true); setTasksReady(true); setNoticesReady(true);
      }
    });
    return () => unsubscribe();
  }, [router]);

  useEffect(() => { const timer = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(timer); }, []);
  useEffect(() => { fetch("/api/archie").then((response) => response.json()).then((data) => { setArchieTestState({ checking: false, online: Boolean(data.online), message: data.online ? `Connected to Gemini (${data.model})` : data.error || "Gemini is not connected." }); }).catch(() => { setArchieTestState({ checking: false, online: false, message: "Could not check the Gemini connection." }); }); }, []);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const target = window.location.hash.slice(1);
      if (target === "notifications") setNoticeOpen(true);
      if (target === "archie") setChatOpen(true);
      if (target === "settings") setModal({ type: "profile" });
      if (["dashboard", "tasks", "calendar", "archie"].includes(target)) document.getElementById(target)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    if (!user || !noticesReady) return;
    try { localStorage.setItem(`tm_notifications_${user.uid}`, JSON.stringify(notifications)); }
    catch { window.setTimeout(() => setToast("Could not save notification history in this browser."), 0); }
  }, [notifications, noticesReady, user]);
  useEffect(() => {
    if (!user || !noticesReady) return;
    try { localStorage.setItem(`tm_settings_${user.uid}`, JSON.stringify(settings)); }
    catch { window.setTimeout(() => setToast("Could not save your settings in this browser."), 0); }
  }, [settings, noticesReady, user]);
  useEffect(() => {
    if (modal?.type !== "answer" || !user) return;
    const task = tasks.find((item) => item.id === modal.taskId);
    if (!task || task.answer?.content === answerDraft) return;
    const timer = window.setTimeout(() => {
      const currentTasks = tasksRef.current;
      const current = currentTasks.find((item) => item.id === modal.taskId);
      if (!current || current.answer?.content === answerDraft) return;
      setAnswerSaving(true);
      const nowIso = new Date().toISOString();
      const oldAnswer = current.answer || {};
      const answer = { ...oldAnswer, type: "text", content: answerDraft, createdAt: oldAnswer.createdAt || nowIso, updatedAt: nowIso, status: "draft", submittedAt: null };
      try {
        const nextTasks = currentTasks.map((item) => item.id === modal.taskId ? { ...item, answer } : item);
        localStorage.setItem(`tm_tasks_${user.uid}`, JSON.stringify(nextTasks));
        tasksRef.current = nextTasks; setTasks(nextTasks); setAnswerLastSaved(nowIso);
      } catch { setToast("Autosave failed. Copy your answer before leaving this page."); }
      setAnswerSaving(false);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [answerDraft, modal?.taskId, modal?.type, tasks, user]);
  useEffect(() => {
    if (modal?.type !== "answer") return;
    const task = tasks.find((item) => item.id === modal.taskId);
    if (!task || task.answer?.content === answerDraft) return;
    const preventLoss = (event) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", preventLoss);
    return () => window.removeEventListener("beforeunload", preventLoss);
  }, [answerDraft, modal?.taskId, modal?.type, tasks]);

  const playAlert = useCallback(() => {
    if (!settings.sound || typeof window === "undefined") return;
    try { const audio = new AudioContext(); const tone = audio.createOscillator(); const gain = audio.createGain(); tone.frequency.value = 740; gain.gain.value = 0.035; tone.connect(gain); gain.connect(audio.destination); tone.start(); tone.stop(audio.currentTime + 0.12); tone.onended = () => audio.close(); } catch { /* Sound is an optional enhancement. */ }
  }, [settings.sound]);

  useEffect(() => {
    if (!tasksReady || !noticesReady) return;
    const known = new Set([...notifications.map((item) => item.key), ...notificationKeys.current]);
    const milestones = new Set([7, 3, 1, 0, -1]);
    const fresh = [];
    tasks.forEach((task) => {
      if (task.status === "Done" || !task.dueDate) return;
      const days = remainingDays(task.dueDate, today);
      if (!milestones.has(days)) return;
      const key = `${task.id}:${task.dueDate}:${days}`;
      if (known.has(key)) return;
      const when = days < 0 ? "is overdue" : days === 0 ? "is due today" : days === 1 ? "is due tomorrow" : `is due in ${days} days`;
      fresh.push({ id: crypto.randomUUID(), key, taskId: task.id, title: `${task.title} ${when}!`, detail: `Deadline: ${dateLabel(task.dueDate)}`, createdAt: Date.now(), read: false, tone: days < 0 || days <= 1 ? "urgent" : "soon" });
    });
    if (fresh.length) {
      fresh.forEach((item) => notificationKeys.current.add(item.key));
      window.setTimeout(() => setNotifications((current) => [...fresh, ...current]), 0);
      fresh.forEach((item) => {
        if (settings.desktop && "Notification" in window && Notification.permission === "granted") new Notification(item.title, { body: item.detail, icon: "/favicon.ico" });
        playAlert();
      });
    }
  }, [tasks, today, tasksReady, noticesReady, notifications, settings.desktop, playAlert]);

  const stats = useMemo(() => ({
    total: tasks.length,
    pending: tasks.filter((task) => (task.status || "To Do") === "To Do").length,
    progress: tasks.filter((task) => task.status === "In Progress").length,
    done: tasks.filter((task) => task.status === "Done").length,
    overdue: tasks.filter((task) => task.status !== "Done" && task.dueDate && task.dueDate < today).length,
  }), [tasks, today]);
  const nearestTask = useMemo(() => {
    const open = tasks.filter((task) => task.status !== "Done" && task.dueDate);
    return open.filter((task) => task.dueDate >= today).sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0]
      || open.filter((task) => task.dueDate < today).sort((a, b) => b.dueDate.localeCompare(a.dueDate))[0];
  }, [tasks, today]);
  const subjects = useMemo(() => [...new Set(tasks.map((task) => task.subject).filter(Boolean))].sort(), [tasks]);
  const visibleTasks = useMemo(() => tasks.filter((task) => {
    const matchesSearch = `${task.title} ${task.subject} ${task.description}`.toLowerCase().includes(search.toLowerCase());
    return matchesSearch && (subjectFilter === "All Subjects" || task.subject === subjectFilter);
  }).sort((a, b) => sortByDeadline ? (a.dueDate || "9999").localeCompare(b.dueDate || "9999") : 0), [tasks, search, subjectFilter, sortByDeadline]);
  const unreadCount = notifications.filter((item) => !item.read).length;
  const dueOnSelected = selectedDate ? tasks.filter((task) => task.dueDate === selectedDate) : [];

  const announce = (message) => { setToast(message); window.setTimeout(() => setToast(""), 3200); };
  const commitTasks = (nextTasks) => {
    try {
      localStorage.setItem(`tm_tasks_${user.uid}`, JSON.stringify(nextTasks));
      tasksRef.current = nextTasks;
      setTasks(nextTasks);
      return true;
    } catch (err) {
      console.error("Task persistence failed:", err);
      announce("Could not save this task in your browser. Check available storage and try again.");
      return false;
    }
  };
  const addStatusNotification = (task, status) => {
    const key = `status:${task.id}:${status}:${today}`;
    if (notificationKeys.current.has(key) || notifications.some((item) => item.key === key)) return;
    notificationKeys.current.add(key);
    const copy = status === "Done"
      ? ["Task Completed!", `${task.title} has been marked as done. Congratulations!`]
      : task.status === "Done" || status === "To Do"
        ? ["Task Reopened!", `${task.title} has been moved back to ${status === "To Do" ? "your pending tasks" : "In Progress"}.`]
        : ["Task Started!", `You are now working on ${task.title}. Keep going!`];
    setNotifications((items) => [{ id: crypto.randomUUID(), key, taskId: task.id, title: copy[0], detail: copy[1], createdAt: Date.now(), read: false, tone: status === "Done" ? "complete" : "soon" }, ...items]);
    if (settings.desktop && "Notification" in window && Notification.permission === "granted") new Notification(copy[0], { body: copy[1], icon: "/favicon.ico" });
    playAlert();
  };
  const showCompletion = (task, nextTasks) => {
    const pending = nextTasks.filter((item) => item.status === "To Do");
    const inProgress = nextTasks.filter((item) => item.status === "In Progress");
    const nextTask = recommendTask(pending, today);
    setModal({ type: "completion", taskTitle: task.title, pendingCount: pending.length, inProgressCount: inProgress.length, nextTaskId: nextTask?.id || null });
  };
  const openCreate = (status = "To Do") => { setForm({ ...EMPTY_TASK, status }); setFormError(""); setModal({ type: "task" }); };
  const openEdit = (task) => { setForm({ ...EMPTY_TASK, ...task, answerType: isCodingTask(task) ? "coding" : "text" }); setFormError(""); setModal({ type: "task", taskId: task.id }); };
  const openTask = (task) => {
    if (isCodingTask(task)) { router.push(`/coding-workspace/${encodeURIComponent(task.id)}`); return; }
    setAnswerDraft(task.answer?.content || ""); setAnswerLastSaved(task.answer?.updatedAt || null); setModal({ type: "answer", taskId: task.id });
  };
  const saveAnswerContent = (taskId, content, submissionStatus = "draft") => {
    const currentTasks = tasksRef.current;
    const current = currentTasks.find((task) => task.id === taskId);
    if (!current) return false;
    const nowIso = new Date().toISOString();
    const oldAnswer = current.answer || {};
    const changed = oldAnswer.content !== content;
    const answer = {
      ...oldAnswer, type: "text", taskId: current.id, content,
      createdAt: oldAnswer.createdAt || nowIso, updatedAt: nowIso,
      status: submissionStatus === "submitted" ? "submitted" : changed ? "draft" : (oldAnswer.status || "draft"),
      ...(submissionStatus === "submitted" ? { submittedAt: nowIso } : changed ? { submittedAt: null } : {}),
    };
    const saved = commitTasks(currentTasks.map((task) => task.id === taskId ? { ...task, answer } : task));
    if (saved) setAnswerLastSaved(nowIso);
    return saved;
  };
  const insertAnswerFormat = (before, after = "") => {
    const editor = answerEditorRef.current;
    if (!editor) return;
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    const selected = answerDraft.slice(start, end);
    const replacement = `${before}${selected || "text"}${after}`;
    const next = `${answerDraft.slice(0, start)}${replacement}${answerDraft.slice(end)}`;
    setAnswerDraft(next);
    requestAnimationFrame(() => { editor.focus(); editor.setSelectionRange(start + before.length, start + before.length + (selected || "text").length); });
  };
  const submitTextAnswer = () => {
    const task = tasksRef.current.find((item) => item.id === modal?.taskId);
    if (!task) return;
    if (task.answer?.status === "submitted" && !window.confirm("Submit this answer again? This will replace your latest submission.")) return;
    if (!saveAnswerContent(task.id, answerDraft, "submitted")) return;
    setModal(null); announce("Your text answer was submitted successfully!");
    if (task.status !== "Done" && window.confirm("Answer submitted! Would you like to mark this task as Done?")) updateStatus(task, "Done");
  };
  const closeAnswer = () => {
    const task = tasksRef.current.find((item) => item.id === modal?.taskId);
    if (task && task.answer?.content !== answerDraft) saveAnswerContent(task.id, answerDraft);
    setModal(null);
  };
  const saveTask = (event) => {
    event.preventDefault();
    if (!form.title.trim() || !form.subject || !form.dueDate) { setFormError("Add a task title, subject, and deadline to save."); return; }
    const currentTasks = tasksRef.current;
    const existingTask = modal?.taskId ? currentTasks.find((task) => task.id === modal.taskId) : null;
    const taskFields = { ...form };
    delete taskFields.testCasesText;
    const saved = { ...taskFields, answerType: form.answerType === "coding" ? "coding" : form.answerType, testCases: existingTask?.testCases || [], title: form.title.trim(), description: form.description.trim(), updatedAt: new Date().toISOString() };
    const createdTask = modal?.taskId ? null : { ...saved, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
    const nextTasks = modal?.taskId
      ? currentTasks.map((task) => task.id === modal.taskId ? { ...task, ...saved } : task)
      : [...currentTasks, createdTask];
    if (!commitTasks(nextTasks)) return;
    if (createdTask && isCodingTask(createdTask)) {
      setModal(null);
      announce("Coding task saved. Opening its workspace...");
      router.push(`/coding-workspace/${encodeURIComponent(createdTask.id)}`);
      return;
    }
    if (existingTask && existingTask.status !== saved.status) {
      addStatusNotification(existingTask, saved.status);
      if (saved.status === "Done") showCompletion({ ...existingTask, ...saved }, nextTasks);
      else setModal(null);
    } else setModal(null);
    announce(modal?.taskId ? "Task updated" : "Task saved");
  };
  const updateStatus = async (task, status) => {
    if (task.status === status || busyStatusTasks.current.has(task.id)) return;
    busyStatusTasks.current.add(task.id); setSavingTaskId(task.id);
    await new Promise((resolve) => window.setTimeout(resolve, 50));
    const currentTasks = tasksRef.current;
    const currentTask = currentTasks.find((item) => item.id === task.id);
    if (!currentTask || currentTask.status === status) { busyStatusTasks.current.delete(task.id); setSavingTaskId(null); return; }
    const nextTasks = currentTasks.map((item) => item.id === task.id ? { ...item, status, updatedAt: new Date().toISOString() } : item);
    const saved = commitTasks(nextTasks);
    if (saved) {
      addStatusNotification(currentTask, status);
      if (status === "Done") showCompletion(currentTask, nextTasks);
    }
    busyStatusTasks.current.delete(task.id); setSavingTaskId(null);
  };
  const deleteTask = (task) => { if (window.confirm(`Delete “${task.title}”?`)) { const saved = commitTasks(tasksRef.current.filter((item) => item.id !== task.id)); if (saved) { announce("Task deleted"); setModal(null); } } };
  const requestDesktop = async () => {
    if (!("Notification" in window)) { announce("This browser does not support desktop notifications."); return; }
    const permission = await Notification.requestPermission();
    setSettings((current) => ({ ...current, desktop: permission === "granted" }));
    announce(permission === "granted" ? "Desktop deadline alerts enabled" : "Notification permission was not granted");
  };
  const sendToArchie = async (raw = chatInput) => {
    const question = raw.trim(); if (!question || archieSending) return;
    const history = chatMessages.slice(-20).map((item) => ({ role: item.role, content: item.text }));
    const taskSummary = tasks.map((task) => `${task.title} | ${task.subject} | ${task.status} | due ${task.dueDate || "no deadline"}`).join("\n");
    setChatMessages((items) => [...items, { role: "user", text: question }, { role: "assistant", text: "" }]); setChatInput(""); setArchieSending(true);
    try {
      await streamArchieResponse({ message: question, history, task: { title: "Student task planner", subject: "Task Manager", description: `Student task list:\n${taskSummary}` }, code: "", language: "" }, (token) => {
        setChatMessages((items) => { const next = [...items]; const index = next.findLastIndex((item) => item.role === "assistant"); if (index >= 0) next[index] = { ...next[index], text: next[index].text + token }; return next; });
      });
      setArchieTestState({ checking: false, online: true, message: "Gemini connection verified" });
    } catch (error) {
      setChatMessages((items) => { const next = [...items]; const index = next.findLastIndex((item) => item.role === "assistant"); if (index >= 0 && !next[index].text) next[index] = { ...next[index], text: error.message || "AI Archie is unavailable. Try again later." }; return next; });
    } finally { setArchieSending(false); }
  };

  const testArchieConnection = async () => {
    setArchieTestState({ checking: true, online: false, message: "Testing Gemini API access..." });
    try {
      const response = await fetch("/api/archie", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "verify" }) });
      const data = await response.json();
      const online = response.ok && Boolean(data.online);
      setArchieTestState({ checking: false, online, message: online ? `Connected to Gemini (${data.model})` : data.error || "Gemini connection test failed." });
    } catch { setArchieTestState({ checking: false, online: false, message: "Could not reach the server. Check your connection and try again." }); }
  };
  const saveProfile = async (event) => {
    event.preventDefault();
    try { await updateProfile(auth.currentUser, { displayName: profileName.trim() }); setUser(auth.currentUser); setModal(null); announce("Profile updated"); }
    catch (err) { setFormError(err.message || "Could not update your profile."); }
  };

  const timeZone = settings.timezone || TZ;
  const clockTime = new Intl.DateTimeFormat("en-US", { timeZone, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true }).format(now);
  const dateLong = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(now);
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hour12: false }).format(now));
  const greeting = hour < 12 ? "Good morning!" : hour < 18 ? "Good afternoon!" : "Good evening!";

  if (!authReady || !user || !tasksReady || !noticesReady) return <main className="dash-loading">Loading your planner…</main>;

  const renderTaskCard = (task) => {
    const badge = countdown(task, today);
    const status = task.status || "To Do";
    const moveOptions = status === "Done"
      ? [{ value: "To Do", label: "Move back to To Do" }, { value: "In Progress", label: "Move to In Progress" }]
      : status === "To Do"
        ? [{ value: "In Progress", label: "Move to In Progress" }]
        : [{ value: "To Do", label: "Move to To Do" }];
    return <article className="dash-task-card" key={task.id} role="button" tabIndex={0} onClick={() => openTask(task)} onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); openTask(task); } }}>
      <div className="dash-card-top"><button className="dash-task-title" onClick={(event) => { event.stopPropagation(); openTask(task); }}>{task.title}</button><span className={`dash-countdown ${badge.tone}`}><Icon name={task.status === "Done" ? "check" : "clock"} size={14}/>{badge.label}</span></div>
      <div className="dash-card-meta"><span><Icon name="book" size={15}/>{task.subject || "No subject"}</span><span><Icon name="calendar" size={15}/>{dateLabel(task.dueDate)}</span></div>
      <div className="dash-card-actions" onClick={(event) => event.stopPropagation()}><select aria-label={`Move ${task.title}`} value={status} disabled={savingTaskId === task.id} onChange={(event) => updateStatus(task, event.target.value)}><option value={status}>{status}</option>{moveOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>{status !== "Done" && <button className="mark-done" disabled={savingTaskId === task.id} onClick={() => updateStatus(task, "Done")}><Icon name="check" size={14}/>{savingTaskId === task.id ? "Saving…" : "Mark as Done"}</button>}{status === "Done" && <span className="saved-status"><Icon name="check" size={14}/>Done</span>}<button aria-label={`Edit ${task.title}`} onClick={() => openEdit(task)}><Icon name="edit" size={16}/></button><button className="dash-delete" aria-label={`Delete ${task.title}`} onClick={() => deleteTask(task)}><Icon name="trash" size={16}/></button></div>
    </article>;
  };

  const firstDay = new Date(Date.UTC(month.year, month.month, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(month.year, month.month + 1, 0)).getUTCDate();
  const monthTitle = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(month.year, month.month, 1)));
  const monthDays = Array.from({ length: firstDay + daysInMonth }, (_, index) => index < firstDay ? null : index - firstDay + 1);
  const shiftMonth = (delta) => setMonth((current) => { const next = new Date(Date.UTC(current.year, current.month + delta, 1)); return { year: next.getUTCFullYear(), month: next.getUTCMonth() }; });

  return <main className="dash-page" id="dashboard">
    <div className="dash-bg-orb orb-one"/><div className="dash-bg-orb orb-two"/><div className="dash-bg-orb orb-three"/><div className="dash-sparkles" aria-hidden="true">✦　　　　 ·　 ✧　　　　　　 ✦　　　 ·</div>
    <div className="dash-app">
      <header className="dash-header"><Brand/><div className="dash-nav-actions">
        <button className="archie-trigger" onClick={() => setChatOpen(!chatOpen)}><span>✦</span> AI Archie <Icon name="robot" size={19}/></button>
        <div className="dash-popover-wrap" id="notifications"><button className="dash-icon-button" aria-label="Notifications" onClick={() => { setNoticeOpen(!noticeOpen); setProfileOpen(false); }}><Icon name="bell" size={24}/>{unreadCount > 0 && <span className="dash-unread">{unreadCount > 9 ? "9+" : unreadCount}</span>}</button>
          {noticeOpen && <section className="dash-notice-pop"><div className="dash-pop-heading"><h2><Icon name="bell" size={17}/> Notifications</h2><button onClick={() => setNotifications((items) => items.map((item) => ({ ...item, read: true })))}>Mark all read</button></div>
            <div className="dash-notice-list">{notifications.length ? notifications.slice(0, 30).map((item) => <article className={`dash-notice ${item.read ? "read" : ""}`} key={item.id}><span className={`notice-symbol ${item.tone}`}><Icon name={item.tone === "urgent" ? "warning" : item.tone === "complete" ? "check" : "clock"} size={18}/></span><button className="notice-copy" onClick={() => { const task = tasks.find((entry) => entry.id === item.taskId); if (task) setModal({ type: "details", taskId: task.id }); setNotifications((items) => items.map((entry) => entry.id === item.id ? { ...entry, read: true } : entry)); }}><strong>{item.title}</strong><span>{item.detail}</span><small>{new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(item.createdAt)}</small></button><button className="notice-dismiss" aria-label="Delete notification" onClick={() => setNotifications((items) => items.filter((entry) => entry.id !== item.id))}><Icon name="close" size={14}/></button></article>) : <p className="dash-no-notices">No notifications yet. Deadline alerts are checked while your dashboard is open.</p>}</div>
            <div className="dash-notice-footer"><button onClick={() => setNotifications([])}><Icon name="trash" size={15}/> Clear All</button></div></section>}
        </div>
        <div className="dash-popover-wrap"><button className="dash-avatar" aria-label="Profile menu" onClick={() => { setProfileOpen(!profileOpen); setNoticeOpen(false); }}><Icon name="user" size={23}/></button>
          {profileOpen && <div className="dash-profile-menu"><strong>{user.displayName || "Student"}</strong><span>{user.email}</span><button onClick={() => { setModal({ type: "profile" }); setProfileOpen(false); }}>Profile & settings</button><button onClick={() => signOut(auth).then(() => router.replace("/"))}>Log out</button></div>}
        </div>
      </div></header>

      <div className="dash-greeting"><h1>{greeting} <span>👋</span></h1><p><Icon name="calendar" size={17}/>{dateLong}<i/> {clockTime} <small>({timeZone})</small></p></div>
      <div className="dash-layout">
        <section className="dash-main-column">
          <div className="dash-stats">
            <div className="stat-card stat-total"><span className="stat-icon"><Icon name="check" size={22}/></span><div><strong>{stats.total}</strong><span>Total Tasks</span></div></div>
            <div className="stat-card stat-pending"><span className="stat-icon"><Icon name="clock" size={22}/></span><div><strong>{stats.pending}</strong><span>Pending Tasks</span></div></div>
            <div className="stat-card stat-progress"><span className="stat-icon"><span>▶</span></span><div><strong>{stats.progress}</strong><span>In Progress</span></div></div>
            <div className="stat-card stat-complete"><span className="stat-icon"><Icon name="check" size={24}/></span><div><strong>{stats.done}</strong><span>Completed</span></div></div>
            <div className="stat-card stat-overdue"><span className="stat-icon"><Icon name="warning" size={23}/></span><div><strong>{stats.overdue}</strong><span>Overdue</span></div></div>
          </div>
          {nearestTask && <button className={`dash-deadline-banner ${countdown(nearestTask, today).tone}`} onClick={() => setModal({ type: "details", taskId: nearestTask.id })}><span className="deadline-flame"><Icon name="flame" size={26}/></span><span className="deadline-name"><b>Upcoming Deadline</b><strong>{nearestTask.title}</strong></span><span className="deadline-divider"/><span className="deadline-info"><span><Icon name="clock" size={23}/><b>{countdown(nearestTask, today).label}</b></span><small>Deadline: {dateLabel(nearestTask.dueDate)}</small></span><span className="urgent-pill"><Icon name="warning" size={16}/>{countdown(nearestTask, today).tone === "overdue" ? "OVERDUE" : remainingDays(nearestTask.dueDate, today) <= 3 ? "URGENT" : "UP NEXT"}</span></button>}

          <section className="dash-board-panel" id="tasks"><div className="dash-board-toolbar"><h2><span><Icon name="check" size={19}/></span>My Tasks</h2><div className="board-controls"><label className="dash-search"><Icon name="search" size={17}/><input placeholder="Search Tasks..." value={search} onChange={(event) => setSearch(event.target.value)}/></label><select className="subject-filter" value={subjectFilter} onChange={(event) => setSubjectFilter(event.target.value)}><option>All Subjects</option>{subjects.map((subject) => <option key={subject}>{subject}</option>)}</select><button className={`sort-deadline ${sortByDeadline ? "active" : ""}`} aria-pressed={sortByDeadline} onClick={() => setSortByDeadline((value) => !value)}><Icon name="clock" size={15}/>{sortByDeadline ? "Due date ↑" : "Sort by date"}</button><button className="board-add" onClick={() => openCreate()}><Icon name="plus" size={18}/> Add Task</button></div></div>
          <div className="dash-columns">{STATUSES.map((status) => { const list = visibleTasks.filter((task) => (task.status || "To Do") === status); const emptyCopy = status === "To Do" ? ["🎉 No more tasks here!", "You’ve cleared your pending assignments. Great job!"] : status === "In Progress" ? ["✨ Nothing in progress yet.", "Choose a task from To Do and start working on it!"] : ["🏆 No completed tasks yet.", "Your achievements will appear here once you finish a task!"]; return <section className={`dash-column ${status === "To Do" ? "col-todo" : status === "In Progress" ? "col-progress" : "col-done"}`} key={status}><div className="dash-column-heading"><span className="column-marker"/><h3>{status}</h3><span className="column-count">{list.length}</span><button aria-label={`Add task to ${status}`} onClick={() => openCreate(status)}><Icon name="plus" size={15}/></button></div><div className="dash-column-list">{list.length ? list.map(renderTaskCard) : <div className="dash-empty"><span>{search || subjectFilter !== "All Subjects" ? "⌕" : emptyCopy[0].split(" ")[0]}</span><strong>{search || subjectFilter !== "All Subjects" ? "No matching tasks" : emptyCopy[0]}</strong>{!search && subjectFilter === "All Subjects" && <p>{emptyCopy[1]}</p>}{status === "To Do" && !search && subjectFilter === "All Subjects" && <button onClick={() => openCreate("To Do")}>+ Add New Task</button>}</div>}</div></section>; })}</div>
          </section>
        </section>

        <aside className="dash-side-column">
          <section className="dash-calendar-panel" id="calendar"><div className="side-panel-heading"><h2><Icon name="calendar" size={20}/> Calendar</h2><div><button aria-label="Previous month" onClick={() => shiftMonth(-1)}><Icon name="left" size={18}/></button><strong>{monthTitle}</strong><button aria-label="Next month" onClick={() => shiftMonth(1)}><Icon name="right" size={18}/></button></div></div>
          <div className="calendar-grid"><div className="calendar-week">{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => <span key={day}>{day}</span>)}</div><div className="calendar-days">{monthDays.map((day, index) => { if (!day) return <span className="calendar-blank" key={`blank-${index}`}/>; const key = `${month.year}-${String(month.month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`; const dateTasks = tasks.filter((task) => task.dueDate === key); return <button key={key} aria-label={`${day}, ${dateTasks.length} task${dateTasks.length === 1 ? "" : "s"}`} title={dateTasks.length ? `${dateTasks.length} task${dateTasks.length === 1 ? "" : "s"}` : undefined} className={`${key === today ? "is-today" : ""} ${selectedDate === key ? "is-selected" : ""}`} onClick={() => setSelectedDate(selectedDate === key ? null : key)}>{day}{dateTasks.length > 0 && <span className="calendar-dots">{dateTasks.slice(0, 3).map((task) => <i key={task.id} className={task.status === "Done" ? "green" : task.status === "In Progress" ? "yellow" : "purple"}/>)}</span>}{dateTasks.length > 0 && <span className="calendar-count">{dateTasks.length}</span>}</button>; })}</div></div>
            {selectedDate && <div className="calendar-selected"><strong>{dateLabel(selectedDate, { month: "long", day: "numeric" })}</strong>{dueOnSelected.length ? dueOnSelected.map((task) => <button key={task.id} onClick={() => setModal({ type: "details", taskId: task.id })}><span className={`mini-dot ${task.status === "Done" ? "green" : task.status === "In Progress" ? "yellow" : "purple"}`}/>{task.title}<small>{task.status} · {countdown(task, today).label}</small></button>) : <p>No deadlines on this date.</p>}</div>}
            <button className="calendar-view-all" onClick={() => { setSelectedDate(null); document.querySelector(".dash-board-panel")?.scrollIntoView({ behavior: "smooth" }); }}>View All Tasks <span>→</span></button>
          </section>
          <section className="dash-archie-panel" id="archie"><div className="archie-heading"><span className="archie-bot"><Icon name="robot" size={23}/></span><strong>AI Archie</strong><i className={archieTestState.online ? "connected" : "local"}/> <span>{archieTestState.online ? "Online" : "Offline"}</span><button aria-label="Open Archie chat" onClick={() => setChatOpen(!chatOpen)}>{chatOpen ? "−" : "+"}</button></div><div className="archie-preview"><span className="archie-mini-bot">🤖</span><p>Hi! I&apos;m Archie 👋<br/>How can I help you today?</p></div><div className="archie-quick"><button onClick={() => { setChatOpen(true); sendToArchie("Summarize my tasks"); }}>Summarize my tasks</button><button onClick={() => { setChatOpen(true); sendToArchie("Show urgent tasks"); }}>Show urgent tasks</button><button onClick={() => { setChatOpen(true); sendToArchie("Create a study plan for today"); }}>Create a study plan</button></div><form className="archie-input" onSubmit={(event) => { event.preventDefault(); setChatOpen(true); sendToArchie(); }}><input placeholder="Ask me anything..." value={chatInput} onChange={(event) => setChatInput(event.target.value)}/><button aria-label="Send to Archie"><Icon name="send" size={17}/></button></form>{!archieTestState.online && <p className="archie-local-note">Open Settings to configure and test Gemini access</p>}</section>
        </aside>
      </div>

      {chatOpen && <section className="archie-chat"><div className="archie-chat-head"><div><Icon name="robot" size={20}/><strong>AI Archie</strong><small>{archieTestState.online ? "Gemini connection verified" : "Not connected to Gemini"}</small></div><button aria-label="Close Archie" onClick={() => setChatOpen(false)}><Icon name="close" size={18}/></button></div><div className="archie-chat-messages" aria-live="polite">{chatMessages.map((message, index) => <p key={index} className={`chat-message ${message.role}`}>{message.text}</p>)}{archieSending && <p className="chat-message assistant">Archie is thinking...</p>}</div><form className="archie-input" onSubmit={(event) => { event.preventDefault(); sendToArchie(); }}><input placeholder="Ask about your tasks..." value={chatInput} onChange={(event) => setChatInput(event.target.value)}/><button aria-label="Send message" disabled={archieSending || !chatInput.trim()}><Icon name="send" size={17}/></button></form></section>}

      {modal?.type === "answer" && (() => { const task = tasks.find((item) => item.id === modal.taskId); return task ? <div className="dash-modal-backdrop answer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeAnswer(); }}><section className="dash-modal text-answer-modal"><button type="button" className="modal-close" onClick={closeAnswer} aria-label="Close answer"><Icon name="close"/></button><span className="detail-subject">{task.subject}</span><h2>{task.title}</h2><div className="answer-task-summary"><span><Icon name="calendar" size={15}/>{dateLabel(task.dueDate)}</span><span className={`dash-countdown ${countdown(task, today).tone}`}>{countdown(task, today).label}</span><span>{task.status}</span></div><section className="answer-instructions"><h3>Teacher&apos;s Instructions</h3><p>{task.description || "No instructions were added for this task."}</p></section><section className="my-answer"><div className="answer-heading"><h3>MY ANSWER</h3><span>{answerSaving ? "Saving…" : answerLastSaved ? `Saved ${new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(new Date(answerLastSaved))}` : "Autosaves while you type"}</span></div><div className="answer-format-toolbar"><button type="button" onClick={() => insertAnswerFormat("**", "**")} aria-label="Bold">B</button><button type="button" onClick={() => insertAnswerFormat("*", "*")} aria-label="Italic"><i>I</i></button><button type="button" onClick={() => insertAnswerFormat("\n• ")} aria-label="Add bullet list">• List</button><button type="button" onClick={() => insertAnswerFormat("\n1. ")} aria-label="Add numbered list">1. List</button><button type="button" onClick={() => { navigator.clipboard?.writeText(answerDraft).then(() => announce("Answer copied")); }} aria-label="Copy answer">Copy</button></div><textarea ref={answerEditorRef} className="answer-editor" value={answerDraft} onChange={(event) => setAnswerDraft(event.target.value)} placeholder="Write your answer here…"/><div className="answer-footer"><span>{task.answer?.status === "submitted" ? `Last submitted ${task.answer.submittedAt ? new Date(task.answer.submittedAt).toLocaleString() : ""}` : "Your draft is saved to this task in this browser."}</span><div>{task.status === "To Do" && <button className="modal-cancel" onClick={() => updateStatus(task, "In Progress")}>Start Working</button>}<button className="modal-cancel" onClick={() => { saveAnswerContent(task.id, answerDraft); announce("Answer saved"); }}>Save Draft</button><button className="modal-save" onClick={submitTextAnswer}>{task.answer?.status === "submitted" ? "Submit Again" : "Submit Answer"}</button></div></div></section></section></div> : null; })()}

      {modal?.type === "task" && <div className="dash-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}><form className="dash-modal task-modal" onSubmit={saveTask}><button type="button" className="modal-close" onClick={() => setModal(null)} aria-label="Close"><Icon name="close"/></button><h2>{modal.taskId ? "Edit Task" : "Add New Task"}</h2><p>Keep your assignment details and deadline in one place.</p><div className="task-form-grid"><label>Task Title<input autoFocus value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Enter task title" required/></label><label>Subject<select value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} required><option value="">Choose a subject</option>{SUBJECTS.map((subject) => <option key={subject}>{subject}</option>)}</select></label><label>Description<textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Write the teacher’s instructions here..."/></label><section className="answer-type-picker"><h3>Choose Answer Type</h3><div><button type="button" className={form.answerType === "text" ? "selected" : ""} onClick={() => setForm({ ...form, answerType: "text" })}><span>▤</span><strong>Text Answer</strong><small>Write your answer directly in the task.</small></button><button type="button" className={form.answerType === "coding" ? "selected" : ""} onClick={() => setForm({ ...form, answerType: "coding" })}><span>&lt;/&gt;</span><strong>Coding Answer</strong><small>Write and run code in the workspace.</small></button></div></section><div className="task-form-stack"><label>Start date <small>(optional)</small><input type="date" value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })}/></label><label>Deadline<input type="date" value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} required/></label><label>Deadline time <small>(optional)</small><input type="time" value={form.dueTime} onChange={(event) => setForm({ ...form, dueTime: event.target.value })}/></label><label>Priority<select value={form.priority || "Medium"} onChange={(event) => setForm({ ...form, priority: event.target.value })}><option>Low</option><option>Medium</option><option>High</option></select></label><label>Status<select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>{STATUSES.map((status) => <option key={status}>{status}</option>)}</select></label></div></div>{formError && <p className="dash-form-error">{formError}</p>}<div className="modal-actions"><button type="button" className="modal-cancel" onClick={() => setModal(null)}>Cancel</button><button className="modal-save">{modal.taskId ? "Save Changes" : "Save Task"}</button></div></form></div>}
      {modal?.type === "completion" && <div className="dash-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}><section className="dash-modal completion-modal"><div className="success-confetti" aria-hidden="true">{Array.from({ length: 18 }, (_, index) => <i key={index}/>)}</div><span className="completion-check"><Icon name="check" size={35}/></span><h2>🎉 Congratulations!</h2><strong className="completed-task-line">Your task &apos;{modal.taskTitle}&apos; is done!</strong><p>Great job! You&apos;ve successfully completed another task.</p>{modal.pendingCount > 0 ? <div className="next-recommendation"><b>Proceed to your next task!</b><p>You still have {modal.pendingCount} {modal.pendingCount === 1 ? "task" : "tasks"} waiting for you. Keep up the great work!</p>{modal.nextTaskId && (() => { const next = tasks.find((task) => task.id === modal.nextTaskId); return next && <div className="recommended-task"><strong>Your next priority is {next.title}.</strong><span>{next.subject} · Deadline: {dateLabel(next.dueDate)} · {countdown(next, today).label}</span></div>; })()}<button className="modal-save" disabled={!modal.nextTaskId} onClick={() => setModal(modal.nextTaskId ? { type: "details", taskId: modal.nextTaskId } : null)}>View Next Task</button></div> : <div className="next-recommendation"><b>🏆 Amazing Work!</b><p>You have no pending tasks in your To Do list!</p><p>You are making great progress. Take a short break or check your In Progress tasks.</p><div className="completion-actions"><button className="modal-cancel" onClick={() => { setModal(null); window.setTimeout(() => document.querySelector(".col-progress")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50); }}>View In Progress ({modal.inProgressCount})</button><button className="modal-save" onClick={() => openCreate()}>Add New Task</button></div></div>}</section></div>}
      {modal?.type === "details" && (() => { const task = tasks.find((item) => item.id === modal.taskId); return task ? <div className="dash-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}><section className="dash-modal detail-modal"><button type="button" className="modal-close" onClick={() => setModal(null)} aria-label="Close"><Icon name="close"/></button><span className="detail-subject">{task.subject}</span><h2>{task.title}</h2><div className="detail-badges"><span className={`dash-countdown ${countdown(task, today).tone}`}>{countdown(task, today).label}</span><span className="detail-status">{task.status}</span><span className={`priority-${(task.priority || "Medium").toLowerCase()}`}>{task.priority || "Medium"} priority</span></div><dl><div><dt>Deadline</dt><dd>{dateLabel(task.dueDate)} {task.dueTime && `at ${task.dueTime}`}</dd></div>{task.startDate && <div><dt>Start date</dt><dd>{dateLabel(task.startDate)}</dd></div>}<div><dt>Description</dt><dd>{task.description || "No description added."}</dd></div></dl><label className="detail-move">Task status<select value={task.status || "To Do"} onChange={(event) => updateStatus(task, event.target.value)}>{STATUSES.map((status) => <option key={status}>{status}</option>)}</select></label><div className="modal-actions"><button className="modal-save" onClick={() => openTask(task)}>{isCodingTask(task) ? "Open Coding Workspace" : "Open Answer"}</button>{task.status !== "Done" && <button className="modal-cancel" onClick={() => updateStatus(task, "Done")}>Mark as Done</button>}<button className="modal-cancel" onClick={() => openEdit(task)}>Edit task</button><button className="modal-danger" onClick={() => deleteTask(task)}>Delete task</button></div></section></div> : null; })()}
      {modal?.type === "profile" && <div className="dash-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}><form className="dash-modal settings-modal" onSubmit={saveProfile}><button type="button" className="modal-close" onClick={() => setModal(null)} aria-label="Close"><Icon name="close"/></button><h2>Profile & Settings</h2><p>Manage your name and reminder preferences.</p><label className="settings-field">Display name<input value={profileName} onChange={(event) => setProfileName(event.target.value)} placeholder="Your name"/></label><label className="settings-field">Preferred timezone<select value={settings.timezone} onChange={(event) => setSettings({ ...settings, timezone: event.target.value })}><option value="Asia/Manila">Asia/Manila</option><option value="Asia/Singapore">Asia/Singapore</option><option value="UTC">UTC</option><option value="America/Los_Angeles">America/Los Angeles</option></select></label><label className="setting-toggle"><span><strong>Desktop deadline notifications</strong><small>{settings.desktop ? "Enabled for this browser" : "Only while this dashboard is open"}</small></span><button type="button" onClick={requestDesktop}>{settings.desktop ? "Enabled" : "Enable"}</button></label><label className="setting-toggle"><span><strong>Notification sound</strong><small>Play a short tone for new deadline alerts</small></span><input type="checkbox" checked={settings.sound} onChange={(event) => setSettings({ ...settings, sound: event.target.checked })}/></label><section className="gemini-connection-setting"><strong>AI Archie Gemini API</strong><p>{archieTestState.message}</p><small>Set GEMINI_API_KEY in the project .env.local file, then restart the development server.</small><button type="button" onClick={testArchieConnection} disabled={archieTestState.checking}>{archieTestState.checking ? "Testing..." : "Test Gemini connection"}</button></section>{formError && <p className="dash-form-error">{formError}</p>}<div className="modal-actions"><button type="button" className="modal-cancel" onClick={() => setModal(null)}>Close</button><button className="modal-save">Save profile</button></div></form></div>}
      {toast && <div className="dash-toast" role="status">{toast}</div>}
      <footer className="dash-footer">Your tasks and notification history are saved in this browser for this account. Deadline alerts are checked while the dashboard is open.</footer>
    </div>
  </main>;
}
