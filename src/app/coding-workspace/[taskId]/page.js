"use client";

import CodeMirror from "@uiw/react-codemirror";
import { css as cssLang } from "@codemirror/lang-css";
import { html as htmlLang } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { python } from "@codemirror/lang-python";
import { java } from "@codemirror/lang-java";
import { cpp } from "@codemirror/lang-cpp";
import { php } from "@codemirror/lang-php";
import { sql } from "@codemirror/lang-sql";
import { csharp } from "@replit/codemirror-lang-csharp";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { repairStoredText } from "@/lib/textEncoding";
import { streamArchieResponse } from "@/lib/archieClient";

const LANGUAGES = ["HTML", "CSS", "JavaScript", "TypeScript", "Python", "Java", "C", "C++", "C#", "PHP", "SQL"];
const RUNNABLE = new Set(["HTML", "CSS", "JavaScript"]);
const formatDate = (key) => key ? new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${key}T00:00:00Z`)) : "No deadline";
const todayKey = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
function readTasks(uid) {
  try {
    const key = `tm_tasks_${uid}`;
    const value = localStorage.getItem(key);
    if (!value) return [];
    const parsed = JSON.parse(value);
    const repaired = repairStoredText(parsed);
    if (JSON.stringify(repaired) !== JSON.stringify(parsed)) localStorage.setItem(key, JSON.stringify(repaired));
    return repaired;
  } catch { return []; }
}
function stringValue(value) { if (typeof value === "string") return value; try { return JSON.stringify(value, null, 2); } catch { return String(value); } }
function sandboxDocument({ html = "", css = "", javascript: js = "" }) {
  const bridge = `
    const send=(type,value)=>parent.postMessage({channel:'task-coding-workspace',type,value},'*');
    const stringify=v=>{try{return typeof v==='string'?v:JSON.stringify(v)}catch{return String(v)}};
    for(const level of ['log','info','warn','error']){const original=console[level].bind(console);console[level]=(...args)=>{send('output',{level,text:args.map(stringify).join(' ')});original(...args)}}
    window.onerror=(message,source,line,column,error)=>{send('error',String(message)+(line?(' (line '+line+')'):''));return true};
    window.onunhandledrejection=event=>send('error',String(event.reason));
    window.alert=message=>send('output',{level:'log',text:'Alert: '+message});
    send('started',null);
  `;
  const safeBridge = bridge.replace(/<\/script/gi, "<\\/script");
  const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none';">`;
  const safeCss = css.replace(/<\/style/gi, "<\\/style");
  const safeJs = js.replace(/<\/script/gi, "<\\/script");
  const injectedHead = `${csp}<script>${safeBridge}</script>${safeCss ? `<style>${safeCss}</style>` : ""}`;
  let document = /<html[\s>]/i.test(html) ? html : `<!doctype html><html><head></head><body>${html || "<main class='sample-preview'><h1>Web preview</h1><p>HTML, CSS, and JavaScript preview together here.</p></main>"}</body></html>`;
  if (/<head[\s>]/i.test(document)) document = document.replace(/<head([^>]*)>/i, `<head$1>${injectedHead}`);
  else document = document.replace(/<html([^>]*)>/i, `<html$1><head>${injectedHead}</head>`);
  const execution = safeJs
    ? `<script>try{(async()=>{${safeJs}\n})().then(()=>parent.postMessage({channel:'task-coding-workspace',type:'finished'},'*')).catch(error=>parent.postMessage({channel:'task-coding-workspace',type:'error',value:error?.stack||String(error)},'*'))}catch(error){parent.postMessage({channel:'task-coding-workspace',type:'error',value:error?.stack||String(error)},'*')}</script>`
    : `<script>parent.postMessage({channel:'task-coding-workspace',type:'finished'},'*')</script>`;
  if (/<\/body>/i.test(document)) return document.replace(/<\/body>/i, `${execution}</body>`);
  return `${document}${execution}`;
}
function sandboxTestsDocument(source, testCases) {
  const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none';">`;
  const safeSource = source.replace(/<\/script/gi, "<\\/script");
  const blocks = testCases.map((test, index) => {
    const expected = JSON.stringify(test.expectedOutput ?? test.expected).replace(/<\/script/gi, "<\\/script");
    const args = JSON.stringify(test.args).replace(/<\/script/gi, "<\\/script");
    return `try { const fn=(function(){${safeSource}\n;return ${test.functionName};})(); const actual=await fn(...${args}); const expected=${expected}; send('test-result',{index:${index},actual:show(actual),expected:show(expected),passed:JSON.stringify(actual)===JSON.stringify(expected)}); } catch(error) { send('test-result',{index:${index},actual:error?.message||String(error),expected:${expected},passed:false}); }`;
  }).join("\n");
  const runner = `
    const send=(type,value)=>parent.postMessage({channel:'task-coding-workspace',type,value},'*');
    const show=v=>{try{return typeof v==='string'?v:JSON.stringify(v)}catch{return String(v)}};
    (async()=>{
      ${blocks}
      send('finished',null);
    })().catch(error=>send('error',error?.stack||String(error)));
  `.replace(/<\/script/gi, "<\\/script");
  return `<!doctype html><html><head>${csp}<script>${runner}</script></head><body></body></html>`;
}

const starter = (language) => language === "HTML" ? "<!doctype html>\n<html>\n  <head>\n    <title>My assignment</title>\n  </head>\n  <body>\n    <h1>Hello, world!</h1>\n  </body>\n</html>" : language === "CSS" ? "body {\n  font-family: sans-serif;\n  background: #f2eaff;\n}\n" : "// Write your solution here\n\nconsole.log('Ready to code!');";

const WORKSPACE_ICONS = {
  home: <><path d="m3 10 9-7 9 7"/><path d="M5 9v12h14V9M9 21v-7h6v7"/></>,
  challenges: <><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 13h8M8 17h5"/></>,
  submissions: <><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v6h5M10 14h6M10 17h6"/></>,
  robot: <><rect x="4" y="7" width="16" height="13" rx="4"/><path d="M12 3v4M8 12h.01M16 12h.01M9 16h6"/></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>,
  settings: <><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.3 1-1.4 2.4-1.6-.6a8 8 0 0 1-1.5.9l-.3 1.7h-2.8l-.3-1.7a8 8 0 0 1-1.5-.9l-1.6.6-1.4-2.4 1.3-1a8 8 0 0 1 0-1.8l-1.3-1 1.4-2.4 1.6.6a8 8 0 0 1 1.5-.9l.3-1.7h2.8l.3 1.7a8 8 0 0 1 1.5.9l1.6-.6 1.4 2.4-1.3 1a8 8 0 0 1 0 1.8Z"/></>,
  user: <><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></>,
  maximize: <><path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M3 16v3a2 2 0 0 0 2 2h3"/></>,
  restore: <><path d="M8 3v5H3M16 3v5h5M3 16h5v5M21 16h-5v5"/></>,
};
function WorkspaceIcon({ name, size = 18 }) { return <svg className="cw-nav-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{WORKSPACE_ICONS[name]}</svg>; }

export default function CodingWorkspacePage() {
  const { taskId } = useParams();
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [task, setTask] = useState(null);
  const taskRef = useRef(null);
  const [language, setLanguage] = useState("JavaScript");
  const [source, setSource] = useState("");
  const [savedAt, setSavedAt] = useState(null);
  const [activeTab, setActiveTab] = useState("instructions");
  const [runKey, setRunKey] = useState(0);
  const [previewDoc, setPreviewDoc] = useState("");
  const [output, setOutput] = useState([]);
  const [testResults, setTestResults] = useState([]);
  const [runState, setRunState] = useState("idle");
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [completionPrompt, setCompletionPrompt] = useState(false);
  const [previewMaximized, setPreviewMaximized] = useState(false);
  const [editorFullscreen, setEditorFullscreen] = useState(false);
  const [archieOpen, setArchieOpen] = useState(false);
  const [archieConfigured, setArchieConfigured] = useState(false);
  const [archieConnectionMessage, setArchieConnectionMessage] = useState("");
  const [archieMessages, setArchieMessages] = useState([]);
  const [archieInput, setArchieInput] = useState("");
  const [archieSending, setArchieSending] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [submissionsOpen, setSubmissionsOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const editorPaneRef = useRef(null);
  const profileMenuRef = useRef(null);
  const timeoutRef = useRef(null);
  const iframeRef = useRef(null);
  const outputRef = useRef([]);
  const submitLock = useRef(false);

  useEffect(() => onAuthStateChanged(auth, (current) => {
    if (!current) { router.replace("/"); return; }
    setUser(current);
    const found = readTasks(current.uid).find((item) => item.id === decodeURIComponent(String(taskId)));
    if (!found || (found.answerType !== "coding" && found.answerType !== "code")) { router.replace("/dashboard"); return; }
    const selectedLanguage = found.answer?.type === "code" ? found.answer.language : found.programmingLanguage || "JavaScript";
    const hasCodeAnswer = found.answer?.type === "code";
    const code = hasCodeAnswer ? found.answer.sources?.[selectedLanguage] ?? found.answer.sourceCode ?? starter(selectedLanguage) : starter(selectedLanguage);
    setTask(found); taskRef.current = found; setLanguage(selectedLanguage); setSource(code); setSavedAt(found.answer?.updatedAt || null);
    try { setNotifications(repairStoredText(JSON.parse(localStorage.getItem(`tm_notifications_${current.uid}`) || "[]"))); } catch { setNotifications([]); }
  }), [router, taskId]);

  useEffect(() => { fetch("/api/archie").then((response) => response.json()).then((data) => { setArchieConfigured(Boolean(data.online)); setArchieConnectionMessage(data.error || ""); }).catch(() => { setArchieConfigured(false); setArchieConnectionMessage("Could not check the Gemini connection."); }); }, []);
  useEffect(() => {
    const onFullscreenChange = () => setEditorFullscreen(document.fullscreenElement === editorPaneRef.current);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  const persistCode = useCallback((nextSource = source, nextLanguage = language, submissionStatus = "draft", extra = {}) => {
    if (!user || !taskRef.current) return false;
    try {
      const tasks = readTasks(user.uid);
      const current = tasks.find((item) => item.id === taskRef.current.id);
      if (!current) return false;
      const now = new Date().toISOString();
      const old = current.answer?.type === "code" ? current.answer : {};
      const sources = { ...(old.sources || {}), [nextLanguage]: nextSource };
      const changed = (old.sources?.[nextLanguage] ?? (old.language === nextLanguage ? old.sourceCode : undefined)) !== nextSource || old.language !== nextLanguage;
      const answer = {
        ...old, type: "code", taskId: current.id, sourceCode: nextSource, sources, language: nextLanguage,
        createdAt: old.createdAt || now, updatedAt: now, ...extra,
        status: submissionStatus === "submitted" ? "submitted" : changed ? "draft" : old.status || "draft",
        ...(submissionStatus === "submitted" ? { submittedAt: now } : changed ? { submittedAt: null } : {}),
      };
      const updated = { ...current, programmingLanguage: nextLanguage, answer };
      const nextTasks = tasks.map((item) => item.id === updated.id ? updated : item);
      localStorage.setItem(`tm_tasks_${user.uid}`, JSON.stringify(nextTasks));
      taskRef.current = updated; setTask(updated); setSavedAt(now);
      return true;
    } catch (error) { console.error("Could not save coding draft", error); setNotice("Could not save your code draft. Copy it before leaving."); return false; }
  }, [language, source, user]);

  useEffect(() => {
    const savedSource = task?.answer?.sources?.[language] ?? (task?.answer?.language === language ? task.answer.sourceCode : "");
    if (!task || !user || source === savedSource) return;
    const timer = window.setTimeout(() => persistCode(source, language), 700);
    return () => window.clearTimeout(timer);
  }, [language, persistCode, source, task, user]);
  useEffect(() => {
    const savedSource = task?.answer?.sources?.[language] ?? (task?.answer?.language === language ? task.answer.sourceCode : "");
    if (!task || source === savedSource) return;
    const preventLoss = (event) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", preventLoss);
    return () => window.removeEventListener("beforeunload", preventLoss);
  }, [language, source, task]);

  useEffect(() => {
    const onMessage = (event) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow || event.data?.channel !== "task-coding-workspace") return;
      const data = event.data;
      if (data.type === "started") { setRunState("running"); return; }
      if (data.type === "output") { outputRef.current = [...outputRef.current, data.value]; setOutput(outputRef.current); return; }
      if (data.type === "test-result") { setTestResults((items) => [...items, data.value]); return; }
      if (data.type === "error") { clearTimeout(timeoutRef.current); setRunState("error"); outputRef.current = [...outputRef.current, { level: "error", text: stringValue(data.value) }]; setOutput(outputRef.current); return; }
      if (data.type === "finished") { clearTimeout(timeoutRef.current); setRunState("finished"); }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => () => clearTimeout(timeoutRef.current), []);
  const extensions = useMemo(() => {
    if (language === "HTML") return [htmlLang()];
    if (language === "CSS") return [cssLang()];
    if (language === "JavaScript") return [javascript()];
    if (language === "TypeScript") return [javascript({ typescript: true })];
    if (language === "Python") return [python()];
    if (language === "Java") return [java()];
    if (language === "C" || language === "C++") return [cpp()];
    if (language === "C#") return [csharp()];
    if (language === "PHP") return [php()];
    if (language === "SQL") return [sql()];
    return [];
  }, [language]);
  const canRun = RUNNABLE.has(language);
  const runCode = () => {
    if (!canRun) return;
    clearTimeout(timeoutRef.current); outputRef.current = []; setOutput([]); setRunState("running");
    const sources = { ...(taskRef.current?.answer?.sources || {}), [language]: source };
    setPreviewDoc(sandboxDocument({ html: sources.HTML || "", css: sources.CSS || "", javascript: sources.JavaScript || "" })); setRunKey((value) => value + 1);
    timeoutRef.current = window.setTimeout(() => {
      setRunState((current) => {
        if (current !== "running") return current;
        setOutput((items) => [...items, { level: "error", text: "Execution timed out after 3 seconds. The preview was stopped." }]);
        setPreviewDoc(""); setRunKey((value) => value + 1); return "timeout";
      });
    }, 3000);
  };
  const testCases = Array.isArray(task?.testCases) ? task.testCases : [];
  const canRunTeacherTests = language === "JavaScript" && testCases.length > 0 && testCases.every((test) => typeof test.functionName === "string" && /^[A-Za-z_$][\w$]*$/.test(test.functionName) && Array.isArray(test.args) && ("expectedOutput" in test || "expected" in test));
  const runTeacherTests = () => {
    if (!canRunTeacherTests) return;
    clearTimeout(timeoutRef.current); outputRef.current = []; setOutput([]); setTestResults([]); setRunState("running");
    setPreviewDoc(sandboxTestsDocument(source, testCases)); setRunKey((value) => value + 1);
    timeoutRef.current = window.setTimeout(() => {
      setRunState((current) => {
        if (current !== "running") return current;
        setOutput((items) => [...items, { level: "error", text: "Tests timed out after 3 seconds. The sandbox was stopped." }]);
        setPreviewDoc(""); setRunKey((value) => value + 1); return "timeout";
      });
    }, 3000);
  };

  const startWorking = () => {
    const current = taskRef.current;
    if (!current || current.status === "In Progress") return;
    const tasks = readTasks(user.uid);
    const now = new Date().toISOString();
    const updated = { ...current, status: "In Progress", updatedAt: now };
    localStorage.setItem(`tm_tasks_${user.uid}`, JSON.stringify(tasks.map((item) => item.id === updated.id ? updated : item)));
    taskRef.current = updated; setTask(updated);
    const notificationsKey = `tm_notifications_${user.uid}`;
    try {
      const notifications = JSON.parse(localStorage.getItem(notificationsKey) || "[]");
      const key = `status:${updated.id}:In Progress:${todayKey()}`;
      if (!notifications.some((item) => item.key === key)) localStorage.setItem(notificationsKey, JSON.stringify([{ id: crypto.randomUUID(), key, taskId: updated.id, title: "Task Started!", detail: `You are now working on ${updated.title}. Keep going!`, createdAt: Date.now(), read: false, tone: "soon" }, ...notifications]));
    } catch { /* Task status is still saved even if notice storage is unavailable. */ }
    setNotice("Task moved to In Progress");
  };

  const submitAnswer = () => {
    if (submitLock.current) return;
    if (!source.trim()) { setNotice("Add your code before submitting."); return; }
    if (task.answer?.status === "submitted" && !window.confirm("Submit this code again? This will replace your latest submission.")) return;
    submitLock.current = true;
    setSubmitting(true);
    const ok = persistCode(source, language, "submitted", { testResults: testResults.length ? testResults : task.answer?.testResults || [] });
    setSubmitting(false); submitLock.current = false;
    if (!ok) return;
    setNotice("🎉 Your coding answer has been submitted successfully!");
    if (task.status !== "Done") setCompletionPrompt(true);
  };
  const answerMarkDone = () => {
    const current = taskRef.current;
    if (!current || current.status === "Done") { setCompletionPrompt(false); return; }
    const tasks = readTasks(user.uid);
    const updated = { ...current, status: "Done", updatedAt: new Date().toISOString() };
    localStorage.setItem(`tm_tasks_${user.uid}`, JSON.stringify(tasks.map((item) => item.id === updated.id ? updated : item)));
    taskRef.current = updated; setTask(updated); setCompletionPrompt(false); setNotice("Task marked Done");
    try {
      const notificationsKey = `tm_notifications_${user.uid}`;
      const notifications = JSON.parse(localStorage.getItem(notificationsKey) || "[]");
      const key = `status:${updated.id}:Done:${todayKey()}`;
      if (!notifications.some((item) => item.key === key)) localStorage.setItem(notificationsKey, JSON.stringify([{ id: crypto.randomUUID(), key, taskId: updated.id, title: "Task Completed!", detail: `${updated.title} has been marked as done. Congratulations!`, createdAt: Date.now(), read: false, tone: "complete" }, ...notifications]));
    } catch { /* The task update is the primary operation. */ }
  };
  const goBack = () => { persistCode(source, language); router.push("/dashboard"); };
  const copyCode = async () => { try { await navigator.clipboard.writeText(source); setNotice("Code copied"); } catch { setNotice("Clipboard access is unavailable in this browser."); } };
  const changeLanguage = (nextLanguage) => {
    if (!taskRef.current || !LANGUAGES.includes(nextLanguage)) return;
    persistCode(source, language);
    const updated = taskRef.current;
    const nextSource = updated.answer?.sources?.[nextLanguage] ?? (updated.answer?.language === nextLanguage ? updated.answer.sourceCode : starter(nextLanguage));
    setLanguage(nextLanguage);
    setSource(nextSource);
  };
  const clearOutput = () => { clearTimeout(timeoutRef.current); outputRef.current = []; setOutput([]); setRunState("idle"); };
  const toggleEditorFullscreen = async () => {
    if (!editorPaneRef.current) return;
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await editorPaneRef.current.requestFullscreen(); }
    catch { setNotice("Fullscreen mode is unavailable in this browser."); }
  };
  const sendToArchie = async (event) => {
    event?.preventDefault();
    const message = typeof event === "string" ? event.trim() : archieInput.trim();
    if (!message || archieSending) return;
    const history = archieMessages.slice(-20).map((item) => ({ role: item.role, content: item.text }));
    setArchieMessages((items) => [...items, { role: "user", text: message }, { role: "assistant", text: "" }]);
    setArchieInput(""); setArchieSending(true);
    try {
      await streamArchieResponse({ message, history, task: { title: task.title, subject: task.subject, description: task.description }, code: source, language }, (token) => {
        setArchieMessages((items) => { const next = [...items]; const index = next.findLastIndex((item) => item.role === "assistant"); if (index >= 0) next[index] = { ...next[index], text: next[index].text + token }; return next; });
      });
      setArchieConfigured(true); setArchieConnectionMessage("Gemini connection verified");
    } catch (error) {
      setArchieMessages((items) => { const next = [...items]; const index = next.findLastIndex((item) => item.role === "assistant"); if (index >= 0 && !next[index].text) next[index] = { ...next[index], text: error.message || "AI Archie is unavailable. Check the server configuration and try again." }; return next; });
    } finally { setArchieSending(false); }
  };
  const runArchieAction = (action) => {
    const prompts = {
      "Fix My Code": `Review my ${language} code for bugs and suggest a corrected version. Do not replace my editor content.`,
      "Explain My Code": `Explain my ${language} code step by step in beginner-friendly terms.`,
      "Generate Code": `Help me write ${language} code for this assignment. Explain the solution and provide code I can copy.`,
      "Find Errors": `Find likely errors in my ${language} code and explain how to fix them.`,
      "Improve My Design": "Suggest accessible visual improvements to my HTML and CSS. Provide copyable changes.",
    };
    setArchieInput(prompts[action] || "Help me with my code.");
    return prompts[action] || "Help me with my code.";
  };
  const loadNotifications = () => {
    if (!user) return [];
    try {
      const key = `tm_notifications_${user.uid}`;
      const stored = JSON.parse(localStorage.getItem(key) || "[]");
      const repaired = repairStoredText(stored);
      if (JSON.stringify(repaired) !== JSON.stringify(stored)) localStorage.setItem(key, JSON.stringify(repaired));
      return repaired;
    } catch { return []; }
  };
  const updateNotifications = (next) => {
    setNotifications(next);
    try { localStorage.setItem(`tm_notifications_${user.uid}`, JSON.stringify(next)); } catch { setNotice("Could not save notification changes."); }
  };
  const markNotificationsRead = () => updateNotifications(notifications.map((item) => ({ ...item, read: true })));
  const clearNotifications = () => updateNotifications([]);

  if (!task || !user) return <main className="cw-loading">Opening coding workspace…</main>;
  const submitted = task.answer?.type === "code" && task.answer.status === "submitted";
  const daysLeft = task.dueDate ? Math.ceil((new Date(`${task.dueDate}T00:00:00Z`) - new Date(`${todayKey()}T00:00:00Z`)) / 86400000) : null;
  const countdownLabel = daysLeft === null ? "No deadline" : daysLeft < 0 ? `${Math.abs(daysLeft)} day${Math.abs(daysLeft) === 1 ? "" : "s"} overdue` : daysLeft === 0 ? "Due today" : `${daysLeft} day${daysLeft === 1 ? "" : "s"} left`;
  const submissions = readTasks(user.uid).filter((item) => (item.answerType === "coding" || item.answerType === "code") && item.answer?.status === "submitted");

  return <main className="cw-page">
    <aside className="cw-sidebar"><div className="cw-brand"><span className="cw-logo">&lt;/&gt;</span><strong>EDUCODE<br/><small>Code - Learn - Grow</small></strong></div><nav><button className="active" onClick={() => document.getElementById("cw-workspace")?.scrollIntoView({ behavior: "smooth" })}><WorkspaceIcon name="home"/> <span>Coding Dashboard</span></button><button onClick={() => { persistCode(source, language); router.push("/dashboard#tasks"); }}><WorkspaceIcon name="challenges"/> <span>My Challenges</span></button><button onClick={() => setSubmissionsOpen(true)}><WorkspaceIcon name="submissions"/> <span>My Submissions</span></button><button onClick={() => setArchieOpen(true)}><WorkspaceIcon name="robot"/> <span>AI Archie</span></button><button onClick={() => { setNotifications(loadNotifications()); setNotificationsOpen((open) => !open); setProfileOpen(false); }}><WorkspaceIcon name="bell"/> <span>Notifications</span></button><button onClick={() => { persistCode(source, language); router.push("/dashboard#settings"); }}><WorkspaceIcon name="settings"/> <span>Settings</span></button></nav><button className="cw-back-sidebar" onClick={goBack}>Back to Task Manager</button><div className="cw-sidebar-note">Coding workspace</div></aside>
    <div className="cw-main">
      <header className="cw-topbar"><button className="cw-back" onClick={goBack}>Back to Tasks</button><div className="cw-top-icons"><button className="archie-trigger" onClick={() => { setArchieOpen(true); }}>AI Archie</button><button aria-label="Notifications" onClick={() => { setNotifications(loadNotifications()); setNotificationsOpen((open) => !open); setProfileOpen(false); }}><WorkspaceIcon name="bell"/></button><button aria-label="Profile settings" onClick={() => setProfileOpen((open) => !open)}><WorkspaceIcon name="user"/></button></div></header>
      <div className="cw-meta-strip"><span>Task: <strong>{task.title}</strong></span><span>Subject: <strong>{task.subject}</strong></span><span>Deadline: <strong>{formatDate(task.dueDate)}</strong></span><span>{countdownLabel}</span><span>Priority: <strong>{task.priority || "Medium"}</strong></span></div><section id="cw-workspace" className="cw-workspace"><header className="cw-workspace-head"><div><span className="cw-code-icon">&lt;/&gt;</span><div><h1>Coding Challenge</h1><p>{task.title} · {task.subject}</p></div></div><div className="cw-run-controls"><label className="cw-language">{language === "JavaScript" ? "JS" : language.slice(0, 2).toUpperCase()}<select value={language} onChange={(event) => changeLanguage(event.target.value)}>{LANGUAGES.map((item) => <option key={item} value={item} disabled={!RUNNABLE.has(item)}>{item}{RUNNABLE.has(item) ? "" : " — engine unavailable"}</option>)}</select></label><button className="cw-run" onClick={runCode} disabled={!canRun}><span>▶</span>Run Code</button></div></header>
        <div className="cw-tabs"><button className={activeTab === "instructions" ? "active" : ""} onClick={() => setActiveTab("instructions")}>ⓘ Instructions</button><button className={activeTab === "editor" ? "active" : ""} onClick={() => setActiveTab("editor")}>⌘ Code Editor</button><button className={activeTab === "tests" ? "active" : ""} onClick={() => setActiveTab("tests")}>✓ Test Cases</button></div>
        <div className="cw-content">
          {activeTab === "instructions" && <div className="cw-instructions"><h2>{task.title}</h2><p>{task.description || "No teacher instructions were added."}</p>{task.inputFormat && <section><h3>Input format</h3><p>{task.inputFormat}</p></section>}{task.outputFormat && <section><h3>Output format</h3><p>{task.outputFormat}</p></section>}{task.exampleInput && <section className="cw-example"><h3>Example input</h3><pre>{task.exampleInput}</pre>{task.exampleOutput && <><h3>Example output</h3><pre>{task.exampleOutput}</pre></>}</section>}<div className="cw-deadline"><span>Deadline · {countdownLabel}</span><strong>{formatDate(task.dueDate)} {task.dueTime && `· ${task.dueTime}`}</strong><small>Status: {task.status} · Priority: {task.priority || "Medium"}</small></div><button className="cw-start" onClick={startWorking}>{task.status === "In Progress" ? "✓ In Progress" : "Start Working"}</button></div>}
          {activeTab !== "tests" && <section ref={editorPaneRef} className={`cw-editor-pane ${activeTab === "editor" ? "wide" : ""}`}><div className="cw-editor-top"><strong><span>{language === "JavaScript" ? "JS" : language.slice(0, 2).toUpperCase()}</span> {language} editor</strong><div><span className="cw-save-status">{savedAt ? `Draft saved ${new Date(savedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "Draft autosaves"}</span><button onClick={copyCode}>Copy Code</button><button onClick={toggleEditorFullscreen}>{editorFullscreen ? "Restore Editor" : "Maximize Editor"}</button></div></div>{!canRun && <div className="cw-engine-unavailable"><strong>{language} execution is unavailable</strong><p>This app has no secure {language} execution engine configured. You can edit and save the draft, but Run Code is disabled.</p></div>}<CodeMirror value={source} height={editorFullscreen ? "88vh" : "min(55vh, 650px)"} theme="dark" extensions={extensions} onChange={setSource} basicSetup={{ lineNumbers: true, foldGutter: true, autocompletion: true, highlightActiveLine: true, bracketMatching: true, indentOnInput: true, closeBrackets: true, searchKeymap: true }}/></section>}
          {activeTab === "tests" && <section className="cw-test-panel"><div className="cw-test-heading"><h2>Test Cases</h2>{canRunTeacherTests && <button className="cw-run" onClick={runTeacherTests} disabled={runState === "running"}>Run Test Cases</button>}</div>{testCases.length ? testCases.map((test, index) => { const result = testResults.find((item) => item.index === index); return <article key={index}><strong>Test {index + 1}{result && <span className={result.passed ? "cw-test-passed" : "cw-test-failed"}>{result.passed ? "Passed" : "Failed"}</span>}</strong><span>Input</span><pre>{test.input ?? (Array.isArray(test.args) ? JSON.stringify(test.args) : "—")}</pre><span>Expected output</span><pre>{test.expectedOutput ?? test.expected ?? "—"}</pre>{result && <><span>Actual output</span><pre>{result.actual}</pre></>}{!canRunTeacherTests && <p>Automatic tests need JavaScript cases with a functionName, args array, and expected output. Run Code to inspect the real output.</p>}</article>}) : <div className="cw-no-tests"><span>ⓘ</span><strong>No teacher test cases provided</strong><p>You can run your code and inspect its real output below. No test score will be invented.</p>{(task.exampleInput || task.exampleOutput) && <article><strong>Teacher example</strong>{task.exampleInput && <><span>Input</span><pre>{task.exampleInput}</pre></>}{task.exampleOutput && <><span>Expected output</span><pre>{task.exampleOutput}</pre></>}</article>}</div>}</section>}
          <div className={`cw-results ${activeTab === "editor" ? "wide" : ""}`}><div className="cw-output-panel"><div className="cw-result-tabs"><strong>{runState === "running" ? "Running…" : runState === "error" || runState === "timeout" ? "Run error" : "Output"}</strong><button onClick={clearOutput}>Clear Output</button></div><div className="cw-output-body">{output.length ? output.map((item, index) => <pre className={`output-${item.level}`} key={index}>{item.text}</pre>) : <p>{runState === "idle" ? "Run your code to see output here." : runState === "finished" ? "Execution finished with no console output." : ""}</p>}</div></div>{canRun && <div className={`cw-preview-panel ${previewMaximized ? "maximized" : ""}`}><div className="cw-result-tabs cw-preview-head" onDoubleClick={() => setPreviewMaximized((value) => !value)}><strong>Live Preview</strong><span>Sandboxed</span><button type="button" aria-label={previewMaximized ? "Restore preview" : "Maximize preview"} onClick={(event) => { event.stopPropagation(); setPreviewMaximized((value) => !value); }}><WorkspaceIcon name={previewMaximized ? "restore" : "maximize"}/>{previewMaximized ? "Restore" : "Maximize"}</button></div>{previewDoc ? <iframe ref={iframeRef} key={runKey} title="Sandboxed code preview" sandbox="allow-scripts" srcDoc={previewDoc}/>: <div className="cw-preview-empty">Run HTML, CSS, or JavaScript to preview it here.</div>}</div>}</div>
        </div>
        <footer id="cw-submission" className="cw-submit-footer"><div className="cw-confetti-mark">✓</div><div><strong>{submitted ? "Your latest answer has been submitted." : "Great job! Your solution is ready."}</strong><span>Code and language are saved with this task. You can continue editing and resubmit.</span></div><button className="cw-draft-button" onClick={() => { if (persistCode(source, language)) setNotice("Draft saved to this challenge."); }}>Save Draft</button><button className="cw-submit" disabled={submitting || !source.trim()} onClick={submitAnswer}>{submitting ? "Submitting…" : submitted ? "Submit Again" : "Submit Answer"}</button></footer>
      </section>
      {notice && <div className="cw-toast" role="status">{notice}</div>}
      {notificationsOpen && <section className="cw-popover cw-notifications-panel" aria-label="Notifications"><header><strong>Notifications</strong><button onClick={markNotificationsRead} disabled={!notifications.some((item) => !item.read)}>Mark all read</button></header><div className="cw-notifications-list">{notifications.length ? notifications.map((item) => <article className={item.read ? "read" : "unread"} key={item.id}><button className="cw-notification-copy" onClick={() => { updateNotifications(notifications.map((entry) => entry.id === item.id ? { ...entry, read: true } : entry)); if (item.taskId) router.push(`/coding-workspace/${encodeURIComponent(item.taskId)}`); }}><strong>{item.title}</strong><span>{item.detail}</span></button><button aria-label="Dismiss notification" onClick={() => updateNotifications(notifications.filter((entry) => entry.id !== item.id))}>×</button></article>) : <p>No notifications yet.</p>}</div><footer><button onClick={clearNotifications} disabled={!notifications.length}>Clear all</button></footer></section>}
      {profileOpen && <section className="cw-popover cw-profile-panel" aria-label="Profile"><strong>{user.displayName || "Student"}</strong><span>{user.email}</span><button onClick={() => { persistCode(source, language); router.push("/dashboard#settings"); }}>Profile and settings</button><button onClick={() => { persistCode(source, language); signOut(auth).then(() => router.replace("/")); }}>Log out</button></section>}
      {submissionsOpen && <div className="cw-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSubmissionsOpen(false); }}><section className="cw-submissions-modal"><button className="cw-panel-close" onClick={() => setSubmissionsOpen(false)} aria-label="Close submissions">×</button><h2>My Submissions</h2><p>Your saved coding answers from the Task Manager.</p>{submissions.length ? <div className="cw-submission-list">{submissions.map((item) => <button key={item.id} onClick={() => { setSubmissionsOpen(false); router.push(`/coding-workspace/${encodeURIComponent(item.id)}`); }}><strong>{item.title}</strong><span>{item.subject} · {item.answer.language || item.programmingLanguage || "JavaScript"}</span><small>Submitted {item.answer.submittedAt ? new Date(item.answer.submittedAt).toLocaleString() : "date unavailable"}</small></button>)}</div> : <div className="cw-no-submissions">No coding answers have been submitted yet.</div>}</section></div>}
      {archieOpen && <aside className="cw-archie-panel" aria-label="AI Archie chat"><header><div><WorkspaceIcon name="robot"/><div><strong>AI Archie</strong><span className={archieConfigured ? "configured" : "unconfigured"}>{archieConfigured ? "Online" : archieConnectionMessage || "Connection not verified"}</span></div></div><button onClick={() => setArchieOpen(false)} aria-label="Close AI Archie">×</button></header><div className="cw-archie-actions">{["Fix My Code", "Explain My Code", "Generate Code", "Find Errors", "Improve My Design"].map((action) => <button key={action} onClick={() => sendToArchie(runArchieAction(action))}>{action}</button>)}</div><div className="cw-archie-messages" aria-live="polite">{!archieMessages.length && <p className="cw-archie-hint">{archieConfigured ? "Ask me about this assignment or your code. Suggested code will never replace your editor automatically." : "Set GEMINI_API_KEY in .env.local, restart the server, then test the connection from Settings."}</p>}{archieMessages.map((message, index) => { const snippet = message.role === "assistant" ? message.text.match(/```(?:[\w#+.-]+)?\s*\n([\s\S]*?)```/)?.[1] : null; return <article className={`cw-archie-message ${message.role}`} key={index}><p>{message.text}</p>{snippet && <button onClick={async () => { try { await navigator.clipboard.writeText(snippet); setNotice("Suggested code copied. Review it before using it."); } catch { setNotice("Clipboard access is unavailable in this browser."); } }}>Copy suggested code</button>}</article>; })}{archieSending && <p className="cw-archie-loading">Archie is thinking...</p>}</div><form className="cw-archie-form" onSubmit={sendToArchie}><textarea value={archieInput} onChange={(event) => setArchieInput(event.target.value)} placeholder="Ask Archie about your code..." rows={2}/><button disabled={archieSending || !archieInput.trim()}>{archieSending ? "Sending..." : "Send"}</button></form></aside>}
      {completionPrompt && <div className="cw-modal-backdrop"><section className="cw-complete-modal"><span>✓</span><h2>Answer submitted successfully!</h2><p>Would you like to mark <strong>{task.title}</strong> as Done?</p><div><button onClick={() => setCompletionPrompt(false)}>Keep In Progress</button><button className="primary" onClick={answerMarkDone}>Mark as Done</button></div></section></div>}
    </div>
  </main>;
}
